// Producto "puertas": valida la configuración con el mismo código del configurador y arma el prompt fotográfico.
import { getModel, buildLayout, leavesOf, STILES } from '../shared/puertas/catalog.js';
import { parseConfig, serializeConfig } from '../shared/puertas/state.js';

const WOOD_EN = {
  cedro: 'Spanish cedar (Cedrela odorata): warm pinkish-brown heartwood with a straight, fine grain',
  pino: 'Caribbean pine: pale honey-gold wood with pronounced golden growth rings',
  caoba: 'genuine mahogany: deep reddish-brown with a subtle ribbon figure and a rich glow',
  algarrobo: 'algarrobo (jatoba) hardwood: dense, rich reddish-brown with golden streaks',
  pui: 'pui (ipe) hardwood: dense olive-brown with darker streaks and a tight grain',
  pardillo: 'pardillo (Cordia alliodora): golden chestnut wood with a fine, even grain',
  saman: 'saman (monkeypod): dramatic figure of dark chocolate heartwood and golden-tan streaks',
};
const FINISH_EN = {
  natural: 'clear natural oil finish with a soft matte sheen that lets the true wood colour show',
  miel: 'warm honey-toned stain with a satin finish',
  nogal: 'rich walnut-brown stain with a satin finish',
  wengue: 'very dark wenge stain, almost espresso, with a satin finish',
  blanco: 'smooth satin off-white lacquer (the wood grain is only faintly perceptible under the paint)',
  oliva: 'deep olive-green satin lacquer (wood grain faintly perceptible)',
  negro: 'elegant matte black lacquer (wood grain faintly perceptible)',
};
const PROFILE_EN = {
  plano: 'flat recessed panels with crisp square edges',
  moldura: 'recessed panels framed by a fine applied moulding',
  relieve: 'raised fielded panels with wide bevelled edges',
};
const GLASS_EN = { esmerilado: 'frosted (acid-etched) glass', transparente: 'clear glass', acanalado: 'vertically reeded (fluted) glass' };
const HANDLE_EN = { manilla: 'lever handle on a round rose', pomo: 'round knob', tirador: 'long vertical bar pull handle' };
const METAL_EN = { negro: 'matte black', laton: 'polished brass', acero: 'brushed stainless steel', bronce: 'antique bronze' };
const SCENE_MOOD = {
  entrada: 'an elegant apartment entrance hall with a polished stone floor and a warm wall sconce',
  dormitorio: 'a serene, cosy bedroom with soft morning daylight from the side window',
  oficina: 'a refined executive office corridor with clean, balanced architectural lighting',
  'casa-doble': 'the grand main entrance of a tropical modern house in warm late-afternoon sunlight',
  'salon-doble': 'a sophisticated living room with soft natural daylight and warm accents',
  'reuniones-doble': 'a premium corporate lobby in front of a meeting room, with crisp modern lighting',
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Describe la composición de tableros/tablas con conteos exactos para que el modelo no la cambie. */
function describeLayout(cfg) {
  const model = getModel(cfg.model);
  const layout = buildLayout(cfg);
  const leaves = leavesOf(layout);
  const count = kind => leaves.filter(l => l.leaf === kind).length;
  const parts = [];
  const panels = count('panel') + count('arch');
  if (panels) {
    if (layout.dir === 'rows') {
      const perRow = layout.items.map(it => (it.node.leaf ? 1 : it.node.dir === 'cols' ? it.node.items.length : leavesOf(it.node).length));
      const total = perRow.reduce((a, b) => a + b, 0);
      const weights = layout.items.map(it => it.w);
      const sum = weights.reduce((a, b) => a + b, 0);
      const same = perRow.every(n => n === perRow[0]);
      const perLeaf = cfg.leaves > 1 ? ' on each leaf' : '';
      parts.push(same
        ? `${plural(total, 'panel', 'panels')}${perLeaf} arranged in ${plural(perRow.length, 'row', 'rows')} of ${perRow[0]}`
        : `${total} panels${perLeaf} arranged from top to bottom as ${perRow.join(' + ')} per row`);
      if (weights.some(w => Math.abs(w - weights[0]) > 0.05)) {
        parts.push(`row heights from top to bottom are about ${weights.map(w => `${Math.round((w / sum) * 100)}%`).join(', ')} of the panel area`);
      }
    } else if (layout.dir === 'cols') {
      parts.push(`an asymmetric layout: a narrow full-height panel beside a column of ${leaves.length - 1} stacked panels`);
    } else {
      parts.push('one single large panel');
    }
    if (count('arch')) parts.push('the upper panel has a gently arched (segmental) top');
    const allGlass = cfg.glass !== 'none' && cfg.glassScope === 'all';
    if (!allGlass) parts.push(PROFILE_EN[cfg.profile]);
    if (cfg.glass !== 'none') parts.push(`${GLASS_EN[cfg.glass]} fitted in ${cfg.glassScope === 'all' ? 'every panel' : 'the top panel row only'}`);
  }
  if (count('bv')) parts.push(`exactly ${cfg.boards} vertical planks per section, separated by fine V-grooves`);
  if (count('bh')) parts.push(`exactly ${cfg.boards} horizontal planks per section, separated by fine V-grooves`);
  if (count('herring')) parts.push('herringbone chevron planks at about 35 degrees meeting at a vertical centre seam, chevrons pointing upward');
  if (count('diag')) parts.push('parallel diagonal planks at about 35 degrees');
  if (count('diagx')) parts.push('diagonal planks in two sections, the upper and lower sections running in opposite directions');
  if (count('lattice')) parts.push('a diamond lattice of crossing diagonal grooves');
  if (count('louver')) parts.push(`${plural(count('louver'), 'section', 'sections')} of horizontal angled louvre slats`);
  const grooves = leaves.find(l => l.leaf.startsWith('grooves'));
  if (grooves) parts.push(`${grooves.n} thin ${grooves.leaf === 'grooves-v' ? 'vertical' : 'horizontal'} grooves routed evenly across the whole door`);
  if (count('slab')) parts.push('a completely smooth, seamless flush slab');
  if (model.overlay === 'z') parts.push('a diagonal Z-brace plank applied over the planks');
  if (model.overlay === 'x') parts.push('X-shaped cross-brace planks applied over the planks');
  if (model.split) parts.push('a Dutch door split horizontally into an upper and a lower half');
  return parts;
}

function describeHardware(cfg) {
  const model = getModel(cfg.model);
  const where = cfg.leaves === 1 ? `on the ${cfg.side === 'd' ? 'right' : 'left'} edge` : 'at the centre meeting stiles, one per leaf';
  const items = [`${METAL_EN[cfg.metal]} ${HANDLE_EN[cfg.handle]} ${where}`];
  if (cfg.peephole) items.push('a small door viewer (peephole) at eye level');
  if (model.track) items.push('the door hangs as a sliding barn door from a slim matte black steel rail with two rollers just above the opening');
  else if (!model.pivot) items.push(cfg.leaves === 1 ? 'discreet hinges on the opposite edge' : 'discreet hinges on the outer edges');
  return items.join('; ');
}

export function buildDoorPrompt(cfg, sceneId) {
  const model = getModel(cfg.model);
  const leavesText = cfg.leaves === 1 ? 'a single-leaf door' : cfg.leaves === 2 ? 'a double door with two identical leaves' : 'a four-leaf folding door';
  const construction = model.flush ? 'solid wood flush construction with no visible frame' : `solid wood frame-and-panel construction with ${STILES[cfg.stile].cm} cm stiles and rails`;
  const design = [leavesText, construction, ...describeLayout(cfg)].join('; ');
  const mood = SCENE_MOOD[sceneId] || 'a beautiful, well-lit interior';
  return [
    'You are a world-class architectural photographer and high-end retoucher. Transform the reference image into a breathtaking, ultra-photorealistic photograph worthy of the cover of Architectural Digest, featuring a handcrafted solid wood door made by a master carpenter.',
    '',
    'ABSOLUTE RULES (never break them):',
    '1. Keep exactly the same camera angle, framing, room, furniture, decoration and the exact position and size of the door in the frame.',
    `2. The door design must remain EXACTLY as in the reference: ${design}. Do not add, remove, merge or rearrange any panel, plank, groove, glass pane or piece of hardware. Count them in the reference and keep the same count.`,
    `3. Door size ${cfg.width} x ${cfg.height} cm. No people, no text, no logos, no watermarks, no borders.`,
    '',
    'MAKE THE DOOR THE HERO OF THE IMAGE:',
    `- Material: ${WOOD_EN[cfg.wood]}, ${FINISH_EN[cfg.finish]}. Show authentic wood grain, open pores and natural colour variation between planks, with a subtle sheen catching the light.`,
    '- Craftsmanship: crisp, precisely machined edges, perfect joinery, real depth and soft shadows inside every groove, bevel and recessed panel, gentle contact shadows where the door meets the frame and the floor.',
    `- Hardware: ${describeHardware(cfg)}, with realistic metallic reflections.`,
    `- Setting and light: ${mood}. Soft natural light rakes across the door from the side to reveal its texture and relief; warm, inviting highlights; clean, deep shadows; balanced exposure; true-to-life colours.`,
    '- Overall feel: premium, warm and aspirational, so that anyone who sees it immediately thinks "this is the door I want for my home". Tack-sharp focus on the door, 35mm lens, high dynamic range, very subtle natural depth of field in the background, magazine-quality colour grading.',
    '',
    'Return one single photograph with the same 4:3 landscape aspect ratio as the reference.',
  ].join('\n');
}

export const puertas = {
  id: 'puertas',
  scenes: ['entrada', 'dormitorio', 'oficina', 'casa-doble', 'salon-doble', 'reuniones-doble'],
  /** Convierte la consulta compartible (?m=V14&w=caoba…) en una configuración validada. */
  parse(query) {
    return parseConfig(String(query || '')).cfg;
  },
  cacheKey(cfg, sceneId) {
    return `puertas|${sceneId}|${serializeConfig(cfg)}`;
  },
  prompt: buildDoorPrompt,
};
