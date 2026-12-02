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
    if (panels === 1 && count('louver')) {
      parts.push('one upper panel above a lower louvred section');
    } else if (layout.dir === 'rows') {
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
      parts.push(`an asymmetric layout: on the first leaf a narrow full-height panel on the left and a wider right column of ${leaves.length - 1} stacked panels`);
    } else {
      parts.push('one single large panel');
    }
    if (count('arch')) parts.push('the upper panel has a gently arched (segmental) top');
    const allGlass = cfg.glass !== 'none' && cfg.glassScope === 'all';
    if (!allGlass) parts.push(PROFILE_EN[cfg.profile]);
    if (cfg.glass !== 'none') {
      let placement = 'the top panel row only';
      if (allGlass) placement = 'every panel opening';
      else if (layout.dir === 'cols') placement = 'both the full-height narrow opening and the uppermost opening beside it; the two lower stacked panels stay solid wood';
      parts.push(`${GLASS_EN[cfg.glass]} fitted in ${placement}`);
    }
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
  const where = cfg.leaves === 1 ? `on the ${cfg.side === 'd' ? 'right' : 'left'} edge` : 'at the centre meeting stiles, a pair of handles as drawn';
  const items = [`${METAL_EN[cfg.metal]} ${HANDLE_EN[cfg.handle]} ${where}`];
  if (cfg.peephole) items.push('a small door viewer (peephole) at eye level, set in solid wood and never in the glass, exactly where the design drawing shows it');
  if (model.track) items.push('the door hangs as a sliding barn door from a slim matte black steel rail with two rollers just above the opening');
  else if (!model.pivot) items.push(cfg.leaves === 1 ? 'discreet hinges on the opposite edge' : 'discreet hinges on the outer edges');
  return items.join('; ');
}

/** Versión del prompt: forma parte de la clave de caché, así un cambio de prompt no reutiliza fotos viejas. */
export const PROMPT_VERSION = 'v7';
const thicknessOf = cfg => (getModel(cfg.model).cat === 'entrada' ? 5.5 : 4.5);
const cm = n => `${String(n).replace('.', ',')} cm`;

/** Instrucciones de material, relieve y herrajes comunes a todos los encuadres. */
function doorBrief(cfg) {
  const model = getModel(cfg.model);
  const leavesText = cfg.leaves === 1 ? 'a single-leaf door' : cfg.leaves === 2 ? 'a double door with two mirror-paired leaves' : 'a four-leaf folding door';
  const construction = model.flush ? 'solid wood flush construction with no visible frame' : `solid wood frame-and-panel construction with ${STILES[cfg.stile].cm} cm stiles and rails`;
  return {
    design: [leavesText, construction, ...describeLayout(cfg)].join('; '),
    material: `${WOOD_EN[cfg.wood]}, ${FINISH_EN[cfg.finish]}`,
    hardware: describeHardware(cfg),
  };
}

/**
 * Imágenes que recibe el modelo:
 *   1ª: el ambiente con el vano VACÍO (o, en estudio, una maqueta 3D que solo define ángulo y cotas)
 *   2ª: el alzado frontal exacto de la puerta (plano de diseño, no foto)
 * Así el modelo tiene que construir y fotografiar la puerta, en lugar de retocar un render.
 */
const DESIGN_SHEET = (brief) => [
  `- The SECOND image is the carpenter's design drawing of the door, seen straight from the front. It is NOT a photo: it only defines the design. The real door must follow it exactly: ${brief.design}.`,
  '- Copy from it the exact number and position of every panel, plank, groove, glass pane and piece of hardware, and its proportions. Do not add, remove, merge, simplify or rearrange anything.',
  '- Every flat panel is one single smooth piece of wood: never add seams, joints, planks or lines that are not drawn in it.',
];

function surfaceDetails(cfg) {
  const parts = leavesOf(buildLayout(cfg)).map(item => item.leaf);
  const panelled = parts.some(kind => kind === 'panel' || kind === 'arch');
  const details = ['- Photograph the physical joinery under a single consistent light source. Match the exposure, white balance, contact shadows and reflected light of the surroundings. Keep the entire door in focus.'];
  details.push(cfg.finish === 'blanco' || cfg.finish === 'oliva' || cfg.finish === 'negro'
    ? '- The painted colour covers every wooden piece and exposed edge evenly. Let the selected sheen and slight surface texture reveal the construction.'
    : '- Match the wood colour in the elevation. Give each piece continuous, fine, life-size grain with subtle board-to-board variation: lengthwise on stiles, crosswise on rails, and along each diagonal in a chevron. Keep the selected finish and sheen.');
  if (panelled && !(cfg.glass !== 'none' && cfg.glassScope === 'all')) {
    const profile = { plano: 'flat recessed panels sit about 2 cm deep with narrow contact shadows', relieve: 'raised fields have sloped, grain-bearing bevels that catch the side light', moldura: 'the moulded profile catches a fine highlight along its curved bead' };
    details.push(`- On the wooden panels, ${profile[cfg.profile]}. Keep the exact outline and section sizes in the drawing.`);
  }
  if (panelled && cfg.glass !== 'none') {
    const optics = { esmerilado: 'softly diffuse transmitted light; forms beyond the pane are indistinct', acanalado: 'vertical flutes refract the room in fine, evenly spaced bands', transparente: 'a subtle room reflection overlaps the view through the clear pane' };
    details.push(`- For the specified glass only, show ${optics[cfg.glass]}. Seat each pane in a slim wood glazing bead.`);
  }
  return details;
}

export function buildDoorPrompt(cfg, sceneId) {
  const brief = doorBrief(cfg);
  if (sceneId === 'estudio') {
    const T = thicknessOf(cfg);
    return [
      'You are a world-class product photographer for a luxury furniture and architecture catalogue. Create a stunning, ultra-photorealistic hero product photograph of a handcrafted solid wood door.',
      '',
      'YOU RECEIVE TWO IMAGES:',
      '- The FIRST image is a rough computer mock-up. Use it ONLY for the three-quarter viewing angle, the position and size of the door in the frame, and the placement of the dimension lines. Do not copy its flat computer-generated look.',
      ...DESIGN_SHEET(brief),
      '',
      'THE SHOT:',
      '- The door floats in mid-air a few centimetres above the floor of a seamless warm light-grey studio cyclorama, turned at the same three-quarter angle as the mock-up so that its solid edge and thickness are clearly visible, with a soft, diffuse contact shadow on the floor beneath it.',
      `- Material: ${brief.material}.`,
      ...surfaceDetails(cfg),
      '- Show the solid wood edge: the thickness face with fine end grain and a subtle rim light along it.',
      `- Hardware: ${brief.hardware}, with realistic metallic reflections.`,
      `- Dimension lines exactly where the mock-up has them, with exactly these labels: "${cm(cfg.width)}" (width), "${cm(cfg.height)}" (height) and "${cm(T)}" (thickness). Thin, elegant dark-grey architectural lines with small end ticks and clean sans-serif labels on small light tags. No other text, no logos, no watermarks, no people.`,
      '- Lighting: a large softbox key light from the upper left raking across the face to sculpt every panel, bevel and groove with crisp highlights and deep, soft shadows; gentle fill from the right; a soft gradient on the backdrop.',
      '- Feel: premium, warm and irresistible, the kind of image that makes someone say "this is exactly the door I want". Tack-sharp focus, 85mm lens, high dynamic range, magazine-quality colour grading.',
      '',
      'Return one single landscape photograph with the same framing as the mock-up.',
    ].join('\n');
  }
  const mood = SCENE_MOOD[sceneId] || 'a beautiful, well-lit interior';
  return [
    'Create an authentic, ultra-realistic photograph of a finished door installation, the kind of photo a master carpenter takes of his best work for his portfolio. It must look like a real photo taken with a good full-frame camera, never like a 3D render, CGI or an illustration.',
    '',
    'YOU RECEIVE TWO IMAGES:',
    '- The FIRST image is a close, portrait framing of a real room with an EMPTY doorway: the dark rectangle inside the door casing. Keep this framing, the casing, the walls, the floor and the light of the room.',
    ...DESIGN_SHEET(brief),
    '',
    'WHAT TO DO:',
    `- Install the door into the empty doorway: closed, hung inside the existing casing and filling the whole opening edge to edge, from the head of the casing down to the floor (real size ${cfg.width} x ${cfg.height} cm). Nothing dark may remain visible around it.`,
    '- The door is the subject: it fills most of the frame, seen straight on at chest height with natural lens perspective, with only a little wall, casing and floor around it.',
    `- Material: ${brief.material}.`,
    ...surfaceDetails(cfg),
    '- Keep the direction of light, highlights on the hardware and floor reflectivity consistent with the supplied room. Preserve a fine shadow gap around the leaf and realistic occlusion behind the handle and where wood meets glass.',
    `- Hardware: ${brief.hardware}, real metal with natural reflections.`,
    `- Room mood: ${mood}.`,
    '- The result must feel warm, high-end and real, so that anyone who sees it thinks "I want exactly this door in my home". Sharp focus on the door, balanced exposure, no heavy filters. No people, no text, no logos, no watermarks.',
    '',
    'Return one single portrait (3:4) photograph with the same framing as the first image.',
  ].join('\n');
}

export const puertas = {
  id: 'puertas',
  scenes: ['estudio', 'entrada', 'dormitorio', 'oficina', 'casa-doble', 'salon-doble', 'reuniones-doble'],
  /** Convierte la consulta compartible (?m=V14&w=caoba…) en una configuración validada. */
  parse(query) {
    return parseConfig(String(query || '')).cfg;
  },
  cacheKey(cfg, sceneId) {
    return `puertas|${PROMPT_VERSION}|${sceneId}|${serializeConfig(cfg)}`;
  },
  prompt: buildDoorPrompt,
  /** Proporción de la foto: vertical en los ambientes (la puerta protagonista) y horizontal en el estudio 3D. */
  aspect: sceneId => (sceneId === 'estudio' ? '4:3' : '3:4'),
};
