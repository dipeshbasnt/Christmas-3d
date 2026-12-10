// Date and time picker for the card maker.
// One sheet with a Date tab and a Time tab. A bottom sheet on phones, a centred panel on larger screens.
// Values are written straight into two hidden inputs (date as YYYY-MM-DD, time as HH:MM), so the rest
// of the page reads them exactly as before. Each pick applies at once; Done only closes the sheet.
(function () {
  'use strict';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MAX_MONTHS_AHEAD = 24;
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const sameDay = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const startOfToday = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };
  const monthStart = d => new Date(d.getFullYear(), d.getMonth(), 1);
  const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
  const monthIndex = d => d.getFullYear() * 12 + d.getMonth();

  function parseDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 ? d : null;
  }
  function parseTime(s) {
    const m = /^([01]\d|2[0-3]):([0-5]\d)/.exec(s || '');
    return m ? { h: +m[1], m: +m[2] } : null;
  }
  const fmtDate = d => DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  const fmtDateShort = d => DAYS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
  const fmtTime = t => (t.h % 12 || 12) + ':' + pad(t.m) + ' ' + (t.h < 12 ? 'am' : 'pm');
  // The next time this day comes round (this year, or next year if it has passed).
  function next(month, day) {
    const t = startOfToday();
    const d = new Date(t.getFullYear(), month, day);
    return d < t ? new Date(t.getFullYear() + 1, month, day) : d;
  }
  const QUICK_DATES = [['Christmas Eve', 11, 24], ['Christmas Day', 11, 25], ["New Year's Eve", 11, 31]];
  const QUICK_TIMES = [[12, 0], [13, 0], [18, 0], [19, 0], [20, 0]];
  const ICON = (id) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  window.WhenPicker = function (opts) {
    const { date: dateInput, time: timeInput, dateBtn, timeBtn, onChange } = opts;
    const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ----- Build the sheet once.
    const dlg = el('dialog', 'wp');
    dlg.setAttribute('aria-labelledby', 'wpTitle');
    dlg.innerHTML = `
      <div class="wp-sheet">
        <div class="wp-grab" aria-hidden="true"></div>
        <header class="wp-head">
          <h2 class="wp-title" id="wpTitle">When is it?</h2>
          <button type="button" class="wp-x" aria-label="Close">${ICON('i-x')}</button>
        </header>
        <div class="wp-tabs" role="tablist" aria-label="Date or time">
          <span class="wp-ink" aria-hidden="true"></span>
          <button type="button" role="tab" class="wp-tab" id="wpTabDate" aria-controls="wpDate" data-tab="date">${ICON('i-cal')}<span><span class="wp-tab-k">Date</span><span class="wp-tab-v" data-v="date"></span></span></button>
          <button type="button" role="tab" class="wp-tab" id="wpTabTime" aria-controls="wpTime" data-tab="time">${ICON('i-clock')}<span><span class="wp-tab-k">Time</span><span class="wp-tab-v" data-v="time"></span></span></button>
        </div>
        <div class="wp-panels">
          <section class="wp-panel" id="wpDate" role="tabpanel" aria-labelledby="wpTabDate">
            <div class="wp-quick" role="group" aria-label="Popular dates"></div>
            <div class="wp-month">
              <button type="button" class="wp-nav" data-step="-1" aria-label="Previous month"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5"/></svg></button>
              <p class="wp-mlabel" aria-live="polite"></p>
              <button type="button" class="wp-nav" data-step="1" aria-label="Next month"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5"/></svg></button>
            </div>
            <div class="wp-week" aria-hidden="true">${DAYS.map(d => '<span>' + d.slice(0, 2) + '</span>').join('')}</div>
            <div class="wp-days-wrap"><div class="wp-days" role="group" aria-label="Days"></div></div>
          </section>
          <section class="wp-panel" id="wpTime" role="tabpanel" aria-labelledby="wpTabTime" hidden>
            <p class="wp-big" aria-live="polite"></p>
            <div class="wp-quick" role="group" aria-label="Popular times"></div>
            <p class="wp-sub" id="wpHourLabel">Hour</p>
            <div class="wp-hours" role="group" aria-labelledby="wpHourLabel"></div>
            <div class="wp-row">
              <div><p class="wp-sub" id="wpMinLabel">Minutes</p><div class="wp-seg wp-mins" role="group" aria-labelledby="wpMinLabel"></div></div>
              <div><p class="wp-sub" id="wpHalfLabel">Morning or evening</p><div class="wp-seg wp-half" role="group" aria-labelledby="wpHalfLabel"></div></div>
            </div>
          </section>
        </div>
        <footer class="wp-foot">
          <button type="button" class="wp-clear"></button>
          <button type="button" class="wp-done">Done</button>
        </footer>
      </div>`;
    document.body.appendChild(dlg);
    const $ = s => dlg.querySelector(s);
    const sheet = $('.wp-sheet'), tabs = [...dlg.querySelectorAll('.wp-tab')];
    const daysEl = $('.wp-days'), monthLabel = $('.wp-mlabel'), navs = [...dlg.querySelectorAll('.wp-nav')];
    const bigEl = $('.wp-big'), hoursEl = $('.wp-hours'), minsEl = $('.wp-mins'), halfEl = $('.wp-half');
    const clearBtn = $('.wp-clear'), doneBtn = $('.wp-done');

    let tab = 'date', view = monthStart(startOfToday()), focusDay = null, preferPm = true;
    const getDate = () => parseDate(dateInput.value);
    const getTime = () => parseTime(timeInput.value);

    function emit() { refresh(); if (onChange) onChange(); }
    function setDate(d) { dateInput.value = d ? iso(d) : ''; dateInput.dispatchEvent(new Event('change', { bubbles: true })); emit(); }
    function setTime(t) {
      if (t) preferPm = t.h >= 12;
      timeInput.value = t ? pad(t.h) + ':' + pad(t.m) : '';
      timeInput.dispatchEvent(new Event('change', { bubbles: true }));
      emit();
    }

    // ----- Quick picks
    const quickDates = dlg.querySelector('#wpDate .wp-quick');
    QUICK_DATES.forEach(([name, mo, da]) => {
      const b = el('button', 'wp-chip', name); b.type = 'button';
      b.addEventListener('click', () => { const d = next(mo, da); pickDate(d); });
      b.dataset.mo = mo; b.dataset.da = da;
      quickDates.appendChild(b);
    });
    const quickTimes = dlg.querySelector('#wpTime .wp-quick');
    QUICK_TIMES.forEach(([h, m]) => {
      const b = el('button', 'wp-chip', fmtTime({ h, m })); b.type = 'button';
      b.dataset.h = h; b.dataset.m = m;
      b.addEventListener('click', () => setTime({ h, m }));
      quickTimes.appendChild(b);
    });
    for (let k = 1; k <= 12; k++) {
      const b = el('button', 'wp-cell', String(k)); b.type = 'button'; b.dataset.k = k;
      b.addEventListener('click', () => {
        const t = getTime(), pm = t ? t.h >= 12 : preferPm;
        setTime({ h: (k % 12) + (pm ? 12 : 0), m: t ? t.m : 0 });
      });
      hoursEl.appendChild(b);
    }
    [0, 15, 30, 45].forEach(m => {
      const b = el('button', 'wp-segb', ':' + pad(m)); b.type = 'button'; b.dataset.m = m;
      b.setAttribute('aria-label', pad(m) + ' minutes');
      b.addEventListener('click', () => { const t = getTime(); setTime({ h: t ? t.h : (preferPm ? 19 : 9), m }); });
      minsEl.appendChild(b);
    });
    [['am', false], ['pm', true]].forEach(([label, pm]) => {
      const b = el('button', 'wp-segb', label); b.type = 'button'; b.dataset.pm = pm ? '1' : '0';
      b.addEventListener('click', () => {
        const t = getTime();
        preferPm = pm;
        if (t) setTime({ h: (t.h % 12) + (pm ? 12 : 0), m: t.m }); else refresh();
      });
      halfEl.appendChild(b);
    });

    // ----- Calendar
    function minView() { const d = getDate(), t = monthStart(startOfToday()); return d && d < t ? monthStart(d) : t; }
    function maxView() { return addMonths(monthStart(startOfToday()), MAX_MONTHS_AHEAD); }
    function renderMonth(dir) {
      const today = startOfToday(), sel = getDate();
      monthLabel.textContent = MONTHS[view.getMonth()] + ' ' + view.getFullYear();
      navs[0].disabled = monthIndex(view) <= monthIndex(minView());
      navs[1].disabled = monthIndex(view) >= monthIndex(maxView());
      const frag = document.createDocumentFragment();
      for (let i = 0; i < view.getDay(); i++) frag.appendChild(el('span', 'wp-blank'));
      const count = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
      if (!focusDay || focusDay.getMonth() !== view.getMonth() || focusDay.getFullYear() !== view.getFullYear()) {
        focusDay = sel && sel.getMonth() === view.getMonth() && sel.getFullYear() === view.getFullYear() ? sel
          : (today.getMonth() === view.getMonth() && today.getFullYear() === view.getFullYear() ? today : new Date(view));
      }
      for (let n = 1; n <= count; n++) {
        const d = new Date(view.getFullYear(), view.getMonth(), n);
        const b = el('button', 'wp-day', String(n)); b.type = 'button';
        b.dataset.iso = iso(d);
        b.setAttribute('aria-label', DAYS[d.getDay()] + ' ' + n + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear());
        const past = d < today && !sameDay(d, sel);
        b.disabled = past;
        if (sameDay(d, today)) { b.classList.add('is-today'); b.setAttribute('aria-current', 'date'); }
        b.setAttribute('aria-pressed', String(sameDay(d, sel)));
        b.tabIndex = sameDay(d, focusDay) ? 0 : -1;
        frag.appendChild(b);
      }
      daysEl.replaceChildren(frag);
      if (dir && !reduce()) {
        daysEl.classList.remove('from-left', 'from-right');
        void daysEl.offsetWidth;
        daysEl.classList.add(dir > 0 ? 'from-right' : 'from-left');
      }
    }
    function goMonth(n, keepFocus) {
      const target = addMonths(view, n);
      if (monthIndex(target) < monthIndex(minView()) || monthIndex(target) > monthIndex(maxView())) return false;
      view = target;
      if (!keepFocus) focusDay = null;
      renderMonth(n);
      return true;
    }
    function pickDate(d) {
      view = monthStart(d); focusDay = d;
      setDate(d);
      renderMonth(0);
      const b = daysEl.querySelector('[data-iso="' + iso(d) + '"]');
      if (b && !reduce()) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
      // First time through, move on to the time so the guest list gets both.
      if (!getTime()) setTimeout(() => { if (dlg.open && tab === 'date') showTab('time', true); }, reduce() ? 0 : 420);
    }
    daysEl.addEventListener('click', e => {
      const b = e.target.closest('.wp-day');
      if (b && !b.disabled) pickDate(parseDate(b.dataset.iso));
    });
    // Arrow keys move a day or a week, Page Up and Page Down a month, Home and End the week's ends.
    daysEl.addEventListener('keydown', e => {
      const b = e.target.closest('.wp-day');
      if (!b) return;
      const d = parseDate(b.dataset.iso);
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -d.getDay(), End: 6 - d.getDay() }[e.key];
      let target = null;
      if (step != null) target = new Date(d.getFullYear(), d.getMonth(), d.getDate() + step);
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        const n = e.key === 'PageUp' ? -1 : 1;
        target = new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()));
      }
      if (!target) return;
      e.preventDefault();
      // Past days can't be chosen, so moving back stops on today.
      if (target < startOfToday() && !sameDay(target, getDate())) target = startOfToday();
      if (sameDay(target, d)) return;
      const diff = monthIndex(target) - monthIndex(view);
      focusDay = target;
      if (diff !== 0 && !goMonth(diff, true)) return;
      if (diff === 0) daysEl.querySelectorAll('.wp-day').forEach(x => { x.tabIndex = x.dataset.iso === iso(target) ? 0 : -1; });
      const t = daysEl.querySelector('[data-iso="' + iso(target) + '"]');
      if (t) t.focus();
    });
    navs.forEach(n => n.addEventListener('click', () => goMonth(+n.dataset.step)));

    // Swipe the calendar sideways to change month.
    let swipe = null;
    daysEl.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') swipe = { x: e.clientX, y: e.clientY }; });
    daysEl.addEventListener('pointerup', e => {
      if (!swipe) return;
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y; swipe = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) goMonth(dx < 0 ? 1 : -1);
    });

    // ----- Tabs
    function showTab(name, animate) {
      tab = name;
      tabs.forEach(t => {
        const on = t.dataset.tab === name;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
      });
      dlg.querySelector('.wp-tabs').classList.toggle('on-time', name === 'time');
      ['date', 'time'].forEach(n => {
        const p = dlg.querySelector(n === 'date' ? '#wpDate' : '#wpTime');
        p.hidden = n !== name;
        if (n === name && animate && !reduce()) { p.classList.remove('enter'); void p.offsetWidth; p.classList.add('enter'); }
      });
      refresh();
    }
    tabs.forEach(t => {
      t.addEventListener('click', () => showTab(t.dataset.tab, true));
      t.addEventListener('keydown', e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const other = tabs.find(x => x !== t);
        showTab(other.dataset.tab, true); other.focus();
      });
    });

    // ----- Keep the fields and the sheet in step with the hidden values.
    function refresh() {
      const d = getDate(), t = getTime();
      setField(dateBtn, d ? fmtDate(d) : 'Choose a date', !d);
      setField(timeBtn, t ? fmtTime(t) : 'Choose a time', !t);
      dlg.querySelector('[data-v="date"]').textContent = d ? fmtDateShort(d) : 'Not set';
      dlg.querySelector('[data-v="time"]').textContent = t ? fmtTime(t) : 'Not set';
      tabs[0].setAttribute('aria-label', 'Date: ' + (d ? fmtDate(d) : 'not set'));
      tabs[1].setAttribute('aria-label', 'Time: ' + (t ? fmtTime(t) : 'not set'));
      if (!dlg.open) return;
      if (tab === 'date') {
        daysEl.querySelectorAll('.wp-day').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.iso === (d ? iso(d) : ''))));
        quickDates.querySelectorAll('.wp-chip').forEach(b => b.setAttribute('aria-pressed', String(sameDay(d, next(+b.dataset.mo, +b.dataset.da)))));
        clearBtn.textContent = 'Clear date'; clearBtn.disabled = !d;
      } else {
        const pm = t ? t.h >= 12 : preferPm;
        if (bigEl.dataset.v !== (t ? fmtTime(t) : '')) {
          bigEl.dataset.v = t ? fmtTime(t) : '';
          bigEl.innerHTML = t ? '<span>' + (t.h % 12 || 12) + ':' + pad(t.m) + '</span><small>' + (t.h < 12 ? 'am' : 'pm') + '</small>' : '<em>Pick a time</em>';
          if (!reduce()) { bigEl.classList.remove('tick'); void bigEl.offsetWidth; bigEl.classList.add('tick'); }
        }
        quickTimes.querySelectorAll('.wp-chip').forEach(b => b.setAttribute('aria-pressed', String(!!t && t.h === +b.dataset.h && t.m === +b.dataset.m)));
        hoursEl.querySelectorAll('.wp-cell').forEach(b => b.setAttribute('aria-pressed', String(!!t && (t.h % 12 || 12) === +b.dataset.k)));
        minsEl.querySelectorAll('.wp-segb').forEach(b => b.setAttribute('aria-pressed', String(!!t && t.m === +b.dataset.m)));
        halfEl.querySelectorAll('.wp-segb').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.pm === '1') === pm)));
        clearBtn.textContent = 'Clear time'; clearBtn.disabled = !t;
      }
      doneBtn.classList.toggle('ready', !!(d && t));
    }
    function setField(btn, text, empty) {
      const span = btn.querySelector('.when-text');
      if (span.textContent !== text) span.textContent = text;
      btn.classList.toggle('is-empty', empty);
    }

    // ----- Open and close
    let returnFocus = null;
    function open(which, from) {
      returnFocus = from || null;
      const d = getDate();
      view = d ? monthStart(d) : monthStart(startOfToday());
      focusDay = null;
      const t = getTime(); if (t) preferPm = t.h >= 12;
      dlg.classList.remove('closing');
      document.documentElement.classList.add('wp-lock');
      dlg.showModal();
      showTab(which, false);
      renderMonth(0);
      refresh();
      // Focus the selected day (or the time) so keyboard users start in the right place.
      requestAnimationFrame(() => {
        const target = which === 'date' ? daysEl.querySelector('.wp-day[tabindex="0"]') : (hoursEl.querySelector('[aria-pressed="true"]') || hoursEl.querySelector('.wp-cell'));
        if (target) target.focus({ preventScroll: true });
      });
    }
    let closing = false;
    function close() {
      if (!dlg.open || closing) return;
      const finish = () => {
        closing = false;
        dlg.classList.remove('closing');
        sheet.style.transform = '';
        if (dlg.open) dlg.close();
      };
      if (reduce()) { finish(); return; }
      closing = true;
      dlg.classList.add('closing');
      setTimeout(finish, 240);
    }
    dlg.addEventListener('close', () => {
      document.documentElement.classList.remove('wp-lock');
      if (returnFocus) returnFocus.focus({ preventScroll: true });
    });
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
    $('.wp-x').addEventListener('click', close);
    doneBtn.addEventListener('click', close);
    clearBtn.addEventListener('click', () => {
      if (tab === 'date') { setDate(null); renderMonth(0); } else setTime(null);
    });

    // Drag the handle down to close on phones.
    let drag = null;
    const grabZone = [$('.wp-grab'), $('.wp-head')];
    grabZone.forEach(z => z.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || e.target.closest('button')) return;
      drag = { y: e.clientY, dy: 0 };
      sheet.classList.add('dragging');
      z.setPointerCapture(e.pointerId);
    }));
    grabZone.forEach(z => z.addEventListener('pointermove', e => {
      if (!drag) return;
      drag.dy = Math.max(0, e.clientY - drag.y);
      sheet.style.transform = 'translateY(' + drag.dy + 'px)';
    }));
    const endDrag = () => {
      if (!drag) return;
      sheet.classList.remove('dragging');
      const far = drag.dy > 90; drag = null;
      if (far) close(); else sheet.style.transform = '';
    };
    grabZone.forEach(z => { z.addEventListener('pointerup', endDrag); z.addEventListener('pointercancel', endDrag); });

    dateBtn.addEventListener('click', () => open('date', dateBtn));
    timeBtn.addEventListener('click', () => open('time', timeBtn));
    refresh();
    return { refresh, open, close };
  };
})();
