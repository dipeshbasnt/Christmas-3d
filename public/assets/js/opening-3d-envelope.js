/* The Envelope card in 3D: linen paper, a wax seal with a laurel wreath, a flap that opens and a lining inside.
   The engine (opening-3d-engine.js) does the studio, the card and the hand-over. */
import { clamp01, ease, easeIO, span } from './opening-3d-engine.js';

export function build({ THREE, look, linen, canvasTexture, crest, shiny }) {
  const W = 3.2, H = 2.1, FLAP = 1.25, SEAL_R = .44;
  const paper = new THREE.MeshStandardMaterial({ color: look.paper, roughness: .78, bumpMap: linen, bumpScale: .9 });
  const paperDark = new THREE.MeshStandardMaterial({ color: look.paperDark, roughness: .8, bumpMap: linen, bumpScale: .9 });
  const lining = shiny(new THREE.MeshStandardMaterial({ color: look.lining, metalness: .55, roughness: .4,
    map: canvasTexture(256, 256, (g, w, h) => { g.fillStyle = look.lining; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,250,235,.35)'; g.lineWidth = 1.5;
      for (let i = -h; i < w; i += 14) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); } }) }));

  const group = new THREE.Group();
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, .05), paper);
  back.castShadow = true; back.receiveShadow = true; group.add(back);
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(W - .1, H - .1), lining); inside.position.z = .026; group.add(inside);

  function tri(points, mat, z) {
    const geo = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
    // ShapeGeometry's UVs are in scene units; rescale them so the linen weave matches the back.
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / W + .5, uv.getY(i) / H + .5);
    const m = new THREE.Mesh(geo, mat); m.position.z = z; m.castShadow = true; m.receiveShadow = true; return m;
  }
  // Front pocket: the side folds a shade darker, as folded paper catches the light.
  group.add(tri([[-W / 2, -H / 2], [-W / 2, H / 2], [.02, -.1]], paperDark, .085));
  group.add(tri([[W / 2, -H / 2], [W / 2, H / 2], [-.02, -.1]], paperDark, .085));
  group.add(tri([[-W / 2, -H / 2], [W / 2, -H / 2], [0, .02]], paper, .09));
  // Top flap, hinged on the top edge: paper outside, lining inside.
  const hinge = new THREE.Group(); hinge.position.set(0, H / 2, .1); group.add(hinge);
  const flapPts = [[-W / 2, 0], [W / 2, 0], [0, -FLAP]];
  const flapBack = tri(flapPts, lining, 0); flapBack.rotation.y = Math.PI; flapBack.scale.x = -1;
  hinge.add(tri(flapPts, paper, .006), flapBack);

  // Wax seal in two halves so it can crack.
  const metal = shiny(new THREE.MeshStandardMaterial({ color: look.metal, metalness: .85, roughness: .35 }));
  const metalFace = shiny(new THREE.MeshStandardMaterial({ ...crest(), bumpScale: 3, metalness: .8, roughness: .32 }));
  const seal = new THREE.Group(); seal.position.set(0, -FLAP + .06, .05); hinge.add(seal);
  const halves = [0, 1].map(i => {
    const half = new THREE.Group();
    // Half 0 covers x >= 0 and half 1 covers x <= 0, once the disc is turned to face the camera.
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(SEAL_R, SEAL_R + .03, .1, 48, 1, false, i * Math.PI, Math.PI), [metal, metalFace, metal]);
    disc.rotation.x = Math.PI / 2; disc.castShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(SEAL_R - .02, .05, 10, 32, Math.PI), metal);
    ring.rotation.z = i ? Math.PI / 2 : -Math.PI / 2; ring.position.z = .06; ring.castShadow = true;
    half.add(disc, ring); seal.add(half); return half;
  });
  const glow = new THREE.PointLight('#ffd89a', 0, 4); glow.position.set(0, .3, .7); group.add(glow);

  return {
    group,
    size: { w: W, h: H * 1.4, y: .05 },
    burst: () => seal.getWorldPosition(new THREE.Vector3()),
    card: { parent: group, from: new THREE.Vector3(0, -.08, .05), to: new THREE.Vector3(0, 1.82, .05), scale0: 1, early: true },
    animate(k, t, hold) {
      // Held out with a slow sway; it settles as it opens.
      group.rotation.y = (Math.sin(t * .55) * .1 - .06) * hold;
      group.rotation.x = (Math.sin(t * .4) * .04 + .04) * hold;
      group.position.y = Math.sin(t * .8) * .05 * hold;
      if (k < 0) return;
      const s = ease(span(k, 0, 1.1));                       // the seal cracks and falls away
      halves[0].position.set(.4 * s, -.3 * s * s, .35 * s); halves[0].rotation.z = -1.1 * s;
      halves[1].position.set(-.4 * s, -.35 * s * s, .35 * s); halves[1].rotation.z = 1.1 * s;
      const fade = 1 - clamp01(span(k, .6, 1.1));
      seal.visible = fade > 0;
      [metal, metalFace].forEach(m => { m.transparent = true; m.opacity = fade; });
      hinge.rotation.x = -2.8 * easeIO(span(k, .4, 1.9));    // the flap swings open
      glow.intensity = 8 * ease(span(k, .7, 1.8)) * (1 - .5 * ease(span(k, 3, 5)));
    }
  };
}
