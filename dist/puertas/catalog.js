// Catálogo paramétrico de puertas Valdevez.
// Cada modelo describe su composición (tableros, tablas, vidrios) como un árbol
// de filas y columnas; el renderizador la dibuja con la madera y herrajes elegidos.

/** Hojas del árbol de diseño. */
const P = () => ({ leaf: 'panel' });
const ARCH = () => ({ leaf: 'arch' });
const BV = n => ({ leaf: 'bv', n });
const BH = n => ({ leaf: 'bh', n });
const L = (leaf, extra = {}) => ({ leaf, ...extra });
const norm = it => (Array.isArray(it) ? { w: it[0], node: it[1] } : { w: 1, node: it });
const rows = (...items) => ({ dir: 'rows', items: items.map(norm) });
const cols = (...items) => ({ dir: 'cols', items: items.map(norm) });
export const grid = (r, c, make = P) =>
  rows(...Array.from({ length: r }, () => (c === 1 ? make() : cols(...Array.from({ length: c }, make)))));

export const CATEGORIES = [
  { id: 'todos', label: 'Todos' },
  { id: 'interior', label: 'Interiores' },
  { id: 'entrada', label: 'Entradas' },
  { id: 'oficina', label: 'Oficinas' },
  { id: 'bano', label: 'Baños' },
  { id: 'especial', label: 'Colección Valdevez' },
  { id: 'libre', label: 'Diseño libre' },
];

export const STYLES = {
  minimalista: 'Minimalista',
  contemporanea: 'Contemporánea',
  tradicional: 'Tradicional',
  geometrica: 'Geométrica',
  rustica: 'Rústica',
};

export const WOODS = {
  cedro: { name: 'Cedro amargo', color: '#b5774c', grain: 0.9, note: 'Rojiza, aromática y estable. Ideal para interiores.' },
  pino: { name: 'Pino caribe', color: '#dfbd8a', grain: 1.15, note: 'Clara y de veta marcada. Económica y versátil.' },
  caoba: { name: 'Caoba', color: '#8b4a30', grain: 0.8, note: 'Rojiza profunda. Mueblería fina y puertas de prestigio.' },
  algarrobo: { name: 'Algarrobo', color: '#7a4f34', grain: 0.85, note: 'Densa y resistente. Muy indicada para entradas.' },
  pui: { name: 'Pui (bui)', color: '#8c7049', grain: 0.9, note: 'Dura, de tono oliva-castaño. Buena en exteriores.' },
  pardillo: { name: 'Pardillo', color: '#a8835a', grain: 0.95, note: 'Castaña fina. Marcos, estructuras y carpintería.' },
  saman: { name: 'Samán', color: '#6e4a31', grain: 1.05, note: 'Oscura y veteada. Carácter rústico y cálido.' },
};

export const FINISHES = {
  natural: { name: 'Natural', type: 'tint', color: null, amount: 0 },
  miel: { name: 'Tinte miel', type: 'tint', color: '#c88a30', amount: 0.28 },
  nogal: { name: 'Tinte nogal', type: 'tint', color: '#4f3220', amount: 0.48 },
  wengue: { name: 'Tinte wengué', type: 'tint', color: '#24170f', amount: 0.68 },
  blanco: { name: 'Laca blanca', type: 'paint', color: '#eee8dc' },
  oliva: { name: 'Laca oliva', type: 'paint', color: '#5d6440' },
  negro: { name: 'Laca negra', type: 'paint', color: '#2b2825' },
};

export const PROFILES = { plano: 'Plano', moldura: 'Con moldura', relieve: 'En relieve' };
export const GLASS = { none: 'Sin vidrio', esmerilado: 'Esmerilado', transparente: 'Transparente', acanalado: 'Acanalado' };
export const GLASS_SCOPE = { top: 'Solo tableros superiores', all: 'Todos los tableros' };
export const STILES = { fino: { name: 'Fino', cm: 8 }, estandar: { name: 'Estándar', cm: 11 }, robusto: { name: 'Robusto', cm: 15 } };
export const HANDLES = { manilla: 'Manilla', pomo: 'Pomo', tirador: 'Tirador vertical' };
export const METALS = {
  negro: { name: 'Negro mate', stops: ['#1c1a18', '#4a4541', '#26231f'] },
  laton: { name: 'Latón', stops: ['#87652c', '#e8cc85', '#a37d3a'] },
  acero: { name: 'Acero satinado', stops: ['#82878b', '#eef0f1', '#9ca1a5'] },
  bronce: { name: 'Bronce antiguo', stops: ['#3f2b1d', '#94704d', '#56402c'] },
};
export const SIDES = { d: 'Manilla a la derecha', i: 'Manilla a la izquierda' };
export const FILLS = {
  panel: 'Tableros', bv: 'Tablas verticales', bh: 'Tablas horizontales', diag: 'Diagonal',
  herring: 'Espiga', lattice: 'Rombos', louver: 'Lamas',
};
export const LOCATIONS = {
  habitacion: 'Habitación', bano: 'Baño', entrada: 'Entrada principal', oficina: 'Oficina',
  closet: 'Clóset', exterior: 'Exterior / patio', otro: 'Otro',
};
export const WALLS = {
  crema: { name: 'Crema', color: '#efe6d6' }, blanco: { name: 'Blanco', color: '#f6f4ef' },
  gris: { name: 'Gris piedra', color: '#cdc8bf' }, salvia: { name: 'Salvia', color: '#adb59c' },
  terracota: { name: 'Terracota', color: '#c99273' },
};

const C = { interior: [90, 210], entrada: [100, 220], doble: [160, 210], dobleEntrada: [180, 230] };

/**
 * m(id, nombre, descripción, categoría, estilo, madera sugerida, composición, opciones)
 * Opciones: leaves, profile, glass, glassScope, stile, handle, size, flush, split, track, pivot, overlay, fixedLeaves.
 */
function m(id, name, desc, cat, style, wood, layout, o = {}) {
  const leaves = o.leaves || 1;
  const size = o.size || (leaves > 1 ? (cat === 'entrada' ? C.dobleEntrada : C.doble) : cat === 'entrada' ? C.entrada : C.interior);
  return {
    id, name, desc, cat, style, wood, layout, leaves, size,
    profile: o.profile || 'plano', glass: o.glass || 'none', glassScope: o.glassScope || 'top',
    stile: o.stile || (cat === 'entrada' ? 'robusto' : 'estandar'), handle: o.handle || 'manilla',
    flush: !!o.flush, split: !!o.split, track: !!o.track, pivot: !!o.pivot, overlay: o.overlay || null,
    fixedLeaves: !!o.fixedLeaves, isNew: !!o.isNew,
  };
}

const geo = cols([0.42, P()], [1, grid(3, 1)]);

export const MODELS = [
  // Habitaciones e interiores
  m('V01', 'Esencial', 'Un tablero enmarcado de gran formato.', 'interior', 'minimalista', 'cedro', grid(1, 1)),
  m('V02', 'Dúo equilibrado', 'Dos tableros planos de igual altura.', 'interior', 'minimalista', 'cedro', grid(2, 1)),
  m('V03', 'Trío sereno', 'Tres tableros apaisados con travesaños.', 'interior', 'contemporanea', 'cedro', grid(3, 1)),
  m('V04', 'Cuatro líneas', 'Cuatro tableros iguales, perfil recto.', 'interior', 'contemporanea', 'cedro', grid(4, 1)),
  m('V05', 'Cinco horizontes', 'Cinco tableros planos horizontales.', 'interior', 'contemporanea', 'cedro', grid(5, 1)),
  m('V06', 'Seis horizontes', 'Seis secciones finas y regulares.', 'interior', 'contemporanea', 'pino', grid(6, 1)),
  m('V07', 'Tablillas verticales', 'Tablas verticales dentro del bastidor.', 'interior', 'rustica', 'cedro', BV(5)),
  m('V08', 'Horizonte ancho', 'Tablas horizontales de ancho generoso.', 'interior', 'contemporanea', 'cedro', BH(6)),
  m('V09', 'Horizonte fino', 'Tablas horizontales de menor altura.', 'interior', 'contemporanea', 'cedro', BH(10)),
  m('V10', 'Vertical doble', 'Dos tableros verticales alargados.', 'interior', 'minimalista', 'cedro', BV(2)),
  m('V11', 'Vertical triple', 'Tres calles verticales con división.', 'interior', 'minimalista', 'caoba', BV(3)),
  m('V12', 'Asimétrica alta', 'Tablero superior largo y zócalo corto.', 'interior', 'minimalista', 'cedro', rows([3, P()], [1.15, P()])),
  m('V13', 'Asimétrica baja', 'Tablero superior corto y cuerpo inferior largo.', 'interior', 'minimalista', 'pino', rows([1, P()], [2.2, P()])),
  m('V14', 'Cuadrícula cuatro', 'Cuatro tableros en composición simétrica.', 'interior', 'tradicional', 'caoba', grid(2, 2)),
  m('V15', 'Cuadrícula seis', 'Seis tableros en dos columnas.', 'interior', 'tradicional', 'cedro', grid(3, 2)),
  m('V16', 'Cuadrícula ocho', 'Ocho tableros pequeños y regulares.', 'interior', 'tradicional', 'pino', grid(4, 2)),
  m('V17', 'Misión', 'Un tablero superior y dos inferiores.', 'interior', 'tradicional', 'cedro', rows([1, P()], [1.4, cols(P(), P())])),
  m('V18', 'Misión invertida', 'Dos tableros arriba y uno inferior.', 'interior', 'tradicional', 'caoba', rows([1, cols(P(), P())], [1.3, P()])),
  m('V19', 'Arco discreto', 'Panel superior arqueado y base rectangular.', 'interior', 'tradicional', 'cedro', rows([1.45, ARCH()], [1, P()]), { profile: 'moldura' }),
  m('V20', 'Clásica dos', 'Dos tableros con relieve y moldura.', 'interior', 'tradicional', 'caoba', grid(2, 1), { profile: 'relieve' }),
  m('V21', 'Clásica cuatro', 'Cuatro tableros con relieve tradicional.', 'interior', 'tradicional', 'caoba', grid(2, 2), { profile: 'relieve' }),
  m('V22', 'Granero cruzado', 'Bastidor con refuerzo diagonal cruzado.', 'interior', 'rustica', 'pino', BV(6), { overlay: 'x' }),
  m('V23', 'Granero diagonal', 'Tablas verticales con travesaño diagonal.', 'interior', 'rustica', 'pino', BV(5), { overlay: 'z' }),
  m('V24', 'Espiga interior', 'Tablas diagonales enfrentadas al centro.', 'interior', 'geometrica', 'cedro', L('herring')),
  // Entradas principales
  m('V25', 'Umbral vertical', 'Bastidor robusto y tablones verticales.', 'entrada', 'rustica', 'algarrobo', BV(4)),
  m('V26', 'Umbral horizontal', 'Bastidor con tablones horizontales.', 'entrada', 'contemporanea', 'algarrobo', BH(8)),
  m('V27', 'Portal de dos paneles', 'Dos tableros macizos enmarcados.', 'entrada', 'minimalista', 'pui', rows([1, P()], [1.2, P()])),
  m('V28', 'Portal de tres paneles', 'Tres tableros de proporción regular.', 'entrada', 'contemporanea', 'algarrobo', grid(3, 1)),
  m('V29', 'Portal de cuatro paneles', 'Cuatro secciones con perfil recto.', 'entrada', 'contemporanea', 'pui', grid(4, 1)),
  m('V30', 'Entrada de espiga', 'Tablas diagonales en espiga y marco.', 'entrada', 'geometrica', 'algarrobo', L('herring')),
  m('V31', 'Diagonal ascendente', 'Tablas diagonales de una dirección.', 'entrada', 'geometrica', 'pui', L('diag')),
  m('V32', 'Diagonal alterna', 'Trama diagonal en dos cuerpos.', 'entrada', 'geometrica', 'algarrobo', L('diagx')),
  m('V33', 'Portal geométrico', 'Montante desplazado y paneles desiguales.', 'entrada', 'geometrica', 'caoba', geo),
  m('V34', 'Portal alto', 'Panel alto dominante y base corta.', 'entrada', 'minimalista', 'pui', rows([3, P()], [1.1, P()])),
  m('V35', 'Entrada clásica', 'Dos tableros realzados.', 'entrada', 'tradicional', 'caoba', grid(2, 1), { profile: 'relieve' }),
  m('V36', 'Seis cuarterones', 'Seis tableros en relieve.', 'entrada', 'tradicional', 'caoba', grid(3, 2), { profile: 'relieve' }),
  m('V37', 'Entrada arqueada', 'Remate superior curvo y panel inferior.', 'entrada', 'tradicional', 'caoba', rows([1.45, ARCH()], [1, P()]), { profile: 'moldura' }),
  m('V38', 'Doble tradicional', 'Dos hojas con dos tableros cada una.', 'entrada', 'tradicional', 'algarrobo', grid(2, 1), { leaves: 2 }),
  m('V39', 'Doble contemporánea', 'Dos hojas de tablones horizontales.', 'entrada', 'contemporanea', 'pui', BH(7), { leaves: 2 }),
  m('V40', 'Pivotante vertical', 'Hoja ancha con bastidor y tablas.', 'entrada', 'contemporanea', 'algarrobo', BV(5), { size: [120, 240], handle: 'tirador', pivot: true }),
  // Oficinas
  m('V41', 'Despacho esencial', 'Panel único, perfil limpio y sobrio.', 'oficina', 'minimalista', 'cedro', grid(1, 1)),
  m('V42', 'Despacho ejecutivo', 'Dos paneles, acabado de tono cálido.', 'oficina', 'minimalista', 'caoba', rows([2.4, P()], [1, P()])),
  m('V43', 'Despacho contemporáneo', 'Tres paneles horizontales.', 'oficina', 'contemporanea', 'cedro', grid(3, 1)),
  m('V44', 'Sala de reuniones', 'Dos hojas, cuatro tableros por conjunto.', 'oficina', 'tradicional', 'caoba', grid(2, 1), { leaves: 2 }),
  m('V45', 'Oficina vertical', 'Tablas verticales con bastidor estrecho.', 'oficina', 'contemporanea', 'cedro', BV(6), { stile: 'fino' }),
  m('V46', 'Oficina geométrica', 'Paneles asimétricos de perfil recto.', 'oficina', 'geometrica', 'caoba', geo),
  // Baños y áreas privadas
  m('V47', 'Baño esencial', 'Un tablero enmarcado, sin moldura.', 'bano', 'minimalista', 'cedro', grid(1, 1)),
  m('V48', 'Baño dúo', 'Dos tableros de proporción sencilla.', 'bano', 'minimalista', 'cedro', grid(2, 1)),
  m('V49', 'Baño vertical', 'Tablas verticales dentro de bastidor.', 'bano', 'rustica', 'caoba', BV(4)),
  m('V50', 'Baño horizonte', 'Cuatro tableros horizontales.', 'bano', 'contemporanea', 'cedro', grid(4, 1)),
  // Colección Valdevez: modelos nuevos que amplían la guía
  m('V51', 'Lamas horizontales', 'Persiana de lamas inclinadas que deja respirar el ambiente.', 'especial', 'tradicional', 'cedro', L('louver'), { isNew: true }),
  m('V52', 'Luz superior', 'Vidrio esmerilado arriba y tablero ciego abajo.', 'especial', 'contemporanea', 'cedro', rows([1.3, P()], [1, P()]), { glass: 'esmerilado', isNew: true }),
  m('V53', 'Francesa de cuarterones', 'Ocho vidrios en bastidor fino; luz natural entre ambientes.', 'especial', 'tradicional', 'caoba', grid(4, 2), { glass: 'esmerilado', glassScope: 'all', stile: 'fino', isNew: true }),
  m('V54', 'Holandesa', 'Hoja partida en dos mitades que abren por separado.', 'especial', 'rustica', 'pino', grid(2, 1), { split: true, isNew: true }),
  m('V55', 'Corrediza de granero', 'Tablones verticales, refuerzo en Z y riel a la vista.', 'especial', 'rustica', 'pino', BV(7), { overlay: 'z', track: true, handle: 'tirador', size: [100, 215], isNew: true }),
  m('V56', 'Plegable de cuatro hojas', 'Cuatro hojas articuladas para vanos amplios.', 'especial', 'tradicional', 'cedro', grid(3, 1), { leaves: 4, fixedLeaves: true, stile: 'fino', size: [170, 210], isNew: true }),
  m('V57', 'Ranurada horizontal', 'Hoja lisa con ranuras horizontales, sin bastidor visible.', 'especial', 'minimalista', 'cedro', L('grooves-h', { n: 7 }), { flush: true, handle: 'tirador', isNew: true }),
  m('V58', 'Ranurada vertical', 'Hoja lisa con ranuras verticales que estilizan la altura.', 'especial', 'minimalista', 'caoba', L('grooves-v', { n: 6 }), { flush: true, handle: 'tirador', isNew: true }),
  m('V59', 'Pivotante lisa', 'Gran hoja lisa de madera maciza con tirador largo.', 'especial', 'minimalista', 'algarrobo', L('slab'), { flush: true, pivot: true, handle: 'tirador', size: [120, 240], isNew: true }),
  m('V60', 'Rombos', 'Trama de rombos que cruza todo el tablero.', 'especial', 'geometrica', 'pui', L('lattice'), { stile: 'robusto', size: [100, 220], isNew: true }),
  m('V61', 'Baño ventilado', 'Tablero superior y lamas inferiores para ventilar.', 'especial', 'contemporanea', 'cedro', rows([1.7, P()], [1, L('louver')]), { isNew: true }),
  m('V62', 'Doble con luz superior', 'Dos hojas con vidrio arriba y tablero abajo.', 'especial', 'tradicional', 'caoba', rows([1.25, P()], [1, P()]), { leaves: 2, glass: 'esmerilado', isNew: true }),
];

/** Modelo editable desde cero: filas, columnas y relleno elegidos por el cliente. */
export const LIBRE = m('L01', 'Diseño libre', 'Elige filas, columnas y el relleno de cada tablero.', 'libre', 'contemporanea', 'cedro', grid(2, 1));

const BY_ID = new Map([...MODELS, LIBRE].map(model => [model.id, model]));
export const getModel = id => BY_ID.get(id) || MODELS[0];
export const hasModel = id => BY_ID.has(id);

/** Composición efectiva: en Diseño libre se construye desde filas × columnas × relleno. */
export function buildLayout(cfg) {
  const model = getModel(cfg.model);
  if (model.id !== LIBRE.id) return model.layout;
  const make = () => (cfg.fill === 'panel' ? P() : cfg.fill === 'bv' || cfg.fill === 'bh' ? { leaf: cfg.fill, n: cfg.boards } : L(cfg.fill));
  return grid(cfg.rows, cfg.cols, make);
}

/** Recorre las hojas de una composición. */
export function leavesOf(node, out = []) {
  if (node.leaf) out.push(node);
  else node.items.forEach(item => leavesOf(item.node, out));
  return out;
}
