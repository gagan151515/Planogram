// 3D walkthrough (demo): walk down an aisle at eye height and see the shelves the way a shopper does.
// Products are drawn at true size from their photos, with every facing and stack, on steel gondolas.
// Units are centimetres. Side A is on the left as you walk in, Side B on the right.
import * as THREE from './vendor/three/three.module.js';
import { findStore, P } from './data.js';
import { esc, $, $$ } from './util.js';
import { icon } from './icons.js';
import { nav } from './app.js';

const AISLE_W = 180, BASE = 14, LIP = 4, DEPTH = 46;

export function walkScreen(node, route) {
  const st = findStore(route.store);
  const a = st && st.aisles[route.aisle - 1];
  if (!a) return { redirect: true };
  const back = `#/store/${st.id}/aisle/${a.num}/A`;
  node.innerHTML = `<div class="walk">
    <canvas class="walk-c"></canvas>
    <div class="walk-top"><button class="pill" data-back>${icon('arrow-left')} Back to the aisle</button><b>${esc(a.name || `Aisle ${a.num}`)} · walk through</b><span class="mut">Side A left · Side B right</span></div>
    <div class="walk-bar card">
      <button class="pill ac" data-auto>${icon('rocket')} Walk the aisle</button>
      <span class="seg-tg"><button data-eye="160" class="on">Adult</button><button data-eye="110">Child</button></span>
      <span class="mut walk-help">W A S D or arrow keys to walk · drag to look around</span>
    </div>
  </div>`;
  const canvas = $('.walk-c', node);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f3efe7');
  scene.fog = new THREE.Fog('#f3efe7', 900, 2600);
  const camera = new THREE.PerspectiveCamera(62, 1, 5, 6000);
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9b2a6', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 1.1); sun.position.set(200, 600, 300); scene.add(sun);

  const len = s => s.reduce((t, sec) => t + sec.w, 0);
  const L = Math.max(len(a.sides.A), len(a.sides.B));
  // floor + ceiling strip lights
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(AISLE_W + 2 * DEPTH + 400, L + 1200), new THREE.MeshStandardMaterial({ color: '#d9d4ca', roughness: .9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, L / 2); scene.add(floor);
  for (let z = 0; z < L + 300; z += 240) {
    const lt = new THREE.Mesh(new THREE.BoxGeometry(30, 3, 160), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    lt.position.set(0, 330, z); scene.add(lt);
  }

  const steel = new THREE.MeshStandardMaterial({ color: '#c7cbcf', metalness: .4, roughness: .45 });
  const peg = new THREE.MeshStandardMaterial({ color: '#e9e9e6', roughness: .8 });
  const dark = new THREE.MeshStandardMaterial({ color: '#8f959b', metalness: .3, roughness: .5 });
  const red = new THREE.MeshStandardMaterial({ color: '#8a2a2a', roughness: .6 });
  const loader = new THREE.TextureLoader();
  const texCache = {};
  const tex = src => texCache[src] || (texCache[src] = (() => { const t = loader.load(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })());
  const matCache = {};
  const matFor = p => matCache[p.id] || (matCache[p.id] = p.src
    ? new THREE.MeshStandardMaterial({ map: tex(p.src), transparent: true, alphaTest: .4, roughness: .7 })
    : new THREE.MeshStandardMaterial({ color: p.color || '#d9d2c5' }));
  const planeCache = {};
  const plane = (w, h) => planeCache[w + 'x' + h] || (planeCache[w + 'x' + h] = new THREE.PlaneGeometry(w, h));

  // one side of the aisle: dir = +1 for side A (left, faces +x), -1 for side B (right, faces -x)
  function buildSide(secs, dir) {
    const g = new THREE.Group();
    const face = dir * AISLE_W / 2;                 // x of the shelf front (side A at +x = your left)
    let z0 = 0;
    secs.forEach((sec, si) => {
      const shelves = sec.shelves, n = shelves.length;
      const H = BASE + shelves.reduce((t, sh) => t + (sh.h || 34) + LIP, 0) + 20;
      const zc = z0 + sec.w / 2;
      // back panel, uprights, base, header
      const back = new THREE.Mesh(new THREE.BoxGeometry(2, H, sec.w), peg); back.position.set(face + dir * DEPTH, H / 2, zc); g.add(back);
      [z0, z0 + sec.w].forEach(z => { const u = new THREE.Mesh(new THREE.BoxGeometry(5, H, 5), dark); u.position.set(face + dir * (DEPTH - 3), H / 2, z); g.add(u); });
      if (si === 0 || si === secs.length - 1) { const zEnd = si === 0 ? z0 : z0 + sec.w; const end = new THREE.Mesh(new THREE.BoxGeometry(DEPTH, H, 2), steel); end.position.set(face + dir * DEPTH / 2, H / 2, zEnd); g.add(end); }
      const base = new THREE.Mesh(new THREE.BoxGeometry(DEPTH, BASE, sec.w), dark); base.position.set(face + dir * DEPTH / 2, BASE / 2, zc); g.add(base);
      const hdr = new THREE.Mesh(new THREE.BoxGeometry(2, 16, sec.w - 10), red); hdr.position.set(face + dir * (DEPTH - 6), H + 10, zc); g.add(hdr);
      // shelves from the bottom up
      let y = BASE;
      for (let r = n - 1; r >= 0; r--) {
        const sh = shelves[r], shH = sh.h || 34;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(DEPTH, 2, sec.w - 4), steel); deck.position.set(face + dir * DEPTH / 2, y + 1, zc); g.add(deck);
        const lip = new THREE.Mesh(new THREE.BoxGeometry(1.5, LIP, sec.w - 4), steel); lip.position.set(face - dir * .5, y + LIP / 2, zc); g.add(lip);
        // products, left to right as seen from the aisle
        let off = 0;
        (sh.blocks || []).forEach(b => {
          const p = P[b.id]; if (!p) return;
          const stack = b.s || 1, m = matFor(p), geo = plane(p.w, p.h);
          for (let f = 0; f < b.f; f++) {
            if (off + p.w > sec.w - 4) break;   // hangs past the end: not drawn
            for (let k = 0; k < stack; k++) {
              for (const d of [8]) {
                const q = new THREE.Mesh(geo, m);
                // side A runs away from you on the left; side B on the right
                const z = dir > 0 ? z0 + 2 + off + p.w / 2 : z0 + sec.w - 2 - off - p.w / 2;
                q.position.set(face + dir * d, y + 2 + p.h / 2 + k * p.h, z);
                q.rotation.y = -dir * Math.PI / 2;
                g.add(q);
              }
            }
            off += p.w;
          }
        });
        y += shH + LIP;
      }
      z0 += sec.w;
    });
    return g;
  }
  scene.add(buildSide(a.sides.A, 1));
  scene.add(buildSide(a.sides.B, -1));

  // camera: eye height, walking along z
  let eye = 160, x = 0, z = -160, yaw = Math.PI, pitch = -.08;   // yaw PI = looking down the aisle (+z)
  const keys = {};
  let auto = null;
  const place = () => {
    camera.position.set(x, eye, z);
    camera.rotation.order = 'YXZ'; camera.rotation.y = yaw; camera.rotation.x = pitch;
  };
  const size = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  size(); addEventListener('resize', size);

  // a scripted walk: in, look left at Side A, look right at Side B, to the end
  const PATH = t => {           // t in 0..1
    const zz = -160 + t * (L + 260);
    const sway = Math.sin(t * Math.PI * 4);       // look left and right as you walk
    return { z: zz, yaw: Math.PI + sway * .62, pitch: -.1 };
  };
  window.__walk = { setEye(v) { eye = v; }, setT(t) { const s = PATH(t); auto = null; x = 0; z = s.z; yaw = s.yaw; pitch = s.pitch; place(); renderer.render(scene, camera); }, L, ready: () => Object.values(texCache).every(t => t.image && t.image.complete !== false) };

  let last = performance.now(), raf = 0;
  const loop = now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (auto != null) {
      auto += dt / Math.max(8, (L + 260) / 120);     // about 1.2 m/s
      if (auto >= 1) auto = null; else { const s = PATH(auto); z = s.z; yaw = s.yaw; pitch = s.pitch; }
    }
    const sp = 140 * dt;                 // walking speed, cm per second
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (keys.w || keys.arrowup) { x += fx * sp; z += fz * sp; }
    if (keys.s || keys.arrowdown) { x -= fx * sp; z -= fz * sp; }
    if (keys.a) { x += fz * sp; z -= fx * sp; }
    if (keys.d) { x -= fz * sp; z += fx * sp; }
    if (keys.arrowleft) yaw += 1.6 * dt;
    if (keys.arrowright) yaw -= 1.6 * dt;
    x = Math.max(-AISLE_W / 2 + 25, Math.min(AISLE_W / 2 - 25, x));
    z = Math.max(-500, Math.min(L + 500, z));
    place(); renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  const kd = e => { const k = e.key.toLowerCase(); if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys[k] = true; auto = null; e.preventDefault(); } if (k === 'escape') nav(back); };
  const ku = e => { keys[e.key.toLowerCase()] = false; };
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  canvas.addEventListener('pointerdown', e => {
    auto = null; canvas.setPointerCapture(e.pointerId);
    let px = e.clientX, py = e.clientY;
    const mv = ev => { yaw -= (ev.clientX - px) * .004; pitch = Math.max(-.9, Math.min(.6, pitch - (ev.clientY - py) * .004)); px = ev.clientX; py = ev.clientY; };
    const up = () => { canvas.removeEventListener('pointermove', mv); canvas.removeEventListener('pointerup', up); };
    canvas.addEventListener('pointermove', mv); canvas.addEventListener('pointerup', up);
  });
  $('[data-back]', node).addEventListener('click', () => nav(back));
  $('[data-auto]', node).addEventListener('click', () => { auto = 0; });
  $$('[data-eye]', node).forEach(b => b.addEventListener('click', () => { eye = +b.dataset.eye; $$('[data-eye]', node).forEach(x => x.classList.toggle('on', x === b)); }));

  return {
    leave() {
      cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('keydown', kd); removeEventListener('keyup', ku);
      renderer.dispose(); Object.values(texCache).forEach(t => t.dispose()); delete window.__walk;
    },
  };
}
