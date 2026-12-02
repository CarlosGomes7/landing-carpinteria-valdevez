// Escenario del configurador: ambientes fotográficos (3 escenas), vista 3D con medidas o plano.
import { loadScenes, scenesFor, mountScene, sceneCanvas, textureData, scenePlate, doorElevation } from './scenes.js';
import { mountDoor3d } from './door3d.js';

export function createStage(root) {
  const main = root.querySelector('#scene-main');
  const strip = root.querySelector('#scene-strip');
  const studioHost = root.querySelector('#studio-view');
  const buttons = root.querySelectorAll('.cfg-view-toggle button');
  const zoomBtn = root.querySelector('#scene-zoom');
  const FOCUS = 0.8; // la puerta ocupa el 80 % del alto de la foto principal
  let focusOn = true;
  let view = root.dataset.view || 'photo';
  let scenes = [];
  let set = [];
  let active = 0;
  let drawMain = null;
  let drawThumbs = [];
  let studio = null;
  let key = '';
  let lastCfg = null;
  let frame = 0;

  function setView(next) {
    view = next === 'photo' && !scenes.length ? 'studio' : next;
    root.dataset.view = view;
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view === 'studio' && !studio) studio = mountDoor3d(studioHost);
    if (lastCfg) draw(lastCfg);
  }
  buttons.forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
  zoomBtn?.addEventListener('click', () => {
    focusOn = !focusOn;
    drawMain?.setFocus(focusOn);
    zoomBtn.setAttribute('aria-pressed', String(!focusOn));
    zoomBtn.querySelector('span').textContent = focusOn ? 'Ver ambiente completo' : 'Acercar a la puerta';
  });

  function build(list) {
    set = list;
    active = Math.min(active, list.length - 1);
    drawMain = mountScene(main, set[active], { focus: FOCUS });
    drawMain.setFocus(focusOn);
    main.setAttribute('aria-label', `Tu puerta en: ${set[active].name}`);
    strip.innerHTML = '';
    drawThumbs = set.map((scene, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-thumb';
      btn.setAttribute('aria-pressed', String(i === active));
      const preview = document.createElement('span');
      preview.className = 'scene-thumb-view';
      const label = Object.assign(document.createElement('span'), { className: 'scene-thumb-name', textContent: scene.name });
      btn.append(preview, label);
      btn.addEventListener('click', () => { active = i; key = ''; draw(lastCfg); });
      strip.append(btn);
      return mountScene(preview, scene, { compact: true });
    });
  }

  function paint() {
    frame = 0;
    const cfg = lastCfg;
    if (!cfg) return;
    if (view === 'studio') { studio.draw(cfg); return; }
    if (view !== 'photo' || !scenes.length) return;
    const list = scenesFor(cfg, scenes);
    const k = `${list.map(s => s.id).join()}|${active}`;
    if (k !== key) { key = k; build(list); }
    drawMain(cfg);
    drawThumbs.forEach(fn => fn(cfg));
  }

  /** Redibuja como máximo una vez por cuadro (los deslizadores disparan muchos eventos). */
  function draw(cfg) {
    lastCfg = cfg;
    if (!frame) frame = requestAnimationFrame(paint);
  }

  loadScenes().then(list => {
    scenes = list;
    setView(view);
  });

  return {
    draw,
    get view() { return view; },
    activeScene: () => set[active],
    /** Imagen de la vista actual (ambiente o 3D) para la foto con IA o la descarga; null en la vista de plano. */
    async reference(cfg) {
      if (view === 'studio') return { scene: { id: 'estudio', name: 'Estudio 3D' }, canvas: await studio.snapshot() };
      if (view === 'photo' && set[active]) return { scene: set[active], canvas: await sceneCanvas(set[active], cfg, await textureData(cfg.wood)) };
      return null;
    },
    /** Imágenes para la foto con IA: el ambiente vacío (o la maqueta 3D) y el alzado exacto de la puerta. */
    async aiInputs(cfg) {
      if (view === 'studio') return { scene: { id: 'estudio', name: 'Estudio 3D' }, image: await studio.snapshot(), door: await doorElevation(cfg) };
      if (view === 'photo' && set[active]) return { scene: set[active], image: await scenePlate(set[active]), door: await doorElevation(cfg) };
      return null;
    },
  };
}
