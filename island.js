import * as T from './vendor/three.min.js';
import { HEX, V, E, terrain, settle } from './board.js';

// Draws the board. Each league gets its own shuffled island, and each player's settlements and
// cities on it add up to their average points in that league.
const LAND = { forest: '#2a7a3d', pasture: '#9ed047', field: '#f3bd33', hill: '#c65431', mountain: '#8d98a5', desert: '#e9d093' };
const TOP = .3, INK = '#14323d';
const back = x => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const rand = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function makeIsland(canvas, { calm }) {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.shadowMap.autoUpdate = false;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .5, 120);
  scene.background = new T.Color('#0a5674');
  scene.add(new T.HemisphereLight('#eefaff', '#c99a63', 1.7));
  const sun = new T.DirectionalLight('#fff1d6', 2.6);
  sun.position.set(-8, 13, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = .02; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -8.5, right: 8.5, top: 8.5, bottom: -8.5, near: 1, far: 34 });
  scene.add(sun);

  const wave = 'float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}';
  const water = (deep, light, k) => new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, hit: { value: new T.Vector3(0, 0, -9) }, a: { value: new T.Color(deep) }, b: { value: new T.Color(light) } },
    vertexShader: 'varying vec2 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `varying vec2 p;uniform float t;uniform vec3 hit,a,b;${wave}
      void main(){float w=n(p*vec2(.8,2.1)*${k}+vec2(t*.22,t*.08)),s=smoothstep(.70,.74,w);vec3 c=mix(a,b,smoothstep(.2,.9,n(p*.45+t*.05))*.6+s*.4);
      float e=t-hit.z,r=abs(length(p-hit.xy)-e*4.);c+=(1.-smoothstep(0.,.14,r))*smoothstep(1.6,0.,e)*.7*step(0.,e);gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }`
  });
  const ocean = water('#0a5674', '#0f6d8f', '.7'), sound = water('#1787b4', '#45b3d2', '1.3');
  const sea = new T.Mesh(new T.PlaneGeometry(130, 130), ocean); sea.rotation.x = -Math.PI / 2; sea.position.y = -.35; scene.add(sea);

  const lam = c => new T.MeshLambertMaterial({ color: c, flatShading: true });
  const box = new T.BoxGeometry(1, 1, 1), o = new T.Object3D();
  // The sea frame: six pieces that slot together round the island.
  const RIM = [[-2.95, -6.45], [2.95, -6.45], [6.75, 0], [2.95, 6.45], [-2.95, 6.45], [-6.75, 0]];
  const flat = (pts, depth) => {
    const s = new T.Shape(); pts.forEach(([x, z], i) => i ? s.lineTo(x, -z) : s.moveTo(x, -z));
    const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.rotateX(-Math.PI / 2); return g;
  };
  const slab = new T.Mesh(flat(RIM.map(p => p.map(c => c * 1.025)), .3), lam('#e8dcc0')); slab.position.y = -.24;
  const pool = new T.Mesh(flat(RIM, .02), sound); pool.position.y = .065;
  const wet = new T.Mesh(flat(RIM, .01), new T.ShadowMaterial({ opacity: .28 })); wet.position.y = .083; wet.receiveShadow = true;
  scene.add(slab, pool, wet);
  RIM.forEach(([x, z]) => { const l = Math.hypot(x, z), m = new T.Mesh(box, lam('#e8dcc0')); m.scale.set(1, .02, .03); m.position.set(x * (1 - .5 / l), .09, z * (1 - .5 / l)); m.rotation.y = Math.atan2(-z, x); scene.add(m); });
  const beach = new T.InstancedMesh(new T.CylinderGeometry(1.16, 1.24, .1, 6), lam('#f6e3ae'), 30);
  HEX.forEach((h, i) => { o.position.set(h.x, .12, h.z); o.updateMatrix(); beach.setMatrixAt(i, o.matrix); }); beach.receiveShadow = true; scene.add(beach);

  // One mesh per tile keeps phones quick: every tree and sheep is baked into it.
  const cyl = new T.CylinderGeometry(.955, .975, TOP, 6), cone = new T.ConeGeometry(1, 1, 6), peak = new T.ConeGeometry(1, 1, 5), ball = new T.IcosahedronGeometry(1, 1), lump = new T.IcosahedronGeometry(1, 0);
  const paint = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  function bake(parts) {
    const p = [], c = [], v = new T.Vector3(), k = new T.Color();
    for (const [geo, color, x, y, z, sx, sy = sx, sz = sx, ry = 0] of parts) {
      const a = (geo.flat ||= geo.index ? geo.toNonIndexed() : geo).attributes.position;
      o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); k.set(color);
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrix); p.push(v.x, v.y, v.z); c.push(k.r, k.g, k.b); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
  }
  function tileGeo(kind, seed) {
    const base = new T.Color(LAND[kind]), P = [[cyl, base.clone().multiplyScalar(.8), 0, TOP / 2, 0, 1], [cyl, base, 0, TOP / 2 + .012, 0, .93, 1, .93]];
    // Scenery keeps to the middle of the land, clear of the number, the corners and the edges.
    for (let i = 0; i < 12; i++) {
      const q = rand(seed * 31 + i), a = (i + q * .5) * Math.PI / 6, r = .47 + rand(seed + i * 9) * .16, x = Math.sin(a) * r, z = Math.cos(a) * r, y = TOP;
      if (kind === 'forest') P.push([cone, i % 2 ? '#1c5e31' : '#358c49', x, y + .15, z, .085 + q * .03, .3 + q * .14, .085 + q * .03]);
      if (kind === 'mountain' && i % 2) P.push([peak, i % 4 === 1 ? '#6b7683' : '#7c8794', x, y + .17, z, .16, .36 + q * .16, .16, q * 6], [peak, '#f5f9fc', x, y + .29 + q * .09, z, .062, .15, .062, q * 6]);
      if (kind === 'hill' && i % 2) P.push([lump, i % 4 === 1 ? '#a23c1d' : '#d96d45', x, y + .03, z, .15, .1 + q * .05, .13, q * 6]);
      if (kind === 'field') for (let j = 0; j < 3; j++) P.push([cone, j ? '#ffd95e' : '#d99a1c', x + (j - 1) * .055, y + .07, z + (j % 2) * .05, .03, .17 + q * .06, .03]);
      if (kind === 'pasture' && i % 3 === 0) { const d = q * 6; P.push([ball, '#fffef8', x, y + .085, z, .085, .062, .06, d], [ball, '#40372f', x + Math.cos(d) * .09, y + .1, z - Math.sin(d) * .09, .034], [box, '#40372f', x, y + .02, z, .09, .05, .05, d]); }
      if (kind === 'pasture' && i % 3 === 1) P.push([cone, '#7cb02f', x, y + .03, z, .05, .08, .05]);
      if (kind === 'desert' && i % 3 === 0) P.push([lump, '#d9ba75', x, y, z, .2, .06, .12, q * 6]);
      if (kind === 'desert' && i % 6 === 1) P.push([box, '#5f9a4c', x, y + .1, z, .045, .2, .045], [box, '#5f9a4c', x + .05, y + .12, z, .09, .035, .035]);
    }
    return bake(P);
  }

  const tex = draw => {
    const c = document.createElement('canvas'); c.width = c.height = 192; const x = c.getContext('2d');
    x.textAlign = 'center'; x.textBaseline = 'middle'; draw(x); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.center.set(.5, .5); t.rotation = Math.PI / 2; return t;
  };
  const faces = {}, face = n => faces[n] ||= tex(x => {
    x.fillStyle = '#fff4d6'; x.fillRect(0, 0, 192, 192); const hot = n === 6 || n === 8;
    x.strokeStyle = '#c9b07c'; x.lineWidth = 5; x.beginPath(); x.arc(96, 96, 86, 0, 7); x.stroke();
    x.fillStyle = hot ? '#cf2417' : INK; x.font = `700 ${hot ? 100 : 88}px Rubik, sans-serif`; x.fillText(n, 96, 88);
    const k = 6 - Math.abs(7 - n); for (let i = 0; i < k; i++) { x.beginPath(); x.arc(96 + (i - (k - 1) / 2) * 17, 150, 6.5, 0, 7); x.fill(); }
  });
  const signs = {}, sign = k => signs[k] ||= tex(x => {
    x.fillStyle = k === '3:1' ? '#fffaf0' : LAND[k]; x.fillRect(0, 0, 192, 192); x.strokeStyle = INK; x.lineWidth = 9; x.beginPath(); x.arc(96, 96, 84, 0, 7); x.stroke();
    x.fillStyle = ['forest', 'hill'].includes(k) ? '#fff' : INK; x.font = '700 70px Rubik, sans-serif'; x.fillText(k === '3:1' ? '3:1' : '2:1', 96, 102);
  });
  const discG = new T.CylinderGeometry(.285, .285, .05, 28), rim = lam('#e9d6a4');
  const disc = map => { const m = new T.Mesh(discG, [rim, new T.MeshLambertMaterial({ map }), rim]); m.castShadow = true; return m; };

  const tiles = HEX.map((h, i) => {
    const g = new T.Group(); g.position.set(h.x, .16, h.z); scene.add(g);
    const m = new T.Mesh(new T.BufferGeometry(), paint); m.castShadow = m.receiveShadow = true; m.userData.i = i;
    const d = disc(null); d.position.y = TOP + .045; g.add(m, d);
    return { g, m, d, y: 0, v: 0, born: 0, num: 0 };
  });
  const harbours = new T.Group(); scene.add(harbours);
  const robber = new T.Group(); scene.add(robber);
  { const m = lam('#4b5359'); [[new T.CylinderGeometry(.13, .19, .1, 14), .05], [new T.CylinderGeometry(.075, .14, .36, 14), .27], [new T.SphereGeometry(.12, 14, 10), .5]].forEach(([g, y]) => { const k = new T.Mesh(g, m); k.position.y = y; k.castShadow = true; robber.add(k); }); }

  const poly = (pts, depth) => { const s = new T.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g; };
  const shapes = { settlement: poly([[-.14, 0], [.14, 0], [.14, .17], [0, .31], [-.14, .17]], .34), city: poly([[-.27, 0], [.27, 0], [.27, .21], [.02, .21], [.02, .38], [-.125, .54], [-.27, .38]], .32), road: poly([[-.3, 0], [.3, 0], [.3, .1], [-.3, .1]], .11) };
  let bits = [], now = 0, until = 0, key = '', blast = null;

  function setBoard(b, color, fresh) {
    const same = b.key === key, land = terrain(b.seed), plan = settle(b.players, land, b.seed);
    const t0 = now + (calm ? -9 : same || key ? 0 : .3);
    if (!same) {
      key = b.key;
      tiles.forEach((t, i) => {
        t.m.geometry.dispose(); t.m.geometry = tileGeo(land.land[i], b.seed * 30 + i); t.num = land.num[i];
        t.d.visible = !!t.num; if (t.num) { t.d.material[1].map = face(t.num); t.d.material[1].needsUpdate = true; }
        t.born = t0 + (HEX[i].x + 5.2) * .05 + (HEX[i].z + 4.5) * .045;
      });
      robber.userData = { x: HEX[land.robber].x, z: HEX[land.robber].z, born: t0 + 1.5 };
      harbours.clear();
      land.harbours.forEach(h => {
        const e = E[h.e], a = V[e.a], c = V[e.b], mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2, H = HEX[e.hex[0]], l = Math.hypot(mx - H.x, mz - H.z), nx = (mx - H.x) / l, nz = (mz - H.z) / l;
        const x = mx + nx * .62, z = mz + nz * .62, g = new T.Group(), d = disc(sign(h.k)); d.position.set(x, .24, z); g.add(d);
        const hull = new T.Mesh(ball, lam('#8a5a34')); hull.scale.set(.36, .1, .36); hull.position.set(x, .15, z); g.add(hull);
        for (const p of [a, c]) { const px = x - nx * .2, pz = z - nz * .2, dx = p.x - px, dz = p.z - pz, m = new T.Mesh(box, lam('#a9743f')); m.scale.set(Math.hypot(dx, dz) * .8, .05, .1); m.position.set(px + dx * .6, .21, pz + dz * .6); m.rotation.y = Math.atan2(-dz, dx); m.castShadow = true; g.add(m); }
        harbours.add(g);
      });
    }
    const old = new Set(bits.map(p => p.id)); bits.forEach(p => { scene.remove(p.m); p.m.material.dispose(); });
    let order = 0;
    const put = (shape, n, x, z, ry, v) => {
      const id = shape + n + v, m = new T.Mesh(shapes[shape], lam(color(n))); m.castShadow = m.receiveShadow = true; m.position.set(x, 0, z); scene.add(m);
      const hop = same && fresh === n && shape !== 'road';
      return { m, id, hop, ry, born: calm ? -9 : hop ? now + .25 + order++ * .09 : same && old.has(id) ? -9 : t0 + (same ? .2 : 1.35) + order++ * .028 };
    };
    bits = [...plan.roads.map(({ n, e }) => { const a = V[E[e].a], c = V[E[e].b]; return put('road', n, (a.x + c.x) / 2, (a.z + c.z) / 2, Math.atan2(-(c.z - a.z), c.x - a.x), e); }),
      ...plan.pieces.map(p => put(p.city ? 'city' : 'settlement', p.n, V[p.v].x, V[p.v].z, (p.v % 3 - 1) * .5 + .3, p.v))];
    const w = same && fresh && plan.pieces.find(p => p.n === fresh); if (w) burst(V[w.v].x, V[w.v].z); else if (same && fresh) burst(0, 0);
    until = now + 4.2;
  }

  // Resource tokens fly up when a game is logged.
  const chips = new T.InstancedMesh(new T.CylinderGeometry(.12, .12, .035, 6), lam('#fff'), 80); chips.frustumCulled = false; chips.visible = false; scene.add(chips);
  function burst(x, z) {
    const cs = Object.values(LAND); sound.uniforms.hit.value.set(x, z, now + .7); ocean.uniforms.hit.value.set(x, z, now + .7);
    blast = { at: now + .7, x, z, p: Array.from({ length: 80 }, (_, i) => { chips.setColorAt(i, new T.Color(cs[i % 5])); const a = rand(i) * 6.28, v = .7 + rand(i + 99) * 2.4; return [Math.cos(a) * v, 3.4 + rand(i + 50) * 3.6, Math.sin(a) * v, rand(i + 7) * 9]; }) };
    chips.instanceColor.needsUpdate = true;
  }

  const view = { yaw: 0, vy: 0, tilt: 0, off: 0, zoom: calm ? 1 : 1.5, pitch: calm ? 1.02 : .5 };
  let cover = 0, W = 1, H = 1, on = true, down = null;
  const resize = () => { W = canvas.clientWidth || 1; H = canvas.clientHeight || 1; gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
  const ray = new T.Raycaster(), v2 = new T.Vector2();
  canvas.addEventListener('pointerdown', e => { if (e.isPrimary) { down = { x: e.clientX, y: e.clientY, l: e.clientX, u: e.clientY, m: 0 }; view.vy = 0; } });
  addEventListener('pointermove', e => {
    if (!down || !e.isPrimary) return; const dx = e.clientX - down.l, dy = e.clientY - down.u; down.l = e.clientX; down.u = e.clientY; down.m = Math.max(down.m, Math.hypot(e.clientX - down.x, e.clientY - down.y));
    view.yaw -= dx * .006; view.vy = -dx * .006 * 60; view.tilt = clamp(view.tilt + dy * .004, -.55, .45);
  });
  addEventListener('pointercancel', () => down = null);
  addEventListener('pointerup', e => {
    if (down && down.m < 8 && e.target === canvas) {
      const b = canvas.getBoundingClientRect(); v2.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(v2, cam);
      const h = ray.intersectObjects(tiles.map(t => t.m), false)[0]; if (h) roll(tiles[h.object.userData.i].num);
    }
    down = null;
  });
  // Tap a hex and every hex with that number jumps, as if it had been rolled.
  function roll(n) { tiles.forEach(t => { if (t.num === n) t.v = n ? 3.2 : 1.4; }); until = Math.max(until, now + 1.6); }

  let last = performance.now();
  function step(dt) {
    now += dt; ocean.uniforms.t.value = sound.uniforms.t.value = calm ? 3 : now;
    const k = r => calm ? 1 : 1 - Math.exp(-dt * r), h = Math.min(dt, .03);
    tiles.forEach(t => {
      const e = clamp((now - t.born) / .7), inn = back(e);
      t.v += (-t.y * 190 - t.v * 11) * h; t.y = Math.max(-.02, t.y + t.v * h); if (calm) t.y = 0;
      t.g.position.y = .16 + t.y + (1 - inn) * 5; t.g.rotation.x = (1 - inn) * 3; t.g.scale.setScalar(Math.max(.001, clamp(e * 3))); t.d.rotation.y = view.yaw;
    });
    harbours.children.forEach(g => g.children[0].rotation.y = view.yaw);
    const fall = (b, hop) => { const e = now - b; return e < 0 ? null : e < .4 ? (hop ? 4.9 * (e / .4) * (1 - e / .4) : 3.5 * (1 - (e / .4) ** 2)) : Math.abs(Math.sin((e - .4) * 10)) * .16 * Math.exp(-(e - .4) * 6); };
    for (const p of bits) { const y = fall(p.born, p.hop); p.m.visible = y !== null || p.hop; p.m.position.y = .16 + TOP + (y ?? 0); p.m.rotation.y = p.ry + (p.hop && y ? y * 1.8 : 0); }
    { const u = robber.userData, y = fall(u.born ?? 0); robber.visible = y !== null; robber.position.set(u.x || 0, .16 + TOP + (y ?? 0), u.z || 0); }
    if (now < until || calm) gl.shadowMap.needsUpdate = true;
    if (blast) {
      const e = now - blast.at; chips.visible = e > 0 && e < 2.6;
      if (e > 2.6) blast = null; else if (e > 0) { blast.p.forEach((p, i) => { o.position.set(blast.x + p[0] * e, .5 + p[1] * e - 4.2 * e * e, blast.z + p[2] * e); o.rotation.set(p[3] + e * 7, p[3], e * 5); o.scale.setScalar(clamp((2.6 - e) * 1.5)); o.updateMatrix(); chips.setMatrixAt(i, o.matrix); }); chips.instanceMatrix.needsUpdate = true; }
    }
    if (!down) { view.yaw += view.vy * dt; view.vy *= Math.exp(-dt * 3); }
    view.zoom += (1 - view.zoom) * k(2.2); view.pitch += (1.02 + view.tilt - view.pitch) * k(3); view.off += (cover - view.off) * k(6);
    const wide = W >= 760 && W > H, y = view.yaw + (calm ? 0 : Math.sin(now * .35) * .05), half = Math.tan(cam.fov * Math.PI / 360);
    const room = wide ? 1 : clamp((H - (view.off > 9 ? view.off : 360)) / H, .3, 1), side = wide ? 1 - Math.min(520, W * .42) / W : 1;
    const D = Math.max((wide ? 6.7 : 5.95) / (half * cam.aspect * side), 5.9 / (half * room)) * view.zoom + 2;
    cam.position.set(Math.sin(y) * Math.cos(view.pitch) * D, Math.sin(view.pitch) * D, Math.cos(y) * Math.cos(view.pitch) * D); cam.lookAt(0, 0, 0);
    cam.setViewOffset(W, H, wide ? -W * (1 - side) / 2 : 0, wide ? 0 : view.off / 2 - H * .02, W, H);
    gl.render(scene, cam);
  }
  function loop(t) { requestAnimationFrame(loop); const dt = Math.min(.05, (t - last) / 1000); last = t; if (on && !document.hidden) step(dt); }
  if (!new URLSearchParams(location.search).has('still')) requestAnimationFrame(loop);
  return { setBoard, step, cover(px) { cover = px; }, run(v) { on = v; } };
}
