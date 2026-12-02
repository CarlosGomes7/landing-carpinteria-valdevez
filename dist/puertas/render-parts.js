// Piezas de dibujo compartidas: color, vetas, vidrios, herrajes y escena.
import { WOODS, FINISHES, METALS } from './catalog.js';

export const f = n => String(Math.round(n * 100) / 100);

const hex = h => [1, 3, 5].map(i => Number.parseInt(h.slice(i, i + 2), 16));
const toHex = rgb => `#${rgb.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
export const shade = (color, amount) => mix(color, amount < 0 ? '#000000' : '#ffffff', Math.abs(amount));

/** Color final de la madera según especie y acabado. */
export function woodTone(cfg) {
  const wood = WOODS[cfg.wood];
  const finish = FINISHES[cfg.finish];
  if (finish.type === 'paint') return { base: finish.color, grain: 0.12, painted: true };
  const base = finish.amount ? mix(wood.color, finish.color, finish.amount) : wood.color;
  return { base, grain: wood.grain * (1 - finish.amount * 0.45), painted: false };
}

/** Filtros de veta vertical y horizontal, generados con ruido fractal estirado. */
export function grainDefs(uid, tone, seed) {
  const [r, g, b] = hex(shade(tone.base, -0.5)).map(v => (v / 255).toFixed(3));
  const k = (2.4 * tone.grain).toFixed(2);
  const off = (-0.47 * 2.4 * tone.grain).toFixed(2);
  const filter = (id, freq) => `<filter id="${uid}-${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">`
    + `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seed}" result="n"/>`
    + `<feColorMatrix in="n" type="matrix" values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${k} 0 0 0 ${off}" result="t"/>`
    + `<feComposite in="t" in2="SourceAlpha" operator="in" result="c"/>`
    + '<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="c"/></feMerge></filter>';
  return filter('gv', '0.55 0.014') + filter('gh', '0.014 0.55');
}

/**
 * Patrones con la foto de la madera: vertical (montantes, tablas) y horizontal (travesaños), tres desfases cada uno.
 * Las copias reflejadas unen los extremos de la foto sin saltos de tono en paneles largos y diagonales.
 */
export function texturePatterns(uid, href) {
  const offsets = [[0, 0], [23, -71], [41, -150]];
  const pattern = (id, angle, [dx, dy]) => `<pattern id="${uid}-${id}" patternUnits="userSpaceOnUse" width="120" height="600" patternTransform="rotate(${angle}) translate(${dx} ${dy})"><use href="#${uid}-tile"/></pattern>`;
  return `<image id="${uid}-grain" href="${href}" width="60" height="300" preserveAspectRatio="none"/>`
    + `<g id="${uid}-tile"><use href="#${uid}-grain"/><use href="#${uid}-grain" transform="translate(120 0) scale(-1 1)"/><use href="#${uid}-grain" transform="translate(0 600) scale(1 -1)"/><use href="#${uid}-grain" transform="translate(120 600) scale(-1 -1)"/></g>`
    + offsets.map((o, i) => pattern(`tv${i}`, 0, o) + pattern(`th${i}`, 90, o)
      + pattern(`up${i}`, 55, o) + pattern(`down${i}`, -55, o)).join('');
}

/** Acabado sobre la textura: tinte (multiplicar) o laca (color sólido con un rastro de veta). */
export function finishOverlay(cfg, clipId, x, y, w, h) {
  const finish = FINISHES[cfg.finish];
  if (finish.type === 'paint') return `<rect clip-path="url(#${clipId})" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${finish.color}" opacity=".9"/>`;
  if (!finish.amount) return '';
  return `<rect clip-path="url(#${clipId})" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${finish.color}" opacity="${Math.min(0.9, finish.amount * 1.25).toFixed(2)}" style="mix-blend-mode:multiply"/>`;
}

/**
 * Iluminación del relieve: el mapa en grises se usa como altura (blanco = superficie, gris = rebaje,
 * negro = ranura) y una luz rasante desde arriba a la izquierda genera brillos y sombras reales.
 * diffuseConstant compensa la elevación para que las superficies planas queden en ~1 (sin oscurecer).
 */
export function reliefDefs(uid) {
  const g = (id, [x1, y1, x2, y2], from = '#7a7a7a', to = '#dcdcdc') => `<linearGradient id="${uid}-${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
  return g('rT', [0, 0, 0, 1]) + g('rB', [0, 1, 0, 0]) + g('rL', [0, 0, 1, 0]) + g('rR', [1, 0, 0, 0]) + g('rS', [0, 0, 0, 1], '#ffffff', '#4a4a4a')
    + `<filter id="${uid}-rf" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">`
    + '<feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0" result="h"/>'
    + '<feGaussianBlur in="h" stdDeviation=".38" result="b"/>'
    + '<feDiffuseLighting in="b" surfaceScale="1.5" diffuseConstant="1.27" lighting-color="#fff" result="l"><feDistantLight azimuth="225" elevation="52"/></feDiffuseLighting>'
    + '<feComposite in="l" in2="SourceAlpha" operator="in"/></filter>';
}

/** Veta vectorial (líneas finas onduladas): más liviana que el filtro para imprimir o exportar a PDF. */
export function grainLines(tone, x, y, w, h, vertical, seed) {
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const dark = shade(tone.base, -0.5);
  const span = vertical ? w : h;
  const len = vertical ? h : w;
  const paths = [];
  for (let p = rnd() * 0.8; p < span; p += 0.45 + rnd() * 0.9) {
    const a = (rnd() - 0.5) * 1.6;
    const b = (rnd() - 0.5) * 1.6;
    const pts = vertical
      ? `M${f(x + p)} ${f(y)}C${f(x + p + a)} ${f(y + len * 0.33)} ${f(x + p + b)} ${f(y + len * 0.66)} ${f(x + p + (a + b) / 3)} ${f(y + len)}`
      : `M${f(x)} ${f(y + p)}C${f(x + len * 0.33)} ${f(y + p + a)} ${f(x + len * 0.66)} ${f(y + p + b)} ${f(x + len)} ${f(y + p + (a + b) / 3)}`;
    paths.push(`<path d="${pts}" stroke-opacity="${(0.08 + rnd() * 0.22 * tone.grain).toFixed(2)}" stroke-width="${f(0.12 + rnd() * 0.35)}"/>`);
  }
  return `<g fill="none" stroke="${dark}">${paths.join('')}</g>`;
}

export function glassDefs(uid) {
  return `<linearGradient id="${uid}-ge" x2=".8" y2="1"><stop stop-color="#ebece0"/><stop offset=".34" stop-color="#d4dacf"/><stop offset=".63" stop-color="#b7beb3"/><stop offset="1" stop-color="#9caa9e"/></linearGradient>`
    + `<linearGradient id="${uid}-gt" x2=".86" y2=".72"><stop stop-color="#657c78"/><stop offset=".28" stop-color="#c5d4cf"/><stop offset=".55" stop-color="#a3b6ad"/><stop offset="1" stop-color="#6a7b72"/></linearGradient>`
    + `<linearGradient id="${uid}-gs" x2=".95" y2=".23"><stop stop-color="#fff" stop-opacity=".26"/><stop offset=".21" stop-color="#fff" stop-opacity=".07"/><stop offset=".26" stop-color="#fff" stop-opacity=".38"/><stop offset=".45" stop-color="#fff" stop-opacity=".28"/><stop offset=".47" stop-color="#fff" stop-opacity=".04"/><stop offset=".52" stop-color="#fff" stop-opacity=".22"/><stop offset=".64" stop-color="#fff" stop-opacity=".15"/><stop offset=".68" stop-color="#fff" stop-opacity="0"/></linearGradient>`
    + `<linearGradient id="${uid}-ridge"><stop stop-color="#687c72" stop-opacity=".6"/><stop offset=".34" stop-color="#f4f9ec" stop-opacity=".68"/><stop offset="1" stop-color="#b9c8ba" stop-opacity=".16"/></linearGradient>`
    + `<pattern id="${uid}-gr" width="1.6" height="8" patternUnits="userSpaceOnUse"><rect width="1.6" height="8" fill="url(#${uid}-ridge)"/></pattern>`;
}

/** Vidrio sobre una forma (path d), con junquillo perimetral. */
export function glass(uid, type, d, k) {
  const base = type === 'transparente' ? `url(#${uid}-gt)` : `url(#${uid}-ge)`;
  let out = `<path d="${d}" fill="${base}"/>`;
  out += `<path d="${d}" fill="url(#${uid}-gs)" opacity="${type === 'esmerilado' ? '.42' : '1'}"/>`;
  if (type === 'acanalado') out += `<path d="${d}" fill="url(#${uid}-gr)"/>`;
  return out + `<path d="${d}" fill="none" stroke="#3b3026" stroke-opacity=".72" stroke-width="${f(1.45 * k)}"/><path d="${d}" fill="none" stroke="#edebd9" stroke-opacity=".63" stroke-width="${f(.4 * k)}"/>`;
}

export function metalDefs(uid, metal) {
  const [a, b, c] = METALS[metal].stops;
  return `<linearGradient id="${uid}-mt"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`
    + `<linearGradient id="${uid}-mv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${a}"/></linearGradient>`
    + `<radialGradient id="${uid}-mr" cx=".35" cy=".35" r=".75"><stop offset="0" stop-color="${b}"/><stop offset=".7" stop-color="${c}"/><stop offset="1" stop-color="${a}"/></radialGradient>`;
}

const shadowed = (shape, dx = 0.45, dy = 0.7) => `<g transform="translate(${dx} ${dy})" fill="#000" fill-opacity=".28">${shape.replace(/fill="[^"]*"/g, '')}</g>${shape}`;

/** Manilla, pomo o tirador centrado en (x, y); dir indica hacia dónde apunta la palanca. */
export function handle(uid, type, x, y, dir, len, thumb) {
  if (thumb) {
    return type === 'tirador'
      ? `<rect x="${f(x - 0.9)}" y="${f(y - len / 2)}" width="1.8" height="${f(len)}" fill="#2a2420"/>`
      : `<rect x="${f(dir > 0 ? x : x - 9)}" y="${f(y - 1)}" width="9" height="2" fill="#2a2420"/>`;
  }
  if (type === 'tirador') {
    const top = y - len / 2;
    return shadowed(`<rect x="${f(x - 1.6)}" y="${f(top + 2)}" width="3.2" height="2" rx=".5" fill="url(#${uid}-mt)"/><rect x="${f(x - 1.6)}" y="${f(top + len - 4)}" width="3.2" height="2" rx=".5" fill="url(#${uid}-mt)"/><rect x="${f(x - 1.25)}" y="${f(top)}" width="2.5" height="${f(len)}" rx="1.2" fill="url(#${uid}-mt)"/>`);
  }
  if (type === 'pomo') {
    return shadowed(`<circle cx="${f(x)}" cy="${f(y)}" r="3.5" fill="url(#${uid}-mt)"/><circle cx="${f(x)}" cy="${f(y)}" r="2.7" fill="url(#${uid}-mr)"/>`)
      + `<circle cx="${f(x - 0.9)}" cy="${f(y - 0.9)}" r=".7" fill="#fff" fill-opacity=".45"/>`;
  }
  const lx = dir > 0 ? x : x - 12.5;
  return shadowed(`<circle cx="${f(x)}" cy="${f(y)}" r="2.7" fill="url(#${uid}-mt)"/><rect x="${f(lx)}" y="${f(y - 0.95)}" width="12.5" height="1.9" rx=".95" fill="url(#${uid}-mv)"/><circle cx="${f(x)}" cy="${f(y + 7)}" r="1.6" fill="url(#${uid}-mt)"/>`)
    + `<rect x="${f(x - 0.25)}" y="${f(y + 6.4)}" width=".5" height="1.4" rx=".2" fill="#000" fill-opacity=".7"/>`;
}

export function hinge(uid, x, y) {
  return `<rect x="${f(x - 0.55)}" y="${f(y)}" width="1.1" height="9" rx=".3" fill="url(#${uid}-mt)" opacity=".9"/>`;
}

export function peephole(uid, x, y) {
  return `<circle cx="${f(x)}" cy="${f(y)}" r="1.2" fill="url(#${uid}-mt)"/><circle cx="${f(x)}" cy="${f(y)}" r=".5" fill="#111"/>`;
}

/** Pared, piso y sombra alrededor de la puerta. */
export const floorColor = wall => shade(wall, -0.3);

export function sceneBack(uid, wall, box, W, H, fw) {
  return `<defs><filter id="${uid}-sh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter></defs>`
    + `<rect x="${f(box.x)}" y="${f(box.y)}" width="${f(box.w)}" height="${f(box.h)}" fill="${wall}"/>`
    + `<rect data-floor="1" x="${f(box.x)}" y="${f(H)}" width="${f(box.w)}" height="${f(box.y + box.h - H)}" fill="${floorColor(wall)}"/>`
    + `<rect x="${f(box.x)}" y="${f(H - 0.4)}" width="${f(box.w)}" height=".8" fill="#000" fill-opacity=".12"/>`
    + `<rect x="${f(-fw + 1.2)}" y="${f(-fw + 1.5)}" width="${f(W + 2 * fw)}" height="${f(H + fw - 1.5)}" fill="#000" fill-opacity=".28" filter="url(#${uid}-sh)"/>`;
}

/** Cotas de ancho y alto. */
export function dimensions(W, H, rightX) {
  const ink = '#5b5147';
  const y = H + 9;
  const x = rightX + 9;
  const tick = (x1, y1, x2, y2) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`;
  return `<g stroke="${ink}" stroke-width=".35" fill="none">${tick(0, y, W, y)}${tick(0, y - 2, 0, y + 2)}${tick(W, y - 2, W, y + 2)}${tick(x, 0, x, H)}${tick(x - 2, 0, x + 2, 0)}${tick(x - 2, H, x + 2, H)}</g>`
    + `<g fill="${ink}" font-family="DM Sans, Arial, sans-serif" font-size="4.4" font-weight="500" text-anchor="middle">`
    + `<text x="${f(W / 2)}" y="${f(y + 6.5)}">${W} cm</text>`
    + `<text transform="translate(${f(x + 6.2)} ${f(H / 2)}) rotate(90)">${H} cm</text></g>`;
}

/** Riel de puerta corrediza con colgadores. */
export function track(uid, W) {
  const y = -9;
  const wheel = cx => `<rect x="${f(cx - 1.4)}" y="${f(y)}" width="2.8" height="${f(-y + 6)}" rx=".6" fill="url(#${uid}-mt)"/><circle cx="${f(cx)}" cy="${f(y + 0.4)}" r="3.6" fill="url(#${uid}-mr)"/><circle cx="${f(cx)}" cy="${f(y + 0.4)}" r="1" fill="#000" fill-opacity=".5"/>`;
  return `<rect x="${f(-W * 0.15)}" y="${f(y - 4.6)}" width="${f(W * 1.9)}" height="2.6" rx="1.3" fill="url(#${uid}-mv)"/>${wheel(W * 0.18)}${wheel(W * 0.82)}`;
}
