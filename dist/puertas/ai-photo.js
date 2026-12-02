// "Foto realista con IA": envía la vista actual (puerta en el ambiente o en 3D) al backend,
// que la mejora con un modelo de imagen respetando el diseño. Solo aparece si el backend tiene IA activa.

/**
 * Dirección de la API (servicio aparte, ver api/). En producción sale de <meta name="valdevez-api">;
 * en local (localhost/127.0.0.1) se usa la API local en el puerto 8787.
 */
export function apiBase(loc = location, doc = document) {
  if (['localhost', '127.0.0.1'].includes(loc.hostname)) return `${loc.protocol}//${loc.hostname}:8787`;
  return (doc.querySelector('meta[name="valdevez-api"]')?.content || '').replace(/\/+$/, '');
}

export async function initAiPhoto({ button, dialog, getCfg, getInputs, serialize, filename }) {
  const API = apiBase();
  if (!API) return;
  try {
    const res = await fetch(`${API}/api/ai/status`, { headers: { Accept: 'application/json' } });
    if (!res.ok || !(await res.json()).enabled) return;
  } catch {
    return;
  }
  button.hidden = false;
  const view = dialog.querySelector('[data-ai-view]');
  const note = dialog.querySelector('[data-ai-note]');
  const download = dialog.querySelector('[data-ai-download]');
  dialog.querySelector('[data-ai-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  let busy = false;
  button.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    button.disabled = true;
    const cfg = getCfg();
    let scene = null;
    dialog.dataset.state = 'loading';
    view.innerHTML = '<div class="ai-loading" role="status"><span class="ai-spinner" aria-hidden="true"></span><strong>Creando tu foto realista…</strong><span>Estamos construyendo y fotografiando tu puerta. Puede tardar hasta un minuto.</span></div>';
    note.textContent = '';
    download.hidden = true;
    dialog.showModal();
    try {
      const inputs = await getInputs(cfg);
      if (!inputs) throw new Error('Elige la vista «Ambientes» o «3D con medidas» para crear la foto.');
      scene = inputs.scene;
      const image = inputs.image.toDataURL('image/jpeg', 0.86);
      const door = inputs.door.toDataURL('image/jpeg', 0.9);
      const res = await fetch(`${API}/api/ai/foto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product: 'puertas', config: serialize(cfg), scene: scene.id, image, door }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.image) throw new Error(data.error || 'No pudimos crear la foto ahora.');
      dialog.dataset.state = 'done';
      const img = new Image();
      img.alt = `Foto realista de tu puerta en ${scene.name.toLowerCase()}`;
      img.src = data.image;
      view.replaceChildren(img);
      note.textContent = 'Foto generada con IA a partir de tu diseño. Es una imagen referencial: los detalles finales se confirman con el maestro carpintero.';
      download.href = data.image;
      download.download = `${filename(cfg)}-${scene.id}-foto.${data.image.startsWith('data:image/png') ? 'png' : 'jpg'}`;
      download.hidden = false;
    } catch (error) {
      dialog.dataset.state = 'error';
      view.innerHTML = '';
      const p = Object.assign(document.createElement('p'), { className: 'ai-error', textContent: error.message || 'No pudimos crear la foto ahora.' });
      view.append(p);
    } finally {
      busy = false;
      button.disabled = false;
    }
  });
}
