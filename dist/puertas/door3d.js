// Vista 3D de producto: la puerta flota en un estudio, girada para mostrar su espesor, con sombra y cotas.
// Three.js y el visor de respaldo comparten el encuadre, las cotas y la captura de descarga.
import { getModel, FINISHES } from './catalog.js';
import { doorSurface, surfaceKey, textureData } from './scenes.js';

export const thicknessOf = cfg => (getModel(cfg.model).cat === 'entrada' ? 5.5 : 4.5);
const loadImage = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

const edgeTextures = new Map();
let lastSurface, lastBitmap;

async function doorAssets(cfg) {
  if (!edgeTextures.has(cfg.wood)) {
    const image = textureData(cfg.wood).then(loadImage).catch(error => {
      edgeTextures.delete(cfg.wood);
      throw error;
    });
    edgeTextures.set(cfg.wood, image);
  }
  const [surface, wood] = await Promise.all([doorSurface(cfg), edgeTextures.get(cfg.wood)]);
  // El SVG puede tener decenas de paneles y filtros. Durante el giro solo se muestrean píxeles.
  if (surface !== lastSurface) {
    const bitmap = Object.assign(document.createElement('canvas'), { width: surface.width, height: surface.height });
    bitmap.getContext('2d').drawImage(surface, 0, 0);
    lastSurface = surface;
    lastBitmap = bitmap;
  }
  return { front: lastBitmap, wood };
}

export function drawDoor3d(g, cw, ch, cfg, assets, angle, dpr = 1, zoom = 1) {
  const W = cfg.width;
  const H = cfg.height;
  const T = thicknessOf(cfg);
  const th = (angle * Math.PI) / 180;
  const sin = Math.sin(th), cos = Math.cos(th);
  // Dejamos sitio para las cotas en píxeles, también al pasar de una tarjeta a pantalla completa.
  const fontPx = Math.round(Math.max(12.5 * dpr, Math.min(ch * .025, 18 * dpr)));
  const D = Math.max(W, H) * 3.2;
  const nearDepth = (Math.abs(sin) * (W + 18) + Math.abs(cos) * T) / 2;
  const fitWidth = Math.max(cw * .35, cw - 9 * fontPx) / (W + 18);
  const fitHeight = Math.max(ch * .4, ch - 3.6 * fontPx) / (H + 14);
  const f = Math.min(fitWidth, fitHeight) * (D - nearDepth) * zoom;
  const cx = cw / 2, cy = ch / 2 - fontPx * .25;
  const product = assets.engine?.render(cfg, assets.prepared, {
    width: cw, height: ch, distance: D, focal: f, centerY: cy, angle, thickness: T,
  });
  const proj = ([x, y, z]) => {
    const depth = z - T / 2;
    const scale = f / (D - x * sin + depth * cos);
    return [cx + (x * cos + depth * sin) * scale, cy + y * scale];
  };

  // Fondo de estudio y piso
  const bg = g.createRadialGradient(cx, ch * 0.4, ch * 0.1, cx, ch * 0.45, ch * 0.95);
  bg.addColorStop(0, '#f7f2ea');
  bg.addColorStop(1, '#d8cebf');
  g.fillStyle = bg;
  g.fillRect(0, 0, cw, ch);
  const floorY = proj([0, H / 2 + 14, 0])[1];
  const fl = g.createLinearGradient(0, floorY - ch * 0.05, 0, ch);
  fl.addColorStop(0, 'rgba(120,100,80,0)');
  fl.addColorStop(1, 'rgba(120,100,80,.16)');
  g.fillStyle = fl;
  g.fillRect(0, floorY - ch * 0.05, cw, ch);

  // Sombra en el piso (la puerta flota unos centímetros)
  const [sx] = proj([0, H / 2, T / 2]);
  const sw = Math.abs(proj([W / 2, H / 2, 0])[0] - proj([-W / 2, H / 2, 0])[0]) * 0.62 + 30;
  const shadow = g.createRadialGradient(sx, floorY, 4, sx, floorY, sw);
  shadow.addColorStop(0, 'rgba(40,28,18,.42)');
  shadow.addColorStop(0.55, 'rgba(40,28,18,.14)');
  shadow.addColorStop(1, 'rgba(40,28,18,0)');
  g.save();
  g.translate(sx, floorY);
  g.scale(1, 0.16);
  g.translate(-sx, -floorY);
  g.fillStyle = shadow;
  g.beginPath();
  g.arc(sx, floorY, sw, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Cara visible del canto (derecho o izquierdo) y frente: la imagen se dibuja por franjas verticales
  // (perspectiva) y la sombra va encima como un único degradado, para que no queden rayas entre franjas.
  const strips = (img, sx0, sw0, at, n) => {
    // En el reverso, también se invierte el contenido de cada franja (incluido el herraje).
    const direction = at(1)[0] < at(0)[0] ? -1 : 1;
    g.save();
    g.scale(direction, 1);
    let q0 = at(0);
    for (let i = 0; i < n; i++) {
      const a = i / n;
      const b = (i + 1) / n;
      const q1 = at(b);
      const top = Math.min(q0[1], q1[1]);
      const bot = Math.max(q0[2], q1[2]);
      g.drawImage(img, sx0 + sw0 * a, 0, sw0 / n, img.height, q0[0] * direction, top, Math.abs(q1[0] - q0[0]) + 0.6, bot - top);
      q0 = q1;
    }
    g.restore();
  };
  const shadeFace = (corners, from, to) => {
    const [tl, tr, br, bl] = corners.map(proj);
    const grad = g.createLinearGradient(tl[0], 0, tr[0], 0);
    grad.addColorStop(0, `rgba(20,12,6,${from})`);
    grad.addColorStop(1, `rgba(20,12,6,${to})`);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(tl[0], tl[1]); g.lineTo(tr[0], tr[1]); g.lineTo(br[0], br[1]); g.lineTo(bl[0], bl[1]);
    g.closePath();
    g.fill();
  };
  const column = (x, z) => {
    const [screenX, top] = proj([x, -H / 2, z]);
    return [screenX, top, 2 * cy - top];
  };
  // Visibilidad según la posición de la cámara respecto a las cuatro caras verticales.
  const edgeX = sin >= 0 ? W / 2 : -W / 2;
  const edgeVisible = Math.abs(D * sin) > W / 2;
  const faceZ = cos >= 0 ? 0 : T;
  const faceVisible = Math.abs(D * cos) > T / 2;
  const drawEdge = () => {
    strips(assets.wood, 0, assets.wood.width * 0.08, u => column(edgeX, u * T), 12);
    const edge = [[edgeX, -H / 2, 0], [edgeX, -H / 2, T], [edgeX, H / 2, T], [edgeX, H / 2, 0]];
    const finish = FINISHES[cfg.finish];
    if (finish.color) {
      const [first, ...rest] = edge.map(proj);
      g.save();
      g.fillStyle = finish.color;
      g.globalAlpha = finish.type === 'paint' ? .9 : Math.min(.9, finish.amount * 1.25);
      if (finish.type === 'tint') g.globalCompositeOperation = 'multiply';
      g.beginPath(); g.moveTo(first[0], first[1]);
      rest.forEach(([x, y]) => g.lineTo(x, y));
      g.closePath(); g.fill(); g.restore();
    }
    shadeFace(edge, 0.24, 0.38);
  };
  if (product) g.drawImage(product, 0, 0);
  else if (edgeVisible) drawEdge();
  if (!product && faceVisible) {
    strips(assets.front, 0, assets.front.width, u => column(-W / 2 + u * W, faceZ), Math.max(60, Math.round(W * 1.6)));
    const shade = Math.abs(sin) * .15;
    shadeFace([[-W / 2, -H / 2, faceZ], [W / 2, -H / 2, faceZ], [W / 2, H / 2, faceZ], [-W / 2, H / 2, faceZ]], sin >= 0 ? shade : 0, sin >= 0 ? 0 : shade);
  }

  // Arista de luz entre frente y canto
  if (!product && edgeVisible && faceVisible) {
    const a = proj([edgeX, -H / 2, faceZ]);
    const b = proj([edgeX, H / 2, faceZ]);
    g.strokeStyle = 'rgba(255,240,220,.35)';
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }

  // Cotas
  const ink = '#4a4038';
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.lineWidth = Math.max(dpr, ch / 700);
  g.font = `500 ${fontPx}px "DM Sans", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const dimLine = (p, q, label, offset) => {
    const a = proj(p);
    const b = proj(q);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const nx = -Math.sin(ang) * 6;
    const ny = Math.cos(ang) * 6;
    g.beginPath();
    g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
    g.moveTo(a[0] - nx, a[1] - ny); g.lineTo(a[0] + nx, a[1] + ny);
    g.moveTo(b[0] - nx, b[1] - ny); g.lineTo(b[0] + nx, b[1] + ny);
    g.stroke();
    const mx = (a[0] + b[0]) / 2 + offset[0];
    const my = (a[1] + b[1]) / 2 + offset[1];
    const tw = g.measureText(label).width + fontPx * 0.8;
    g.fillStyle = 'rgba(247,242,234,.92)';
    g.fillRect(mx - tw / 2, my - fontPx * 0.75, tw, fontPx * 1.5);
    g.fillStyle = ink;
    g.fillText(label, mx, my);
  };
  const cm = n => `${String(n).replace('.', ',')} cm`;
  const farX = -edgeX;
  const farSide = proj([farX, 0, faceZ])[0] < cx ? -1 : 1;
  const heightX = farX + Math.sign(farX) * 9;
  dimLine([-W / 2, H / 2 + 7, faceZ], [W / 2, H / 2 + 7, faceZ], cm(W), [0, fontPx * 1.1]);
  dimLine([heightX, -H / 2, faceZ], [heightX, H / 2, faceZ], cm(H), [farSide * fontPx * 2.3, 0]);
  if (edgeVisible) dimLine([edgeX, -H / 2 - 6, 0], [edgeX, -H / 2 - 6, T], cm(T), [-farSide * fontPx * 2.2, -fontPx * 0.6]);
}

/** Monta la vista interactiva en `host` (arrastrar para girar, doble clic para volver al ángulo inicial). */
export function mountDoor3d(host) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  canvas.className = 'door3d-canvas';
  canvas.setAttribute('role', 'img');
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Tu puerta en 3D con sus medidas. Arrastra o usa las flechas para girarla. Inicio restablece la vista.');
  const hint = Object.assign(document.createElement('span'), { className: 'door3d-hint', textContent: 'Arrastra para girar' });
  const simple = Object.assign(document.createElement('span'), {
    className: 'door3d-mode', textContent: 'Vista simplificada', hidden: true,
    title: 'La puerta se muestra en modo compatible. Puedes girarla y acercarla.',
  });
  const viewport = Object.assign(document.createElement('div'), { className: 'door3d-surface' });
  viewport.replaceChildren(canvas, hint, simple);
  const controls = Object.assign(document.createElement('div'), { className: 'door3d-controls' });
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Controles de vista 3D');
  const button = (label, sign) => {
    const element = Object.assign(document.createElement('button'), { type: 'button', textContent: sign, title: label });
    element.setAttribute('aria-label', label);
    controls.append(element);
    return element;
  };
  const turnLeft = button('Girar la puerta a la izquierda', '↶'), turnRight = button('Girar la puerta a la derecha', '↷');
  const zoomOut = button('Alejar la puerta', '−'), zoomIn = button('Acercar los detalles', '+');
  const center = button('Restablecer ángulo y acercamiento', 'Restablecer');
  zoomOut.disabled = true;
  host.replaceChildren(viewport, controls);
  const START = 26;
  let angle = START;
  const zooms = [1, 1.45, 2];
  let zoom = 0;
  let cfg = null;
  let assets = null;
  let assetsRequest;
  let frame = 0;
  let fallback = false, pending = null, wanted = null;
  const studio = import('./studio-three.js').then(m => m.createStudio(useCanvas)).catch(() => null);

  function useCanvas() {
    if (fallback) return;
    fallback = true;
    pending = null;
    if (wanted) viewer.draw(wanted).catch(() => {});
  }
  function prepare(design) {
    const key = surfaceKey(design);
    if (pending?.key === key) return pending.promise;
    const promise = studio.then(async engine => {
      if (engine?.available && !fallback) {
        try {
          const prepared = await engine.prepare(design);
          if (engine.available && !fallback) return { engine, prepared };
        }
        catch { /* En un navegador sin los recursos 3D se conserva el visor local. */ }
      }
      return doorAssets(design);
    }).catch(error => {
      if (pending?.promise === promise) pending = null;
      throw error;
    });
    pending = { key, promise };
    return promise;
  }

  const paint = () => {
    frame = 0;
    if (!cfg || !assets) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    if (!w || !h) return;
    const width = Math.round(w * dpr), height = Math.round(h * dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    try {
      drawDoor3d(context, width, height, cfg, assets, angle, dpr, zooms[zoom]);
      const renderer = assets.engine ? 'three' : 'canvas';
      if (host.dataset.renderer !== renderer) {
        host.dataset.renderer = renderer;
        simple.hidden = renderer === 'three';
      }
    } catch (error) {
      if (!assets.engine) throw error;
      useCanvas();
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
  new ResizeObserver(schedule).observe(viewport);
  function setZoom(index) {
    zoom = Math.max(0, Math.min(zooms.length - 1, index));
    zoomOut.disabled = zoom === 0;
    zoomIn.disabled = zoom === zooms.length - 1;
    schedule();
  }
  zoomOut.addEventListener('click', () => setZoom(zoom - 1));
  zoomIn.addEventListener('click', () => setZoom(zoom + 1));
  function reset() { angle = START; setZoom(0); }
  function turn(degrees) {
    angle = (angle + degrees) % 360;
    hint.hidden = true;
    schedule();
  }
  turnLeft.addEventListener('click', () => turn(-15));
  turnRight.addEventListener('click', () => turn(15));
  center.addEventListener('click', reset);
  canvas.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Home') return reset();
    turn(e.key === 'ArrowLeft' ? -15 : 15);
  });

  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (drag || !e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX };
  });
  canvas.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId || e.clientX === drag.x || !viewport.clientWidth) return;
    turn((e.clientX - drag.x) * 240 / viewport.clientWidth);
    drag.x = e.clientX;
  });
  const end = e => { if (drag?.id === e.pointerId) drag = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);
  canvas.addEventListener('dblclick', reset);

  const viewer = {
    async draw(next) {
      wanted = next;
      const request = prepare(next);
      assetsRequest = request;
      const loaded = await request;
      if (request !== assetsRequest) return;
      cfg = next;
      assets = loaded;
      schedule();
    },
    /** Imagen 4:3 de la vista actual, para la foto con IA o la descarga. */
    async snapshot(design) {
      const width = 1280;
      const currentAngle = angle, currentZoom = zooms[zoom];
      const c = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * 3) / 4) });
      const current = await prepare(design);
      const g = c.getContext('2d');
      try { drawDoor3d(g, c.width, c.height, design, current, currentAngle, 1, currentZoom); }
      catch (error) {
        if (!current.engine) throw error;
        useCanvas();
        drawDoor3d(g, c.width, c.height, design, await doorAssets(design), currentAngle, 1, currentZoom);
      }
      return c;
    },
  };
  return viewer;
}
