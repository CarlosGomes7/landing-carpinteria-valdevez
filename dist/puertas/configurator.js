// Interfaz del configurador: genera las opciones, sincroniza el estado con la URL y redibuja la puerta.
import {
  MODELS, LIBRE, CATEGORIES, WOODS, FINISHES, PROFILES, GLASS, GLASS_SCOPE, STILES, HANDLES,
  METALS, SIDES, FILLS, LOCATIONS, WALLS, getModel,
} from './catalog.js';
import {
  defaultConfig, parseConfig, serializeConfig, normalize, capabilities, describeConfig, whatsappText,
  defaultWidth, widthRange, designCode, FIELDS,
} from './state.js';
import { renderDoor } from './render.js';
import { createStage } from './stage.js';
import { loadScenes, scenesFor, preferredScene, mountScene, textureData, TEXTURES } from './scenes.js';
import { drawWatermark, initAiPhoto } from './ai-photo.js';
import { PHOTO_SAMPLES } from './samples.js';

const PHONE = '584140331941';
const DESIGN_KEYS = ['leaves', 'profile', 'boards', 'glass', 'glassScope', 'stile'];
const $ = selector => document.querySelector(selector);
const form = $('#cfg-form');
const esc = text => String(text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

const params = new URLSearchParams(location.search);
const featured = ['V30', 'V21', 'V53', 'V55', 'V46', 'V59'];
const catalog = [...featured.map(getModel), ...MODELS.filter(model => !featured.includes(model.id)), LIBRE];
const PAGE_SIZE = 6;
let category = CATEGORIES.some(c => c.id === params.get('cat')) ? params.get('cat') : 'todos';
const filteredModels = () => category === 'todos' ? catalog : catalog.filter(m => m.cat === category);
const hasDesign = params.has('m') || Object.values(FIELDS).some(([param]) => params.has(param));
const firstModel = filteredModels()[0];
const initial = parseConfig(hasDesign ? params : PHOTO_SAMPLES[firstModel.id]?.config || `m=${firstModel.id}`);
let cfg = initial.cfg;
const touched = hasDesign ? initial.touched : new Set();
if (!filteredModels().some(model => model.id === cfg.model)) category = 'todos';
let page = Math.floor(filteredModels().findIndex(model => model.id === cfg.model) / PAGE_SIZE);
let cards = [];
let rooms = [];
let swatchWood = '';
let refreshPhoto = () => {};
const stage = createStage($('#stage'), {
  initialScene: params.get('amb'), initialView: params.get('vista'),
  onViewChange: () => { updateLinks(true); refreshPhoto(); },
  onSceneChange: () => { updateLinks(true); refreshPhoto(); },
});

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
  $('#category-select').innerHTML = CATEGORIES.map(c => `<option value="${c.id}">${esc(c.id === 'todos' ? 'Todos los espacios' : c.label)}</option>`).join('');
  $('#category-select').value = category;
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
  const [min, max] = widthRange(cfg.leaves);
  form.querySelectorAll('[name="width"]').forEach(el => { el.min = String(min); el.max = String(max); });
  for (const el of form.elements) {
    if (!el.name || !(el.name in cfg) || el.name === 'model') continue;
    const value = cfg[el.name];
    if (el.type === 'radio') el.checked = String(value) === el.value;
    else if (el.type === 'checkbox') el.checked = !!value;
    else if (document.activeElement !== el) el.value = String(value);
  }
  form.querySelectorAll('input[name="model"]').forEach(el => { el.checked = el.value === cfg.model; });
  document.querySelectorAll('input[name="wall"]').forEach(el => { el.checked = el.value === cfg.wall; });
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

function configForModel(id) {
  const model = getModel(id);
  const sample = PHOTO_SAMPLES[model.id];
  const next = sample ? parseConfig(sample.config).cfg : defaultConfig(model.id);
  for (const key of touched) if (!DESIGN_KEYS.includes(key)) next[key] = cfg[key];
  if (!touched.has('width')) next.width = defaultWidth(model, next.leaves);
  return normalize(next);
}

function selectModel(id) {
  cfg = configForModel(id);
  DESIGN_KEYS.forEach(key => touched.delete(key));
}

// ---------- Dibujo ----------
function renderSwatches() {
  if (swatchWood === cfg.wood) return;
  swatchWood = cfg.wood;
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

function renderGallery() {
  if ($('#paso-modelo').hidden) return;
  const list = filteredModels();
  const start = page * PAGE_SIZE;
  const visible = list.slice(start, start + PAGE_SIZE);
  if (visible.length !== cards.length || visible.some((model, i) => model.id !== cards[i]?.id)) {
    cards.forEach(card => card.draw?.dispose());
    $('#model-grid').innerHTML = visible.map(model => `<label class="model-card"><input type="radio" name="model" value="${model.id}" aria-label="${model.id} ${esc(model.name)}"><span class="model-thumb" aria-hidden="true"></span><span class="model-meta"><span class="model-code">${model.id}</span><span class="model-name">${esc(model.name)}</span></span></label>`).join('');
    cards = [...$('#model-grid').querySelectorAll('.model-card')].map(label => ({
      id: label.querySelector('input').value, input: label.querySelector('input'), slot: label.querySelector('.model-thumb'),
    }));
  }
  for (const card of cards) {
    const active = card.id === cfg.model;
    card.input.checked = active;
    const base = active ? cfg : configForModel(card.id);
    const room = preferredScene(base, scenesFor(base, rooms));
    const signature = JSON.stringify([base, room?.id]);
    if (signature === card.signature) continue;
    card.signature = signature;
    if (!room || card.roomId !== room.id) {
      card.draw?.dispose();
      card.slot.innerHTML = renderDoor(base, { uid: `t${card.id}`, scene: false, textureBase: TEXTURES });
      card.roomId = room?.id;
      card.draw = room ? mountScene(card.slot, room, { compact: true, focus: .84 }) : null;
    }
    card.draw?.(base);
  }
  $('#models-prev').disabled = page === 0;
  $('#models-next').disabled = start + visible.length === list.length;
  $('#model-count').textContent = `${start + 1}–${start + visible.length} de ${list.length} diseños`;
}

function shareUrl() {
  const url = new URL(location.pathname, location.origin);
  url.search = serializeConfig(cfg);
  if (stage.selectedRoom) url.searchParams.set('amb', stage.selectedRoom);
  if (stage.isStudio) url.searchParams.set('vista', '3d');
  return url.href;
}

function updateLinks(pushUrl) {
  const url = shareUrl();
  const wa = `https://wa.me/${PHONE}?text=${encodeURIComponent(whatsappText(cfg, url))}`;
  $('#send-whatsapp').href = wa;
  $('#send-whatsapp-mobile').href = wa;
  if (pushUrl) {
    const address = new URL(url);
    for (const [key, value] of params) if (key.startsWith('utm_') || key === 'fbclid') address.searchParams.append(key, value);
    history.replaceState(null, '', address);
  }
}

function update({ pushUrl = true } = {}) {
  cfg = normalize(cfg);
  const model = getModel(cfg.model);
  const caps = capabilities(cfg);
  stage.draw({ ...cfg });
  renderGallery();
  renderSwatches();
  syncForm();
  document.querySelectorAll('[data-cap]').forEach(el => {
    el.hidden = el.dataset.cap === 'side' ? cfg.leaves !== 1 || model.track : !caps[el.dataset.cap];
  });
  $('#glass-scope-options').hidden = cfg.glass === 'none';
  $('#fixed-design').hidden = Object.values(caps).some(Boolean);
  $('#wood-note').textContent = `${WOODS[cfg.wood].note}${model.wood === cfg.wood ? '' : ` Para este modelo sugerimos ${WOODS[model.wood].name.toLowerCase()}.`}`;
  $('#stage-code').textContent = `${model.id} · ${CATEGORIES.find(cat => cat.id === model.cat).label}`;
  $('#stage-material').textContent = `${WOODS[cfg.wood].name} · ${FINISHES[cfg.finish].name} · ${cfg.width} × ${cfg.height} cm`;
  $('#design-name').textContent = model.name;
  $('#design-desc').textContent = model.desc;
  $('#design-spec').innerHTML = describeConfig(cfg).map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('');
  updateLinks(pushUrl);
  refreshPhoto();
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

async function planImage(design, textureHref) {
  const svg = renderDoor(design, { uid: 'png', textureHref });
  const [, , vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  const h = 1500;
  const w = Math.round((vw / vh) * h);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', `<svg width="${w}" height="${h}" `))}`;
  await img.decode();
  return img;
}

async function downloadImage() {
  const design = { ...cfg };
  const button = $('#download-image');
  button.disabled = true;
  try {
    const ref = await stage.reference(design);
    const art = ref ? ref.canvas : await planImage(design, await textureData(design.wood));
    const w = art.width;
    const h = art.height;
    const band = 170;
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(w, 1000), height: h + band });
    const g = canvas.getContext('2d');
    g.fillStyle = '#f8f5ee';
    g.fillRect(0, 0, canvas.width, canvas.height);
    const left = (canvas.width - w) / 2;
    g.drawImage(art, left, 0, w, h);
    if (art.dataset.watermarked !== 'true') await drawWatermark(g, left, 0, w, h);
    const model = getModel(design.model);
    g.fillStyle = '#2c211b';
    g.font = '400 46px "Libre Caslon Display", Georgia, serif';
    g.fillText(`${model.name}`, 50, h + 72);
    g.font = '500 24px "DM Sans", Arial, sans-serif';
    g.fillStyle = '#565d36';
    g.fillText(`${designCode(design)} · ${WOODS[design.wood].name} · ${FINISHES[design.finish].name} · ${design.width} × ${design.height} cm`, 50, h + 118);
    g.fillStyle = '#74695d';
    g.fillText('VALDEVEZ · Carpintería a medida · +58 414 033 1941', 50, h + 152);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `valdevez-${designCode(design)}.png` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    status('Imagen descargada.');
  } catch {
    status('No se pudo generar la imagen en este navegador. Usa «Copiar enlace».');
  } finally {
    button.disabled = false;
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
  if (setField(el.name, value)) {
    update();
    if (el.type === 'number') el.value = String(cfg[el.name]);
  }
}

function bindEvents() {
  form.addEventListener('input', event => { if (event.target.type === 'range') onFormChange(event); });
  form.addEventListener('change', event => { if (event.target.type !== 'range') onFormChange(event); });
  form.addEventListener('submit', event => event.preventDefault());
  $('#wall-options').addEventListener('change', event => { if (setField('wall', event.target.value)) update(); });
  $('#category-select').addEventListener('change', event => {
    category = event.target.value;
    page = 0;
    renderGallery();
  });
  $('#models-prev').addEventListener('click', () => { page--; renderGallery(); });
  $('#models-next').addEventListener('click', () => { page++; renderGallery(); });
  const tabs = [...form.querySelectorAll('[role="tab"]')];
  const selectTab = tab => {
    for (const item of tabs) {
      const active = item === tab;
      item.setAttribute('aria-selected', String(active));
      item.tabIndex = active ? 0 : -1;
      document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
    }
    renderGallery();
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const target = { ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      selectTab(tabs[target]);
      tabs[target].focus();
    });
  });
  const jump = $('#jump-design');
  let jumpTarget = form;
  new IntersectionObserver(([entry]) => {
    jumpTarget = entry.isIntersecting || entry.boundingClientRect.top > 0 ? form : $('#stage');
    jump.textContent = jumpTarget === form ? 'Personalizar' : 'Ver mi puerta';
  }, { threshold: 0, rootMargin: '-20% 0px 0px' }).observe($('#stage'));
  jump.addEventListener('click', () => {
    jumpTarget.focus({ preventScroll: true });
    jumpTarget.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  $('#copy-link').addEventListener('click', copyLink);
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
update({ pushUrl: false });
loadScenes().then(list => { rooms = list; renderGallery(); updateLinks(false); refreshPhoto(); });
refreshPhoto = initAiPhoto({
  button: $('#ai-photo'),
  dialog: $('#ai-dialog'),
  getCfg: () => ({ ...cfg }),
  getInputs: c => stage.aiInputs(c),
  getQuoteUrl: () => $('#send-whatsapp').href,
  getSample: () => stage.photoSample(cfg),
  serialize: serializeConfig,
  filename: c => `valdevez-${designCode(c)}`,
});
