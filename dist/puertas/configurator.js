// Interfaz del configurador: genera las opciones, sincroniza el estado con la URL y redibuja la puerta.
import {
  MODELS, LIBRE, CATEGORIES, STYLES, WOODS, FINISHES, PROFILES, GLASS, GLASS_SCOPE, STILES, HANDLES,
  METALS, SIDES, FILLS, LOCATIONS, WALLS, getModel,
} from './catalog.js';
import {
  defaultConfig, parseConfig, serializeConfig, normalize, capabilities, describeConfig, whatsappText,
  defaultWidth, widthRange, designCode, FIELDS,
} from './state.js';
import { renderDoor } from './render.js';
import { floorColor } from './render-parts.js';
import { createStage } from './stage.js';
import { sceneCanvas, textureData, TEXTURES } from './scenes.js';
import { initAiPhoto } from './ai-photo.js';

const PHONE = '584140331941';
const DESIGN_KEYS = ['leaves', 'profile', 'boards', 'glass', 'glassScope', 'stile'];
const $ = selector => document.querySelector(selector);
const form = $('#cfg-form');
const esc = text => String(text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

const initial = parseConfig(location.search);
let cfg = initial.cfg;
const touched = initial.touched;
const startCat = new URLSearchParams(location.search).get('cat');
let category = CATEGORIES.some(c => c.id === startCat) ? startCat : 'todos';
let thumbsKey = '';
const stage = createStage($('#stage'));

// ---------- Construcción de opciones ----------
function optionGroup(container, name, options, extra = () => '') {
  $(container).innerHTML = Object.entries(options).map(([value, label]) =>
    `<label class="opt"><input type="radio" name="${name}" value="${esc(value)}"><span>${esc(label)}${extra(value)}</span></label>`).join('');
}

function swatchGroup(container, name, options, chip) {
  $(container).innerHTML = Object.entries(options).map(([value, item]) =>
    `<label class="swatch"><input type="radio" name="${name}" value="${esc(value)}"><span class="swatch-chip" data-chip="${esc(value)}" style="${chip(value, item)}"></span><span class="swatch-name">${esc(item.name)}</span></label>`).join('');
}

/** Color de tinte con su opacidad: multiplicado sobre la textura, igual que en el render. */
const mixAlpha = (hex, a) => {
  const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${Math.round(255 - (255 - r) * a)},${Math.round(255 - (255 - g) * a)},${Math.round(255 - (255 - b) * a)})`;
};

function buildControls() {
  $('#category-tabs').innerHTML = CATEGORIES.map(c => `<button type="button" class="cfg-tab" data-cat="${c.id}" aria-pressed="false">${esc(c.label)}</button>`).join('');
  const cards = [LIBRE, ...MODELS].map(model => `<label class="model-card${model.id === LIBRE.id ? ' model-card-libre' : ''}" data-cat="${model.cat}">`
    + `<input type="radio" name="model" value="${model.id}"><span class="model-thumb" data-thumb="${model.id}"></span>`
    + `<span class="model-meta"><span class="model-code">${model.id === LIBRE.id ? 'Crea el tuyo' : model.id}${model.isNew ? '<em>Nuevo</em>' : ''}</span>`
    + `<span class="model-name">${esc(model.name)}</span><span class="model-style">${esc(STYLES[model.style])}</span></span></label>`).join('');
  $('#model-grid').innerHTML = cards;
  optionGroup('#fill-options', 'fill', FILLS);
  optionGroup('#leaves-options', 'leaves', { 1: 'Sencilla', 2: 'Doble' });
  optionGroup('#profile-options', 'profile', PROFILES);
  optionGroup('#glass-options', 'glass', GLASS);
  optionGroup('#glass-scope-options', 'glassScope', GLASS_SCOPE);
  optionGroup('#stile-options', 'stile', Object.fromEntries(Object.entries(STILES).map(([k, s]) => [k, `${s.name} · ${s.cm} cm`])));
  swatchGroup('#wood-options', 'wood', WOODS, id => `background:url(${TEXTURES}${id}.webp) center/cover`);
  swatchGroup('#finish-options', 'finish', FINISHES, () => '');
  optionGroup('#handle-options', 'handle', HANDLES);
  swatchGroup('#metal-options', 'metal', METALS, (_, item) => `background:linear-gradient(135deg,${item.stops.join(',')})`);
  optionGroup('#side-options', 'side', SIDES);
  $('#wall-options').innerHTML = Object.entries(WALLS).map(([value, wall]) =>
    `<label class="wall-chip" title="Pared ${esc(wall.name.toLowerCase())}"><input type="radio" name="wall" value="${value}" aria-label="Pared ${esc(wall.name.toLowerCase())}"><span style="background:${wall.color}"></span></label>`).join('');
  $('#loc-select').innerHTML = Object.entries(LOCATIONS).map(([value, label]) => `<option value="${value}">${esc(label)}</option>`).join('');
}

// ---------- Sincronización formulario ↔ estado ----------
function syncForm() {
  for (const el of form.elements) {
    if (!el.name || !(el.name in cfg) || el.name === 'model') continue;
    const value = cfg[el.name];
    if (el.type === 'radio') el.checked = String(value) === el.value;
    else if (el.type === 'checkbox') el.checked = !!value;
    else if (document.activeElement !== el) el.value = String(value);
  }
  form.querySelectorAll('input[name="model"]').forEach(el => { el.checked = el.value === cfg.model; });
  document.querySelectorAll('input[name="wall"]').forEach(el => { el.checked = el.value === cfg.wall; });
  const [min, max] = widthRange(cfg.leaves);
  form.querySelectorAll('[name="width"]').forEach(el => { el.min = String(min); el.max = String(max); });
  $('#boards-out').textContent = String(cfg.boards);
}

function readValue(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.type === 'number' || el.type === 'range' || el.name === 'leaves') return el.value === '' ? undefined : Number(el.value);
  return el.value;
}

function setField(key, raw) {
  const valid = FIELDS[key]?.[1];
  const value = valid ? valid(typeof raw === 'boolean' ? (raw ? '1' : '0') : String(raw)) : raw;
  if (value === undefined) return false;
  cfg[key] = value;
  touched.add(key);
  if (key === 'leaves' && !touched.has('width')) cfg.width = defaultWidth(getModel(cfg.model), value);
  return true;
}

function selectModel(id) {
  const model = getModel(id);
  const next = defaultConfig(model.id);
  DESIGN_KEYS.forEach(key => touched.delete(key));
  for (const key of touched) if (key in next) next[key] = cfg[key];
  if (!touched.has('width')) next.width = defaultWidth(model, next.leaves);
  cfg = next;
}

// ---------- Dibujo ----------
function renderThumbs() {
  const key = `${cfg.wood}|${cfg.finish}`;
  if (key === thumbsKey) return;
  thumbsKey = key;
  document.querySelectorAll('[data-thumb]').forEach(slot => {
    const base = { ...defaultConfig(slot.dataset.thumb), wood: cfg.wood, finish: cfg.finish };
    slot.innerHTML = renderDoor(base, { thumb: true, uid: `t${slot.dataset.thumb}` });
  });
  document.querySelectorAll('#finish-options [data-chip]').forEach(chip => {
    const finish = FINISHES[chip.dataset.chip];
    const tex = `url(${TEXTURES}${cfg.wood}.webp) center/cover`;
    if (finish.type === 'paint') chip.style.cssText = `background:${finish.color}`;
    else if (!finish.amount) chip.style.cssText = `background:${tex}`;
    else {
      const tint = mixAlpha(finish.color, Math.min(0.9, finish.amount * 1.25));
      chip.style.cssText = `background:linear-gradient(${tint},${tint}),${tex};background-blend-mode:multiply`;
    }
  });
}

function renderCategory() {
  document.querySelectorAll('.cfg-tab').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.cat === category)));
  document.querySelectorAll('.model-card').forEach(card => {
    card.hidden = !(category === 'todos' || card.dataset.cat === category);
  });
}

/** Extiende pared y piso del dibujo al fondo del escenario para que no queden franjas. */
function fitStage() {
  const stage = $('.cfg-stage');
  const floor = stage.querySelector('[data-floor]');
  stage.style.setProperty('--wall', WALLS[cfg.wall].color);
  stage.style.setProperty('--floor', floorColor(WALLS[cfg.wall].color));
  if (floor) stage.style.setProperty('--floor-h', `${Math.max(0, stage.getBoundingClientRect().bottom - floor.getBoundingClientRect().top)}px`);
}

function shareUrl() {
  return `${location.origin}${location.pathname}?${serializeConfig(cfg)}`;
}

function update({ pushUrl = true } = {}) {
  cfg = normalize(cfg);
  const model = getModel(cfg.model);
  const caps = capabilities(cfg);
  $('#door-preview').innerHTML = renderDoor(cfg, { uid: 'main', textureBase: TEXTURES });
  fitStage();
  stage.draw({ ...cfg });
  renderThumbs();
  syncForm();
  document.querySelectorAll('[data-cap]').forEach(el => {
    el.hidden = el.dataset.cap === 'side' ? cfg.leaves !== 1 || model.track : !caps[el.dataset.cap];
  });
  $('#glass-scope-options').hidden = cfg.glass === 'none';
  $('#wood-note').textContent = `${WOODS[cfg.wood].note}${model.wood === cfg.wood ? '' : ` Para este modelo sugerimos ${WOODS[model.wood].name.toLowerCase()}.`}`;
  $('#design-code').textContent = designCode(cfg);
  $('#stage-code').textContent = `${model.id === LIBRE.id ? 'Diseño libre' : model.id} · ${WOODS[cfg.wood].name}`;
  $('#design-name').textContent = model.name;
  $('#design-desc').textContent = model.desc;
  $('#design-spec').innerHTML = describeConfig(cfg).map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('');
  const url = shareUrl();
  const wa = `https://wa.me/${PHONE}?text=${encodeURIComponent(whatsappText(cfg, url))}`;
  $('#send-whatsapp').href = wa;
  $('#send-whatsapp-mobile').href = wa;
  if (pushUrl) history.replaceState(null, '', `?${serializeConfig(cfg)}`);
}

// ---------- Acciones ----------
let statusTimer;
function status(message) {
  const el = $('#cfg-status');
  el.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { el.textContent = ''; }, 3500);
}

async function copyLink() {
  const url = shareUrl();
  try {
    await navigator.clipboard.writeText(url);
    status('Enlace copiado. Compártelo para que vean este mismo diseño.');
  } catch {
    const area = Object.assign(document.createElement('textarea'), { value: url });
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    status(ok ? 'Enlace copiado.' : `Copia este enlace: ${url}`);
  }
}

async function planImage(textureHref) {
  const svg = renderDoor(cfg, { uid: 'png', textureHref });
  const [, , vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  const h = 1500;
  const w = Math.round((vw / vh) * h);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', `<svg width="${w}" height="${h}" `))}`;
  await img.decode();
  return img;
}

async function downloadImage() {
  try {
    const texture = await textureData(cfg.wood);
    const scene = stage.view === 'photo' ? stage.activeScene() : null;
    const art = scene ? await sceneCanvas(scene, cfg, texture) : await planImage(texture);
    const w = art.width;
    const h = art.height;
    const band = 170;
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(w, 1000), height: h + band });
    const g = canvas.getContext('2d');
    g.fillStyle = '#f8f5ee';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(art, (canvas.width - w) / 2, 0, w, h);
    const model = getModel(cfg.model);
    g.fillStyle = '#2c211b';
    g.font = '400 46px "Libre Caslon Display", Georgia, serif';
    g.fillText(`${model.name}`, 50, h + 72);
    g.font = '500 24px "DM Sans", Arial, sans-serif';
    g.fillStyle = '#565d36';
    g.fillText(`${designCode(cfg)} · ${WOODS[cfg.wood].name} · ${FINISHES[cfg.finish].name} · ${cfg.width} × ${cfg.height} cm`, 50, h + 118);
    g.fillStyle = '#74695d';
    g.fillText('VALDEVEZ · Carpintería a medida · +58 414 033 1941', 50, h + 152);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `valdevez-${designCode(cfg)}.png` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    status('Imagen descargada.');
  } catch {
    status('No se pudo generar la imagen en este navegador. Usa «Copiar enlace».');
  }
}

// ---------- Eventos ----------
function onFormChange(event) {
  const el = event.target;
  if (!el.name) return;
  if (el.name === 'model') { selectModel(el.value); update(); return; }
  const value = readValue(el);
  if (value === undefined) return;
  if (el.dataset.pair) $(`#${el.dataset.pair}`).value = String(value);
  if (setField(el.name, value)) update();
}

function bindEvents() {
  form.addEventListener('input', event => { if (event.target.type !== 'number') onFormChange(event); });
  form.addEventListener('change', onFormChange);
  form.addEventListener('submit', event => event.preventDefault());
  $('#wall-options').addEventListener('change', event => { if (setField('wall', event.target.value)) update(); });
  $('#category-tabs').addEventListener('click', event => {
    const tab = event.target.closest('.cfg-tab');
    if (!tab) return;
    category = tab.dataset.cat;
    renderCategory();
  });
  $('#copy-link').addEventListener('click', copyLink);
  $('#copy-link-mobile').addEventListener('click', copyLink);
  $('#download-image').addEventListener('click', downloadImage);
  $('#reset-design').addEventListener('click', () => {
    touched.clear();
    cfg = defaultConfig(cfg.model);
    update();
    status('Diseño restablecido.');
  });
}

buildControls();
bindEvents();
new ResizeObserver(fitStage).observe($('.cfg-stage'));
renderCategory();
update({ pushUrl: false });
initAiPhoto({
  button: $('#ai-photo'),
  dialog: $('#ai-dialog'),
  getCfg: () => ({ ...cfg }),
  getScene: () => stage.activeScene(),
  serialize: serializeConfig,
  filename: c => `valdevez-${designCode(c)}`,
});
const picked = document.querySelector('.model-card input:checked')?.closest('.model-card');
if (picked) $('#model-grid').scrollTop = picked.offsetTop - 8;
