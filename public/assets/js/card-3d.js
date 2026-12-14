// When you change this file, raise ?v= on its <script> tag in templates/card-page.html (then npm run build:cards) so phones fetch the new copy.
/*
 * Premium feel shared by every card style (Rato Panda Digitals).
 * Loaded at the very start of <body>, so the colours apply before anything is drawn.
 *
 * 1. Premium colours (?theme=gold|silver|rose): background, card ink, foil metal and,
 *    on the gift box, the wrapping paper and ribbon.
 * 2. Phone tilt: once the card is open, the phone's motion sensor feeds the card's own tilt
 *    values (--rx, --ry, --sx on #invite), which already drive its shadow, depth layers and
 *    light sheen. A finger drag or mouse still wins. iPhones ask for motion access only after
 *    the guest taps "Tilt". Off with "Less motion", reduced motion, or a hidden page.
 * 3. Paper edge: a thin layer behind the card that shows its thickness as it tilts.
 */
(function () {
  'use strict';
  var body = document.body;

  // ----- 1. Premium colours. Names must match PREMIUM_THEMES in /assets/js/plans.js.
  // [background glow, background, background deep, ink, ink deep, metal, metal soft, paper 1, paper 2, ribbon 1, ribbon 2, ribbon 3]
  var THEMES = {
    gold:   ['#4a3517', '#2b1f0e', '#130d05', '#74500f', '#4f360a', '#e6c170', '#f4dea4', '#d1ad5c', '#94702a', '#f6efdf', '#ffffff', '#c9bc99'],
    silver: ['#3c4d64', '#1e293a', '#0c121b', '#31455e', '#1f2e40', '#cfd8e2', '#eef3f7', '#b4bfcc', '#727f91', '#2c4a73', '#5d7fa8', '#18304d'],
    rose:   ['#5b2a3b', '#351523', '#16080e', '#8c3150', '#621f38', '#e7b39b', '#f5d6c7', '#dc9ea9', '#a5606e', '#e7b39b', '#f8dccd', '#ad775f']
  };
  var params = new URLSearchParams(window.RATO_CARD || location.search);
  // The card maker's quick look shows the card already open with the words (its recorded 3D clip ends there).
  try {
    if (window.top !== window.self && window.parent.RatoPreviewOpen === true) {
      document.addEventListener('DOMContentLoaded', function () {
        document.body.classList.add('from3d');
        if (window.RatoOpening) window.RatoOpening.finish();
      });
    }
  } catch (e) { /* not inside our own maker */ }
  // While the 3D opening downloads, the page's own (flat) object stays hidden, so the guest never sees a flat gift
  // in other colours swap for the 3D one. opening-3d.js lifts this the moment it won't play; at most 5.5 s here,
  // so a failed download can never leave the page without its gift.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var wait = document.createElement('style');
    wait.textContent = '.open3d-wait #stage > :first-child{visibility:hidden}';
    document.head.appendChild(wait);
    body.classList.add('open3d-wait');
    setTimeout(function () { body.classList.remove('open3d-wait'); }, 5500);
  }
  // "Make your own card" opens the maker on the style and colour the guest just received (never the sender's words).
  document.addEventListener('DOMContentLoaded', function () {
    var own = document.getElementById('makeOwn'), style = window.RatoOpening && window.RatoOpening.style;
    if (own && style) own.href = '/?design=' + encodeURIComponent(style) + (params.get('theme') ? '&theme=' + encodeURIComponent(params.get('theme')) : '');
  });
  var theme = THEMES[params.get('theme')];
  if (theme) {
    var t = theme, sel = 'body[data-theme="' + params.get('theme') + '"]';
    var css = document.createElement('style');
    css.textContent = sel + '{--emerald:' + t[1] + ';--emerald-deep:' + t[2] + ';--velvet:' + t[3] + ';--velvet-deep:' + t[4] +
      ';--gold:' + t[5] + ';--gold-soft:' + t[6] + ';--p1:' + t[7] + ';--p2:' + t[8] + ';--r1:' + t[9] + ';--r2:' + t[10] + ';--r3:' + t[11] +
      ';background:radial-gradient(120% 80% at 50% 32%,' + t[0] + ' 0%,var(--emerald) 45%,var(--emerald-deep) 100%)}';
    document.head.appendChild(css);
    body.dataset.theme = params.get('theme');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t[2];
  }

  document.addEventListener('DOMContentLoaded', function () {
    var card = document.getElementById('invite'), stage = document.getElementById('stage');
    if (!card || !stage) return;

    // ----- 3. Paper edge
    var edge = document.createElement('span');
    edge.className = 'rp-edge';
    edge.setAttribute('aria-hidden', 'true');
    card.insertBefore(edge, card.firstChild);
    var style = document.createElement('style');
    style.textContent =
      // Everything on the card floats a little above the paper. Parts lying exactly on the paper's surface
      // can lose the "which is in front" contest on a phone's graphics chip while the card tilts, and
      // flicker or vanish (seen with the countdown). :where() keeps the cards' own bigger lifts in charge.
      '.invite>:where(:not(.rp-edge)){translate:0 0 3px}' +
      '.rp-edge{position:absolute;inset:0;border-radius:inherit;pointer-events:none;transform:translateZ(-5px);' +
      'background:linear-gradient(160deg,#e2d6bb,#b9a983);box-shadow:0 0 0 1px rgba(90,70,40,.25)}' +
      '.rp-tilt[hidden]{display:none}' +
      '.rp-sheen{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none;z-index:6;transform:translateZ(6px)}' +
      '.rp-sheen i{position:absolute;top:-10%;bottom:-10%;left:0;width:45%;transform:translateX(-130%);' +
      'background:linear-gradient(90deg,transparent,rgba(255,240,205,.0) 20%,rgba(255,236,190,.5) 50%,rgba(255,240,205,0) 80%,transparent);mix-blend-mode:soft-light}' +
      // Signatures: the sender's name is handwritten (it is revealed left to right, like a pen), with a gold
      // flourish drawn under it afterwards; the maker's name below the card is signed the same way.
      ".sign span{font-family:'Great Vibes',var(--serif),cursive;font-weight:400;font-size:2.35rem;line-height:1.2;letter-spacing:.01em;padding:0 .2em}" +
      '.sign span::after{content:"";display:block;height:2px;margin:2px auto 0;width:70%;border-radius:2px;' +
      'background:linear-gradient(90deg,transparent,var(--gold,#d4a64a),transparent);transform-origin:left;transform:scaleX(0)}' +
      '.s4 .sign span::after{animation:rpFlourish .9s ease-out calc(2.5s + var(--n,12) * var(--step,45ms)) forwards}' +
      '@keyframes rpFlourish{to{transform:scaleX(1)}}' +
      '@media (prefers-reduced-motion:reduce){.sign span::after,.s4 .sign span::after{animation:none;transform:none}}' +
      '.calm .sign span::after{transform:none}' +
      // from3d: the maker's quick look shows the opened card with its words at once, without writing them in.
      '.from3d .rv{transition:none!important}.from3d #headline .ch,.from3d .sign span{animation:none!important}' +
      '.from3d .sign span::after{animation:none!important;transform:none!important}';
    document.head.appendChild(style);

    // ----- 4. Reveal: when the card appears it rises from lying back to upright, and a band of gold light
    // sweeps across the paper. After a 3D opening it fades in as it rises, under the 3D card flying past.
    // Nothing moves with "Less motion" or reduced motion.
    var sheen = document.createElement('span');
    sheen.className = 'rp-sheen';
    sheen.setAttribute('aria-hidden', 'true');
    card.appendChild(sheen);
    var revealed = false;
    var onReveal = function () {
      if (revealed || !stage.classList.contains('s4')) return;
      revealed = true;
      if (body.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches || !card.animate) return;
      var after3d = body.classList.contains('open3d');
      // After a 3D opening the card rises in as the 3D picture fades (.35s), in the opened object's place.
      card.animate([
        { rotate: '1 0 0 ' + (after3d ? 14 : 24) + 'deg', scale: after3d ? '.9' : '.94', opacity: after3d ? 0 : 1 },
        { rotate: '1 0 0 -3deg', scale: '1.01', opacity: 1, offset: .72 },
        { rotate: '1 0 0 0deg', scale: '1', opacity: 1 }
      ], { duration: after3d ? 1100 : 1500, delay: after3d ? 350 : 0, fill: 'backwards', easing: 'cubic-bezier(.22, 1, .36, 1)' });
      sheen.classList.add('go');
      sheen.firstChild || sheen.appendChild(document.createElement('i'));
      sheen.firstChild.animate([{ transform: 'translateX(-130%) skewX(-18deg)' }, { transform: 'translateX(230%) skewX(-18deg)' }],
        { duration: 1300, delay: after3d ? 600 : 900, easing: 'cubic-bezier(.45, 0, .25, 1)', fill: 'both' });
    };
    if ('MutationObserver' in window) new MutationObserver(onReveal).observe(stage, { attributes: true, attributeFilter: ['class'] });

    // ----- 2. Phone tilt
    if (matchMedia('(pointer: fine)').matches || !('DeviceOrientationEvent' in window)) return;
    var reduce = matchMedia('(prefers-reduced-motion: reduce)');
    var off = function () {
      return !stage.classList.contains('s4') || body.classList.contains('calm') || reduce.matches || document.hidden;
    };
    var base = null, goal = { x: 0, y: 0 }, now = { x: 0, y: 0 }, loop = 0, applied = false, lastSx = '';
    var clamp = function (v) { return Math.max(-1, Math.min(1, v)); };

    var gotData = false;
    function onTurn(e) {
      if (e.beta == null || e.gamma == null) return;
      gotData = true;
      if (off() || card.classList.contains('held')) { base = null; goal.x = goal.y = 0; return run(); }
      if (!base) base = { b: e.beta, g: e.gamma };
      // The centre follows slowly, so a guest who changes how they hold the phone is not left tilted.
      base.b += (e.beta - base.b) * 0.01;
      base.g += (e.gamma - base.g) * 0.01;
      goal.x = clamp((e.gamma - base.g) / 22);
      goal.y = clamp((e.beta - base.b) / 22);
      run();
    }
    function run() { if (!loop) loop = requestAnimationFrame(step); }
    function step() {
      loop = 0;
      if (card.classList.contains('held')) { applied = false; return; } // the finger drag owns the tilt
      if (off()) { // Less motion or reduced motion: go still at once
        now.x = now.y = goal.x = goal.y = 0; base = null;
        if (applied) { ['--rx', '--ry', '--sx'].forEach(function (v) { card.style.removeProperty(v); }); applied = false; lastSx = ''; }
        return;
      }
      now.x += (goal.x - now.x) * 0.12;
      now.y += (goal.y - now.y) * 0.12;
      var settled = Math.abs(goal.x - now.x) < 0.002 && Math.abs(goal.y - now.y) < 0.002;
      if (settled && goal.x === 0 && goal.y === 0) {
        if (applied) { ['--rx', '--ry', '--sx'].forEach(function (v) { card.style.removeProperty(v); }); applied = false; lastSx = ''; }
        return;
      }
      card.style.setProperty('--ry', (now.x * 11).toFixed(2) + 'deg');
      card.style.setProperty('--rx', (-now.y * 7).toFixed(2) + 'deg');
      // The shadow and light sheen redraw the whole card, so they move in small steps; the turn itself is smooth.
      var sx = (Math.round(now.x * 8) / 8).toFixed(3);
      if (sx !== lastSx) { card.style.setProperty('--sx', sx); lastSx = sx; }
      applied = true;
      if (!settled) run();
    }
    function listen() { addEventListener('deviceorientation', onTurn); }

    // Most phones send motion data straight away. iPhones send nothing until the guest allows it,
    // so if nothing has arrived a moment after the card opens, offer a "Tilt" button that asks.
    listen();
    var ask = window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission;
    var corner = document.querySelector('.corner');
    if (typeof ask !== 'function' || !corner) return;
    var watch = new MutationObserver(function () {
      if (!stage.classList.contains('s4')) return;
      watch.disconnect();
      setTimeout(function () { if (!gotData) offerTilt(); }, 1200);
    });
    watch.observe(stage, { attributes: true, attributeFilter: ['class'] });
    function offerTilt() {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'corner-btn rp-tilt';
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = 'Tilt';
      btn.title = 'Move the card by tilting your phone';
      corner.appendChild(btn);
      var syncBtn = function () { btn.hidden = body.classList.contains('calm') || reduce.matches; };
      syncBtn();
      new MutationObserver(syncBtn).observe(body, { attributes: true, attributeFilter: ['class'] });
      btn.addEventListener('click', function () {
        if (btn.getAttribute('aria-pressed') === 'true') {
          removeEventListener('deviceorientation', onTurn);
          btn.setAttribute('aria-pressed', 'false');
          base = null; goal.x = goal.y = 0; return run();
        }
        ask.call(DeviceOrientationEvent).then(function (answer) {
          if (answer !== 'granted') { btn.hidden = true; return; }
          btn.setAttribute('aria-pressed', 'true');
          listen();
        }).catch(function () { btn.hidden = true; });
      });
    }
  });
})();
