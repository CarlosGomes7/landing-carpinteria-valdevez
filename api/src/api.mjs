// API de Carpintería Valdevez. Rutas:
//   GET  /health         → { ok }        (comprobación de salud para EasyPanel)
//   GET  /api/ai/status  → { enabled }   (el frontend muestra el botón solo si hay IA configurada)
//   POST /api/ai/foto    → { image }     foto realista: { product, config, scene, image (ambiente vacío o maqueta 3D), door (alzado) }
// CORS: solo se aceptan los orígenes listados en ALLOWED_ORIGINS (separados por coma).
import path from 'node:path';
import { HttpError, sendJson, readJson, clientIp } from './lib/http.mjs';
import { createRateLimiter } from './lib/rate-limit.mjs';
import { createImageCache } from './lib/cache.mjs';
import { watermarkPhoto } from './lib/watermark.mjs';
import { WATERMARK } from './shared/puertas/watermark.js';
import { generateImage as openRouterImage, ProviderError } from './ai/openrouter.mjs';
import { PRODUCTS } from './products/index.mjs';

const MAX_BODY = 1_600_000;
const MAX_IMAGE = 1_100_000;

/** Ancho y alto de un JPEG leyendo su marcador SOF (sin dependencias). */
export function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

function decodeJpeg(dataUrl, label) {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!match) throw new HttpError(400, `${label} debe ser JPEG.`);
  const buf = Buffer.from(match[1], 'base64');
  if (buf.length > MAX_IMAGE) throw new HttpError(413, `${label} es demasiado grande.`);
  const size = jpegSize(buf);
  if (!size) throw new HttpError(400, `${label} no tiene el formato esperado.`);
  return size;
}

/** Ambiente (o maqueta 3D): JPEG con la proporción pedida (4:3 o 3:4) y al menos 640 px de lado corto. */
function decodeReference(dataUrl, aspect) {
  const size = decodeJpeg(dataUrl, 'La imagen del ambiente');
  const [aw, ah] = aspect.split(':').map(Number);
  if (Math.min(size.width, size.height) < 640 || Math.abs(size.width / size.height - aw / ah) > 0.03) {
    throw new HttpError(400, 'La imagen del ambiente no tiene el formato esperado.');
  }
  return dataUrl;
}

/** Alzado de la puerta: JPEG con proporción de puerta (de una hoja angosta a una plegable ancha). */
function decodeDoorSheet(dataUrl) {
  const size = decodeJpeg(dataUrl, 'El diseño de la puerta');
  const ratio = size.width / size.height;
  if (size.height < 300 || ratio < 0.2 || ratio > 2.6) throw new HttpError(400, 'El diseño de la puerta no tiene el formato esperado.');
  return dataUrl;
}

export function createApi({ env = process.env, fetchImpl = fetch, now = () => Date.now(), log = console } = {}) {
  const apiKey = env.OPENROUTER_API_KEY || '';
  const model = env.OPENROUTER_IMAGE_MODEL || 'google/gemini-3-pro-image';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const limiter = createRateLimiter({
    perIpHourly: Number(env.AI_PER_IP_HOURLY || 6),
    dailyTotal: Number(env.AI_DAILY_LIMIT || 150),
    now,
  });
  const cache = createImageCache(path.resolve(env.AI_CACHE_DIR || 'data/ai-cache'));
  const maxConcurrent = Number(env.AI_MAX_CONCURRENT || 3);
  const pending = new Map();
  let running = 0;

  /** Origen permitido: está en ALLOWED_ORIGINS. Sin cabecera Origin (curl, servidor a servidor) no aplica CORS. */
  const originAllowed = origin => !!origin && allowed.includes(origin);

  function applyCors(req, res) {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    if (!originAllowed(origin)) return;
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  function checkOrigin(req) {
    const origin = req.headers.origin;
    if (origin && !originAllowed(origin)) throw new HttpError(403, 'Origen no permitido.');
  }

  async function foto(req, res) {
    if (!apiKey) throw new HttpError(503, 'La foto realista no está disponible en este momento.');
    checkOrigin(req);
    const body = await readJson(req, MAX_BODY);
    const product = PRODUCTS.get(body.product);
    if (!product) throw new HttpError(400, 'Producto desconocido.');
    if (!product.scenes.includes(body.scene)) throw new HttpError(400, 'Ambiente desconocido.');
    const cfg = product.parse(body.config);
    const aspect = product.aspect ? product.aspect(body.scene) : '4:3';
    const reference = decodeReference(body.image, aspect);
    const doorSheet = decodeDoorSheet(body.door);
    const key = `${model}|${product.cacheKey(cfg, body.scene)}`;

    const markedKey = `${WATERMARK.file}|${key}`;
    const ready = await cache.get(markedKey);
    const respond = (image, cached) => sendJson(res, 200, { image, cached, watermarked: true });
    if (ready?.image) return respond(ready.image, true);
    // Dos visitantes que eligen el mismo diseño comparten generación y sellado.
    if (pending.has(key)) return respond((await pending.get(key)).image, true);

    const job = prepare();
    pending.set(key, job);
    try {
      const { image, cached } = await job;
      return respond(image, cached);
    } finally {
      pending.delete(key);
    }

    async function prepare() {
      // Conserva la clave original para aprovechar también las fotos pagadas antes de incorporar el sello.
      const original = await cache.get(key);
      const ip = clientIp(req, env.TRUST_PROXY === '1');
      if (!original) {
        const allowance = limiter.check(ip);
        if (!allowance.ok) {
          res.setHeader('Retry-After', String(allowance.retryAfter));
          throw new HttpError(429, allowance.reason === 'daily'
            ? 'Hoy ya se crearon muchas fotos. Vuelve a intentarlo mañana o escríbenos por WhatsApp.'
            : 'Creaste varias fotos seguidas. Espera un rato antes de pedir otra.');
        }
      }
      if (running >= maxConcurrent) throw new HttpError(503, 'Estamos creando otras fotos. Intenta en unos segundos.');

      running += 1;
      try {
        let image = original?.image;
        if (!original) {
          limiter.consume(ip);
          const result = await openRouterImage({
            apiKey, model, fetchImpl, prompt: product.prompt(cfg, body.scene), images: [reference, doorSheet], aspectRatio: aspect, imageSize: env.AI_IMAGE_SIZE, siteUrl: env.SITE_URL,
          });
          image = result.image;
          await cache.set(key, { image, model: result.model, createdAt: new Date(now()).toISOString() });
        }
        const marked = await watermarkPhoto(image);
        await cache.set(markedKey, { image: marked });
        return { image: marked, cached: !!original };
      } catch (error) {
        if (error instanceof ProviderError) {
          log.error(`[ai] ${error.message}`);
          throw new HttpError(502, 'No pudimos crear la foto ahora. Intenta de nuevo en unos minutos.');
        }
        throw error;
      } finally {
        running -= 1;
      }
    }
  }

  /** Atiende cualquier petición: rutas de la API, preflight CORS, salud y 404. */
  return async function handle(req, res) {
    const { pathname } = new URL(req.url, 'http://localhost');
    applyCors(req, res);
    try {
      if (req.method === 'OPTIONS') {
        checkOrigin(req);
        res.writeHead(204).end();
      } else if (pathname === '/health' && req.method === 'GET') sendJson(res, 200, { ok: true });
      else if (pathname === '/api/ai/status' && req.method === 'GET') sendJson(res, 200, { enabled: !!apiKey });
      else if (pathname === '/api/ai/foto' && req.method === 'POST') await foto(req, res);
      else throw new HttpError(404, 'Ruta no encontrada.');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) log.error('[api]', error);
      if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'Error interno.' : error.message });
    }
  };
}
