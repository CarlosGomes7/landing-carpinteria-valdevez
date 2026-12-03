// Renderizador SVG de puertas. Trabaja en centímetros: el viewBox es la puerta real.
import { getModel, buildLayout, STILES, WOODS, WALLS } from './catalog.js';
import { capabilities } from './state.js';
import {
  f, shade, woodTone, grainDefs, grainLines, texturePatterns, finishOverlay, reliefDefs, glassDefs, glass, metalDefs, handle, hinge, peephole, sceneBack, dimensions, track,
} from './render-parts.js';

const TAN = Math.tan((35 * Math.PI) / 180);
let counter = 0;

/**
 * Devuelve el SVG de la puerta configurada.
 * @param {object} cfg configuración normalizada (ver state.js)
 * @param {object} opts
 *   thumb: miniatura sin escena ni vetas · uid: prefijo de ids · dims: cotas · scene: pared y piso alrededor
 *   grain: 'vector' dibuja la veta con líneas (PDF) · textureBase / textureHref: veta con foto real de la madera
 *   photo: solo la hoja (sin marco ni riel), para montarla en una escena fotográfica
 */
export function renderDoor(cfg, opts = {}) {
  const thumb = !!opts.thumb;
  const uid = opts.uid || `d${++counter}`;
  const model = getModel(cfg.model);
  const tone = woodTone(cfg);
  const W = cfg.width;
  const H = cfg.height;
  const st = model.flush ? 0 : STILES[cfg.stile].cm;
  const vector = !thumb && opts.grain === 'vector';
  const tex = !thumb && !vector ? opts.textureHref || (opts.textureBase ? `${opts.textureBase}${cfg.wood}.webp` : null) : null;
  const photo = !thumb && !!opts.photo;
  const ctx = {
    uid, thumb, tone, cfg, model, k: thumb ? 2.4 : 1, caps: capabilities(cfg), vector, tex, photo,
    V: [], H: [], over: [], braces: [], hw: [], clips: [], gaps: [], R: tex ? [] : null, glassRects: [],
  };
  const layout = buildLayout(cfg);
  const leafW = W / cfg.leaves;
  for (let i = 0; i < cfg.leaves; i++) drawLeaf(ctx, layout, i * leafW, leafW, H, st, cfg.leaves > 1 && i % 2 === 1);
  for (let i = 1; i < cfg.leaves; i++) line(ctx.over, i * leafW, 0, i * leafW, H, '#000', 0.6, 0.6 * ctx.k);
  if (model.split) drawSplit(ctx, W, H);

  const fw = !thumb && !photo && cfg.frame ? 7 : 0;
  if (fw) drawFrame(ctx, W, H, fw);
  const fittings = hardwareLayout(ctx, W, H, st, leafW);
  if (!opts.studio) drawHardware(ctx, fittings, W);

  const label = `Puerta ${model.name} en ${WOODS[cfg.wood].name}`;
  let defs = (thumb ? '' : metalDefs(uid, cfg.metal)) + glassDefs(uid) + bevelDef(uid) + ctx.clips.join('');
  let V = ctx.V.join('');
  let Hb = ctx.H.join('');
  let grainV = '';
  let grainH = '';
  let afterV = '';
  let afterH = '';
  const area = [-fw - 2, -fw - 2, W + 2 * fw + 4, H + fw + 4];
  if (vector || tex) defs += `<clipPath id="${uid}-cv">${V}</clipPath><clipPath id="${uid}-ch">${Hb}</clipPath>`;
  if (vector) {
    const seed = seedOf(cfg.wood) + W;
    afterV = `<g clip-path="url(#${uid}-cv)">${grainLines(tone, -fw, -fw, W + 2 * fw, H + fw, true, seed)}</g>`;
    afterH = `<g clip-path="url(#${uid}-ch)">${grainLines(tone, -fw, -fw, W + 2 * fw, H + fw, false, seed + 7)}</g>`;
  } else if (tex) {
    defs += texturePatterns(uid, tex);
    V = useTexture(V, uid, 'tv');
    Hb = useTexture(Hb, uid, 'th');
    afterV = finishOverlay(cfg, `${uid}-cv`, ...area);
    afterH = finishOverlay(cfg, `${uid}-ch`, ...area);
    defs += reliefDefs(uid);
  } else if (!thumb) {
    defs += grainDefs(uid, tone, seedOf(cfg.wood));
    grainV = ` filter="url(#${uid}-gv)"`;
    grainH = ` filter="url(#${uid}-gh)"`;
  }
  if (opts.studio) {
    const svg = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs>${defs}</defs>${body}</svg>`;
    const openings = ctx.glassRects;
    const holes = openings.map(c => {
      const outline = c.leaf.leaf === 'arch' ? archD(c.x, c.y, c.w, c.h, Math.min(c.w, c.h) * .3) : rectD(c);
      return `<path d="${outline}" fill="black"/>`;
    }).join('');
    const mask = `<mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${rect(0, 0, W, H, 'fill="white"')}${holes}</mask>`;
    const faces = V + afterV + Hb + afterH + ctx.braces.join('');
    return {
      color: svg(defs + mask, holes ? `<g mask="url(#cut)">${faces}</g>` : faces),
      height: svg(reliefDefs(uid) + ctx.clips.join(''), ctx.R.join('')),
      openings, fittings,
    };
  }
  let box = model.track && !thumb && !photo ? { x: -W * 0.15 - 2, y: -16, w: W * 1.9 + 4, h: H + 18 } : { x: -fw - 2, y: -fw - 2, w: W + 2 * fw + 4, h: H + fw + 4 };
  let back = '';
  let dims = '';
  if (photo) box = { x: 0, y: 0, w: W, h: H };
  else if (!thumb && opts.scene !== false) {
    const top = -fw - (model.track ? 26 : 18);
    box = { x: -fw - 22, y: top, w: W + 2 * fw + 50, h: H - top + 24 };
    if (model.track) {
      const x0 = Math.min(box.x, -W * 0.15 - 8);
      box = { ...box, x: x0, w: Math.max(box.x + box.w, W * 1.75 + 8) - x0 };
    }
    back = sceneBack(uid, WALLS[cfg.wall].color, box, W, H, fw);
    if (opts.dims !== false) dims = dimensions(W, H, W + fw);
  }
  const fit = photo ? ' preserveAspectRatio="none"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(box.x)} ${f(box.y)} ${f(box.w)} ${f(box.h)}"${fit} role="img" aria-label="${label}">`
    + `<defs>${defs}</defs>${back}<g${grainV}>${V}</g>${afterV}<g${grainH}>${Hb}</g>${afterH}`
    + `${ctx.R ? `<g filter="url(#${uid}-rf)" style="mix-blend-mode:multiply">${ctx.R.join('')}</g>` : ''}`
    + (tex ? rect(0, 0, W, H, `fill="url(#${uid}-sheen)"`) : '')
    + `${ctx.over.join('')}${ctx.braces.join('')}${ctx.hw.join('')}${dims}</svg>`;
}

/** Cambia los rellenos de color plano por la textura fotográfica, alternando tres desfases para variar la veta. */
function useTexture(markup, uid, kind) {
  let n = 0;
  return markup.replace(/fill="#[0-9a-f]{6}"/g, () => `fill="url(#${uid}-${kind}${n++ % 3})"`);
}

const seedOf = id => [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 97;
const bevelDef = uid => `<linearGradient id="${uid}-bv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".24"/></linearGradient>`
  + `<linearGradient id="${uid}-sheen" x2="1" y2=".28"><stop stop-color="#fff1d4" stop-opacity=".14"/><stop offset=".35" stop-color="#fff8df" stop-opacity=".04"/><stop offset=".73" stop-color="#fff1d4" stop-opacity="0"/><stop offset="1" stop-color="#281d15" stop-opacity=".10"/></linearGradient>`;

function rect(x, y, w, h, attrs) {
  return `<rect x="${f(x)}" y="${f(y)}" width="${f(Math.max(0, w))}" height="${f(Math.max(0, h))}" ${attrs}/>`;
}
function line(out, x1, y1, x2, y2, color, opacity, width) {
  out.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${f(width)}"/>`);
}
/** Mapa de relieve (gris = altura) que se ilumina para dar volumen real; solo con textura fotográfica. */
const R = (ctx, ...items) => { if (ctx.R) ctx.R.push(...items); };
const rline = (x1, y1, x2, y2, w, color = '#000') => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${color}" stroke-width="${f(w)}"/>`;
const RECESS = '#7a7a7a';
/** Ranura entre tablas: línea oscura y brillo desplazado. */
function groove(ctx, x1, y1, x2, y2, dx, dy) {
  R(ctx, rline(x1, y1, x2, y2, 0.8));
  line(ctx.over, x1, y1, x2, y2, '#000', 0.45, 0.35 * ctx.k);
  if (!ctx.thumb) line(ctx.over, x1 + dx, y1 + dy, x2 + dx, y2 + dy, '#fff', 0.2, 0.3);
}
function clip(ctx, c) {
  const id = `${ctx.uid}-c${ctx.clips.length}`;
  ctx.clips.push(`<clipPath id="${id}">${rect(c.x, c.y, c.w, c.h, '')}</clipPath>`);
  return id;
}
const wood = (ctx, color = ctx.tone.base) => `fill="${color}"`;
const rail = ctx => `fill="${ctx.tone.base}" stroke="#000" stroke-opacity=".16" stroke-width="${f(0.25 * ctx.k)}"`;

function drawLeaf(ctx, layout, x0, lw, H, st, mirror) {
  ctx.V.push(rect(x0, 0, lw, H, wood(ctx)));
  R(ctx, rect(x0, 0, lw, H, 'fill="#fff"'));
  let inner = { x: x0, y: 0, w: lw, h: H };
  if (st) {
    const br = Math.min(st * 1.7, H * 0.12);
    ctx.H.push(rect(x0 + st, 0, lw - 2 * st, st, rail(ctx)), rect(x0 + st, H - br, lw - 2 * st, br, rail(ctx)));
    inner = { x: x0 + st, y: st, w: lw - 2 * st, h: H - st - br };
    R(ctx, rline(x0 + st, 0, x0 + st, st, 0.25, '#666'), rline(x0 + lw - st, 0, x0 + lw - st, st, 0.25, '#666'),
      rline(x0 + st, H - br, x0 + st, H, 0.25, '#666'), rline(x0 + lw - st, H - br, x0 + lw - st, H, 0.25, '#666'));
  }
  const cells = [];
  const first = ctx.gaps.length === 0;
  layoutNode(ctx, layout, inner, st ? Math.max(4, st * 0.75) : 0, mirror, 0, cells, first);
  const glassy = glassCells(ctx, cells);
  glassy.forEach(cell => ctx.glassRects.push(cell));
  cells.forEach(cell => drawCell(ctx, cell, mirror, glassy.has(cell)));
  if (ctx.model.overlay) drawBraces(ctx, inner, Math.max(st, 9) * 0.95, mirror);
  ctx.over.push(rect(x0, 0, lw, H, `fill="none" stroke="#000" stroke-opacity=".38" stroke-width="${f(0.45 * ctx.k)}"`));
  R(ctx, rect(x0, 0, lw, H, 'fill="none" stroke="#000" stroke-width=".9"'));
}

function layoutNode(ctx, node, r, gap, mirror, depth, out, recordGaps) {
  if (node.leaf) { out.push({ ...r, leaf: node }); return; }
  const isRows = node.dir === 'rows';
  const items = !isRows && mirror ? [...node.items].reverse() : node.items;
  const total = items.reduce((sum, it) => sum + it.w, 0);
  const span = isRows ? r.h : r.w;
  const joint = Math.min(gap, span / (2 * items.length - 1));
  const free = span - joint * (items.length - 1);
  let pos = isRows ? r.y : r.x;
  items.forEach((it, idx) => {
    const size = (free * it.w) / total;
    const sub = isRows ? { x: r.x, y: pos, w: r.w, h: size } : { x: pos, y: r.y, w: size, h: r.h };
    layoutNode(ctx, it.node, sub, gap, mirror, depth + 1, out, recordGaps);
    pos += size;
    if (idx < items.length - 1) {
      if (isRows) {
        ctx.H.push(rect(r.x, pos, r.w, joint, rail(ctx)));
        R(ctx, rline(r.x, pos, r.x + r.w, pos, 0.25, '#666'), rline(r.x, pos + joint, r.x + r.w, pos + joint, 0.25, '#666'));
        if (depth === 0 && recordGaps) ctx.gaps.push(pos + joint / 2);
      }
      pos += joint;
    }
  });
}

function glassCells(ctx, cells) {
  const { glass: type, glassScope } = ctx.cfg;
  if (type === 'none' || !ctx.caps.glass) return new Set();
  const glazable = cells.filter(c => c.leaf.leaf === 'panel' || c.leaf.leaf === 'arch');
  if (glassScope === 'all') return new Set(glazable);
  const minY = Math.min(...glazable.map(c => c.y));
  return new Set(glazable.filter(c => c.y - minY < 0.5));
}

const rectD = c => `M${f(c.x)} ${f(c.y)}H${f(c.x + c.w)}V${f(c.y + c.h)}H${f(c.x)}Z`;
const archD = (x, y, w, h, ah) => `M${f(x)} ${f(y + h)}V${f(y + ah)}A${f(w / 2)} ${f(ah)} 0 0 1 ${f(x + w)} ${f(y + ah)}V${f(y + h)}Z`;
const inset = (c, i) => ({ x: c.x + i, y: c.y + i, w: c.w - 2 * i, h: c.h - 2 * i });

function drawCell(ctx, c, mirror, isGlass) {
  const kind = c.leaf.leaf;
  if (isGlass && kind === 'panel') R(ctx, rect(c.x, c.y, c.w, c.h, `fill="${RECESS}"`));
  if (kind === 'panel') return isGlass ? ctx.over.push(glass(ctx.uid, ctx.cfg.glass, rectD(c), ctx.k)) : panel(ctx, c);
  if (kind === 'arch') return arch(ctx, c, isGlass);
  if (kind === 'slab') return undefined;
  if (kind.startsWith('grooves')) return grooves(ctx, c, c.leaf.n || 6, kind === 'grooves-v');
  R(ctx, rect(c.x, c.y, c.w, c.h, `fill="${kind === 'louver' ? '#333' : '#b4b4b4'}"`));
  if (kind === 'bh' || kind === 'louver') ctx.H.push(rect(c.x, c.y, c.w, c.h, wood(ctx)));
  if (kind === 'bv' || kind === 'bh') boards(ctx, c, ctx.cfg.boards, kind === 'bv');
  else if (kind === 'diag') hatch(ctx, c, [mirror ? -1 : 1]);
  else if (kind === 'lattice') hatch(ctx, c, [1, -1]);
  else if (kind === 'diagx') {
    const half = c.h / 2;
    hatch(ctx, { ...c, h: half }, [mirror ? 1 : -1]);
    hatch(ctx, { ...c, y: c.y + half, h: half }, [mirror ? -1 : 1]);
    groove(ctx, c.x, c.y + half, c.x + c.w, c.y + half, 0, 0.35);
  } else if (kind === 'herring') herring(ctx, c);
  else if (kind === 'louver') louver(ctx, c);
  return recess(ctx, c);
}

/** Tablero rehundido: sombra arriba/izquierda, luz abajo/derecha. */
function recess(ctx, c) {
  if (ctx.thumb) return ctx.over.push(rect(c.x, c.y, c.w, c.h, `fill="none" stroke="#000" stroke-opacity=".5" stroke-width="${f(0.35 * ctx.k)}"`));
  ctx.over.push(rect(c.x + .65, c.y + .65, c.w - 1.3, c.h - 1.3, 'fill="none" stroke="#2f1c11" stroke-opacity=".19" stroke-width="1.3"'));
  ctx.over.push(`<path d="M${f(c.x)} ${f(c.y + c.h)}V${f(c.y)}H${f(c.x + c.w)}" fill="none" stroke="#000" stroke-opacity=".42" stroke-width=".8"/>`);
  return ctx.over.push(`<path d="M${f(c.x + c.w)} ${f(c.y)}V${f(c.y + c.h)}H${f(c.x)}" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width=".7"/>`);
}

function panel(ctx, c) {
  if (ctx.tex) ctx.V.push(rect(c.x, c.y, c.w, c.h, wood(ctx)));
  recess(ctx, c);
  const profile = ctx.cfg.profile;
  R(ctx, rect(c.x, c.y, c.w, c.h, `fill="${RECESS}"`));
  if (profile === 'moldura') {
    const a = inset(c, 0.8);
    const b = inset(c, 2.5);
    R(ctx, rect(a.x, a.y, a.w, a.h, 'fill="none" stroke="#fff" stroke-width="1.3"'), rect(b.x, b.y, b.w, b.h, 'fill="none" stroke="#2a2a2a" stroke-width=".5"'));
  } else if (profile === 'relieve') {
    const b = Math.min(4.2, c.w * 0.2, c.h * 0.2);
    const { x, y, w, h } = c;
    const poly = (pts, id) => `<polygon points="${pts.map(f).join(' ')}" fill="url(#${ctx.uid}-${id})"/>`;
    R(ctx, poly([x, y, x + w, y, x + w - b, y + b, x + b, y + b], 'rT'), poly([x, y + h, x + b, y + h - b, x + w - b, y + h - b, x + w, y + h], 'rB'),
      poly([x, y, x + b, y + b, x + b, y + h - b, x, y + h], 'rL'), poly([x + w, y, x + w, y + h, x + w - b, y + h - b, x + w - b, y + b], 'rR'),
      rect(x + b, y + b, w - 2 * b, h - 2 * b, 'fill="#dcdcdc"'));
  }
  const outline = (r, op, w) => rect(r.x, r.y, r.w, r.h, `fill="none" stroke="#000" stroke-opacity="${op}" stroke-width="${f(w * ctx.k)}"`);
  if (profile === 'moldura') {
    const a = inset(c, 0.7);
    const b = inset(c, 2.6);
    ctx.over.push(`<path d="${rectD(a)} ${rectD(b)}" fill-rule="evenodd" fill="url(#${ctx.uid}-bv)"/>`, outline(a, 0.3, 0.3), outline(b, 0.35, 0.3));
    if (!ctx.thumb) ctx.over.push(rect(b.x + 0.35, b.y + 0.35, b.w - 0.7, b.h - 0.7, 'fill="none" stroke="#fff" stroke-opacity=".25" stroke-width=".3"'));
  } else if (profile === 'relieve') {
    const b = Math.min(4.2, c.w * 0.2, c.h * 0.2);
    const { x, y, w, h } = c;
    const poly = (pts, fill, op) => `<polygon points="${pts.map(f).join(' ')}" fill="${fill}" fill-opacity="${op}"/>`;
    ctx.over.push(
      poly([x, y, x + w, y, x + w - b, y + b, x + b, y + b], '#fff', 0.22),
      poly([x, y, x + b, y + b, x + b, y + h - b, x, y + h], '#fff', 0.1),
      poly([x, y + h, x + b, y + h - b, x + w - b, y + h - b, x + w, y + h], '#000', 0.22),
      poly([x + w, y, x + w, y + h, x + w - b, y + h - b, x + w - b, y + b], '#000', 0.13),
      outline(inset(c, b), 0.28, 0.3),
    );
  }
}

function arch(ctx, c, isGlass) {
  const ah = Math.min(c.w * 0.3, c.h * 0.3);
  const d = archD(c.x, c.y, c.w, c.h, ah);
  if (ctx.tex && !isGlass) ctx.V.push(`<path d="${d}" ${wood(ctx)}/>`);
  R(ctx, `<path d="${d}" fill="${RECESS}"/>`);
  if (ctx.cfg.profile !== 'plano' && !isGlass) {
    const j = 1.4;
    R(ctx, `<path d="${archD(c.x + j, c.y + j, c.w - 2 * j, c.h - 2 * j, Math.max(1, ah - j * 0.5))}" fill="none" stroke="#fff" stroke-width="1.2"/>`);
  }
  if (isGlass) return ctx.over.push(glass(ctx.uid, ctx.cfg.glass, d, ctx.k));
  ctx.over.push(`<path d="${d}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="${f(0.7 * ctx.k)}"/>`);
  if (ctx.cfg.profile === 'plano') return undefined;
  const i = ctx.cfg.profile === 'relieve' ? Math.min(4, c.w * 0.18) : 2.6;
  const inner = archD(c.x + i, c.y + i, c.w - 2 * i, c.h - 2 * i, Math.max(1, ah - i * 0.5));
  return ctx.over.push(`<path d="${d} ${inner}" fill-rule="evenodd" fill="url(#${ctx.uid}-bv)"/>`,
    `<path d="${inner}" fill="none" stroke="#000" stroke-opacity=".32" stroke-width="${f(0.3 * ctx.k)}"/>`);
}

function boards(ctx, c, n, vertical) {
  if (ctx.tex) {
    const w = vertical ? c.w / n : c.w;
    const h = vertical ? c.h : c.h / n;
    for (let i = 0; i < n; i++) {
      (vertical ? ctx.V : ctx.H).push(rect(c.x + (vertical ? i * w : 0), c.y + (vertical ? 0 : i * h), w, h, wood(ctx)));
    }
  }
  for (let i = 1; i < n; i++) {
    if (vertical) { const x = c.x + (c.w * i) / n; groove(ctx, x, c.y, x, c.y + c.h, 0.35, 0); }
    else { const y = c.y + (c.h * i) / n; groove(ctx, c.x, y, c.x + c.w, y, 0, 0.35); }
  }
}

function grooves(ctx, c, n, vertical) {
  for (let i = 1; i <= n; i++) {
    if (vertical) {
      const x = c.x + (c.w * i) / (n + 1);
      R(ctx, rline(x, c.y, x, c.y + c.h, 1));
      line(ctx.over, x, c.y, x, c.y + c.h, '#000', 0.55, 0.6 * ctx.k);
      if (!ctx.thumb) line(ctx.over, x + 0.45, c.y, x + 0.45, c.y + c.h, '#fff', 0.22, 0.3);
    } else {
      const y = c.y + (c.h * i) / (n + 1);
      R(ctx, rline(c.x, y, c.x + c.w, y, 1));
      line(ctx.over, c.x, y, c.x + c.w, y, '#000', 0.55, 0.6 * ctx.k);
      if (!ctx.thumb) line(ctx.over, c.x, y + 0.45, c.x + c.w, y + 0.45, '#fff', 0.22, 0.3);
    }
  }
}

/** Tablas diagonales a 35°. dir 1 = ascendente hacia la derecha. */
function diagonalBoards(ctx, c, start, step, dy) {
  if (!ctx.tex) return;
  const bands = [];
  let board = 0;
  for (let y = start - step; y < c.y + c.h + Math.abs(dy) + step; y += step) {
    const points = [c.x, y, c.x + c.w, y + dy, c.x + c.w, y + dy + step, c.x, y + step];
    bands.push(`<polygon points="${points.map(f).join(' ')}" fill="url(#${ctx.uid}-${dy < 0 ? 'up' : 'down'}${board++ % 3})"/>`);
  }
  ctx.V.push(`<g clip-path="url(#${clip(ctx, c)})">${bands.join('')}</g>`);
}

function hatch(ctx, c, dirs) {
  const step = 6 / Math.cos((35 * Math.PI) / 180);
  const rise = TAN * c.w;
  const lines = [];
  for (const dir of dirs) {
    const start = dir > 0 ? c.y : c.y - rise;
    if (dirs.length === 1) diagonalBoards(ctx, c, start + step / 2, step, -dir * rise);
    for (let y = start + step / 2; y < start + c.h + rise; y += step) {
      lines.push(`M${f(c.x)} ${f(y)}L${f(c.x + c.w)} ${f(y - dir * rise)}`);
    }
  }
  pathLines(ctx, c, lines.join(''));
}

function herring(ctx, c) {
  const step = 6 / Math.cos((35 * Math.PI) / 180);
  const rise = TAN * (c.w / 2);
  const cx = c.x + c.w / 2;
  diagonalBoards(ctx, { ...c, w: c.w / 2 }, c.y, step, -rise);
  diagonalBoards(ctx, { ...c, x: cx, w: c.w / 2 }, c.y - rise, step, rise);
  const lines = [];
  for (let y = c.y - rise; y < c.y + c.h + step; y += step) {
    lines.push(`M${f(c.x)} ${f(y + rise)}L${f(cx)} ${f(y)}L${f(c.x + c.w)} ${f(y + rise)}`);
  }
  pathLines(ctx, c, lines.join(''));
  groove(ctx, cx, c.y, cx, c.y + c.h, 0.35, 0);
}

function pathLines(ctx, c, d) {
  const id = clip(ctx, c);
  R(ctx, `<g clip-path="url(#${id})"><path d="${d}" fill="none" stroke="#000" stroke-width=".7"/></g>`);
  const hi = ctx.thumb ? '' : `<path d="${d}" transform="translate(0 .4)" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width=".3"/>`;
  ctx.over.push(`<g clip-path="url(#${id})">${hi}<path d="${d}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="${f(0.35 * ctx.k)}"/></g>`);
}

function louver(ctx, c) {
  const pitch = 4.2;
  const n = Math.max(2, Math.round(c.h / pitch));
  const p = c.h / n;
  for (let i = 0; i < n; i++) {
    const y = c.y + i * p;
    R(ctx, rect(c.x, y, c.w, p * 0.82, `fill="url(#${ctx.uid}-rS)"`));
    if (ctx.thumb) { line(ctx.over, c.x, y + p, c.x + c.w, y + p, '#000', 0.45, 0.35 * ctx.k); continue; }
    ctx.over.push(rect(c.x, y + p * 0.66, c.w, p * 0.34, 'fill="#000" fill-opacity=".34"'));
    line(ctx.over, c.x, y + 0.3, c.x + c.w, y + 0.3, '#fff', 0.28, 0.4);
  }
}

/** Refuerzos de granero en Z o en X, con veta a lo largo de la pieza. */
function drawBraces(ctx, r, bw, mirror) {
  const id = clip(ctx, r);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const len = Math.hypot(r.w, r.h) + bw;
  const ang = (Math.atan2(r.h, r.w) * 180) / Math.PI;
  const rots = ctx.model.overlay === 'x' ? [-ang, ang] : [mirror ? ang : -ang];
  const grain = ctx.thumb || ctx.vector || ctx.tex ? '' : ` filter="url(#${ctx.uid}-gh)"`;
  const bars = rots.map((rot, i) => {
    const x = cx - len / 2;
    const y = cy - bw / 2;
    const shadow = ctx.thumb ? '' : rect(x, y + 0.9, len, bw, 'fill="#000" fill-opacity=".28"');
    let body = rect(x, y, len, bw, wood(ctx, shade(ctx.tone.base, 0.04)));
    if (ctx.tex) {
      const bid = `${ctx.uid}-bc${ctx.clips.length}-${i}`;
      ctx.clips.push(`<clipPath id="${bid}">${rect(x, y, len, bw, '')}</clipPath>`);
      body = rect(x, y, len, bw, `fill="url(#${ctx.uid}-th${(i + 1) % 3})"`) + finishOverlay(ctx.cfg, bid, x, y, len, bw);
    }
    return `<g transform="rotate(${f(rot)} ${f(cx)} ${f(cy)})">${shadow}<g${grain}>${body}</g>`
      + `${rect(x, y, len, bw, `fill="none" stroke="#000" stroke-opacity=".38" stroke-width="${f(0.35 * ctx.k)}"`)}</g>`;
  });
  ctx.braces.push(`<g clip-path="url(#${id})">${bars.join('')}</g>`);
}

function drawSplit(ctx, W, H) {
  const y = ctx.gaps.reduce((best, g) => (Math.abs(g - H / 2) < Math.abs(best - H / 2) ? g : best), H / 2);
  line(ctx.over, 0, y, W, y, '#000', 0.6, 0.6 * ctx.k);
  if (!ctx.thumb) line(ctx.over, 0, y + 0.5, W, y + 0.5, '#fff', 0.25, 0.3);
}

function drawFrame(ctx, W, H, fw) {
  const color = shade(ctx.tone.base, -0.08);
  ctx.V.push(rect(-fw, -fw, fw, H + fw, wood(ctx, color)), rect(W, -fw, fw, H + fw, wood(ctx, color)));
  ctx.H.push(`<polygon points="${[-fw, -fw, W + fw, -fw, W, 0, 0, 0].map(f).join(' ')}" fill="${color}"/>`);
  const m = 2.2;
  ctx.over.push(
    `<path d="M${f(-fw + m)} ${f(H)}V${f(-fw + m)}H${f(W + fw - m)}V${f(H)}" fill="none" stroke="#000" stroke-opacity=".2" stroke-width=".35"/>`,
    `<path d="M${f(-fw + m + 0.4)} ${f(H)}V${f(-fw + m + 0.4)}H${f(W + fw - m - 0.4)}V${f(H)}" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width=".3"/>`,
    `<path d="M${f(-fw)} ${f(-fw)}L0 0M${f(W + fw)} ${f(-fw)}L${f(W)} 0" stroke="#000" stroke-opacity=".28" stroke-width=".3"/>`,
    rect(0, 0, W, H, 'fill="none" stroke="#000" stroke-opacity=".55" stroke-width=".6"'),
  );
}

/**
 * Mirilla a la altura de los ojos (~152 cm del piso), centrada en la hoja y siempre en madera maciza:
 * si ahí hay vidrio, busca el montante o travesaño más cercano; si toda la hoja es vidriada, no la pone.
 */
function peepholeSpot(ctx, leafWidth, H) {
  const margin = 2;
  const inGlass = (x, y) => ctx.glassRects.some(r => x > r.x - margin && x < r.x + r.w + margin && y > r.y - margin && y < r.y + r.h + margin);
  const cx = leafWidth / 2;
  for (let y = H - Math.min(152, H * 0.72); y <= H * 0.6; y += 6) {
    for (let d = 0; d <= leafWidth / 2 - 3; d += 2) {
      for (const x of d ? [cx - d, cx + d] : [cx]) if (!inGlass(x, y)) return [x, y];
    }
  }
  return null;
}

function hardwareLayout(ctx, W, H, st, leafW) {
  const { cfg, model } = ctx;
  const y = H - Math.min(100, H * 0.5);
  const off = st ? Math.max(st / 2, 5.5) : 7;
  const len = model.pivot ? Math.min(120, H * 0.5) : Math.min(60, H * 0.3);
  let spots;
  let hingeXs = [];
  if (cfg.leaves === 1) {
    const right = cfg.side === 'd';
    spots = [[right ? W - off : off, right ? -1 : 1]];
    hingeXs = [right ? 0.6 : W - 0.6];
  } else {
    spots = [[W / 2 - off, -1], [W / 2 + off, 1]];
    hingeXs = [0.6, W - 0.6];
  }
  const hinges = model.track || model.pivot ? [] : hingeXs.flatMap(x => [18, H / 2 - 4.5, H - 27].map(hy => [x, hy]));
  const eye = cfg.peephole && !ctx.thumb ? peepholeSpot(ctx, cfg.leaves === 1 ? W : leafW, H) : null;
  return { spots, y, len, hinges, eye };
}

function drawHardware(ctx, { spots, y, len, hinges, eye }, W) {
  const { cfg, model, uid, thumb } = ctx;
  spots.forEach(([x, dir]) => ctx.hw.push(handle(uid, cfg.handle, x, y, dir, len, thumb)));
  if (thumb) return;
  hinges.forEach(([x, hy]) => ctx.hw.push(hinge(uid, x, hy)));
  if (eye) ctx.hw.push(peephole(uid, eye[0], eye[1]));
  if (model.track && !ctx.photo) ctx.hw.push(track(uid, W));
}
