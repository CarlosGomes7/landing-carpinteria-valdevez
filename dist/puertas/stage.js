// Escenario del configurador: vista en ambientes fotográficos (3 escenas) o plano con medidas.
import { loadScenes, scenesFor, mountScene } from './scenes.js';

export function createStage(root) {
  const main = root.querySelector('#scene-main');
  const strip = root.querySelector('#scene-strip');
  const buttons = root.querySelectorAll('.cfg-view-toggle button');
  let view = root.dataset.view || 'photo';
  let scenes = [];
  let set = [];
  let active = 0;
  let drawMain = null;
  let drawThumbs = [];
  let key = '';
  let lastCfg = null;
  let frame = 0;

  function setView(next) {
    view = scenes.length ? next : 'plan';
    root.dataset.view = view;
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (lastCfg) draw(lastCfg);
  }
  buttons.forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));

  function build(list) {
    set = list;
    active = Math.min(active, list.length - 1);
    drawMain = mountScene(main, set[active]);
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
    if (view !== 'photo' || !scenes.length || !cfg) return;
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
  };
}
