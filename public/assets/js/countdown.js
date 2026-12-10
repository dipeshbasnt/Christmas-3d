/* Christmas countdown for Rato Panda Digitals cards.
   Fills #countdown on the card: days, hours, minutes and seconds until 25 December (the reader's own time).
   On Christmas Day it says so; from 26 December to the end of the year it stays hidden. */
(function () {
  var el = document.getElementById('countdown');
  if (!el) return;
  var head = el.querySelector('.cd-head');
  var row = el.querySelector('.cd-row');
  var num = {}, unit = {};
  el.querySelectorAll('[data-n]').forEach(function (n) { num[n.dataset.n] = n; });
  el.querySelectorAll('[data-u]').forEach(function (u) { unit[u.dataset.u] = u; });
  var names = { d: ['day', 'days'], h: ['hour', 'hours'], m: ['minute', 'minutes'], s: ['second', 'seconds'] };
  var pad = function (v) { return v < 10 ? '0' + v : String(v); };

  function render(now) {
    var y = now.getFullYear(), month = now.getMonth(), day = now.getDate();
    if (month === 11 && day > 25) { el.hidden = true; return; }
    el.hidden = false;
    if (month === 11 && day === 25) {
      el.classList.add('is-today');
      row.hidden = true;
      head.textContent = "It's Christmas Day!";
      el.setAttribute('aria-label', "It's Christmas Day");
      return;
    }
    el.classList.remove('is-today');
    row.hidden = false;
    head.textContent = 'Until Christmas';
    var total = Math.max(0, Math.floor((new Date(y, 11, 25) - now) / 1000));
    var v = { d: Math.floor(total / 86400), h: Math.floor(total % 86400 / 3600), m: Math.floor(total % 3600 / 60), s: total % 60 };
    Object.keys(v).forEach(function (k) {
      num[k].textContent = k === 'd' ? String(v[k]) : pad(v[k]);
      unit[k].textContent = names[k][v[k] === 1 ? 0 : 1];
    });
    el.setAttribute('aria-label', v.d + ' ' + names.d[v.d === 1 ? 0 : 1] + ', ' + v.h + ' ' + names.h[v.h === 1 ? 0 : 1] +
      ' and ' + v.m + ' ' + names.m[v.m === 1 ? 0 : 1] + ' until Christmas');
  }

  render(new Date());
  setInterval(function () { render(new Date()); }, 1000);
  window.RatoCountdown = { render: render };
})();
