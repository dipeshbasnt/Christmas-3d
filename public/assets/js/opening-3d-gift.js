/* The Gift box card in 3D: patterned wrapping paper, satin ribbon and a bow. The bow unties, the lid lifts
   away, light spills out and the card rises from inside. The engine does the studio, card and hand-over. */
import { ease, easeIO, span } from './opening-3d-engine.js';

export function build({ THREE, look, linen, canvasTexture, shiny }) {
  const BW = 2, BH = 1.5, LH = .32, LIP = .08;              // box width/depth, body height, lid height, lid overhang
  const wrap = canvasTexture(512, 512, (g, w, h) => {       // wrapping paper: a quiet lattice with small stars
    g.fillStyle = look.paper; g.fillRect(0, 0, w, h);
    g.strokeStyle = look.paperDark; g.lineWidth = 6;
    for (let i = -h; i < w; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); }
    g.fillStyle = look.metalLight; g.globalAlpha = .55;
    for (let x = 32; x < w; x += 64) for (let y = 0; y < h; y += 64) { g.beginPath(); g.arc(x, y + 32, 4, 0, Math.PI * 2); g.fill(); }
  });
  wrap.wrapS = wrap.wrapT = THREE.RepeatWrapping;
  const paper = new THREE.MeshStandardMaterial({ map: wrap, roughness: .6, bumpMap: linen, bumpScale: .5 });
  const satin = shiny(new THREE.MeshStandardMaterial({ color: look.metal, metalness: .65, roughness: .28 }));
  const inner = new THREE.MeshStandardMaterial({ color: look.lining, roughness: .7, side: THREE.BackSide });
  const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };

  const group = new THREE.Group();
  const box = new THREE.Group(); box.position.y = -.75; group.add(box);
  // Body: open-topped, so the inside shows once the lid is off.
  const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(BW, BH, BW), [paper, paper, inner, paper, paper, paper]));
  body.position.y = BH / 2; box.add(body);
  const inside = new THREE.Mesh(new THREE.BoxGeometry(BW - .04, BH - .02, BW - .04), inner); inside.position.y = BH / 2 + .01; box.add(inside);
  // Ribbon bands down the front/back and the sides.
  [[.3, BH + .01, BW + .02], [BW + .02, BH + .01, .3]].forEach(([x, y, z]) => {
    const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(x, y, z), satin)); b.position.y = BH / 2; box.add(b);
  });

  // Lid with its own bands and the bow.
  const lid = new THREE.Group(); lid.position.y = BH; box.add(lid);
  const lidBox = shadowed(new THREE.Mesh(new THREE.BoxGeometry(BW + LIP * 2, LH, BW + LIP * 2), paper)); lidBox.position.y = LH / 2 - .06; lid.add(lidBox);
  [[.3, LH + .02, BW + LIP * 2 + .02], [BW + LIP * 2 + .02, LH + .02, .3]].forEach(([x, y, z]) => {
    const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(x, y, z), satin)); b.position.y = LH / 2 - .06; lid.add(b);
  });
  const bow = new THREE.Group(); bow.position.y = LH; lid.add(bow);
  const loops = [-1, 1].map(side => {
    const loop = shadowed(new THREE.Mesh(new THREE.TorusGeometry(.36, .085, 14, 40), satin));
    loop.scale.set(1, .62, .55); loop.position.set(side * .36, .2, 0); loop.rotation.set(0, side * .35, side * .5);
    bow.add(loop); return loop;
  });
  const tails = [-1, 1].map(side => {
    const tail = shadowed(new THREE.Mesh(new THREE.BoxGeometry(.18, .03, .7), satin));
    tail.position.set(side * .18, .03, .3); tail.rotation.set(-.1, side * .45, 0); bow.add(tail); return tail;
  });
  const knot = shadowed(new THREE.Mesh(new THREE.SphereGeometry(.15, 24, 16), satin)); knot.scale.set(1, .8, 1); knot.position.y = .14; bow.add(knot);
  const glow = new THREE.PointLight('#ffd89a', 0, 5); glow.position.set(0, BH + .4, 0); box.add(glow);

  return {
    group,
    size: { w: BW * 1.45, h: BH + LH + .8, y: .1 },
    burst: () => knot.getWorldPosition(new THREE.Vector3()),
    card: { parent: box, from: new THREE.Vector3(0, BH * .45, 0), to: new THREE.Vector3(0, BH + 1.35, .1), scale0: .6 },
    animate(k, t, hold) {
      // Turned three-quarters with a slow sway while waiting; it turns to face the guest as it opens.
      group.rotation.y = (Math.sin(t * .5) * .12 - .55) * hold;
      group.rotation.x = .16 * hold + .05;
      group.position.y = Math.sin(t * .8) * .04 * hold;
      if (k < 0) return;
      const u = ease(span(k, 0, .9));                          // the bow unties: loops slide apart and away
      loops.forEach((l, i) => { const s = i ? 1 : -1; l.position.x = s * (.36 + .9 * u); l.position.y = .2 + .6 * u; l.rotation.z = s * (.5 + 2 * u); l.scale.setScalar(1 - .7 * u); });
      tails.forEach((tl, i) => { tl.rotation.y = (i ? 1 : -1) * (.45 + 1.2 * u); tl.position.z = .3 + .4 * u; });
      bow.visible = u < .98;
      knot.scale.setScalar(1 - .8 * u);
      const l = easeIO(span(k, .5, 1.7));                      // the lid lifts and slides back out of the way
      lid.position.set(0, BH + 1.7 * l, -1.6 * l * l); lid.rotation.x = -.9 * l;
      glow.intensity = 9 * ease(span(k, .7, 1.7)) * (1 - .5 * ease(span(k, 3, 5)));
    }
  };
}
