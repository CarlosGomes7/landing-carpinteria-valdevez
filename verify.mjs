import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { coverLayout, targetGaze, damp, FACE } from './dist/motion-math.js';
import { MODELS, LIBRE, WOODS, FINISHES } from './dist/puertas/catalog.js';
import { parseConfig, serializeConfig, defaultConfig, defaultWidth, normalize, whatsappText } from './dist/puertas/state.js';
import { renderDoor } from './dist/puertas/render.js';
import { sceneGeometry, frameScene, scenesFor } from './dist/puertas/scenes.js';
import { PHOTO_SAMPLES, matchingSample } from './dist/puertas/samples.js';
import { GLTFLoader } from './dist/puertas/vendor/three-r183/loaders/GLTFLoader.js';
import { Vector3, Box3, Raycaster } from './dist/puertas/vendor/three-r183/three.module.min.js';
import { doorObject } from './dist/puertas/studio-three.js';
import { thicknessOf } from './dist/puertas/door3d.js';

// Verify cursor mapping for wide, tablet and narrow cover crops.
for (const [width,height] of [[1440,570],[1024,505],[390,405],[320,405],[1920,650]]) {
  const layout=coverLayout(width,height,width<=760);
  const rect={left:0,top:96,width,height};
  const eyeX=(FACE[0]-layout.offset[0])/layout.scale[0]*width;
  const eyeY=96+(FACE[1]-layout.offset[1])/layout.scale[1]*height;
  const center=targetGaze(eyeX,eyeY,rect,layout);
  assert(center.every(v=>Math.abs(v)<1e-9));
  assert(targetGaze(eyeX-300,eyeY,rect,layout)[0]<0);
  assert(targetGaze(eyeX+300,eyeY,rect,layout)[0]>0);
  assert(targetGaze(eyeX,eyeY-300,rect,layout)[1]<0);
  assert(targetGaze(eyeX,eyeY+300,rect,layout)[1]>0);
  assert(targetGaze(1e6,-1e6,rect,layout).every(v=>v>=-1&&v<=1));
  assert(layout.scale.every(v=>v>0&&v<=1));
}
let position=0;
for(let i=0;i<90;i++) { const next=damp(position,1,1/60,14); assert(next>=position&&next<=1); position=next; }
assert(position>.999);

const html=fs.readFileSync('dist/index.html','utf8');
const css=fs.readFileSync('dist/styles.css','utf8')+fs.readFileSync('dist/centered-hero.css','utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML ID');
for(const m of html.matchAll(/href="#([^"]+)"/g))assert(ids.includes(m[1]),`Missing anchor ${m[1]}`);
const files=new Set();
for(const m of html.matchAll(/(?:src|href)="([^"#]+)"/g))if(!/^(https?:|tel:)/.test(m[1]))files.add(m[1]);
for(const m of css.matchAll(/url\(['"]?([^)'"\s]+)/g))if(!m[1].startsWith('http'))files.add(m[1]);
for(const file of files)assert(fs.existsSync(path.join('dist',file.split('?')[0])),`Missing asset ${file}`);
for(const m of html.matchAll(/href="(https:\/\/wa.me\/[^" ]+)"/g)){
  const url=new URL(m[1]);assert.equal(url.pathname,'/584140331941');assert(url.searchParams.get('text')?.startsWith('Hola'));
}
assert.match(css,/prefers-reduced-motion/);
assert.doesNotMatch(html,/id="portrait-canvas"|id="motion-toggle"|class="gaze-hint"/);
assert.doesNotMatch(fs.readFileSync("dist/app.js", "utf8"), /initPortrait|portrait\.js/);
assert.match(html,/lang="es"/);
// Configurador de puertas: catálogo, renderizado, URL compartible y validación de entrada.
assert(MODELS.length >= 50, 'Catálogo incompleto');
assert.equal(new Set(MODELS.map(m => m.id)).size, MODELS.length, 'Modelo duplicado');
let renders = 0;
for (const model of [...MODELS, LIBRE]) {
  for (const leaves of [1, 2]) {
    const cfg = normalize({ ...defaultConfig(model.id), leaves, glass: 'esmerilado', profile: 'relieve' });
    for (const thumb of [false, true]) {
      const svg = renderDoor(cfg, { thumb });
      assert(svg.startsWith('<svg') && svg.endsWith('</svg>'), `SVG inválido en ${model.id}`);
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `Geometría inválida en ${model.id}`);
      renders++;
    }
  }
}
const woods = Object.keys(WOODS);
const finishes = Object.keys(FINISHES);
MODELS.forEach((model, i) => {
  const cfg = normalize({ ...defaultConfig(model.id), wood: woods[i % woods.length], finish: finishes[i % finishes.length], width: 70 + i, height: 200 + (i % 40), qty: 1 + (i % 5), side: i % 2 ? 'i' : 'd', peephole: i % 3 === 0 });
  assert.deepEqual(parseConfig(serializeConfig(cfg)).cfg, cfg, `La URL no reproduce ${model.id}`);
});
for (const model of MODELS.filter(model => !model.fixedLeaves && !model.pivot && !model.track)) {
  const leaves = model.leaves === 1 ? 2 : 1;
  const cfg = normalize({ ...defaultConfig(model.id), leaves, width: defaultWidth(model, leaves) });
  assert.deepEqual(parseConfig(serializeConfig(cfg)).cfg, cfg, `El enlace debe conservar el ancho al cambiar las hojas de ${model.id}`);
}
const hostile = parseConfig('m=../../etc&w=%3Cscript%3E&an=99999&al=-4&c=1e9&l=7');
assert.equal(hostile.cfg.model, 'V01');
assert.equal(hostile.cfg.wood, defaultConfig('V01').wood);
assert.equal(hostile.cfg.width, 160);
assert.equal(hostile.cfg.height, 150);
assert.equal(hostile.cfg.leaves, 1);
assert(whatsappText(defaultConfig('V14'), 'https://carpinteriavaldevez.online/puertas/?m=V14').startsWith('Hola'));
const doorDir = 'dist/puertas';
const cfgHtmlPath = path.join(doorDir, 'index.html');
const cfgHtml = fs.readFileSync(cfgHtmlPath, 'utf8').replaceAll('\r\n', '\n');
// Una versión común evita mezclar módulos de dos despliegues en el navegador o la CDN.
const resources = fs.readdirSync(doorDir).filter(name => /\.(?:js|css)$/.test(name)).sort();
const digest = createHash('sha256');
for (const name of resources) {
  digest.update(name).update('\0').update(fs.readFileSync(path.join(doorDir, name), 'utf8').replaceAll('\r\n', '\n')).update('\0');
}
const resourceVersion = digest.digest('hex').slice(0, 12);
const assetUrl = name => `/puertas/${name}?v=${resourceVersion}`;
const imports = Object.fromEntries(resources.filter(name => name.endsWith('.js') && name !== 'configurator.js')
  .map(name => [`/puertas/${name}`, assetUrl(name)]));
imports.three = '/puertas/vendor/three-r183/three.module.min.js';
const versionedTags = [
  '  <!-- Recursos versionados del configurador -->',
  `  <link rel="stylesheet" href="${assetUrl('configurator.css')}">`,
  '  <script type="importmap">', JSON.stringify({ imports }, null, 2).replace(/^/gm, '  '), '  </script>',
  `  <script type="module" src="${assetUrl('configurator.js')}"></script>`,
  '  <!-- Fin de recursos versionados -->',
].join('\n');
const tagsBlock = /  <!-- Recursos versionados del configurador -->[\s\S]*?  <!-- Fin de recursos versionados -->/;
assert.match(cfgHtml, tagsBlock, 'Falta el bloque de recursos del configurador');
if (process.argv.includes('--versionar-puertas')) {
  fs.writeFileSync(cfgHtmlPath, cfgHtml.replace(tagsBlock, () => versionedTags));
} else {
  assert.ok(cfgHtml.includes(versionedTags), 'Actualiza la versión de los recursos con node verify.mjs --versionar-puertas');
}
const cfgIds = [...cfgHtml.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
assert.equal(new Set(cfgIds).size, cfgIds.length, 'ID duplicado en el configurador');
assert.match(cfgHtml, /lang="es"/);
for (const m of cfgHtml.matchAll(/(?:src|href)="(\/[^"#?]*)"/g)) assert(fs.existsSync(path.join('dist', m[1])), `Falta ${m[1]}`);
// Ambientes: cada escena tiene foto, vano válido y hay al menos 3 por tipo de puerta; cada madera tiene textura.
const scenes = JSON.parse(fs.readFileSync('dist/puertas/escenas/scenes.json', 'utf8'));
for (const sample of Object.values(PHOTO_SAMPLES)) {
  const cfg = parseConfig(sample.config).cfg;
  assert(fs.existsSync(path.join('dist', sample.src.split('?')[0])));
  assert.equal(matchingSample({ ...cfg, qty: 3 }), sample);
  assert.equal(matchingSample({ ...cfg, side: 'i' }), null);
  assert.equal(matchingSample({ ...cfg, width: cfg.width + 1 }), null);
  assert.equal(matchingSample({ ...cfg, finish: 'blanco' }), null);
}
for (const [width, height, leaves] of [[50, 300, 1], [90, 210, 1], [100, 240, 2], [320, 150, 4]]) {
  const cfg = { width, height, leaves };
  for (const scene of scenesFor(cfg, scenes)) {
    const geo = sceneGeometry(scene, cfg);
    assert(Math.abs(geo.opening / (geo.bottom - geo.top) - width / height) < 1e-9);
    const frame = frameScene(geo, 960, 1280, .81);
    for (const [x, y] of geo.quad) {
      assert(x * frame.scale + frame.x >= 0 && x * frame.scale + frame.x <= 960, 'La foto debe incluir todo el ancho');
      assert(y * frame.scale + frame.y >= 0 && y * frame.scale + frame.y <= 1280, 'La foto debe incluir todo el alto');
    }
  }
}
for (const kind of ['single', 'double']) assert(scenes.filter(s => s.kind === kind).length >= 3, `Faltan ambientes ${kind}`);
for (const s of scenes) {
  for (const suffix of ['', '-sm']) assert(fs.existsSync(`dist/puertas/escenas/${s.id}${suffix}.webp`), `Falta la foto ${s.id}${suffix}`);
  assert.equal(s.quad.length, 4);
  assert(s.quad.every(([x, y]) => x > 0 && x < 1 && y > 0 && y < 1), `Vano inválido en ${s.id}`);
  assert(s.quad[1][0] > s.quad[0][0] && s.quad[2][1] > s.quad[1][1], `Vano invertido en ${s.id}`);
}
for (const wood of Object.keys(WOODS)) assert(fs.existsSync(`dist/puertas/texturas/${wood}.webp`), `Falta la textura ${wood}`);
for (const model of [...MODELS, LIBRE]) {
  const svg = renderDoor(normalize({ ...defaultConfig(model.id), finish: 'nogal' }), { photo: true, textureBase: '/puertas/texturas/' });
  assert.doesNotMatch(svg, /NaN|undefined/, `Render fotográfico inválido en ${model.id}`);
  assert.match(svg, /preserveAspectRatio="none"/);
}
// La mirilla nunca cae sobre un vidrio: en cada modelo con vidrio (arriba o en todos los tableros) queda en madera o no se dibuja.
let peepholes = 0;
for (const model of [...MODELS, LIBRE]) {
  for (const glassScope of ['top', 'all']) {
    const svg = renderDoor(normalize({ ...defaultConfig(model.id), glass: 'esmerilado', glassScope, peephole: true }), { photo: true, uid: 'mi' });
    const panes = [...svg.matchAll(/<path d="M([\d.]+) ([\d.]+)H([\d.]+)V([\d.]+)H[\d.]+Z" fill="url\(#mi-g[et]\)"\/>/g)].map(m => m.slice(1).map(Number));
    const hole = /<circle cx="([\d.]+)" cy="([\d.]+)" r="\.5" fill="#111"\/>/.exec(svg);
    if (!hole) continue;
    peepholes++;
    const [hx, hy] = [Number(hole[1]), Number(hole[2])];
    for (const [x1, y1, x2, y2] of panes) assert(!(hx > x1 && hx < x2 && hy > y1 && hy < y2), `Mirilla sobre el vidrio en ${model.id} (${glassScope})`);
  }
}
assert(peepholes > 0, 'No se dibujó ninguna mirilla');
const hardwareBytes = fs.readFileSync('dist/puertas/modelos/herrajes-v1.glb');
const hardware = (await new GLTFLoader().parseAsync(hardwareBytes.buffer.slice(hardwareBytes.byteOffset, hardwareBytes.byteOffset + hardwareBytes.byteLength), '')).scene;
for (const name of ['manilla', 'pomo', 'tirador_barra', 'tirador_pie', 'bisagra', 'mirilla']) assert(hardware.getObjectByName(name), name);
for (const model of [...MODELS, LIBRE]) {
  const cfg = normalize({ ...defaultConfig(model.id), glass: 'acanalado', glassScope: 'all', peephole: true });
  const maps = renderDoor(cfg, { studio: true, photo: true, textureHref: '/puertas/texturas/cedro.webp', uid: 'test' });
  assert(!/NaN|Infinity|undefined/.test(maps.height + maps.color), model.id);
  // Un mapa plano basta para verificar contornos físicos, huecos y anclajes sin un navegador.
  const pixel = { width: 1, height: 1 };
  const door = doorObject(cfg, { ...maps, color: pixel, relief: pixel, edge: pixel, pixels: [255, 255, 255, 255] }, hardware, thicknessOf(cfg));
  door.group.updateMatrixWorld(true);
  const size = new Box3().setFromObject(door.group, true).getSize(new Vector3());
  assert(Math.abs(size.y - cfg.height) < .01 && Math.abs(size.x - cfg.width) < 1 && size.z > thicknessOf(cfg), model.id);
  for (const c of maps.openings) {
    const origin = new Vector3(c.x + c.w / 2 - cfg.width / 2, cfg.height / 2 - c.y - c.h * .62, 32);
    const hits = new Raycaster(origin, new Vector3(0, 0, -1)).intersectObject(door.group);
    assert(hits.some(hit => hit.object.name === 'Vidrio'), model.id);
    assert(hits.every(hit => !/^Hoja_.*_(frente|reverso)$/.test(hit.object.name)), `Madera sobre vidrio en ${model.id}`);
  }
  door.dispose();
}
console.log('PASS: geometría Three.js del catálogo y del diseño libre, huecos del vidrio, medidas y seis piezas GLB.');
console.log(`PASS: configurador con ${MODELS.length} modelos, ${renders} renders SVG, ${scenes.length} ambientes, texturas, mirilla en madera (${peepholes} casos), URL compartible y entradas inválidas.`);

console.log('PASS: 5 viewport coordinate mappings, bidirectional gaze, damping, anchors, local assets, WhatsApp links, Spanish metadata and motion preference hooks.');
