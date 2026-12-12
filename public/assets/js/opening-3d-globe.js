/* The Snow globe card in 3D: a glass globe on a lacquered base with a little snowy village inside.
   A tap shakes it, the snow swirls, the glass melts into light and the card comes out.
   The engine does the studio, card and hand-over. */
import { clamp01, ease, easeIO, span } from './opening-3d-engine.js';

export function build({ THREE, look, dot, lowEnd, shiny }) {
  const R = 1.2, CY = .05;                                   // glass radius, glass centre height
  const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };
  const group = new THREE.Group();
  const globe = new THREE.Group(); group.add(globe);          // everything that shakes

  // Base: lacquer in the card's colour with metal bands.
  const lacquer = shiny(new THREE.MeshStandardMaterial({ color: look.paper, roughness: .32, metalness: .1 }));
  const metal = shiny(new THREE.MeshStandardMaterial({ color: look.metal, metalness: .9, roughness: .3 }));
  const base = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.25, .62, 64), lacquer)); base.position.y = CY - R + .02; globe.add(base);
  [[CY - R + .33, 1.01], [CY - R - .28, 1.24]].forEach(([y, r]) => {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, .035, 10, 64), metal); band.rotation.x = Math.PI / 2; band.position.y = y; globe.add(band);
  });

  // The village inside: snowy ground, a house with lit windows, little trees.
  const village = new THREE.Group(); village.position.y = CY - .45; globe.add(village);
  const snowMat = new THREE.MeshStandardMaterial({ color: '#f4f7fc', roughness: .9 });
  const ground = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1.08, 48, 16, 0, Math.PI * 2, 0, .5), snowMat));
  ground.scale.y = .35; ground.position.y = -.28; village.add(ground);
  const house = new THREE.Group(); house.position.set(.1, .02, -.1); house.rotation.y = -.4; village.add(house);
  house.add(shadowed(new THREE.Mesh(new THREE.BoxGeometry(.52, .36, .42), new THREE.MeshStandardMaterial({ color: '#efe2c8', roughness: .8 }))));
  const roof = shadowed(new THREE.Mesh(new THREE.ConeGeometry(.44, .3, 4), new THREE.MeshStandardMaterial({ color: look.paperDark, roughness: .6 })));
  roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, .8); roof.position.y = .33; house.add(roof);
  const lit = new THREE.MeshStandardMaterial({ color: '#ffcf7a', emissive: '#ffb54a', emissiveIntensity: 2.2 });
  [[-.13, .03], [.13, .03]].forEach(([x, y]) => { const w = new THREE.Mesh(new THREE.PlaneGeometry(.1, .1), lit); w.position.set(x, y, .211); house.add(w); });
  const door = new THREE.Mesh(new THREE.PlaneGeometry(.1, .17), new THREE.MeshStandardMaterial({ color: look.paperDark })); door.position.set(0, -.09, .212); house.add(door);
  const pine = new THREE.MeshStandardMaterial({ color: '#1f5a3c', roughness: .85 });
  [[-.55, -.05, .1, .55], [-.3, .25, -.35, .7], [.62, .1, -.15, .5], [.45, -.2, .3, .38]].forEach(([x, z, y0, s]) => {
    const tree = new THREE.Group(); tree.position.set(x, .02 + y0 * .1, z); tree.scale.setScalar(s); village.add(tree);
    [[.32, .45, .2], [.24, .36, .45], [.15, .28, .66]].forEach(([r, h, y]) => {
      const c = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, 16), pine)); c.position.y = y; tree.add(c);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * .55, h * .35, 16), snowMat); cap.position.y = y + h * .33; tree.add(cap);
    });
  });
  const warm = new THREE.PointLight('#ffc070', 1.2, 2.2); warm.position.set(.1, .15, .4); village.add(warm);

  // Snow inside the globe: settled at first, swirling once shaken.
  const n = lowEnd ? 90 : 160, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, r = Math.random() * .9; pos.set([Math.cos(a) * r, CY - .55 + Math.random() * .9, Math.sin(a) * r], i * 3); }
  const flakesGeo = new THREE.BufferGeometry(); flakesGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const flakes = new THREE.Points(flakesGeo, new THREE.PointsMaterial({ size: .045, map: dot, color: '#ffffff', transparent: true, depthWrite: false }));
  globe.add(flakes);

  // Glass: clear, with reflections from the studio; drawn last so the village shows through.
  const glass = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 48), shiny(new THREE.MeshPhysicalMaterial({
    color: '#ffffff', metalness: 0, roughness: .04, clearcoat: 1, clearcoatRoughness: .05, transparent: true, opacity: .16,
    envMapIntensity: 2.2, depthWrite: false, specularIntensity: 1 })));
  glass.position.y = CY; glass.renderOrder = 2; globe.add(glass);
  const glow = new THREE.PointLight('#ffe0a8', 0, 5); glow.position.y = CY; globe.add(glow);

  let shaken = false;
  return {
    group,
    size: { w: 2.6, h: R * 2 + .7, y: CY - .2 },
    burst: () => glass.getWorldPosition(new THREE.Vector3()),
    card: { parent: globe, from: new THREE.Vector3(0, CY, .1), to: new THREE.Vector3(0, CY + 1.6, .3), scale0: .2 },
    T: { rise: [1.5, 3.0] },
    animate(k, t, hold) {
      group.rotation.y = Math.sin(t * .45) * .16 * hold;
      group.position.y = Math.sin(t * .8) * .04 * hold;
      if (k >= 0 && !shaken) {                                 // the shake throws the snow up and around
        shaken = true;
        for (let i = 0; i < n; i++) vel.set([(Math.random() - .5) * 1.6, 1 + Math.random() * 1.6, (Math.random() - .5) * 1.6], i * 3);
      }
      if (k >= 0) {
        const s = 1 - clamp01(k / .9);                          // a quick decaying wobble
        globe.rotation.z = Math.sin(k * 28) * .12 * s; globe.position.x = Math.sin(k * 24) * .06 * s;
        const dt = 1 / 60;
        for (let i = 0; i < n; i++) {
          const j = i * 3;
          vel[j + 1] -= .9 * dt; vel[j] *= .985; vel[j + 2] *= .985; vel[j + 1] = Math.max(vel[j + 1], -.35);
          pos[j] += vel[j] * dt + Math.sin(t * 2 + i) * .002; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
          const dx = pos[j], dy = pos[j + 1] - CY, dz = pos[j + 2], d = Math.hypot(dx, dy, dz);
          if (d > R * .92) { const f = R * .92 / d; pos[j] = dx * f; pos[j + 1] = CY + dy * f; pos[j + 2] = dz * f; vel[j] *= -.4; vel[j + 2] *= -.4; }
          if (pos[j + 1] < CY - .55) { pos[j + 1] = CY - .55; vel[j + 1] = 0; }
        }
        flakesGeo.attributes.position.needsUpdate = true;
        const m = easeIO(span(k, 1, 2.2));                      // the glass melts into light
        glass.material.opacity = .16 * (1 - m); glass.scale.setScalar(1 + .12 * m); glass.visible = m < 1;
        flakes.material.opacity = 1 - ease(span(k, 2.2, 3.2));
        glow.intensity = 10 * ease(span(k, .9, 1.8)) * (1 - .6 * ease(span(k, 3, 5)));
      }
    }
  };
}
