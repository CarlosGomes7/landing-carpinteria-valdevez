import * as THREE from './vendor/three-r183/three.module.min.js';
import { GLTFLoader } from './vendor/three-r183/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/three-r183/environments/RoomEnvironment.js';
import { FINISHES, METALS } from './catalog.js';
import { renderDoor } from './render.js';
import { textureData } from './scenes.js';

const MODEL = new URL('./modelos/herrajes-v1.glb', import.meta.url);
const imageOf = async src => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
};

async function raster(svg, width, height) {
  const sized = svg.replace('<svg ', `<svg width="${width}" height="${height}" `);
  const img = await imageOf('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized));
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  canvas.getContext('2d').drawImage(img, 0, 0);
  return canvas;
}

let grainCache;
function studioGrain(wood) {
  if (grainCache?.wood === wood) return grainCache.promise;
  const promise = textureData(wood).then(imageOf).then(raw => {
    // PNG incrustado se interpreta igual en SVG del navegador y al preparar las muestras para Blender.
    const tile = Object.assign(document.createElement('canvas'), { width: raw.width, height: raw.height });
    tile.getContext('2d').drawImage(raw, 0, 0);
    return { raw, href: tile.toDataURL('image/png') };
  }).catch(error => {
    if (grainCache?.promise === promise) grainCache = null;
    throw error;
  });
  grainCache = { wood, promise };
  return promise;
}

export async function doorMaps(cfg) {
  const { raw, href } = await studioGrain(cfg.wood);
  const surface = renderDoor(cfg, { studio: true, photo: true, textureHref: href, uid: 'madera' });
  const scale = 1536 / Math.max(cfg.width, cfg.height);
  const w = Math.round(cfg.width * scale), h = Math.round(cfg.height * scale);
  const [color, relief] = await Promise.all([raster(surface.color, w, h), raster(surface.height, w, h)]);
  const finish = FINISHES[cfg.finish];
  const detail = relief.getContext('2d');
  const pixels = detail.getImageData(0, 0, w, h).data;
  // La talla da forma a la malla. La veta solo modula la luz sobre el acabado.
  detail.save();
  detail.globalCompositeOperation = 'multiply';
  detail.globalAlpha = finish.type === 'paint' ? .025 : .14;
  detail.drawImage(color, 0, 0);
  detail.restore();
  const edge = Object.assign(document.createElement('canvas'), { width: 64, height: 768 });
  const g = edge.getContext('2d');
  g.drawImage(raw, 0, 0, raw.width * .10, raw.height, 0, 0, edge.width, edge.height);
  if (finish.color) {
    g.globalAlpha = finish.type === 'paint' ? .9 : Math.min(.9, finish.amount * 1.25);
    g.globalCompositeOperation = finish.type === 'paint' ? 'source-over' : 'multiply';
    g.fillStyle = finish.color;
    g.fillRect(0, 0, edge.width, edge.height);
  }
  return { color, relief, edge, pixels, openings: surface.openings, fittings: surface.fittings };
}

function glassShape(c, cfg) {
  const left = c.x - cfg.width / 2, right = left + c.w;
  const top = cfg.height / 2 - c.y, bottom = top - c.h;
  const shape = new THREE.Shape();
  shape.moveTo(left, bottom);
  shape.lineTo(right, bottom);
  if (c.leaf.leaf === 'arch') {
    const rise = Math.min(c.w, c.h) * .3;
    shape.lineTo(right, top - rise);
    shape.absellipse(left + c.w / 2, top - rise, c.w / 2, rise, 0, Math.PI, false);
  } else {
    shape.lineTo(right, top);
    shape.lineTo(left, top);
  }
  shape.closePath();
  return shape;
}

function flutedNormals() {
  const data = new Uint8Array(64 * 4);
  for (let x = 0; x < 64; x++) {
    const nx = .52 * Math.sin(x * Math.PI / 32);
    data.set([128 + Math.round(nx * 127), 128, 128 + Math.round(Math.sqrt(1 - nx * nx) * 127), 255], x * 4);
  }
  const tex = new THREE.DataTexture(data, 64, 1);
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.repeat.x = .55;
  tex.needsUpdate = true;
  return tex;
}

// Cada franja se interrumpe en el contorno exacto del vidrio. La malla exportada también tiene el hueco.
function woodenFace(cfg, maps, left, width, thickness) {
  const H = cfg.height, right = left + width;
  const panes = maps.openings.filter(c => c.x < right && c.x + c.w > left);
  const xs = new Set([left, right]);
  const columns = Math.ceil(width / 1.4), rows = Math.ceil(H / 1.4);
  for (let i = 1; i < columns; i++) xs.add(left + width * i / columns);
  for (const c of panes) {
    xs.add(Math.max(left, c.x));
    xs.add(Math.min(right, c.x + c.w));
    if (c.leaf.leaf === 'arch') {
      for (let i = 1; i < 32; i++) {
        const x = c.x + c.w * (1 - Math.cos(Math.PI * i / 32)) / 2;
        if (x > left && x < right) xs.add(x);
      }
    }
  }
  const cuts = [...xs].sort((a, b) => a - b);
  const topOf = (c, x) => {
    if (c.leaf.leaf !== 'arch') return c.y;
    const u = (x - c.x) * 2 / c.w - 1;
    return c.y + Math.min(c.w, c.h) * .3 * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
  };
  const positions = [], uvs = [], indices = [];
  const columnsByY = cuts.map(() => new Map());
  const tw = maps.relief.width, th = maps.relief.height;
  function vertex(col, y) {
    const key = Math.round(y * 1e6), known = columnsByY[col].get(key);
    if (known !== undefined) return known;
    const x = cuts[col], u = x / cfg.width, v = y / H;
    const px = THREE.MathUtils.clamp(Math.round(u * (tw - 1)), 0, tw - 1);
    const py = THREE.MathUtils.clamp(Math.round(v * (th - 1)), 0, th - 1);
    const height = maps.pixels[(py * tw + px) * 4] / 255;
    const outer = Math.min(x - left, right - x, y, H - y) < .08;
    const index = positions.length / 3;
    positions.push(x - left - width / 2, H / 2 - y, thickness / 2 - (outer ? .08 : (1 - height) * 1.45));
    uvs.push(u, 1 - v);
    columnsByY[col].set(key, index);
    return index;
  }
  function band(col, topLeft, topRight, bottomLeft, bottomRight) {
    let a = vertex(col, topLeft), b = vertex(col + 1, topRight);
    const from = Math.floor(Math.min(topLeft, topRight) * rows / H) + 1;
    const end = Math.ceil(Math.max(bottomLeft, bottomRight) * rows / H);
    for (let j = from; j <= end; j++) {
      const y = j * H / rows;
      const c = vertex(col, THREE.MathUtils.clamp(y, topLeft, bottomLeft));
      const d = vertex(col + 1, THREE.MathUtils.clamp(y, topRight, bottomRight));
      if (a !== c) indices.push(a, c, b);
      if (b !== d) indices.push(b, c, d);
      a = c; b = d;
    }
  }
  for (let i = 0; i < cuts.length - 1; i++) {
    const mid = (cuts[i] + cuts[i + 1]) / 2;
    const openings = panes.filter(c => mid > c.x && mid < c.x + c.w).sort((a, b) => a.y - b.y);
    let start = 0;
    for (const c of openings) {
      band(i, start, start, topOf(c, cuts[i]), topOf(c, cuts[i + 1]));
      start = c.y + c.h;
    }
    band(i, start, start, H, H);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function doorObject(cfg, maps, library, thickness, anisotropy = 1) {
  const group = new THREE.Group(), disposables = new Set();
  const own = obj => { disposables.add(obj); return obj; };
  const tex = (canvas, color = false) => {
    const map = own(new THREE.CanvasTexture(canvas));
    map.anisotropy = anisotropy;
    if (color) map.colorSpace = THREE.SRGBColorSpace;
    return map;
  };
  const painted = FINISHES[cfg.finish].type === 'paint';
  const wood = own(new THREE.MeshPhysicalMaterial({
    map: tex(maps.color, true), bumpMap: tex(maps.relief), bumpScale: .55,
    roughness: painted ? .38 : .55, clearcoat: painted ? .36 : .22,
    clearcoatRoughness: painted ? .31 : .43, alphaTest: .46,
  }));
  const edge = own(new THREE.MeshStandardMaterial({ map: tex(maps.edge, true), roughness: wood.roughness, side: THREE.DoubleSide }));
  const metal = own(new THREE.MeshStandardMaterial({
    color: METALS[cfg.metal].stops[1], metalness: cfg.metal === 'negro' ? .52 : .9,
    roughness: cfg.metal === 'negro' ? .48 : .26,
  }));
  const mesh = (geometry, mat) => {
    const part = new THREE.Mesh(geometry, mat);
    group.add(part);
    return part;
  };
  const W = cfg.width, H = cfg.height, lw = W / cfg.leaves;
  for (let leaf = 0; leaf < cfg.leaves; leaf++) {
    const width = lw - (cfg.leaves > 1 ? .18 : 0);
    const center = -W / 2 + lw * (leaf + .5);
    const face = own(woodenFace(cfg, maps, W / 2 + center - width / 2, width, thickness));
    const front = mesh(face, wood);
    front.name = `Hoja_${leaf + 1}_frente`;
    front.position.x = center;
    const back = mesh(face, wood);
    back.name = `Hoja_${leaf + 1}_reverso`;
    back.scale.z = -1;
    back.position.x = center;
    const sides = own(new THREE.BoxGeometry(width, H, thickness - .16));
    const sideGroups = sides.groups.slice(0, 4);
    sides.clearGroups();
    for (const { start, count } of sideGroups) sides.addGroup(start, count, 0);
    const rim = mesh(sides, [edge]);
    rim.name = `Hoja_${leaf + 1}_canto`;
    rim.position.x = center;
  }
  if (maps.openings.length) {
    const glass = own(new THREE.MeshPhysicalMaterial({
      color: cfg.glass === 'esmerilado' ? 0xd7e0d7 : 0xc9e0da,
      roughness: cfg.glass === 'esmerilado' ? .57 : .1, metalness: .06, clearcoat: 1,
      transparent: true, opacity: cfg.glass === 'esmerilado' ? .80 : cfg.glass === 'acanalado' ? .48 : .30,
      depthWrite: false, side: THREE.DoubleSide,
      normalMap: cfg.glass === 'acanalado' ? own(flutedNormals()) : null,
    }));
    for (const cell of maps.openings) {
      const shape = glassShape(cell, cfg);
      mesh(own(new THREE.ShapeGeometry(shape, 20)), glass).name = 'Vidrio';
      const lining = own(new THREE.ExtrudeGeometry(shape, { depth: thickness - .8, bevelEnabled: false, curveSegments: 20 }));
      const walls = lining.groups.filter(g => g.materialIndex === 1);
      lining.clearGroups();
      for (const { start, count } of walls) lining.addGroup(start, count, 0);
      mesh(lining, [edge]).position.z = -(thickness - .8) / 2;
    }
  }
  const fit = (name, x, y, side, dir = 1, length = 1) => {
    const part = library.getObjectByName(name).clone(true);
    part.traverse(child => {
      if (child.isMesh && child.material.name !== 'Lente') child.material = metal;
    });
    part.scale.set(100 * dir, 100 * length, 100 * side);
    part.position.set(x - W / 2, H / 2 - y, side * thickness / 2);
    group.add(part);
  };
  const { spots, y, len, hinges, eye } = maps.fittings;
  for (const side of [1, -1]) {
    for (const [x, dir] of spots) {
      if (cfg.handle === 'tirador') {
        fit('tirador_barra', x, y, side, 1, len);
        for (const dy of [-1, 1]) fit('tirador_pie', x, y + dy * (len / 2 - 3), side);
      } else fit(cfg.handle, x, y, side, dir);
    }
    if (eye) fit('mirilla', ...eye, side);
  }
  for (const [x, hy] of hinges) fit('bisagra', x, hy + 4.5, 1);
  return { group, dispose() { for (const obj of disposables) obj.dispose(); } };
}

/** El canvas de WebGL se copia en el mismo fotograma al visor o a su captura con cotas. */
export function createStudio(onContextLost) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  let reflections;
  if (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')) {
    const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
    try {
      reflections = pmrem.fromScene(room, .04);
      scene.environment = reflections.texture;
      scene.environmentIntensity = .65;
    } catch { /* La iluminación directa también funciona sin el mapa de reflejos. */ }
    finally { room.dispose(); pmrem.dispose(); }
  }
  if (!reflections) scene.add(new THREE.HemisphereLight(0xfff6ea, 0x927e6b, 1.25));
  const key = new THREE.DirectionalLight(0xfff1df, 2.4);
  key.position.set(-280, 210, 155);
  const fill = new THREE.DirectionalLight(0xf1f4ff, .9);
  fill.position.set(140, 80, -155);
  scene.add(key, fill);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  let library, current, lastMaps, available = true;
  renderer.domElement.addEventListener('webglcontextlost', () => {
    available = false;
    current?.dispose();
    reflections?.dispose();
    onContextLost();
  });
  return {
    get available() { return available; },
    async prepare(cfg) {
      library ||= new GLTFLoader().loadAsync(MODEL.href).then(file => file.scene).catch(error => { library = null; throw error; });
      const [maps, hardware] = await Promise.all([doorMaps(cfg), library]);
      return { maps, hardware };
    },
    render(cfg, { maps, hardware }, { width, height, distance, focal, centerY, angle, thickness }) {
      if (!available) throw Error('WebGL no está disponible');
      if (lastMaps !== maps) {
        const next = doorObject(cfg, maps, hardware, thickness, anisotropy);
        if (current) { scene.remove(current.group); current.dispose(); }
        current = next;
        scene.add(current.group);
        lastMaps = maps;
      }
      if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width, height, false);
      camera.position.z = distance;
      camera.aspect = width / height;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * focal)));
      camera.near = 1;
      camera.far = distance * 3;
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[9] = 2 * centerY / height - 1;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      current.group.rotation.y = -THREE.MathUtils.degToRad(angle);
      renderer.render(scene, camera);
      return renderer.domElement;
    },
  };
}
