// Procesa las escenas fotográficas del configurador (requiere ffmpeg en el PATH).
// Entrada: tmp/escenas/<id>.png con el vano de la puerta pintado de magenta puro.
// Salida: dist/puertas/escenas/<id>.webp, dist/puertas/escenas/scenes.json (esquinas del vano y luz)
// y dist/puertas/texturas/<madera>.webp desde tmp/escenas/tex/<madera>.png.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = path.join(ROOT, 'tmp/escenas');
const OUT = path.join(ROOT, 'dist/puertas/escenas');
const TEX_OUT = path.join(ROOT, 'dist/puertas/texturas');

/** Escenas: id, nombre visible, tipo de vano y reflejo del piso (0 = mate). */
const SCENES = [
  { id: 'entrada', name: 'Entrada de apartamento', kind: 'single', reflection: 0.22 },
  { id: 'dormitorio', name: 'Dormitorio', kind: 'single', reflection: 0.06 },
  { id: 'oficina', name: 'Oficina', kind: 'single', reflection: 0.12 },
  { id: 'casa-doble', name: 'Entrada de casa', kind: 'double', reflection: 0.08 },
  { id: 'salon-doble', name: 'Salón', kind: 'double', reflection: 0.07 },
  { id: 'reuniones-doble', name: 'Sala de reuniones', kind: 'double', reflection: 0.18 },
];

function pngSize(file) {
  const b = fs.readFileSync(file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

function ffmpeg(args, input) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
  return r.stdout;
}

const readRgb = file => ffmpeg(['-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
const writeWebp = (rgb, w, h, file, quality, scale) => ffmpeg([
  '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-',
  ...(scale ? ['-vf', `scale=${scale}:-1:flags=lanczos`] : []), '-c:v', 'libwebp', '-quality', String(quality), file,
], rgb);

const isMagenta = (r, g, b) => r > 185 && b > 185 && g < 95;

function processScene(scene) {
  const file = path.join(SRC, `${scene.id}.png`);
  const [w, h] = pngSize(file);
  const px = readRgb(file);
  // Filas del vano: las que tienen casi el ancho completo en magenta (descarta reflejos en el piso).
  const rowCount = new Array(h).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      if (isMagenta(px[i], px[i + 1], px[i + 2])) rowCount[y]++;
    }
  }
  const maxRow = Math.max(...rowCount);
  let best = [0, -1];
  for (let y = 0, start = -1; y <= h; y++) {
    const ok = y < h && rowCount[y] > maxRow * 0.6;
    if (ok && start < 0) start = y;
    if (!ok && start >= 0) { if (y - start > best[1] - best[0]) best = [start, y]; start = -1; }
  }
  let tl = [0, 0, Infinity], tr = [0, 0, -Infinity], br = [0, 0, -Infinity], bl = [0, 0, Infinity];
  let count = 0;
  for (let y = best[0]; y < best[1]; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      if (!isMagenta(px[i], px[i + 1], px[i + 2])) continue;
      count++;
      if (x + y < tl[2]) tl = [x, y, x + y];
      if (x + y > br[2]) br = [x + 1, y + 1, x + y];
      if (x - y > tr[2]) tr = [x + 1, y, x - y];
      if (x - y < bl[2]) bl = [x, y + 1, x - y];
    }
  }
  if (count < 1000) throw new Error(`No se encontró el vano magenta en ${scene.id}`);
  const quad = [tl, tr, br, bl].map(([x, y]) => [x, y]);
  const minX = Math.min(tl[0], bl[0]);
  const maxX = Math.max(tr[0], br[0]);
  const minY = Math.min(tl[1], tr[1]);
  const maxY = Math.max(bl[1], br[1]);
  const dw = maxX - minX;

  // Luz del ambiente: color medio de la pared a ambos lados del vano, arriba y abajo.
  const sample = (x0, x1, y0, y1) => {
    const acc = [0, 0, 0];
    let n = 0;
    for (let y = Math.max(0, y0 | 0); y < Math.min(h, y1 | 0); y += 2) {
      for (let x = Math.max(0, x0 | 0); x < Math.min(w, x1 | 0); x += 2) {
        const i = (y * w + x) * 3;
        acc[0] += px[i]; acc[1] += px[i + 1]; acc[2] += px[i + 2]; n++;
      }
    }
    return acc.map(v => v / Math.max(1, n));
  };
  const band = dw * 0.12;
  const side = (y0, y1) => {
    const l = sample(minX - band * 2.2, minX - band * 1.2, y0, y1);
    const r = sample(maxX + band * 1.2, maxX + band * 2.2, y0, y1);
    return l.map((v, i) => (v + r[i]) / 2);
  };
  const dh = maxY - minY;
  const top = side(minY + dh * 0.05, minY + dh * 0.3);
  const bottom = side(minY + dh * 0.6, minY + dh * 0.85);
  const luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

  // Limpieza: rellena el vano (lo cubre la puerta) y quita el tono magenta de bordes y reflejo del piso.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const near = x > minX - dw * 0.35 && x < maxX + dw * 0.35 && y > minY - 12;
      if (!near) continue;
      if (isMagenta(r, g, b)) { px[i] = 40; px[i + 1] = 34; px[i + 2] = 30; continue; }
      const m = Math.min(r, b);
      if (m > g + 6) { px[i] = r - (m - g); px[i + 2] = b - (m - g); }
    }
  }
  // Reflejo bajo el vano: conserva la luminosidad pero toma el color del piso a ambos lados de la misma fila.
  const x0 = Math.max(0, Math.round(minX - dw * 0.12));
  const x1 = Math.min(w, Math.round(maxX + dw * 0.12));
  const ref = Math.round(dw * 0.18);
  for (let y = maxY; y < h; y++) {
    const acc = [0, 0, 0];
    let n = 0;
    for (const [a, b] of [[x0 - ref, x0 - 4], [x1 + 4, x1 + ref]]) {
      for (let x = Math.max(0, a); x < Math.min(w, b); x++) {
        const i = (y * w + x) * 3;
        acc[0] += px[i]; acc[1] += px[i + 1]; acc[2] += px[i + 2]; n++;
      }
    }
    if (!n) continue;
    const rc = acc.map(v => v / n);
    const rl = Math.max(1, luma(rc));
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 3;
      const c = [px[i], px[i + 1], px[i + 2]];
      const pink = (c[0] - c[1]) - (rc[0] - rc[1]) + (c[2] - c[1]) - (rc[2] - rc[1]);
      if (pink < 6) continue;
      const k = luma(c) / rl;
      const t = Math.min(1, pink / 30);
      for (let j = 0; j < 3; j++) px[i + j] = Math.min(255, Math.round(c[j] * (1 - t) + rc[j] * k * t));
    }
  }
  writeWebp(px, w, h, path.join(OUT, `${scene.id}.webp`), 80);
  writeWebp(px, w, h, path.join(OUT, `${scene.id}-sm.webp`), 76, 760);
  const norm = ([x, y]) => [+(x / w).toFixed(5), +(y / h).toFixed(5)];
  return {
    ...scene, width: w, height: h, quad: quad.map(norm),
    light: { top: top.map(Math.round), bottom: bottom.map(Math.round), luma: Math.round((luma(top) + luma(bottom)) / 2) },
  };
}

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TEX_OUT, { recursive: true });
const meta = SCENES.filter(s => fs.existsSync(path.join(SRC, `${s.id}.png`))).map(processScene);
fs.writeFileSync(path.join(OUT, 'scenes.json'), `${JSON.stringify(meta, null, 2)}\n`);
for (const s of meta) console.log(`${s.id}: vano ${s.quad.map(p => p.join(',')).join(' | ')} · luz ${s.light.luma}`);

for (const file of fs.readdirSync(path.join(SRC, 'tex')).filter(f => f.endsWith('.png'))) {
  const id = path.basename(file, '.png');
  const src = path.join(SRC, 'tex', file);
  const [w, h] = pngSize(src);
  writeWebp(readRgb(src), w, h, path.join(TEX_OUT, `${id}.webp`), 78, 540);
  console.log(`textura ${id}`);
}
