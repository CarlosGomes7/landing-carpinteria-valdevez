// Estado del configurador: valores por defecto, validación y URL compartible.
import {
  getModel, hasModel, buildLayout, leavesOf, LIBRE, WOODS, FINISHES, PROFILES, GLASS, GLASS_SCOPE,
  STILES, HANDLES, METALS, SIDES, FILLS, LOCATIONS, WALLS,
} from './catalog.js';

const enumOf = obj => value => (Object.hasOwn(obj, value) ? value : undefined);
const intIn = (min, max) => value => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
};
const bool = value => (value === '1' || value === true ? true : value === '0' || value === false ? false : undefined);

/** Clave de configuración → [parámetro corto en la URL, validador]. */
export const FIELDS = {
  leaves: ['l', value => ([1, 2, 4].includes(Number(value)) ? Number(value) : undefined)],
  profile: ['p', enumOf(PROFILES)],
  boards: ['n', intIn(2, 14)],
  glass: ['g', enumOf(GLASS)],
  glassScope: ['gs', enumOf(GLASS_SCOPE)],
  stile: ['b', enumOf(STILES)],
  wood: ['w', enumOf(WOODS)],
  finish: ['a', enumOf(FINISHES)],
  handle: ['hd', enumOf(HANDLES)],
  metal: ['hc', enumOf(METALS)],
  side: ['s', enumOf(SIDES)],
  peephole: ['mi', bool],
  width: ['an', intIn(45, 320)],
  height: ['al', intIn(150, 300)],
  frame: ['mc', bool],
  wall: ['pa', enumOf(WALLS)],
  qty: ['c', intIn(1, 99)],
  loc: ['u', enumOf(LOCATIONS)],
  rows: ['fi', intIn(1, 6)],
  cols: ['co', intIn(1, 3)],
  fill: ['re', enumOf(FILLS)],
};

const LOC_BY_CAT = { interior: 'habitacion', entrada: 'entrada', oficina: 'oficina', bano: 'bano' };

export function defaultWidth(model, leaves) {
  if (leaves === model.leaves) return model.size[0];
  return leaves === 1 ? (model.cat === 'entrada' ? 100 : 90) : leaves === 2 ? (model.cat === 'entrada' ? 180 : 160) : 170;
}

export function widthRange(leaves) {
  return leaves === 1 ? [50, 160] : leaves === 2 ? [100, 320] : [140, 320];
}

export function defaultConfig(modelId) {
  const model = getModel(modelId);
  return {
    model: model.id, leaves: model.leaves, profile: model.profile, boards: firstBoards(model) ?? 5,
    glass: model.glass, glassScope: model.glassScope, stile: model.stile, wood: model.wood,
    finish: 'natural', handle: model.handle, metal: 'negro', side: 'd', peephole: false,
    width: model.size[0], height: model.size[1], frame: !model.track, wall: 'crema', qty: 1,
    loc: LOC_BY_CAT[model.cat] || 'habitacion', rows: 2, cols: 1, fill: 'panel',
  };
}

function firstBoards(model) {
  return leavesOf(model.layout).find(leaf => leaf.n)?.n;
}

/** Qué controles de diseño aplican al modelo actual. */
export function capabilities(cfg) {
  const model = getModel(cfg.model);
  const leaves = leavesOf(buildLayout(cfg));
  const glazable = leaves.some(leaf => leaf.leaf === 'panel' || leaf.leaf === 'arch');
  const allGlass = cfg.glass !== 'none' && cfg.glassScope === 'all';
  return {
    libre: model.id === LIBRE.id,
    leaves: !model.fixedLeaves && !model.track && !model.pivot,
    profile: glazable && !allGlass,
    boards: leaves.some(leaf => leaf.leaf === 'bv' || leaf.leaf === 'bh'),
    glass: glazable,
    stile: !model.flush,
  };
}

/** Corrige valores fuera de rango o incompatibles con el modelo. */
export function normalize(cfg) {
  const model = getModel(cfg.model);
  const out = { ...cfg };
  if (model.fixedLeaves || model.track || model.pivot) out.leaves = model.leaves;
  if (out.leaves === 4 && !model.fixedLeaves) out.leaves = 2;
  const [min, max] = widthRange(out.leaves);
  out.width = Math.min(max, Math.max(min, out.width));
  return out;
}

export function parseConfig(search) {
  const params = new URLSearchParams(search);
  const id = params.get('m');
  const cfg = defaultConfig(hasModel(id) ? id : 'V01');
  const touched = new Set();
  for (const [key, [param, valid]] of Object.entries(FIELDS)) {
    if (!params.has(param)) continue;
    const value = valid(params.get(param));
    if (value !== undefined) { cfg[key] = value; touched.add(key); }
  }
  const normalized = normalize(cfg);
  if (touched.has('leaves') && !touched.has('width')) normalized.width = defaultWidth(getModel(cfg.model), normalized.leaves);
  return { cfg: normalized, touched };
}

export function serializeConfig(cfg) {
  const base = defaultConfig(cfg.model);
  base.width = defaultWidth(getModel(cfg.model), cfg.leaves);
  const params = new URLSearchParams({ m: cfg.model });
  for (const [key, [param]] of Object.entries(FIELDS)) {
    if (cfg[key] === base[key]) continue;
    params.set(param, typeof cfg[key] === 'boolean' ? (cfg[key] ? '1' : '0') : String(cfg[key]));
  }
  return params.toString();
}

/** Ficha legible del diseño, usada en el resumen y en el mensaje de WhatsApp. */
export function describeConfig(cfg) {
  const model = getModel(cfg.model);
  const caps = capabilities(cfg);
  const design = [];
  if (caps.libre) design.push(`${cfg.rows} × ${cfg.cols} · ${FILLS[cfg.fill]}`);
  if (caps.profile) design.push(`perfil ${PROFILES[cfg.profile].toLowerCase()}`);
  if (caps.boards) design.push(`${cfg.boards} tablas`);
  if (caps.glass && cfg.glass !== 'none') design.push(`vidrio ${GLASS[cfg.glass].toLowerCase()} (${cfg.glassScope === 'all' ? 'todos' : 'superior'})`);
  if (caps.stile) design.push(`bastidor ${STILES[cfg.stile].name.toLowerCase()}`);
  const leavesLabel = cfg.leaves === 1 ? 'Sencilla' : cfg.leaves === 2 ? 'Doble' : `${cfg.leaves} hojas`;
  const hardware = [HANDLES[cfg.handle], METALS[cfg.metal].name.toLowerCase()];
  if (cfg.leaves === 1 && !model.track) hardware.push(cfg.side === 'd' ? 'a la derecha' : 'a la izquierda');
  if (cfg.peephole) hardware.push('con mirilla');
  return [
    ['Modelo', `${model.id} · ${model.name}`],
    ['Hojas', leavesLabel],
    ['Diseño', design.join(', ') || 'Según modelo'],
    ['Madera', WOODS[cfg.wood].name],
    ['Acabado', FINISHES[cfg.finish].name],
    ['Herraje', hardware.join(', ')],
    ['Medidas', `${cfg.width} × ${cfg.height} cm${cfg.frame ? ', con marco' : ', sin marco'}`],
    ['Cantidad', String(cfg.qty)],
    ['Ubicación', LOCATIONS[cfg.loc]],
  ];
}

export function designCode(cfg) {
  return `${cfg.model}-${cfg.wood.slice(0, 3).toUpperCase()}-${cfg.width}x${cfg.height}`;
}

export function whatsappText(cfg, url) {
  const lines = describeConfig(cfg).map(([label, value]) => `• ${label}: ${value}`);
  return ['Hola Porfirio, diseñé esta puerta en la web y quisiera cotizarla:', ...lines, '', `Ver diseño: ${url}`].join('\n');
}
