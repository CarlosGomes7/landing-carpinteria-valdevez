// Genera la guía PDF de modelos de puertas a partir del mismo catálogo del configurador.
// Uso: node scripts/guia/build-guide.mjs  →  docs/Valdevez_guia_62_modelos_puertas.pdf
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MODELS, STYLES, WOODS, FINISHES, PROFILES, GLASS, HANDLES, METALS, FILLS } from '../../dist/puertas/catalog.js';
import { defaultConfig, normalize, serializeConfig } from '../../dist/puertas/state.js';
import { renderDoor } from '../../dist/puertas/render.js';
import { REFERENCES, GALLERIES } from './references.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = 'https://carpinteriavaldevez.online/puertas/';
const WHATSAPP = 'https://wa.me/584140331941?text=' + encodeURIComponent('Hola Porfirio, vi la guía de puertas y quisiera cotizar un modelo.');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let uidN = 0;
const door = (overrides, opts = {}) => {
  const cfg = normalize({ ...defaultConfig(overrides.model), frame: false, ...overrides });
  return renderDoor(cfg, { uid: `g${++uidN}`, scene: false, grain: 'vector', ...opts });
};
const onlineUrl = cfg => `${SITE}?${serializeConfig(normalize({ ...defaultConfig(cfg.model), ...cfg }))}`;

let pageN = 0;
function page(content, cls = '') {
  pageN += 1;
  return `<section class="page ${cls}"><header class="ph"><strong>VALDEVEZ</strong><span>Carpintería a medida · Caracas</span></header>${content}`
    + `<footer class="pf"><span>Guía de inspiración / Diseños referenciales</span><span>${String(pageN).padStart(2, '0')}</span></footer></section>`;
}

function card(model) {
  const ref = REFERENCES[model.id];
  return `<article class="card"><div class="card-top">${model.id}${model.isNew ? '<span class="new">Nuevo</span>' : ''}<span class="style">${esc(STYLES[model.style])}</span></div>`
    + `<div class="art">${door({ model: model.id })}</div>`
    + `<h3>${esc(model.name)}</h3><p class="desc">${esc(model.desc)}</p>`
    + `<div class="meta"><span>${esc(WOODS[model.wood].name)} · a confirmar</span></div>`
    + `<div class="links"><a class="online" href="${esc(onlineUrl({ model: model.id }))}">Diseñar en línea ›</a>`
    + `${ref ? `<a class="ref" href="${esc(ref)}">Ver referencia ›</a>` : '<span class="ref">Diseño Valdevez</span>'}</div></article>`;
}

const SECTIONS = [
  ['interior', 'Habitaciones e interiores', 'Diseños naturales, minimalistas y tradicionales para espacios residenciales.'],
  ['entrada', 'Entradas principales', 'Propuestas de mayor solidez; estructura, peso, marco y herrajes por validar.'],
  ['oficina', 'Oficinas', 'Líneas sobrias para despachos y espacios profesionales.'],
  ['bano', 'Baños y áreas privadas', 'Requieren protección del acabado y control de humedad.'],
  ['especial', 'Colección Valdevez', 'Modelos nuevos de esta edición: ventilación, luz natural, vanos amplios y líneas minimalistas.'],
];

function catalogPages() {
  return SECTIONS.flatMap(([cat, title, sub]) => {
    const models = MODELS.filter(m => m.cat === cat);
    const chunks = [];
    for (let i = 0; i < models.length; i += 6) chunks.push(models.slice(i, i + 6));
    return chunks.map(chunk => page(`<h2 class="section-title">${title}</h2><p class="section-sub">${sub}</p>`
      + `<span class="eyebrow">Esquemas de diseño · Diseña cada modelo en línea</span><div class="cards">${chunk.map(card).join('')}</div>`));
  });
}

function cover() {
  const styles = [['V01', 'Minimalista'], ['V08', 'Contemporánea'], ['V36', 'Tradicional'], ['V24', 'Geométrica'], ['V22', 'Rústica']];
  return page(`<div class="cover"><h1>Puertas de<br>madera maciza.</h1>`
    + `<p class="lead">${MODELS.length} ideas para tu hogar y tus espacios de trabajo</p>`
    + '<p class="intro">Una colección de propuestas de diseño para fabricar a medida: bastidores, montantes, travesaños, tableros y tablones ensamblados. Cada modelo se puede ajustar en madera, acabado, vidrio, herrajes y medidas.</p>'
    + `<div class="styles">${styles.map(([id, label]) => `<figure><div class="art">${door({ model: id })}</div><figcaption>${label}</figcaption></figure>`).join('')}</div>`
    + `<div class="box"><span class="eyebrow">Maderas a considerar</span><h2>${Object.values(WOODS).map(w => esc(w.name)).join(' · ')}</h2>`
    + '<p>Las especies, dimensiones, acabados y construcción final se acuerdan con el maestro carpintero según el uso, la exposición y la disponibilidad.</p></div>'
    + `<a class="online-box" href="${SITE}"><div><span class="eyebrow">Nuevo · Diseña tu puerta en línea</span><h2>Arma tu puerta y mira cómo queda.</h2>`
    + '<p>Elige cualquier modelo de esta guía, cambia la madera, el acabado, el vidrio y los herrajes, y envíanos el diseño por WhatsApp con un solo enlace.</p></div>'
    + '<span class="pill">carpinteriavaldevez.online/puertas</span></a>'
    + '<p class="disclaimer">Esta guía incluye esquemas de diseño propios y enlaces a galerías de terceros. No incluye fotografías incrustadas ni representa obras realizadas por Valdevez. Las referencias externas ilustran estilos; su material y construcción pueden diferir. Los colores de madera son orientativos.</p></div>', 'cover');
}

function figure(cfg, label, note = '') {
  return `<figure><a href="${esc(onlineUrl(cfg))}"><div class="art">${door(cfg)}</div><figcaption>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</figcaption></a></figure>`;
}

function materialsPage() {
  const sample = { model: 'V59', width: 80, height: 150, handle: 'tirador' };
  return page('<h2 class="section-title">Personaliza tu puerta</h2><p class="section-sub">Cualquier modelo se fabrica en la madera y el acabado que elijas.</p>'
    + '<div class="opt-block"><h2>Maderas</h2><p>Siete especies con carácter propio. Te ayudamos a elegir según el uso, la exposición al sol o la humedad y la disponibilidad.</p>'
    + `<div class="row r7">${Object.entries(WOODS).map(([id, w]) => figure({ ...sample, wood: id }, w.name, w.note.split('.')[0])).join('')}</div></div>`
    + '<div class="opt-block"><h2>Acabados</h2><p>Tintes que respetan la veta o lacas de color sólido. Muestra sobre cedro amargo.</p>'
    + `<div class="row r7">${Object.entries(FINISHES).map(([id, f]) => figure({ ...sample, wood: 'cedro', finish: id, metal: ['wengue', 'negro', 'oliva'].includes(id) ? 'laton' : 'negro' }, f.name)).join('')}</div></div>`
    + '<div class="opt-block"><h2>Herrajes</h2><p>Tipo y color del herraje, lado de apertura y mirilla opcional para entradas.</p>'
    + `<div class="chips">${Object.values(HANDLES).map(h => `<span class="chip">${esc(h)}</span>`).join('')}`
    + `${Object.values(METALS).map(m => `<span class="chip"><span class="dot" style="background:linear-gradient(135deg,${m.stops.join(',')})"></span>${esc(m.name)}</span>`).join('')}`
    + '<span class="chip">Mirilla</span><span class="chip">Marco incluido</span></div></div>');
}

function designPage() {
  return page('<h2 class="section-title">Ajusta el diseño</h2><p class="section-sub">Perfiles, vidrios, número de tablas y hasta una puerta creada desde cero.</p>'
    + '<div class="opt-block"><h2>Perfil de los tableros</h2><p>Del tablero plano y sobrio al relieve tradicional con biseles.</p>'
    + `<div class="row r3">${Object.entries(PROFILES).map(([id, label]) => figure({ model: 'V14', wood: 'caoba', profile: id }, label)).join('')}</div></div>`
    + '<div class="opt-block"><h2>Vidrio</h2><p>En los tableros superiores o en todos. Esmerilado para privacidad, transparente para luz plena, acanalado para un toque contemporáneo.</p>'
    + `<div class="row r4">${['none', 'esmerilado', 'transparente', 'acanalado'].map(g => figure({ model: 'V17', wood: 'cedro', glass: g }, GLASS[g])).join('')}</div></div>`
    + '<div class="opt-block"><h2>Diseño libre</h2><p>Elige cuántas filas y columnas tiene tu puerta y con qué se rellena cada tablero: tableros, tablas, diagonal, espiga, rombos o lamas.</p>'
    + `<div class="row r4">${[
      [{ model: 'L01', rows: 3, cols: 2, fill: 'panel', profile: 'moldura', wood: 'pino' }, '3 × 2 · Tableros'],
      [{ model: 'L01', rows: 2, cols: 1, fill: 'herring', wood: 'algarrobo' }, '2 × 1 · Espiga'],
      [{ model: 'L01', rows: 1, cols: 2, fill: 'lattice', wood: 'pui' }, '1 × 2 · Rombos'],
      [{ model: 'L01', rows: 2, cols: 1, fill: 'louver', wood: 'cedro', finish: 'blanco' }, `2 × 1 · ${FILLS.louver}`],
    ].map(([cfg, label]) => figure(cfg, label)).join('')}</div></div>`);
}

function galleriesPage() {
  const letters = 'ABCDEFGHIJKLMNOPQ';
  return page('<h2 class="section-title">Galerías y referencias</h2><p class="section-sub">Selecciona un enlace para explorar fotografías de instalaciones y catálogos de diseño. Algunas referencias pueden mostrar materiales compuestos: la propuesta de Valdevez es fabricar en madera maciza según evaluación del taller.</p>'
    + `<div class="gal">${GALLERIES.map(([name, url], i) => `<a href="${esc(url)}"><b>${letters[i]}</b>${esc(name)}<em>Abrir ›</em></a>`).join('')}</div>`
    + `<div class="quote"><span class="eyebrow">¿Cómo cotizar tu puerta?</span><p>Diseña tu puerta en <a href="${SITE}"><b>carpinteriavaldevez.online/puertas</b></a> y envíanos el enlace por WhatsApp. También puedes indicarnos el código del modelo, cantidad, ancho y alto, madera preferida, ubicación y si necesitas marco, herrajes e instalación.</p>`
    + `<p class="contact"><a href="${WHATSAPP}">WhatsApp +58 414 033 1941</a> · @carpinteriavaldevez</p></div>`);
}

function findBrowser() {
  const candidates = process.platform === 'win32'
    ? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
    : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return process.env.CHROME_PATH || candidates.find(p => fs.existsSync(p));
}

const css = fs.readFileSync(path.join(ROOT, 'scripts/guia/guide.css'), 'utf8');
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Valdevez · Guía de ${MODELS.length} modelos de puertas</title>`
  + '<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=Libre+Caslon+Display&display=block" rel="stylesheet">'
  + `<style>${css}</style></head><body>${cover()}${materialsPage()}${designPage()}${catalogPages().join('')}${galleriesPage()}</body></html>`;

const workDir = path.join(ROOT, 'tmp/guia');
fs.mkdirSync(workDir, { recursive: true });
const htmlPath = path.join(workDir, 'guia.html');
fs.writeFileSync(htmlPath, html);
const out = path.join(ROOT, 'docs', `Valdevez_guia_${MODELS.length}_modelos_puertas.pdf`);
fs.mkdirSync(path.dirname(out), { recursive: true });

const browser = findBrowser();
if (!browser) { console.error(`No se encontró Edge ni Chrome. HTML generado en ${htmlPath}`); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'valdevez-guia-'));
const result = spawnSync(browser, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`,
  '--no-pdf-header-footer', '--virtual-time-budget=20000', `--print-to-pdf=${out}`, pathToFileURL(htmlPath).href,
], { stdio: 'inherit', timeout: 120000 });
fs.rmSync(profile, { recursive: true, force: true });
if (result.status !== 0 || !fs.existsSync(out)) { console.error('No se pudo generar el PDF.'); process.exit(1); }
console.log(`PDF: ${path.relative(ROOT, out)} · ${pageN} páginas · ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
