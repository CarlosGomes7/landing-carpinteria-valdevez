// El visor comparte la configuración y el encuadre con las descargas.
import { WALLS } from './catalog.js';
import { renderDoor } from './render.js';
import { floorColor } from './render-parts.js';
import { matchingSample } from './samples.js';
import { loadScenes, scenesFor, preferredScene, mountScene, sceneCanvas, scenePlate, doorElevation, TEXTURES } from './scenes.js';
import { mountDoor3d } from './door3d.js';

const ZOOM = [0, .84, 1.65];
const SHORT_NAMES = { entrada: 'Entrada', 'casa-doble': 'Entrada', 'reuniones-doble': 'Reuniones' };

function enableFullscreen(view, dialog) {
  const slot = view.parentElement, button = view.querySelector('.cfg-expand');
  const label = button.querySelector('span'), icon = button.querySelector('use');
  let expanded = false, requesting = false;
  function sync() {
    const next = document.fullscreenElement === view || dialog.open;
    if (next === expanded) return;
    expanded = next;
    view.classList.toggle('is-expanded', expanded);
    label.textContent = expanded ? 'Salir de pantalla completa' : 'Pantalla completa';
    icon.setAttribute('href', expanded ? '#collapse' : '#expand');
    button.setAttribute('aria-expanded', String(expanded));
    button.focus({ preventScroll: true });
  }
  document.addEventListener('fullscreenchange', sync);
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    dialog.before(view);
    slot.style.removeProperty('min-height');
    sync();
  });
  button.addEventListener('click', async () => {
    if (requesting) return;
    if (dialog.open) { dialog.close(); return; }
    if (document.fullscreenElement === view) { await document.exitFullscreen().catch(() => {}); return; }
    requesting = true;
    try {
      if (document.fullscreenEnabled && view.requestFullscreen) {
        try { await view.requestFullscreen(); sync(); return; }
        catch { /* Los móviles y páginas incrustadas también pueden ampliar el visor dentro de la página. */ }
      }
      // Mantenemos el mismo visor y reservamos su espacio para volver al mismo lugar.
      slot.style.minHeight = `${view.offsetHeight}px`;
      dialog.showModal();
      dialog.append(view);
      sync();
    } finally { requesting = false; }
  });
}

export function createStage(root, { initialScene, initialView, onSceneChange, onViewChange } = {}) {
  const main = root.querySelector('#scene-main');
  const strip = root.querySelector('#scene-strip');
  const preview = root.querySelector('#door-preview');
  const buttons = root.querySelectorAll('.cfg-view-toggle button');
  const zoomOut = root.querySelector('#zoom-out');
  const zoomIn = root.querySelector('#zoom-in');
  let zoom = 1;
  let view = root.dataset.view;
  let scenes = [];
  let preferredId = initialScene;
  let roomId, drawMain, studio, lastCfg;
  let thumbs = [];
  let frame = 0;
  enableFullscreen(root.querySelector('#stage-visual'), root.querySelector('.cfg-display-dialog'));

  function setView(next) {
    view = next;
    root.dataset.view = view;
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view === 'studio' && !studio) studio = mountDoor3d(root.querySelector('#studio-view'));
    if (lastCfg) draw(lastCfg);
    if (lastCfg) onViewChange?.();
  }
  buttons.forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
  function setZoom(value) {
    zoom = Math.max(0, Math.min(ZOOM.length - 1, value));
    zoomOut.disabled = zoom === 0;
    zoomIn.disabled = zoom === ZOOM.length - 1;
    drawMain?.setFocus(ZOOM[zoom]);
  }
  zoomOut.addEventListener('click', () => setZoom(zoom - 1));
  zoomIn.addEventListener('click', () => setZoom(zoom + 1));

  function selectedScene(cfg) {
    const list = scenesFor(cfg, scenes);
    return list.find(s => s.id === preferredId) || preferredScene(cfg, list);
  }

  function buildStrip(list) {
    thumbs.forEach(item => item.draw.dispose());
    strip.replaceChildren();
    thumbs = list.map(scene => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-thumb';
      btn.setAttribute('aria-label', scene.name);
      const preview = Object.assign(document.createElement('span'), { className: 'scene-thumb-view' });
      preview.setAttribute('aria-hidden', 'true');
      const label = Object.assign(document.createElement('span'), { className: 'scene-thumb-name', textContent: SHORT_NAMES[scene.id] || scene.name });
      btn.append(preview, label);
      strip.append(btn);
      btn.addEventListener('click', () => {
        preferredId = scene.id;
        draw(lastCfg);
        onSceneChange?.();
      });
      return { scene, btn, draw: mountScene(preview, scene, { compact: true }) };
    });
  }

  function fitPlan() {
    const floor = preview.querySelector('[data-floor]');
    if (floor && preview.clientHeight) preview.style.setProperty('--floor-h', `${preview.getBoundingClientRect().bottom - floor.getBoundingClientRect().top}px`);
  }
  new ResizeObserver(fitPlan).observe(preview);

  function paint() {
    frame = 0;
    const cfg = lastCfg;
    if (!cfg) return;
    if (view === 'plan') {
      const wall = WALLS[cfg.wall].color;
      preview.style.setProperty('--wall', wall);
      preview.style.setProperty('--floor', floorColor(wall));
      preview.innerHTML = renderDoor(cfg, { uid: 'plan', textureBase: TEXTURES });
      fitPlan();
      return;
    }
    if (view === 'studio') {
      studio.draw(cfg).catch(() => { if (view === 'studio' && lastCfg === cfg) setView('plan'); });
      return;
    }
    const list = scenesFor(cfg, scenes);
    if (!list.length) return;
    const scene = selectedScene(cfg);
    if (thumbs[0]?.scene.id !== list[0].id) buildStrip(list);
    if (roomId !== scene.id) {
      drawMain?.dispose();
      roomId = scene.id;
      main.replaceChildren();
      drawMain = mountScene(main, scene, { focus: ZOOM[zoom], onError: () => setView('plan') });
    }
    main.setAttribute('aria-label', `Tu puerta en ${scene.name.toLowerCase()}`);
    drawMain(cfg);
    for (const item of thumbs) {
      item.btn.setAttribute('aria-pressed', String(item.scene === scene));
      item.draw(cfg);
    }
  }
  function draw(cfg) {
    lastCfg = cfg;
    if (!frame) frame = requestAnimationFrame(paint);
  }

  if (initialView === '3d') setView('studio');
  loadScenes().then(list => {
    scenes = list;
    if (!list.length) {
      root.querySelector('[data-view="photo"]').disabled = true;
      if (view === 'photo') setView('studio');
    }
    if (lastCfg) draw(lastCfg);
  });

  return {
    draw,
    get isStudio() { return view === 'studio'; },
    photoSample(cfg) {
      const photo = matchingSample(cfg);
      return view === 'photo' && photo && selectedScene(cfg)?.id === photo.room ? photo : null;
    },
    get selectedRoom() { return preferredId && lastCfg ? selectedScene(lastCfg)?.id : null; },
    async reference(cfg) {
      if (view === 'studio') return { canvas: await studio.snapshot(cfg) };
      const scene = selectedScene(cfg);
      if (view !== 'photo' || !scene) return null;
      const width = 1400;
      const height = Math.round(width * (main.clientHeight / main.clientWidth || .75));
      return { canvas: await sceneCanvas(scene, cfg, { width, height, focus: ZOOM[zoom] }) };
    },
    async aiInputs(cfg) {
      const scene = view === 'studio' ? { id: 'estudio', name: 'Estudio 3D' } : selectedScene(cfg);
      if (!scene || view === 'plan') return null;
      const [image, door] = await Promise.all([
        view === 'studio' ? studio.snapshot(cfg) : scenePlate(scene, cfg), doorElevation(cfg),
      ]);
      return { scene, image, door };
    },
  };
}
