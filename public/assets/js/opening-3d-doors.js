/* The Grand doors card in 3D: an arched doorway with two panelled doors, ring handles and wreaths.
   The doors swing open into warm golden light and the card floats out to the guest.
   The engine does the studio, card and hand-over. */
import { ease, easeIO, span } from './opening-3d-engine.js';

export function build({ THREE, look, linen, shiny }) {
  const HW = 1.25, BOT = -1.85, SPRING = .55, DEPTH = .14;   // half the doorway's width, its floor, where the arch starts
  const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: look.paper, roughness: .55, bumpMap: linen, bumpScale: .5 });
  const frameMat = new THREE.MeshStandardMaterial({ color: look.paperDark, roughness: .6, bumpMap: linen, bumpScale: .4 });
  const metal = shiny(new THREE.MeshStandardMaterial({ color: look.metal, metalness: .9, roughness: .28 }));

  // Golden light beyond the doors.
  const beyond = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, SPRING - BOT + HW), new THREE.MeshBasicMaterial({ color: '#2a170c' }));
  beyond.position.set(0, (BOT + SPRING + HW) / 2, -.9); group.add(beyond);
  const light = new THREE.PointLight('#ffcf85', 0, 7); light.position.set(0, 0, -.5); group.add(light);

  // Frame: two pillars, an arch, a step, and metal trim.
  [-1, 1].forEach(s => {
    const p = shadowed(new THREE.Mesh(new THREE.BoxGeometry(.38, SPRING - BOT, .5), frameMat)); p.position.set(s * (HW + .19), (BOT + SPRING) / 2, 0); group.add(p);
    const cap = shadowed(new THREE.Mesh(new THREE.BoxGeometry(.48, .1, .58), metal)); cap.position.set(s * (HW + .19), SPRING, 0); group.add(cap);
  });
  const arch = shadowed(new THREE.Mesh(new THREE.TorusGeometry(HW + .19, .19, 16, 48, Math.PI), frameMat)); arch.position.y = SPRING; arch.scale.z = 1.3; group.add(arch);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(HW + .01, .03, 8, 48, Math.PI), metal); trim.position.set(0, SPRING, .2); group.add(trim);
  const keystone = shadowed(new THREE.Mesh(new THREE.BoxGeometry(.3, .36, .55), metal)); keystone.position.y = SPRING + HW + .2; group.add(keystone);
  const step = shadowed(new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 1.2, .16, 1), frameMat)); step.position.set(0, BOT - .08, .2); group.add(step);

  // A door leaf: hinged at its outer edge (side -1 left, 1 right); flat bottom, quarter-arch top.
  function leaf(side) {
    const hinge = new THREE.Group(); hinge.position.set(side * HW, 0, 0); group.add(hinge);
    const s = new THREE.Shape(), d = side * -1;               // the leaf runs from the hinge towards the middle
    s.moveTo(0, BOT); s.lineTo(d * HW, BOT); s.lineTo(d * HW, SPRING + HW);
    s.absarc(d * HW, SPRING, HW, Math.PI / 2, d > 0 ? Math.PI : 0, d < 0); s.lineTo(0, BOT);
    const geo = new THREE.ExtrudeGeometry(s, { depth: DEPTH, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 1 });
    geo.translate(0, 0, -DEPTH / 2);
    const door = shadowed(new THREE.Mesh(geo, wood)); hinge.add(door);
    // Two raised panels outlined in metal.
    [[BOT + .35, BOT + 1.35], [BOT + 1.6, SPRING + .2]].forEach(([y0, y1]) => {
      const w = HW * .62, cx = d * HW * .5, h = y1 - y0;
      const panel = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, .03), wood)); panel.position.set(cx, (y0 + y1) / 2, DEPTH / 2 + .02); hinge.add(panel);
      [[w, .025, 0, h / 2], [w, .025, 0, -h / 2], [.025, h, w / 2, 0], [.025, h, -w / 2, 0]].forEach(([bw, bh, x, y]) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, .035), metal); b.position.set(cx + x, (y0 + y1) / 2 + y, DEPTH / 2 + .04); hinge.add(b);
      });
    });
    // Ring handle near the middle.
    const ring = shadowed(new THREE.Mesh(new THREE.TorusGeometry(.13, .025, 10, 32), metal)); ring.position.set(d * (HW - .22), BOT + 1.5, DEPTH / 2 + .07); hinge.add(ring);
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .05, 16), metal); boss.rotation.x = Math.PI / 2; boss.position.set(d * (HW - .22), BOT + 1.63, DEPTH / 2 + .05); hinge.add(boss);
    // A small wreath with berries.
    const wreath = new THREE.Group(); wreath.position.set(d * HW * .5, SPRING + .45, DEPTH / 2 + .07); hinge.add(wreath);
    wreath.add(shadowed(new THREE.Mesh(new THREE.TorusGeometry(.24, .07, 10, 28), new THREE.MeshStandardMaterial({ color: '#1f5a3c', roughness: .85 }))));
    const berry = new THREE.MeshStandardMaterial({ color: '#b3262e', roughness: .3 });
    for (let i = 0; i < 7; i++) { const a = i * .9 + .4, b = new THREE.Mesh(new THREE.SphereGeometry(.035, 10, 8), berry); b.position.set(Math.cos(a) * .24, Math.sin(a) * .24, .07); wreath.add(b); }
    const bowM = new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 8), metal); bowM.scale.set(1.6, .8, .6); bowM.position.set(0, -.24, .08); wreath.add(bowM);
    return hinge;
  }
  const doors = [leaf(-1), leaf(1)];

  return {
    group,
    size: { w: HW * 2 + 1, h: SPRING - BOT + HW + .6, y: -.25 },
    burst: () => new THREE.Vector3(0, BOT + 1.5, .3).applyMatrix4(group.matrixWorld),
    card: { parent: group, from: new THREE.Vector3(0, -.2, -.7), to: new THREE.Vector3(0, .4, .6), scale0: .35 },
    T: { rise: [1.4, 3.0] },
    animate(k, t, hold) {
      group.rotation.y = Math.sin(t * .4) * .1 * hold;
      light.intensity = k < 0 ? 0 : 14 * ease(span(k, .2, 1.4));
      if (k < 0) {                                               // light glints at the gap between the doors
        doors[0].rotation.y = .03 + Math.sin(t * 1.3) * .01; doors[1].rotation.y = -doors[0].rotation.y;
        beyond.material.color.set('#2a170c');
        return;
      }
      const o = easeIO(span(k, .15, 1.9));                       // the doors swing open, away from the guest
      doors[0].rotation.y = .03 + 1.6 * o; doors[1].rotation.y = -doors[0].rotation.y;
      beyond.material.color.set('#2a170c').lerp(new THREE.Color('#ffd9a0'), ease(span(k, .2, 1.3)));
    }
  };
}
