// Vista 3D de producto: la puerta flota en un estudio, girada para mostrar su espesor, con sombra y cotas.
// Proyección en perspectiva real (giro sobre el eje vertical) dibujada en canvas por franjas verticales.
import { getModel, FINISHES } from './catalog.js';
import { doorSurface, textureData } from './scenes.js';

export const thicknessOf = cfg => (getModel(cfg.model).cat === 'entrada' ? 5.5 : 4.5);
const loadImage = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

/** Rasteriza la cara frontal (con textura y relieve) y la textura para el canto. */
async function doorAssets(cfg) {
  const [front, wood] = await Promise.all([doorSurface(cfg), textureData(cfg.wood).then(loadImage)]);
  return { front, wood };
}

/**
 * Dibuja la escena en un contexto 2D de tamaño (cw, ch).
 * @param {number} angle giro en grados (positivo = se ve el canto derecho)
 * @param {number} dpr densidad de píxeles, para que las cotas tengan un tamaño legible en pantalla
 */
export function drawDoor3d(g, cw, ch, cfg, assets, angle, dpr = 1) {
  const W = cfg.width;
  const H = cfg.height;
  const T = thicknessOf(cfg);
  const th = (angle * Math.PI) / 180;
  const D = Math.max(W, H) * 3.2;
  const f = Math.min(ch * .67 / H, cw * .72 / W) * D;
  const cx = cw / 2;
  const cy = ch * 0.52;
  const rot = ([x, y, z]) => [x * Math.cos(th) + z * Math.sin(th), y, -x * Math.sin(th) + z * Math.cos(th)];
  const proj = p => { const [x, y, z] = rot(p); const s = f / (z + D); return [cx + x * s, cy + y * s, s]; };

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
    for (let i = 0; i < n; i++) {
      const a = i / n;
      const b = (i + 1) / n;
      const q0 = at(a);
      const q1 = at(b);
      const top = Math.min(q0[1], q1[1]);
      const bot = Math.max(q0[2], q1[2]);
      g.drawImage(img, sx0 + sw0 * a, 0, Math.max(1, sw0 / n), img.height, Math.min(q0[0], q1[0]), top, Math.abs(q1[0] - q0[0]) + 0.6, bot - top);
    }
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
  const column = (x, z) => { const t = proj([x, -H / 2, z]); const b = proj([x, H / 2, z]); return [t[0], t[1], b[1]]; };
  const edgeX = angle >= 0 ? W / 2 : -W / 2;
  const edgeVisible = Math.abs(angle) > 2;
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
  const drawFront = () => {
    strips(assets.front, 0, assets.front.width, u => column(-W / 2 + u * W, 0), Math.max(60, Math.round(W * 1.6)));
    shadeFace([[-W / 2, -H / 2, 0], [W / 2, -H / 2, 0], [W / 2, H / 2, 0], [-W / 2, H / 2, 0]], angle >= 0 ? 0.12 : 0, angle >= 0 ? 0 : 0.12);
  };
  if (edgeVisible) drawEdge();
  drawFront();

  // Arista de luz entre frente y canto
  if (edgeVisible) {
    const a = proj([edgeX, -H / 2, 0]);
    const b = proj([edgeX, H / 2, 0]);
    g.strokeStyle = 'rgba(255,240,220,.35)';
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }

  // Cotas
  const ink = '#4a4038';
  const fontPx = Math.round(Math.max(ch * 0.026, 12.5 * dpr));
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
  dimLine([-W / 2, H / 2 + 7, 0], [W / 2, H / 2 + 7, 0], cm(W), [0, fontPx * 1.1]);
  dimLine([farX + Math.sign(farX) * 9, -H / 2, 0], [farX + Math.sign(farX) * 9, H / 2, 0], cm(H), [Math.sign(farX) * fontPx * 2.3, 0]);
  if (edgeVisible) dimLine([edgeX, -H / 2 - 6, 0], [edgeX, -H / 2 - 6, T], cm(T), [Math.sign(edgeX) * fontPx * 2.2, -fontPx * 0.6]);
}

/** Monta la vista interactiva en `host` (arrastrar para girar, doble clic para volver al ángulo inicial). */
export function mountDoor3d(host) {
  const canvas = document.createElement('canvas');
  canvas.className = 'door3d-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Tu puerta en 3D con sus medidas. Arrastra para girarla.');
  const hint = Object.assign(document.createElement('span'), { className: 'door3d-hint', textContent: 'Arrastra para girar' });
  host.replaceChildren(canvas, hint);
  const START = 26;
  let angle = START;
  let cfg = null;
  let assets = null;
  let assetsRequest;
  let frame = 0;

  const paint = () => {
    frame = 0;
    if (!cfg || !assets) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    drawDoor3d(canvas.getContext('2d'), canvas.width, canvas.height, cfg, assets, angle, dpr);
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
  new ResizeObserver(schedule).observe(host);

  let drag = null;
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, a: angle }; canvas.setPointerCapture(e.pointerId); hint.hidden = true; });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    angle = Math.max(-55, Math.min(55, drag.a + (e.clientX - drag.x) * 0.35));
    schedule();
  });
  const end = () => { drag = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('dblclick', () => { angle = START; schedule(); });

  return {
    async draw(next) {
      const request = doorAssets(next);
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
      const currentAngle = angle;
      const c = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * 3) / 4) });
      drawDoor3d(c.getContext('2d'), c.width, c.height, design, await doorAssets(design), currentAngle);
      return c;
    },
  };
}
