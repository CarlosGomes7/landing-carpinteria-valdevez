// Pruebas de la API de fotos con IA. OpenRouter se simula: nunca se llama a la API real.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createApi, jpegSize } from '../src/api.mjs';
import { buildDoorPrompt, puertas } from '../src/products/puertas.mjs';
import { createImageCache } from '../src/lib/cache.mjs';
import { watermarkPhoto } from '../src/lib/watermark.mjs';
import { WATERMARK } from '../src/shared/puertas/watermark.js';

/** JPEG mínimo: solo cabeceras (SOI + APP0 + SOF0) con las dimensiones pedidas. */
function fakeJpeg(width, height) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, ...Buffer.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.alloc(64)]).toString('base64')}`;
}

function testPhoto(type = 'png', width = 240, height = 320) {
  const codec = { jpeg: 'mjpeg', png: 'png', webp: 'libwebp' }[type];
  const image = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0x593c2d:s=${width}x${height}`,
    '-frames:v', '1', '-threads', '1', '-c:v', codec, '-f', 'image2pipe', 'pipe:1']);
  return `data:image/${type};base64,${image.toString('base64')}`;
}
const OUTPUT = testPhoto();

function mockOpenRouter(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return handler ? handler() : new Response(JSON.stringify({
      model: 'google/gemini-3.1-flash-image',
      choices: [{ message: { content: '', images: [{ type: 'image_url', image_url: { url: OUTPUT } }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  return { fetchImpl, calls };
}

async function startApi(env, fetchImpl) {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevez-cache-'));
  const api = createApi({ env: { AI_CACHE_DIR: cacheDir, ...env }, fetchImpl, log: { error() {} } });
  const server = http.createServer((req, res) => { api(req, res); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    get: (p, headers = {}) => fetch(`${base}${p}`, { headers }),
    options: (p, headers = {}) => fetch(`${base}${p}`, { method: 'OPTIONS', headers }),
    post: (body, headers = {}) => fetch(`${base}/api/ai/foto`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }),
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

const valid = { product: 'puertas', config: 'm=V09&w=caoba', scene: 'oficina', image: fakeJpeg(960, 1280), door: fakeJpeg(560, 1300) };
const KEY = { OPENROUTER_API_KEY: 'clave-de-prueba' };

test('jpegSize lee las dimensiones de la cabecera', () => {
  const buf = Buffer.from(fakeJpeg(1280, 960).split(',')[1], 'base64');
  assert.deepEqual(jpegSize(buf), { width: 1280, height: 960 });
  assert.equal(jpegSize(Buffer.from('no es jpeg')), null);
});

test('status indica si la IA está configurada', async () => {
  for (const [env, enabled] of [[{}, false], [KEY, true]]) {
    const app = await startApi(env, mockOpenRouter().fetchImpl);
    const res = await fetch(`${app.base}/api/ai/status`);
    assert.deepEqual(await res.json(), { enabled });
    await app.close();
  }
});

test('sin clave responde 503 y no llama al proveedor', async () => {
  const mock = mockOpenRouter();
  const app = await startApi({}, mock.fetchImpl);
  assert.equal((await app.post(valid)).status, 503);
  assert.equal(mock.calls.length, 0);
  await app.close();
});

test('genera la foto con el prompt del diseño y la guarda en caché', async () => {
  const mock = mockOpenRouter();
  const app = await startApi({ ...KEY, OPENROUTER_IMAGE_MODEL: 'modelo/prueba' }, mock.fetchImpl);
  const first = await (await app.post(valid)).json();
  assert.equal(first.cached, false);
  assert.equal(first.watermarked, true);
  assert.match(first.image, /^data:image\/webp;base64,/);
  assert.notEqual(first.image, OUTPUT);
  assert.equal(mock.calls.length, 1);
  const { body, headers } = mock.calls[0];
  assert.equal(body.model, 'modelo/prueba');
  assert.deepEqual(body.modalities, ['image', 'text']);
  assert.equal(headers.Authorization, 'Bearer clave-de-prueba');
  const [text, room, door] = body.messages[0].content;
  assert.match(text.text, /exactly 10 horizontal planks/);
  assert.match(text.text, /mahogany/);
  assert.match(text.text, /EMPTY doorway/);
  assert.equal(room.image_url.url, valid.image, 'primero el ambiente vacío');
  assert.equal(door.image_url.url, valid.door, 'después el alzado de la puerta');
  assert.equal(body.image_config.aspect_ratio, '3:4', 'foto vertical en los ambientes');
  const second = await (await app.post(valid)).json();
  assert.equal(second.cached, true);
  assert.equal(second.image, first.image);
  assert.equal(mock.calls.length, 1, 'el mismo diseño no se vuelve a pagar');
  await app.close();
});

test('el sello cambia los píxeles sobre la puerta y conserva el tamaño en PNG, JPEG y WebP', async () => {
  const rgb = url => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-frames:v', '1', '-threads', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
    { input: Buffer.from(url.split(',')[1], 'base64') });
  for (const [format, width, height] of [['png', 300, 480], ['jpeg', 480, 300], ['webp', 320, 320]]) {
    const raw = testPhoto(format, width, height);
    const before = rgb(raw), after = rgb(await watermarkPhoto(raw));
    assert.equal(after.length, width * height * 3);
    let seen = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = 3 * (y * width + x);
      if (Math.abs(before[i] - after[i]) < 20) continue;
      assert(Math.abs(x - width / 2) <= Math.min(width, height) * WATERMARK.width / 2 + 4);
      assert(Math.abs(y - height * WATERMARK.centerY) <= Math.min(width, height) * WATERMARK.width / 2 + 4);
      seen++;
    }
    assert(seen > 500, `El sello no es visible en ${format}`);
  }
});

test('sella la caché anterior sin llamar al modelo ni aplicar dos veces la marca', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevez-marca-'));
  const model = 'prueba/cache-anterior';
  const key = `${model}|${puertas.cacheKey(puertas.parse(valid.config), valid.scene)}`;
  await createImageCache(dir).set(key, { image: OUTPUT, model });
  const mock = mockOpenRouter();
  const app = await startApi({ ...KEY, AI_CACHE_DIR: dir, OPENROUTER_IMAGE_MODEL: model }, mock.fetchImpl);
  t.after(() => app.close());
  const first = await (await app.post(valid)).json();
  assert.equal(first.cached, true);
  assert.equal(first.watermarked, true);
  assert.notEqual(first.image, OUTPUT);
  assert.deepEqual(await (await app.post(valid)).json(), first);
  assert.equal(mock.calls.length, 0);
});

test('dos solicitudes simultáneas del mismo diseño pagan una sola generación', async t => {
  const mock = mockOpenRouter();
  const app = await startApi({ ...KEY, AI_MAX_CONCURRENT: '1', AI_PER_IP_HOURLY: '1' }, mock.fetchImpl);
  t.after(() => app.close());
  const requests = await Promise.all([app.post(valid), app.post(valid)]);
  assert.deepEqual(requests.map(r => r.status), [200, 200]);
  const [a, b] = await Promise.all(requests.map(r => r.json()));
  assert.equal(a.image, b.image);
  assert.notEqual(a.cached, b.cached);
  assert.equal(mock.calls.length, 1);
});

test('si el sellado falla, conserva la generación y no entrega la original', async t => {
  const broken = 'data:image/png;base64,YWJj';
  const mock = mockOpenRouter(() => new Response(JSON.stringify({ choices: [{ message: { images: [{ image_url: { url: broken } }] } }] })));
  const app = await startApi(KEY, mock.fetchImpl);
  t.after(() => app.close());
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await app.post(valid);
    assert.equal(response.status, 500);
    assert.equal((await response.json()).image, undefined);
  }
  assert.equal(mock.calls.length, 1);
});

test('rechaza entradas inválidas antes de gastar', async () => {
  const mock = mockOpenRouter();
  const app = await startApi(KEY, mock.fetchImpl);
  const cases = [
    { ...valid, product: 'cocinas' },
    { ...valid, scene: '../../etc' },
    { ...valid, image: 'data:image/png;base64,AAAA' },
    { ...valid, image: fakeJpeg(1000, 1000) },
    { ...valid, image: fakeJpeg(1280, 960) },
    { ...valid, image: fakeJpeg(480, 640) },
    { ...valid, door: undefined },
    { ...valid, door: 'data:image/png;base64,AAAA' },
    { ...valid, door: fakeJpeg(1400, 280) },
    { ...valid, door: fakeJpeg(3000, 1000) },
  ];
  for (const body of cases) assert.equal((await app.post(body)).status, 400, JSON.stringify(body).slice(0, 80));
  assert.equal((await fetch(`${app.base}/api/ai/foto`, { method: 'POST', body: 'x' })).status, 415);
  assert.equal((await app.post(valid, { Origin: 'https://otro-sitio.example' })).status, 403);
  assert.equal((await app.post(valid, { Origin: 'no-es-una-url' })).status, 403);
  assert.equal(mock.calls.length, 0);
  await app.close();
});

test('aplica el límite por IP y el límite diario', async () => {
  const mock = mockOpenRouter();
  const app = await startApi({ ...KEY, AI_PER_IP_HOURLY: '1' }, mock.fetchImpl);
  assert.equal((await app.post(valid)).status, 200);
  const limited = await app.post({ ...valid, config: 'm=V14&w=pino' });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  await app.close();

  const daily = await startApi({ ...KEY, AI_DAILY_LIMIT: '1' }, mockOpenRouter().fetchImpl);
  assert.equal((await daily.post(valid)).status, 200);
  assert.equal((await daily.post({ ...valid, config: 'm=V20' })).status, 429);
  await daily.close();
});

test('un error del proveedor responde 502 sin filtrar detalles', async () => {
  const app = await startApi(KEY, mockOpenRouter(() => new Response('clave inválida sk-or-xyz', { status: 401 })).fetchImpl);
  const res = await app.post(valid);
  assert.equal(res.status, 502);
  assert.doesNotMatch(JSON.stringify(await res.json()), /sk-or|401/);
  await app.close();
});

test('el prompt describe con exactitud cada tipo de diseño', () => {
  const p = q => buildDoorPrompt(puertas.parse(q), 'dormitorio');
  assert.match(p('m=V36'), /6 panels arranged in 3 rows of 2; raised fielded panels/);
  assert.match(p('m=V62'), /double door.*on each leaf.*frosted/s);
  assert.match(p('m=V24'), /herringbone/);
  assert.match(p('m=V22'), /X-shaped cross-brace/);
  assert.match(p('m=V57&a=negro&hc=laton'), /7 thin horizontal grooves.*matte black lacquer.*polished brass/s);
  assert.match(p('m=V09&n=12'), /exactly 12 horizontal planks/);
  assert.match(p('m=V01&hc=acero&s=i'), /brushed stainless steel lever handle on a round rose on the left edge/);
  assert.doesNotMatch(p('m=V01'), /undefined|NaN/);
  assert.match(p('m=V01'), /recessed panels sit about 2 cm deep/);
  const asymmetric = p('m=V46&p=relieve&g=esmerilado&hd=pomo&hc=acero&mi=1');
  assert.match(asymmetric, /full-height narrow opening and the uppermost opening beside it/);
  assert.match(asymmetric, /lower stacked panels stay solid wood/);
  assert.match(asymmetric, /brushed stainless steel round knob on the right edge/);
  assert.doesNotMatch(p('m=V59'), /recessed panels sit about 2 cm deep/);
});

test('el prompt de estudio pide la puerta flotando con sus medidas exactas', () => {
  const text = buildDoorPrompt(puertas.parse('m=V36&w=caoba'), 'estudio');
  assert.match(text, /floats in mid-air/);
  assert.match(text, /"100 cm" \(width\), "220 cm" \(height\) and "5,5 cm" \(thickness\)/);
  assert.match(text, /6 panels arranged in 3 rows of 2/);
  assert.ok(puertas.scenes.includes('estudio'));
});

test('cambiar de modelo de IA no reutiliza fotos de la caché', async () => {
  const mock = mockOpenRouter();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevez-cache-'));
  const a = await startApi({ ...KEY, AI_CACHE_DIR: dir, OPENROUTER_IMAGE_MODEL: 'modelo/a' }, mock.fetchImpl);
  await a.post(valid);
  await a.close();
  const b = await startApi({ ...KEY, AI_CACHE_DIR: dir, OPENROUTER_IMAGE_MODEL: 'modelo/b' }, mock.fetchImpl);
  assert.equal((await (await b.post(valid)).json()).cached, false);
  assert.equal(mock.calls.length, 2);
  await b.close();
});

const SITE = 'https://carpinteriavaldevez.online';

test('CORS: acepta solo los orígenes configurados', async () => {
  const mock = mockOpenRouter();
  const app = await startApi({ ...KEY, ALLOWED_ORIGINS: `${SITE}, http://127.0.0.1:4173` }, mock.fetchImpl);
  const pre = await app.options('/api/ai/foto', { Origin: SITE, 'Access-Control-Request-Method': 'POST' });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), SITE);
  assert.match(pre.headers.get('access-control-allow-methods'), /POST/);
  assert.match(pre.headers.get('access-control-allow-headers'), /Content-Type/);
  const ok = await app.post(valid, { Origin: 'http://127.0.0.1:4173' });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://127.0.0.1:4173');
  const status = await app.get('/api/ai/status', { Origin: SITE });
  assert.equal(status.headers.get('access-control-allow-origin'), SITE);
  const evil = await app.options('/api/ai/foto', { Origin: 'https://otro-sitio.example' });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  const evilPost = await app.post({ ...valid, config: 'm=V20' }, { Origin: 'https://otro-sitio.example' });
  assert.equal(evilPost.status, 403);
  assert.equal(mock.calls.length, 1, 'solo la petición del origen permitido llegó al proveedor');
  await app.close();
});

test('salud y rutas desconocidas', async () => {
  const app = await startApi({}, mockOpenRouter().fetchImpl);
  assert.deepEqual(await (await app.get('/health')).json(), { ok: true });
  assert.equal((await app.get('/nada')).status, 404);
  await app.close();
});

test('la copia del catálogo en la API coincide con la de la landing', { skip: !fs.existsSync(new URL('../../dist/puertas/catalog.js', import.meta.url)) }, () => {
  for (const file of ['catalog.js', 'state.js', 'watermark.js']) {
    const landing = fs.readFileSync(new URL(`../../dist/puertas/${file}`, import.meta.url), 'utf8');
    const api = fs.readFileSync(new URL(`../src/shared/puertas/${file}`, import.meta.url), 'utf8');
    assert.equal(api, landing, `${file} desactualizado: ejecuta "npm run sync:catalog" en api/`);
  }
  assert.deepEqual(fs.readFileSync(new URL(`../../dist/puertas/${WATERMARK.file}`, import.meta.url)),
    fs.readFileSync(new URL(`../src/shared/puertas/${WATERMARK.file}`, import.meta.url)));
});

test('el estudio 3D usa una maqueta horizontal 4:3', async () => {
  const mock = mockOpenRouter();
  const app = await startApi(KEY, mock.fetchImpl);
  const studio = { ...valid, scene: 'estudio', image: fakeJpeg(1280, 960) };
  assert.equal((await app.post(studio)).status, 200);
  assert.equal(mock.calls[0].body.image_config.aspect_ratio, '4:3');
  assert.match(mock.calls[0].body.messages[0].content[0].text, /rough computer mock-up/);
  assert.equal((await app.post({ ...studio, config: 'm=V20', image: fakeJpeg(960, 1280) })).status, 400);
  await app.close();
});
