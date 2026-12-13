/* The shared engine for the cards' 3D openings (loaded only by opening-3d.js).
   It sets up a small studio (wall, soft lights, reflections, gentle snow) and runs the opening: the guest taps
   the object, the style's own animation plays, and as it opens the page's own card rises in its place. There is
   no separate 3D card: one card only, the real one with the words, details and replies.

   Each style (opening-3d-<style>.js) only builds its object: build(kit) returns
     group      the object, added to the scene and the thing the guest taps
     size       { w, h, y }  how big it is and how high its middle sits, to frame it on any screen
     burst()    where the gold dust bursts from at the tap (a Vector3)
     animate(k, t, hold)  k = seconds since the tap (-1 before), t = seconds since start,
                hold = 1 while waiting and 0 once opened (for a gentle idle sway)
     T          optional { rise: [start, end] }: rise[0] is when the object has opened */
import * as THREE from '../vendor/three-0.185.1/three.module.min.js';  // the folder is named by version, so it is cached for a year

export const clamp01 = t => Math.min(1, Math.max(0, t));
export const ease = t => 1 - Math.pow(1 - clamp01(t), 3);
export const easeIO = t => { t = clamp01(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const span = (t, a, b) => (t - a) / (b - a);
const SERIF = "'Cormorant Garamond', Georgia, serif";

// Seconds after the tap: by rise[0] the object is open. Around then the camera glides into the opening, its light
// fills the screen, and the page's card rises out of that light (FLY seconds after rise[0]).
const TIMES = { rise: [1.6, 3.0] };
const FLY = .9;

const CSS = `
  .open3d #stage > :first-child { visibility: hidden; }
  /* While the 3D view covers the page, the page underneath stops drawing (its snow, blurred buttons, its card). */
  .open3d-live #stage, .open3d-live #snow { visibility: hidden; }
  .open3d-live .corner-btn { -webkit-backdrop-filter: none; backdrop-filter: none; }
  .open3d-layer { position: fixed; inset: 0; z-index: 4; opacity: 0; transition: opacity .5s ease; }
  .open3d-layer.on { opacity: 1; }
  .open3d-layer.off { opacity: 0; transition-duration: .35s; pointer-events: none; }
  .open3d-layer canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: pointer; }
  .open3d-layer canvas:focus-visible { outline: 3px solid #f1d9a6; outline-offset: -6px; }
  .open3d-hint { position: absolute; left: 0; right: 0; bottom: max(28px, env(safe-area-inset-bottom)); margin: 0 auto; width: max-content;
    padding: 8px 16px; border-radius: 999px; background: rgba(20, 6, 10, .5); color: #f6efdf; font: 400 .95rem 'Jost', system-ui, sans-serif;
    letter-spacing: .02em; pointer-events: none; transition: opacity .6s ease; }
  .open3d-glow { position: absolute; inset: 0; opacity: 0; pointer-events: none; }`;

export function canvasTexture(w, h, draw, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// A metal medallion face (seal, ornament): raised rim, laurel wreath and a letter. Colour map and bump map.
function crestTextures(look, letter) {
  const make = relief => canvasTexture(512, 512, (g, w, h) => {
    const c = w / 2;
    if (relief) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
    else {
      const r = g.createRadialGradient(c * .8, c * .7, 20, c, c, c);
      r.addColorStop(0, look.metalLight); r.addColorStop(.55, look.metal); r.addColorStop(1, look.metalDark);
      g.fillStyle = r; g.fillRect(0, 0, w, h);
    }
    const raised = relief ? '#fff' : look.metalLight;
    g.globalAlpha = relief ? 1 : .55; g.strokeStyle = relief ? '#888' : look.metalDark; g.lineWidth = 10;
    g.beginPath(); g.arc(c, c, c * .74, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
    [-1, 1].forEach(side => {                                       // two laurel branches meeting at the bottom
      for (let i = 0; i < 9; i++) {
        const a = Math.PI / 2 + side * (.35 + i * .27), rr = c * .5;
        g.save(); g.translate(c + Math.cos(a) * rr, c + Math.sin(a) * rr); g.rotate(a + side * .9);
        g.fillStyle = raised; g.beginPath(); g.ellipse(0, 0, c * .09, c * .035, 0, 0, Math.PI * 2); g.fill(); g.restore();
      }
    });
    g.fillStyle = raised; g.font = `600 ${c * .62}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(letter || '✦', c, c + c * .04);
  }, !relief);
  return { map: make(false), bumpMap: make(true) };
}

export async function play(page, look, build) {
  const { words, initial, begin, finish } = page;
  const stage = document.getElementById('stage');
  if (stage.classList.contains('s1')) return;             // the guest already opened the page's own object

  await document.fonts.load("600 80px 'Cormorant Garamond'").catch(() => {});   // the letter on seals and ornaments

  // ---------- Layer over the page ----------
  const style = document.createElement('style'); style.textContent = CSS;
  const layer = document.createElement('div'); layer.className = 'open3d-layer';
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0; canvas.setAttribute('role', 'button');
  canvas.setAttribute('aria-label', 'A Christmas card for ' + (words.to || 'you') + '. Open it.');
  const hint = document.createElement('p'); hint.className = 'open3d-hint'; hint.textContent = page.hint || 'Tap to open';
  // The light inside the object, in the style's own metal colour (gold, or silver for Midnight and Silver frost).
  const glow = document.createElement('div'); glow.className = 'open3d-glow';
  glow.style.background = `radial-gradient(circle at 50% 50%, #fff8e8 0%, ${look.metalLight} 50%, ${look.metal} 100%)`;
  layer.append(canvas, glow, hint);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowEnd ? 1.25 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const dot = canvasTexture(64, 64, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.4, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
  // Linen paper: fine woven lines, used as a bump map so the light catches the weave.
  const linen = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},${.05 + Math.random() * .1})`; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(0,0,0,${Math.random() * .06})`; g.fillRect(x, 0, 1, h); }
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .08})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 8, 1); }
  }, false);
  linen.wrapS = linen.wrapT = THREE.RepeatWrapping; linen.repeat.set(2, 2);

  // ---------- A small studio ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(look.wall).multiplyScalar(.45);
  // Reflections: a soft warm softbox and a cool fill, so metal and glass have something to mirror.
  // Only metal and glass use them (kit.shiny), which keeps paper and the wall cheap to draw.
  let env;
  {
    const room = new THREE.Scene(); room.background = new THREE.Color('#2a1c1c');
    const box = (color, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    box('#fff0dc', 6, 3, -4, 5, 4); box('#b9c9ff', 3, 5, 6, 1, 1); box('#ffd2a8', 10, 1.2, 0, -3, -5);
    const pm = new THREE.PMREMGenerator(renderer);
    env = pm.fromScene(room, .04).texture;
    pm.dispose();
  }
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 60);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: look.wall, roughness: .95, bumpMap: linen, bumpScale: .4 }));
  wall.position.z = -2.4; wall.receiveShadow = true; scene.add(wall);

  scene.add(new THREE.HemisphereLight('#ffe8e0', '#2a0a12', .7));
  const key = new THREE.DirectionalLight('#fff1e2', 1.7);           // soft studio key, high and slightly left
  key.position.set(-1.4, 3.2, 6); key.castShadow = true;
  key.shadow.mapSize.set(lowEnd ? 512 : 1024, lowEnd ? 512 : 1024);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
  key.shadow.intensity = .55; key.shadow.bias = -.0004;              // a light shadow, as under a softbox
  scene.add(key);
  const pool = new THREE.SpotLight('#ffd2b8', 70, 20, .55, .9, 2);   // the soft pool of light on the wall
  pool.position.set(0, 1.5, 6); pool.target.position.set(0, 0, -2.4); scene.add(pool, pool.target);
  const rim = new THREE.DirectionalLight('#ffb98a', .9); rim.position.set(4, 3, -2); scene.add(rim);

  // ---------- The style's object ----------
  const shiny = m => { m.envMap = env; return m; };
  const obj = build({ THREE, scene, look, linen, dot, lowEnd, canvasTexture, shiny, crest: () => crestTextures(look, initial) });
  const T = { ...TIMES, ...obj.T };
  scene.add(obj.group);

  // ---------- Gentle snow and golden dust ----------
  function particles(n, size, color, blending) {
    const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: dot, color, transparent: true, depthWrite: false, blending, opacity: .8 }));
    scene.add(p); return { p, pos, vel, n };
  }
  const snow = particles(lowEnd ? 160 : 320, .05, '#fff6f0', THREE.NormalBlending);
  for (let i = 0; i < snow.n; i++) {
    snow.pos.set([(Math.random() - .5) * 10, -4 + Math.random() * 9, -2 + Math.random() * 5], i * 3);
    snow.vel.set([(Math.random() - .5) * .1, -.18 - Math.random() * .25, 0], i * 3);
  }
  const dust = particles(lowEnd ? 120 : 220, .055, '#ffd98a', THREE.AdditiveBlending);
  dust.p.material.opacity = 0;

  // ---------- Camera, tilt and the opening ----------
  const camStart = { pos: new THREE.Vector3(), look: new THREE.Vector3(0, obj.size.y, 0) };
  const tilt = { x: 0, y: 0, gx: 0, gy: 0 };
  const into = new THREE.Vector3(), look3 = new THREE.Vector3();   // where the light comes from; where the camera looks
  let base = null, opened = -1, handedOver = false, stopped = false;

  function onTilt(e) {
    if (e.beta == null) return;
    if (!base) base = { b: e.beta, g: e.gamma };
    base.b += (e.beta - base.b) * .01; base.g += (e.gamma - base.g) * .01;
    tilt.gx = Math.max(-1, Math.min(1, (e.gamma - base.g) / 25)); tilt.gy = Math.max(-1, Math.min(1, (e.beta - base.b) / 25));
  }
  function onMouse(e) { if (e.pointerType === 'mouse') { tilt.gx = e.clientX / innerWidth * 2 - 1; tilt.gy = e.clientY / innerHeight * 2 - 1; } }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    // Distance at which something ow wide and oh tall fills `share` of the screen.
    const vHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), hHalf = vHalf * camera.aspect;
    const fit = (ow, oh, share) => Math.max(ow / 2 / hHalf, oh / 2 / vHalf) / share;
    camStart.pos.set(0, .12, 1).normalize().multiplyScalar(Math.max(6, fit(obj.size.w * 1.15, obj.size.h * 1.6, .9))).add(camStart.look);
  }

  // The moment it opens (`at` seconds from now): a soft bell chime, only while Music is on, and on Android a short
  // buzz (iPhones do not let websites vibrate). Made in the browser, so no sound file to download.
  let chime = null;
  function opening(at) {
    if (navigator.vibrate) setTimeout(() => { if (!stopped) navigator.vibrate(30); }, at * 1000);
    if (document.getElementById('bellsBtn')?.getAttribute('aria-pressed') !== 'true') return;
    try {
      chime = new (window.AudioContext || window.webkitAudioContext)();   // made during the guest's tap, so it may play
      const t0 = chime.currentTime + at;
      [1318.5, 1975.5, 2637].forEach((hz, i) => {                          // E, B, E: a small bell, struck three times
        const o = chime.createOscillator(), g = chime.createGain(), start = t0 + i * .07;
        o.frequency.value = hz;
        g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(.06, start + .01); g.gain.exponentialRampToValueAtTime(.0001, start + 1.8);
        o.connect(g).connect(chime.destination); o.start(start); o.stop(start + 1.9);
      });
      const ctx = chime; setTimeout(() => ctx.close().catch(() => {}), (at + 2.5) * 1000);
    } catch (e) { chime = null; }
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function open() {
    if (opened >= 0 || stopped) return;
    opened = clock.getElapsedTime();
    begin();                                                  // music starts on the guest's own tap
    hint.style.opacity = 0;
    const p = obj.burst();
    into.copy(p);
    opening(T.rise[0] - .25);
    for (let i = 0; i < dust.n; i++) {
      dust.pos.set([p.x, p.y, p.z], i * 3);
      const a = Math.random() * Math.PI * 2, s = .5 + Math.random() * 1.4;
      dust.vel.set([Math.cos(a) * s, Math.sin(a) * s * .8 + .6, .4 + Math.random() * .9], i * 3);
    }
    // iPhones need a tap before motion data flows; the opening tap is that tap.
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') DeviceOrientationEvent.requestPermission().catch(() => {});
  }
  function onTap(e) {
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (ray.intersectObject(obj.group, true).length) open();
  }
  function onKey(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }

  // Ends the 3D opening (after it played, or when the guest pressed Skip or Less motion) and frees the graphics memory.
  function stop() {
    if (stopped) return; stopped = true;
    // Skipped before it opened: the chime must not ring later over the page.
    if (chime && (opened < 0 || clock.getElapsedTime() - opened < T.rise[0])) chime.close().catch(() => {});
    removeEventListener('deviceorientation', onTilt); removeEventListener('pointermove', onMouse); removeEventListener('resize', resize);
    ['skip', 'calmBtn'].forEach(id => document.getElementById(id)?.removeEventListener('click', stop));
    if (!handedOver) { handedOver = true; finish(); }
    document.body.classList.remove('open3d-live');
    document.documentElement.style.overflow = '';
    layer.classList.add('off');
    setTimeout(() => {
      renderer.setAnimationLoop(null);
      scene.traverse(o => {
        o.geometry?.dispose();
        [].concat(o.material || []).forEach(m => { ['map', 'bumpMap', 'emissiveMap'].forEach(k => m[k]?.dispose()); m.dispose(); });
      });
      env.dispose();
      renderer.dispose(); layer.remove(); style.remove();
      document.body.classList.remove('open3d');
    }, 850);
  }

  const clock = new THREE.Clock();
  function frame() {
    const dt = Math.min(clock.getDelta(), .05), t = clock.getElapsedTime();
    const k = opened < 0 ? -1 : t - opened;                  // seconds since the tap
    obj.animate(k, t, k < 0 ? 1 : 1 - ease(span(k, 0, 1)));

    if (k >= 0) {
      if (k > T.rise[0] + FLY) stop();
      glow.style.opacity = clamp01(span(k, T.rise[0] + .15, T.rise[0] + FLY)) ** 1.5;
      for (let i = 0; i < dust.n; i++) {
        const j = i * 3; dust.vel[j + 1] -= .8 * dt;
        dust.pos[j] += dust.vel[j] * dt; dust.pos[j + 1] += dust.vel[j + 1] * dt; dust.pos[j + 2] += dust.vel[j + 2] * dt;
      }
      dust.p.geometry.attributes.position.needsUpdate = true;
      dust.p.material.opacity = .95 * (1 - clamp01(span(k, 1.5, 4.5)));
    }

    tilt.x += (tilt.gx - tilt.x) * .06; tilt.y += (tilt.gy - tilt.y) * .06;
    // Into the light: from just before the object opens, the camera speeds up towards where its light comes from.
    const f = k < 0 ? 0 : clamp01(span(k, T.rise[0] - .5, T.rise[0] + FLY)) ** 2;
    camera.position.lerpVectors(camStart.pos, into, f * .8);
    camera.position.x += tilt.x * .5 * (1 - f); camera.position.y += tilt.y * .3 * (1 - f);
    camera.position.z -= k < 0 ? Math.sin(t * .35) * .1 : 0;
    look3.lerpVectors(camStart.look, into, Math.min(1, f * 2));
    camera.lookAt(look3);

    for (let i = 0; i < snow.n; i++) {
      const j = i * 3;
      snow.pos[j] += (snow.vel[j] + Math.sin(t * .6 + i) * .04) * dt; snow.pos[j + 1] += snow.vel[j + 1] * dt;
      if (snow.pos[j + 1] < -4) { snow.pos[j + 1] = 5; snow.pos[j] = (Math.random() - .5) * 10; }
    }
    snow.p.geometry.attributes.position.needsUpdate = true;
    renderer.render(scene, camera);
  }

  // ---------- Show it: only once the first picture is drawn does it cover the page's own object ----------
  resize();
  renderer.compile(scene, camera);   // prepare every part now, so the opening never stalls on a phone
  frame();
  if (stage.classList.contains('s1')) { renderer.dispose(); return; }
  document.head.append(style); document.body.append(layer);
  document.body.classList.add('open3d', 'open3d-live');
  document.documentElement.style.overflow = 'hidden';
  requestAnimationFrame(() => layer.classList.add('on'));
  canvas.addEventListener('pointerup', onTap); canvas.addEventListener('keydown', onKey);
  canvas.addEventListener('webglcontextlost', stop);
  addEventListener('deviceorientation', onTilt); addEventListener('pointermove', onMouse); addEventListener('resize', resize);
  ['skip', 'calmBtn'].forEach(id => document.getElementById(id)?.addEventListener('click', stop));
  // A drawing error mid-opening (a driver bug, a lost graphics context) hands the guest the page's own card.
  renderer.setAnimationLoop(() => { try { frame(); } catch (e) { stop(); } });
  if (window.top === window.self) canvas.focus({ preventScroll: true });   // inside the maker's preview, focus stays with the maker
}
