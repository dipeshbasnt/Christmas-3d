/*
 * What a card shows about its package (Rato Panda Digitals).
 * - Free cards (window.RATO_STATUS = "free", set by the server on short links) get a small
 *   "Made with Rato Panda" line linking to the card maker.
 * - A card opened from a hand-typed address (no window.RATO_CARD) gets a "Preview" ribbon,
 *   except inside the card maker's own live preview.
 * - Paid cards show nothing extra.
 */
(function () {
  'use strict';
  var card = document.getElementById('invite');
  if (!card) return;

  function inMakerPreview() {
    try { return window.top !== window.self && window.parent.location.origin === location.origin; } catch (e) { return false; }
  }

  var css = document.createElement('style');
  css.textContent =
    '.rp-mark{margin:14px 0 0;text-align:center;font-size:.82rem;color:var(--ink-soft,#6b5a3e)}' +
    '.rp-mark a{color:inherit;text-underline-offset:3px}' +
    '.rp-ribbon{position:absolute;inset:0;overflow:hidden;pointer-events:none;border-radius:inherit;z-index:5}' +
    '.rp-ribbon span{position:absolute;top:50%;left:50%;width:160%;padding:10px 0;transform:translate(-50%,-50%) rotate(-28deg);' +
    'background:rgba(178,62,43,.82);color:#fff7e6;font:600 1.1rem/1 Jost,Arial,sans-serif;letter-spacing:.3em;text-align:center;' +
    'box-shadow:0 4px 14px rgba(0,0,0,.25)}' +
    '.rp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}';
  document.head.appendChild(css);

  if (window.RATO_STATUS === 'free') {
    var mark = document.createElement('p');
    mark.className = 'rp-mark';
    var link = document.createElement('a');
    link.href = '/';
    link.textContent = 'Made with Rato Panda. Make yours free.';
    mark.appendChild(link);
    card.appendChild(mark);
  } else if (!window.RATO_CARD && !inMakerPreview()) {
    if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
    var ribbon = document.createElement('div');
    ribbon.className = 'rp-ribbon';
    ribbon.setAttribute('aria-hidden', 'true');
    ribbon.innerHTML = '<span>PREVIEW</span>';
    card.appendChild(ribbon);
    var note = document.createElement('p');
    note.className = 'rp-sr';
    note.textContent = 'Preview. This card has not been sent yet.';
    card.insertBefore(note, card.firstChild);
  }
})();
