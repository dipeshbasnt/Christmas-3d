/* The Christmas tree card in 3D: a decorated tree with twinkling lights, baubles and a star.
   The big glowing ornament in front comes forward and opens; the card appears from inside it.
   The engine does the studio, card and hand-over. */
import { clamp01, ease, easeIO, span } from './opening-3d-engine.js';

export function build({ THREE, look, dot, lowEnd, canvasTexture, crest, shiny }) {
  const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };
  const group = new THREE.Group();
  const tree = new THREE.Group(); tree.position.y = -1.95; group.add(tree);

  // Tiers of needles: a needle texture on stacked cones.
  const needles = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#1d4a33'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = 6 + Math.random() * 10;
      g.strokeStyle = Math.random() < .5 ? '#2c6a49' : '#143826'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + l * .4, y + l); g.stroke();
    }
  });
  needles.wrapS = needles.wrapT = THREE.RepeatWrapping; needles.repeat.set(4, 2);
  const pine = new THREE.MeshStandardMaterial({ map: needles, roughness: .9 });
  const TIERS = [[1.55, 1.5, .75], [1.22, 1.3, 1.6], [.9, 1.1, 2.35], [.55, .9, 3.0]];   // radius, height, centre
  TIERS.forEach(([r, h, y]) => { const c = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, 32, 1, true), pine)); c.position.y = y; tree.add(c); });
  const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(.18, .22, .5, 16), new THREE.MeshStandardMaterial({ color: '#4a2e1c', roughness: .9 })));
  trunk.position.y = -.05; tree.add(trunk);
  const metal = shiny(new THREE.MeshStandardMaterial({ color: look.metal, metalness: .9, roughness: .25 }));
  const pot = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(.42, .34, .45, 32), metal)); pot.position.y = -.25; tree.add(pot);

  // A point on the tree's surface: tier i, angle a, height fraction f (0 bottom .. 1 top of the tier).
  const onTree = (i, a, f, out = .02) => {
    const [r, h, y] = TIERS[i], rr = r * (1 - f) + out;
    return new THREE.Vector3(Math.sin(a) * rr, y - h / 2 + h * f, Math.cos(a) * rr);
  };
  // Baubles in the card's colours.
  const glossy = shiny(new THREE.MeshPhysicalMaterial({ color: look.paper, roughness: .15, clearcoat: 1, metalness: .2 }));
  const pearl = new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: .3 });
  const bauble = new THREE.SphereGeometry(1, 20, 14);
  let n = 0;
  TIERS.slice(0, 3).forEach((_, i) => {
    for (let a = 0; a < Math.PI * 2; a += .9 - i * .08) {
      const m = shadowed(new THREE.Mesh(bauble, [metal, glossy, pearl][n++ % 3]));
      m.scale.setScalar(.09 + Math.random() * .04); m.position.copy(onTree(i, a + i, .15 + Math.random() * .3, .06)); tree.add(m);
    }
  });
  // Fairy lights spiralling up, twinkling.
  const L = lowEnd ? 70 : 120, lp = new Float32Array(L * 3);
  for (let j = 0; j < L; j++) {
    const f = j / L, i = Math.min(3, Math.floor(f * 4)), local = f * 4 - i;
    lp.set(onTree(i, f * Math.PI * 11, local * .9, .04).toArray(), j * 3);
  }
  const lightsGeo = new THREE.BufferGeometry(); lightsGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  const fairy = new THREE.Points(lightsGeo, new THREE.PointsMaterial({ size: .13, map: dot, color: '#ffd27a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  tree.add(fairy);
  // Star on top.
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .13 : .3; starShape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const star = shadowed(new THREE.Mesh(new THREE.ExtrudeGeometry(starShape, { depth: .06, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 2 }),
    shiny(new THREE.MeshStandardMaterial({ color: look.metalLight, metalness: .9, roughness: .2, emissive: look.metal, emissiveIntensity: .5 }))));
  star.position.set(0, 3.62, -.03); tree.add(star);

  // The hero ornament: two glossy halves with a medallion, a metal cap and loop. It glows while waiting.
  const ORN = new THREE.Vector3(0, 1.45, 1.35), OR = .38;
  const orn = new THREE.Group(); orn.position.copy(ORN); tree.add(orn);
  const shell = shiny(new THREE.MeshPhysicalMaterial({ color: look.paper, roughness: .12, clearcoat: 1, metalness: .25, emissive: look.metal, emissiveIntensity: .1 }));
  const halves = [0, 1].map(i => {
    const h = shadowed(new THREE.Mesh(new THREE.SphereGeometry(OR, 40, 28, i * Math.PI, Math.PI), shell)); orn.add(h); return h;
  });
  const face = shiny(new THREE.MeshStandardMaterial({ ...crest(), bumpScale: 3, metalness: .8, roughness: .3, transparent: true }));
  const medal = new THREE.Mesh(new THREE.CircleGeometry(OR * .55, 40), face); medal.position.z = OR + .005; orn.add(medal);
  const cap = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(.08, .1, .1, 20), metal)); cap.position.y = OR + .03; orn.add(cap);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(.06, .015, 8, 20), metal); loop.position.y = OR + .12; orn.add(loop);
  const glow = new THREE.PointLight('#ffd89a', 1.5, 3); glow.position.z = .3; orn.add(glow);

  return {
    group,
    size: { w: 3.3, h: 4.2, y: -.1 },
    burst: () => orn.getWorldPosition(new THREE.Vector3()),
    card: { parent: tree, from: ORN.clone().add(new THREE.Vector3(0, 0, .6)), to: ORN.clone().add(new THREE.Vector3(0, 1.1, 1.0)), scale0: .15 },
    T: { rise: [1.3, 3.0] },
    animate(k, t, hold) {
      group.rotation.y = Math.sin(t * .4) * .12 * hold;
      fairy.material.size = .12 + Math.sin(t * 3) * .02;          // the lights twinkle
      fairy.material.opacity = .75 + Math.sin(t * 5.3) * .25;
      star.rotation.y = Math.sin(t * .8) * .3;
      if (k < 0) { glow.intensity = 1.2 + Math.sin(t * 2.2) * .6; shell.emissiveIntensity = .1 + Math.sin(t * 2.2) * .08; return; }
      const f = easeIO(span(k, 0, .8));                          // the ornament comes forward
      orn.position.set(ORN.x, ORN.y + .15 * f, ORN.z + .6 * f);
      const o = ease(span(k, .7, 1.6));                          // and opens: the halves part and fade
      halves[0].position.x = .5 * o; halves[0].rotation.y = .9 * o;
      halves[1].position.x = -.5 * o; halves[1].rotation.y = -.9 * o;
      const fade = 1 - clamp01(span(k, 1.3, 1.9));
      [shell, face].forEach(m => { m.transparent = true; m.opacity = fade; });
      medal.position.z = OR + .005 + .4 * o; cap.position.y = OR + .03 + .5 * o; loop.position.y = OR + .12 + .5 * o;
      cap.visible = loop.visible = halves[0].visible = halves[1].visible = medal.visible = fade > 0;
      glow.intensity = 1.5 + 9 * ease(span(k, .6, 1.4)) * (1 - .6 * ease(span(k, 3, 5)));
    }
  };
}
