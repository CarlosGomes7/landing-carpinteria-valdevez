// Ambientes fotográficos: monta la puerta configurada dentro del vano de cada foto.
import { renderDoor } from './render.js';

const BASE = '/puertas/escenas/';
export const TEXTURES = '/puertas/texturas/';
const S = 100; // tamaño base (px) de las capas antes de la transformación proyectiva

let scenesPromise;
export function loadScenes() {
  scenesPromise ||= fetch(`${BASE}scenes.json`).then(r => (r.ok ? r.json() : [])).catch(() => []);
  return scenesPromise;
}

/** Escenas acordes a la proporción de la puerta: vano sencillo o doble. */
export function scenesFor(cfg, scenes) {
  const kind = cfg.width / cfg.height > 0.6 ? 'double' : 'single';
  const list = scenes.filter(s => s.kind === kind);
  return list.length ? list : scenes;
}

/** Homografía que lleva el cuadrado S×S a los cuatro puntos dados (TL, TR, BR, BL), como matrix3d de CSS. */
export function quadTransform(pts) {
  const src = [[0, 0], [S, 0], [S, S], [0, S]];
  const A = [];
  const b = [];
  src.forEach(([x, y], i) => {
    const [u, v] = pts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  });
  const h = solve(A, b);
  const [a, bb, c, d, e, f, g, k] = h;
  return `matrix3d(${[a, d, 0, g, bb, e, 0, k, 0, 0, 1, 0, c, f, 0, 1].map(n => +n.toFixed(8)).join(',')})`;
}

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

const luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Sombreado que integra la puerta a la luz de la foto. */
function lightStyle(scene) {
  const dark = c => Math.min(0.42, Math.max(0, 1 - luma(c) / 222) * 0.85).toFixed(3);
  const [r, , bl] = scene.light.top.map((v, i) => (v + scene.light.bottom[i]) / 2);
  const warm = Math.max(0, Math.min(0.3, (r - bl) / 255)).toFixed(3);
  return `background:linear-gradient(rgba(20,12,6,${dark(scene.light.top)}),rgba(20,12,6,${dark(scene.light.bottom)})),`
    + `linear-gradient(rgba(255,176,96,${warm}),rgba(255,176,96,${warm}))`;
}

/**
 * Encuadre de la foto dentro de una ventana de tamaño (vw, vh): la foto la cubre siempre y, con `focus`,
 * se acerca hasta que la puerta ocupe esa fracción del alto, centrada (un poco más arriba, para ver el piso).
 */
export function frameScene(scene, vw, vh, focus) {
  const a = scene.width / scene.height;
  let cw = vw / vh > a ? vw : vh * a;
  let ch = cw / a;
  const xs = scene.quad.map(p => p[0]);
  const ys = scene.quad.map(p => p[1]);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  if (focus) {
    const zoom = Math.min(2.4, Math.max(1, (focus * vh) / ((bottom - top) * ch)));
    cw *= zoom;
    ch *= zoom;
  }
  const cx = ((Math.min(...xs) + Math.max(...xs)) / 2) * cw;
  const cy = ((top + bottom) / 2) * ch;
  const left = Math.min(0, Math.max(vw - cw, vw / 2 - cx));
  const topPx = Math.min(0, Math.max(vh - ch, vh * 0.47 - cy));
  return { cw, ch, left, top: topPx };
}

/**
 * Crea la vista de una escena dentro de `host` y devuelve una función para redibujar la puerta.
 * `focus` (0–1): fracción del alto que ocupa la puerta; 0 = foto completa. La función devuelta
 * tiene `setFocus(boolean)` para alternar entre acercado y ambiente completo.
 */
export function mountScene(host, scene, { compact = false, focus = 0 } = {}) {
  host.innerHTML = '';
  host.classList.add('scene');
  if (compact) host.style.aspectRatio = `${scene.width} / ${scene.height}`;
  const canvas = Object.assign(document.createElement('div'), { className: 'scene-canvas' });
  let focused = focus > 0;
  const img = new Image();
  img.decoding = 'async';
  img.alt = '';
  img.src = `${BASE}${scene.id}${compact ? '-sm' : ''}.webp`;
  if (!compact) img.srcset = `${BASE}${scene.id}-sm.webp 760w, ${BASE}${scene.id}.webp ${scene.width}w`;
  img.sizes = compact ? '200px' : '(max-width: 860px) 100vw, 640px';
  const layer = cls => Object.assign(document.createElement('div'), { className: `scene-layer ${cls}` });
  const reflection = layer('scene-reflection');
  const door = layer('scene-door');
  const light = layer('scene-light');
  light.style.cssText = lightStyle(scene);
  reflection.style.opacity = String(scene.reflection);
  canvas.append(img, reflection, door, light);
  host.append(canvas);

  const place = () => {
    const vw = host.clientWidth;
    const vh = host.clientHeight;
    if (!vw || !vh) return;
    const { cw: w, ch: h, left, top } = frameScene(scene, vw, vh, focused ? focus : 0);
    canvas.style.cssText = `width:${w}px;height:${h}px;transform:translate(${left}px,${top}px)`;
    const q = scene.quad.map(([x, y]) => [x * w, y * h]);
    const t = quadTransform(q);
    door.style.transform = t;
    light.style.transform = t;
    const [tl, tr, br, bl] = q;
    reflection.style.transform = quadTransform([bl, br, [br[0] + (br[0] - tr[0]), br[1] + (br[1] - tr[1])], [bl[0] + (bl[0] - tl[0]), bl[1] + (bl[1] - tl[1])]]);
  };
  new ResizeObserver(place).observe(host);
  place();

  let n = 0;
  const draw = cfg => {
    const svg = renderDoor(cfg, { photo: true, textureBase: TEXTURES, uid: `s${scene.id.replace(/\W/g, '')}${compact ? 'c' : 'm'}${n++ % 2}` });
    door.innerHTML = svg;
    reflection.innerHTML = svg;
  };
  draw.setFocus = on => { focused = on && focus > 0; place(); };
  return draw;
}

/** La textura como data URL: un SVG dibujado en canvas no puede cargar imágenes externas. */
const textureCache = new Map();
export function textureData(wood) {
  if (!textureCache.has(wood)) {
    textureCache.set(wood, fetch(`${TEXTURES}${wood}.webp`).then(r => r.blob()).then(blob => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    })));
  }
  return textureCache.get(wood);
}

/** Composición de la escena en un canvas, para descargarla como imagen. */
export async function sceneCanvas(scene, cfg, textureHref) {
  const load = src => new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
  const photo = await load(`${BASE}${scene.id}.webp`);
  const W = scene.width;
  const H = scene.height;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = canvas.getContext('2d');
  g.drawImage(photo, 0, 0, W, H);
  const q = scene.quad.map(([x, y]) => [x * W, y * H]);
  const x0 = Math.min(q[0][0], q[3][0]);
  const x1 = Math.max(q[1][0], q[2][0]);
  const y0 = Math.min(q[0][1], q[1][1]);
  const y1 = Math.max(q[2][1], q[3][1]);
  const dw = x1 - x0;
  const dh = y1 - y0;
  const svg = renderDoor(cfg, { photo: true, textureHref, uid: 'dl' }).replace('<svg ', `<svg width="${Math.round(dw * 2)}" height="${Math.round(dh * 2)}" `);
  const door = await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  // Reflejo en el piso: puerta invertida que se desvanece hacia abajo.
  const rc = Object.assign(document.createElement('canvas'), { width: Math.ceil(dw), height: Math.ceil(dh) });
  const rg = rc.getContext('2d');
  rg.translate(0, dh);
  rg.scale(1, -1);
  rg.drawImage(door, 0, 0, dw, dh);
  rg.setTransform(1, 0, 0, 1, 0, 0);
  rg.globalCompositeOperation = 'destination-in';
  const fade = rg.createLinearGradient(0, 0, 0, dh * 0.55);
  fade.addColorStop(0, 'rgba(0,0,0,.9)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  rg.fillStyle = fade;
  rg.fillRect(0, 0, dw, dh);
  g.globalAlpha = scene.reflection;
  g.drawImage(rc, x0, y1);
  g.globalAlpha = 1;
  g.drawImage(door, x0, y0, dw, dh);
  // Luz del ambiente
  const dark = c => Math.min(0.42, Math.max(0, 1 - luma(c) / 222) * 0.85);
  const grad = g.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, `rgba(20,12,6,${dark(scene.light.top)})`);
  grad.addColorStop(1, `rgba(20,12,6,${dark(scene.light.bottom)})`);
  g.fillStyle = grad;
  g.fillRect(x0, y0, dw, dh);
  return canvas;
}

const loadImg = src => new Promise((resolve, reject) => {
  const im = new Image();
  im.onload = () => resolve(im);
  im.onerror = reject;
  im.src = src;
});

/**
 * El ambiente sin puerta (vano vacío), recortado en vertical 3:4 alrededor del vano para que la puerta
 * sea la protagonista (ocupa `focus` del alto, como en una foto de portafolio). La IA instala la puerta ahí.
 */
export async function scenePlate(scene, { focus = 0.8, out = [960, 1280] } = {}) {
  const photo = await loadImg(`${BASE}${scene.id}.webp`);
  const [ow, oh] = out;
  const ratio = ow / oh;
  const W = scene.width;
  const H = scene.height;
  const xs = scene.quad.map(p => p[0] * W);
  const ys = scene.quad.map(p => p[1] * H);
  const doorW = Math.max(...xs) - Math.min(...xs);
  const doorH = Math.max(...ys) - Math.min(...ys);
  let ch = Math.min(H, doorH / focus);
  let cw = ch * ratio;
  if (cw < doorW * 1.15) { cw = Math.min(W, doorW * 1.15); ch = Math.min(H, cw / ratio); cw = ch * ratio; }
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const sx = Math.max(0, Math.min(W - cw, cx - cw / 2));
  const sy = Math.max(0, Math.min(H - ch, cy - ch * 0.47));
  const canvas = Object.assign(document.createElement('canvas'), { width: ow, height: oh });
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(photo, sx, sy, cw, ch, 0, 0, ow, oh);
  return canvas;
}

/** Alzado frontal de la puerta (plano de diseño con textura y relieve) sobre fondo neutro. */
export async function doorElevation(cfg, height = 1100) {
  const texture = await textureData(cfg.wood);
  const pad = Math.round(height * 0.06);
  const h = height - pad * 2;
  const w = Math.round((cfg.width / cfg.height) * h);
  const svg = renderDoor(cfg, { photo: true, textureHref: texture, uid: 'elev' }).replace('<svg ', `<svg width="${w}" height="${h}" `);
  const door = await loadImg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  const canvas = Object.assign(document.createElement('canvas'), { width: w + pad * 2, height });
  const g = canvas.getContext('2d');
  g.fillStyle = '#eeeae3';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(door, pad, pad, w, h);
  return canvas;
}
