// Las muestras preparadas se abren al instante. Otras configuraciones usan la API de fotos.
import { WATERMARK } from './watermark.js';

let sealImage;
export async function drawWatermark(context, x, y, width, height) {
  if (!sealImage) {
    const img = new Image();
    img.src = `/puertas/${WATERMARK.file}`;
    sealImage = img.decode().then(() => img).catch(error => { sealImage = undefined; throw error; });
  }
  const seal = await sealImage;
  const w = Math.min(width, height) * WATERMARK.width;
  const h = w * seal.naturalHeight / seal.naturalWidth;
  context.drawImage(seal, x + (width - w) / 2, y + height * WATERMARK.centerY - h / 2, w, h);
}

// Compatibilidad durante un despliegue con la API anterior: la foto también sale sellada.
async function brandLegacyPhoto(source) {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  await drawWatermark(ctx, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

export function apiBase(loc = location, doc = document) {
  if (['localhost', '127.0.0.1'].includes(loc.hostname)) return `${loc.protocol}//${loc.hostname}:8787`;
  return (doc.querySelector('meta[name="valdevez-api"]')?.content || '').replace(/\/+$/, '');
}

export function initAiPhoto({ button, dialog, getCfg, getInputs, getSample, getQuoteUrl, serialize, filename }) {
  const api = apiBase();
  const view = dialog.querySelector('[data-ai-view]');
  const note = dialog.querySelector('[data-ai-note]');
  const actions = dialog.querySelector('[data-ai-actions]');
  const download = dialog.querySelector('[data-ai-download]');
  const quote = dialog.querySelector('[data-ai-quote]');
  let enabled = false;
  const refresh = () => { button.hidden = !enabled && !getSample(); };
  refresh();
  if (api) {
    fetch(`${api}/api/ai/status`, { headers: { Accept: 'application/json' } })
      .then(async res => { enabled = res.ok && (await res.json()).enabled; refresh(); })
      .catch(() => { /* Las muestras locales siguen disponibles. */ });
  }

  dialog.querySelector('[data-ai-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  async function generate(cfg) {
    const inputs = await getInputs(cfg);
    if (!inputs) throw Error('Elige un ambiente o la vista 3D para crear la foto.');
    const res = await fetch(`${api}/api/ai/foto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product: 'puertas', config: serialize(cfg), scene: inputs.scene.id,
        image: inputs.image.toDataURL('image/jpeg', .86), door: inputs.door.toDataURL('image/jpeg', .9),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.image) throw Error(data.error || 'No pudimos crear la foto ahora.');
    const src = data.watermarked === true ? data.image : await brandLegacyPhoto(data.image);
    const ext = src.startsWith('data:image/webp') ? 'webp' : src.startsWith('data:image/png') ? 'png' : 'jpg';
    return { src, scene: inputs.scene.id, ext };
  }

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    const cfg = getCfg();
    const sample = getSample();
    quote.href = getQuoteUrl();
    actions.hidden = true;
    download.removeAttribute('href');
    note.textContent = '';
    dialog.dataset.state = 'loading';
    view.innerHTML = `<div class="ai-loading" role="status"><span class="ai-spinner" aria-hidden="true"></span><strong>${sample ? 'Abriendo tu foto…' : 'Creando tu foto realista…'}</strong></div>`;
    dialog.showModal();
    try {
      const photo = sample ? { src: sample.src, scene: sample.room, ext: 'webp' } : await generate(cfg);
      const img = new Image();
      img.alt = `Vista fotográfica de la puerta ${cfg.model} en el ambiente elegido`;
      img.src = photo.src;
      await img.decode();
      view.replaceChildren(img);
      dialog.dataset.format = img.naturalWidth > img.naturalHeight ? 'landscape' : 'portrait';
      dialog.dataset.state = 'done';
      note.textContent = 'Imagen de referencia generada con IA. La cotización incluye el modelo, los materiales y las medidas que elegiste.';
      download.href = photo.src;
      download.download = `${filename(cfg)}-${photo.scene}-foto.${photo.ext}`;
      actions.hidden = false;
    } catch (error) {
      dialog.dataset.state = 'error';
      view.replaceChildren(Object.assign(document.createElement('p'), { className: 'ai-error', textContent: error.message || 'No pudimos abrir la foto ahora.' }));
    } finally {
      button.disabled = false;
    }
  });
  return refresh;
}
