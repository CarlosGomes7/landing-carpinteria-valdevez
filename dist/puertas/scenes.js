// Composición compartida por el catálogo, el visor de ambientes y la descarga.
import { getModel } from './catalog.js';
import { renderDoor } from './render.js';
import { matchingSample } from './samples.js';

const BASE = '/puertas/escenas/';
export const TEXTURES = '/puertas/texturas/';
let scenesPromise;

export function loadScenes() {
  scenesPromise ||= fetch(`${BASE}scenes.json`).then(r => (r.ok ? r.json() : [])).catch(() => []);
  return scenesPromise;
}

export function scenesFor(cfg, scenes) {
  const kind = cfg.width / cfg.height > 0.6 || cfg.leaves > 1 ? 'double' : 'single';
  const list = scenes.filter(s => s.kind === kind);
  return list.length ? list : scenes;
}

export function preferredScene(cfg, list) {
  const room = list[0]?.kind === 'double'
    ? { oficina: 'reuniones-doble', entrada: 'casa-doble', habitacion: 'salon-doble' }
    : { oficina: 'oficina', entrada: 'entrada', habitacion: 'dormitorio' };
  const sample = matchingSample(cfg);
  return list.find(scene => scene.id === (sample?.room || room[cfg.loc])) || list[0];
}

const loadImage = async src => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

const textures = new Map();
export function textureData(wood) {
  if (!textures.has(wood)) {
    const result = fetch(`${TEXTURES}${wood}.webp`).then(async response => {
      if (!response.ok) throw Error('No se pudo cargar la textura.');
      const blob = await response.blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }).catch(error => { textures.delete(wood); throw error; });
    textures.set(wood, result);
  }
  return textures.get(wood);
}

const photos = new Map();
function scenePhoto(scene, compact = false) {
  const file = `${BASE}${scene.id}${compact ? '-sm' : ''}.webp`;
  if (!photos.has(file)) photos.set(file, loadImage(file).catch(error => { photos.delete(file); throw error; }));
  return photos.get(file);
}

// Las miniaturas y los ambientes reutilizan la misma cara. La caché acotada evita
// volver a rasterizar una puerta por cada habitación o por un cambio de cantidad.
const surfaces = new Map();
const surfaceFields = ['model', 'leaves', 'width', 'height', 'profile', 'boards', 'glass', 'glassScope', 'stile', 'wood', 'finish', 'handle', 'metal', 'side', 'peephole', 'rows', 'cols', 'fill'];
export const surfaceKey = cfg => surfaceFields.map(field => cfg[field]).join('|');
export function doorSurface(cfg, height = 1400) {
  const key = height + '|' + surfaceKey(cfg);
  if (!surfaces.has(key)) {
    const result = textureData(cfg.wood).then(textureHref => {
      const width = Math.round(height * cfg.width / cfg.height);
      const svg = renderDoor(cfg, { photo: true, textureHref, uid: 'face' })
        .replace('<svg ', `<svg width="${width}" height="${height}" `);
      return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    }).catch(error => { surfaces.delete(key); throw error; });
    if (surfaces.size >= 16) surfaces.delete(surfaces.keys().next().value);
    surfaces.set(key, result);
  }
  return surfaces.get(key);
}

/** Solo se ensancha la franja del vano. Los muebles y las paredes laterales conservan su proporción. */
export function sceneGeometry(scene, cfg) {
  const points = scene.quad.map(([x, y]) => [x * scene.width, y * scene.height]);
  const left = Math.min(...points.map(p => p[0]));
  const right = Math.max(...points.map(p => p[0]));
  const top = Math.min(...points.map(p => p[1]));
  const bottom = Math.max(...points.map(p => p[1]));
  const opening = (bottom - top) * cfg.width / cfg.height;
  const scale = opening / (right - left);
  const quad = points.map(([x, y]) => [left + (x - left) * scale, y]);
  return { width: scene.width - (right - left) + opening, height: scene.height, left, right, top, bottom, opening, quad };
}

/** Encuadre centrado en la puerta. El nivel de detalle acerca el frente hasta mostrar la veta y el herraje. */
export function frameScene(geometry, vw, vh, focus) {
  const { width, height, left, opening, top, bottom } = geometry;
  const cover = Math.max(vw / width, vh / height);
  const zoom = focus ? Math.max(cover, Math.min(vh * focus / (bottom - top), vw * (focus > 1 ? 1.55 : .86) / opening)) : cover;
  const scale = focus > 1 ? zoom : Math.min(zoom, vw * .92 / opening, vh * .92 / (bottom - top));
  const place = (ideal, spare) => spare > 0 ? spare / 2 : Math.min(0, Math.max(spare, ideal));
  const x = place(vw / 2 - (left + opening / 2) * scale, vw - width * scale);
  const y = place(vh * .49 - (top + bottom) / 2 * scale, vh - height * scale);
  return { scale, x, y };
}

function paintRoom(g, photo, scene, geo) {
  const ratio = photo.naturalWidth / scene.width;
  const strip = (src, length, dest, width) => {
    if (length > 0) g.drawImage(photo, src * ratio, 0, length * ratio, photo.naturalHeight, dest, 0, width, geo.height);
  };
  // El fondo cubre también las uniones subpíxel entre las tres franjas.
  g.drawImage(photo, 0, 0, geo.width, geo.height);
  strip(0, geo.left, 0, geo.left);
  strip(geo.left, geo.right - geo.left, geo.left, geo.opening);
  strip(geo.right, scene.width - geo.right, geo.left + geo.opening, scene.width - geo.right);
}

function clipQuad(g, [tl, tr, br, bl]) {
  g.beginPath();
  g.moveTo(...tl); g.lineTo(...tr); g.lineTo(...br); g.lineTo(...bl);
  g.closePath(); g.clip();
}

// Proyecta la foto de la hoja sobre el vano, también cuando las jambas no son paralelas.
function paintFace(g, front, quad) {
  const [tl, tr, br, bl] = quad;
  const dx = tr[0] - tl[0], dy = tr[1] - tl[1];
  const horizontal = Math.abs(tl[1] - tr[1]) < .02 && Math.abs(bl[1] - br[1]) < .02;
  if (horizontal && Math.abs(tl[0] - bl[0]) < .02 && Math.abs(tr[0] - br[0]) < .02) {
    g.drawImage(front, tl[0], tl[1], dx, bl[1] - tl[1]);
    return;
  }
  const count = 20;
  const sw = front.width / count;
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const x = tl[0] + t * dx, y = tl[1] + t * dy;
    const bottomX = bl[0] + t * (br[0] - bl[0]), bottomY = bl[1] + t * (br[1] - bl[1]);
    g.save();
    g.transform(dx / front.width, dy / front.width, (bottomX - x) / front.height, (bottomY - y) / front.height, x, y);
    const w = Math.min(sw + 1.25, front.width - i * sw);
    g.drawImage(front, i * sw, 0, w, front.height, 0, 0, w, front.height);
    g.restore();
  }
}

function paintInstallation(g, scene, cfg, geo, front) {
  const { left, opening: w, top, bottom, quad } = geo;
  const h = bottom - top;
  // Reflejo corto y difuso. Su intensidad depende del piso de la fotografía.
  const floorDepth = Math.min(geo.height - bottom, h * .25);
  const band = floorDepth / 20;
  for (let i = 0; i < 20; i++) {
    g.globalAlpha = scene.reflection * (1 - i / 20) ** 2;
    const sample = Math.max(1, band * front.height / h);
    g.drawImage(front, 0, Math.max(0, front.height - (i + 1) * sample), front.width, sample, left, bottom + i * band, w, band + .5);
  }
  g.globalAlpha = 1;
  g.save();
  clipQuad(g, quad);
  paintFace(g, front, quad);
  const light = g.createLinearGradient(left, top, left + w, bottom);
  const shade = Math.max(.04, Math.min(.17, (218 - scene.light.luma) / 420));
  light.addColorStop(0, 'rgba(255,234,193,.10)');
  light.addColorStop(.46, 'rgba(255,234,193,0)');
  light.addColorStop(1, `rgba(43,31,23,${shade})`);
  g.fillStyle = light; g.fillRect(left, top, w, h);
  const reveal = g.createLinearGradient(left, top, left + w, top);
  reveal.addColorStop(0, 'rgba(28,21,14,.60)');
  reveal.addColorStop(.012, 'rgba(28,21,14,.19)');
  reveal.addColorStop(.035, 'rgba(28,21,14,0)');
  reveal.addColorStop(.975, 'rgba(28,21,14,0)');
  reveal.addColorStop(1, 'rgba(28,21,14,.38)');
  g.fillStyle = reveal; g.fillRect(left, top, w, h);
  const lintel = g.createLinearGradient(0, top, 0, top + h * .026);
  lintel.addColorStop(0, 'rgba(29,21,14,.52)'); lintel.addColorStop(1, 'rgba(29,21,14,0)');
  g.fillStyle = lintel; g.fillRect(left, top, w, h * .026);
  g.restore();
  if (getModel(cfg.model).track) {
    const unit = h / cfg.height;
    const railY = top - unit * 8;
    g.fillStyle = '#35312c';
    g.fillRect(left - w * .15, railY, w * 1.9, unit * 2);
    for (const fraction of [.18, .82]) {
      const x = left + w * fraction;
      g.fillRect(x - unit, railY, unit * 2, unit * 13);
      g.beginPath(); g.arc(x, railY, unit * 2.8, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#aba294';
      g.beginPath(); g.arc(x, railY, unit * .75, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#35312c';
    }
  }
}

function paint(canvas, photo, scene, cfg, front, focus) {
  const g = canvas.getContext('2d');
  const geo = sceneGeometry(scene, cfg);
  const frame = frameScene(geo, canvas.width, canvas.height, focus);
  g.save();
  g.imageSmoothingQuality = 'high';
  // En formato vertical, una puerta muy ancha puede necesitar margen alrededor de la foto.
  // El fondo neutro conserva en la referencia la hoja completa y sus proporciones.
  g.fillStyle = '#e9e3d9';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.translate(frame.x, frame.y); g.scale(frame.scale, frame.scale);
  paintRoom(g, photo, scene, geo);
  if (front) paintInstallation(g, scene, cfg, geo, front);
  g.restore();
}

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

const sampleFaces = new Map();
function sceneSurface(scene, cfg, height) {
  const sample = matchingSample(cfg);
  if (sample?.room !== scene.id) return doorSurface(cfg, height);
  if (!sampleFaces.has(sample.src)) {
    const face = loadImage(sample.src).then(image => {
      const [x, y, w, h] = sample.leaf;
      const canvas = newCanvas(w, h);
      canvas.getContext('2d').drawImage(image, x, y, w, h, 0, 0, w, h);
      // El emblema está dentro de la hoja en las dos muestras publicadas.
      canvas.dataset.watermarked = 'true';
      return canvas;
    }).catch(error => { sampleFaces.delete(sample.src); throw error; });
    sampleFaces.set(sample.src, face);
  }
  return sampleFaces.get(sample.src).catch(() => doorSurface(cfg, height));
}

export function mountScene(host, scene, { compact = false, focus = 0, onError } = {}) {
  host.classList.add('scene');
  const canvas = document.createElement('canvas');
  canvas.className = 'scene-art';
  canvas.setAttribute('aria-hidden', 'true');
  let current, material, photo, generation = 0;
  const redraw = () => {
    if (!current || !photo || !material || !host.clientWidth || !host.clientHeight) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(host.clientWidth * dpr);
    canvas.height = Math.round(host.clientHeight * dpr);
    paint(canvas, photo, scene, current, material, focus);
    if (canvas.parentNode !== host) host.replaceChildren(canvas);
  };
  const observer = new ResizeObserver(redraw);
  observer.observe(host);
  async function draw(cfg) {
    const token = ++generation;
    try {
      const [room, surface] = await Promise.all([scenePhoto(scene, compact), sceneSurface(scene, cfg, compact ? 380 : 1400)]);
      if (token !== generation) return;
      current = cfg; material = surface; photo = room; redraw();
    } catch { if (token === generation) onError?.(); }
  }
  draw.setFocus = value => { focus = value; redraw(); };
  draw.dispose = () => { generation++; observer.disconnect(); };
  return draw;
}

export async function sceneCanvas(scene, cfg, { width = 1400, height = 1050, focus = .84 } = {}) {
  const [photo, front] = await Promise.all([scenePhoto(scene), sceneSurface(scene, cfg, 1400)]);
  const canvas = newCanvas(width, height);
  paint(canvas, photo, scene, cfg, front, focus);
  if (front.dataset.watermarked === 'true') canvas.dataset.watermarked = 'true';
  return canvas;
}

export async function scenePlate(scene, cfg) {
  const canvas = newCanvas(960, 1280);
  paint(canvas, await scenePhoto(scene), scene, cfg, null, .81);
  return canvas;
}

/** Alzado exacto, con el mismo material que el visor, para la segunda referencia de la IA. */
export async function doorElevation(cfg, height = 1100) {
  const pad = Math.round(height * .06);
  const h = height - pad * 2;
  const w = Math.round(h * cfg.width / cfg.height);
  const canvas = newCanvas(w + 2 * pad, height);
  const g = canvas.getContext('2d');
  g.fillStyle = '#eeeae3';
  g.fillRect(0, 0, canvas.width, height);
  g.drawImage(await doorSurface(cfg), pad, pad, w, h);
  return canvas;
}
