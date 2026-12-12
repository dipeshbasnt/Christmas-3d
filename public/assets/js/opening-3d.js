/* Rato Panda Digitals: the cards' 3D openings.
   Decides whether the 3D opening plays and, only then, downloads the engine, the style's scene and three.js.
   The page's own opening stays in place until the 3D picture is drawn, so if anything here fails
   the guest simply gets the regular opening. The page describes itself in window.RatoOpening. */
import { openingLook, sceneFile, want3d, tooLate } from './opening-3d-look.js';

const page = window.RatoOpening;
const file = page && sceneFile(page.style);
function makerWants3d() {
  try { return window.parent.location.origin === location.origin && window.parent.RatoPreview3d === true; } catch (e) { return false; }
}
const unhide = () => document.body.classList.remove('open3d-wait');   // shows the page's own object (card-3d.js hid it)
const webgl = () => {
  try { const c = document.createElement('canvas'); return Boolean(c.getContext('webgl2') || c.getContext('webgl')); }
  catch (e) { return false; }
};

if (file && want3d({
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  calm: document.body.classList.contains('calm'),
  // Inside a frame only when it is the card maker's own preview asking for it (Full size, Play again);
  // its small live picture, redrawn as the customer types, stays light.
  framed: window.top !== window.self && !makerWants3d(),
  webgl: webgl()
})) {
  // Fetch every file the opening needs in parallel (otherwise each is only found after the one before it).
  ['./opening-3d-engine.js', file, '../vendor/three-0.185.1/three.module.min.js', '../vendor/three-0.185.1/three.core.min.js'].forEach(href => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: new URL(href, import.meta.url).href }));
  });
  const started = performance.now();
  Promise.all([import('./opening-3d-engine.js'), import(file)])
    .then(([engine, scene]) => {
      // Too late, or card-3d.js already gave up waiting and showed the page's object: never swap it now.
      if (tooLate(started, performance.now()) || !document.body.classList.contains('open3d-wait')) { unhide(); return; }
      return engine.play(page, openingLook(page.style, document.body.dataset.theme), scene.build);
    })
    .finally(unhide)
    .catch(() => {
      // Anything going wrong leaves the page's own opening, never a blank or frozen screen.
      document.querySelector('.open3d-layer')?.remove();
      document.body.classList.remove('open3d', 'open3d-live');
      document.documentElement.style.overflow = '';
    });
} else unhide();
