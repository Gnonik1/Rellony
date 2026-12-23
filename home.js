/* The home page's three moving parts (Phase 2a, December 2026), and the dates
   on its diary pages (Phase 5). Vanilla, no dependencies, loaded with defer by
   index.html only.

   The page works without this file: the slider rests at 46, the five sheets
   show spread out, the six parts of the pack show as one plain list (the
   CSS keys the stacked sheets and the closed panels to the "js" class that
   the head script sets), and the diary pages' date boxes stay empty. Reduced
   motion is left to the CSS: every state below changes at once there, with no
   transition. */
(function () {
  /* 1. Before/after. The range input is the control for the keyboard and
     screen readers; the drawn page and the handle follow it through --p
     (0 to 1) on the figure. A mouse can press and drag anywhere on the page.
     A finger moves it only when it drags sideways, so a page scroll that
     starts on the picture stays a scroll (the CSS sets touch-action: pan-y).
     KNOB is the handle's width in home.css. */
  var cmp = document.querySelector('.h-compare');
  if (cmp) {
    var KNOB = 44;
    var range = cmp.querySelector('input[type="range"]');
    var card = cmp.querySelector('.h-compare__card');
    var follow = function () { cmp.style.setProperty('--p', String(range.value / 100)); };
    var moveTo = function (x) {
      var r = card.getBoundingClientRect();
      var v = (x - r.left - KNOB / 2) / (r.width - KNOB);
      range.value = String(Math.round(Math.min(1, Math.max(0, v)) * 100));
      follow();
    };
    var startX = null, startY = 0, dragging = false;
    range.addEventListener('input', follow);
    card.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') {
        if (e.button !== 0) return;
        dragging = true;
        card.setPointerCapture(e.pointerId);
        moveTo(e.clientX);
        e.preventDefault();
        return;
      }
      startX = e.clientX; startY = e.clientY; dragging = false;
    });
    card.addEventListener('pointermove', function (e) {
      if (!dragging) {
        if (e.pointerType === 'mouse' || startX === null) return;
        var dx = Math.abs(e.clientX - startX), dy = Math.abs(e.clientY - startY);
        if (dx < 6 || dx <= dy) return;
        dragging = true;
        card.setPointerCapture(e.pointerId);
      }
      moveTo(e.clientX);
    });
    var stop = function () { dragging = false; startX = null; };
    card.addEventListener('pointerup', stop);
    card.addEventListener('pointercancel', stop);
    follow();
  }

  /* 2. What you get: the sheets spread out once, when the stack is a third
     in view. No observer → spread out now. */
  var stack = document.querySelector('.h-stack');
  if (stack) {
    var open = function () { stack.classList.add('is-open'); };
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) { open(); io.disconnect(); return; }
        }
      }, { threshold: 0.35 });
      io.observe(stack);
    } else {
      open();
    }
  }

  /* 3. Inside the pack: one part open at a time, the first to start with.
     Each part's h3 holds a real button with aria-expanded and aria-controls;
     its ::after covers the whole panel, so a tap anywhere on it opens it.
     is-opening and is-closing mark the parts that just changed, so that
     home.css fades them in after a click or a key, never on load. */
  var acc = document.querySelector('.h-acc');
  if (acc) {
    var panels = acc.querySelectorAll('.h-acc__panel');
    acc.addEventListener('click', function (e) {
      var btn = e.target.closest('.h-acc__btn');
      if (!btn) return;
      for (var i = 0; i < panels.length; i++) {
        var on = panels[i].contains(btn);
        var was = panels[i].classList.contains('is-active');
        panels[i].classList.toggle('is-active', on);
        panels[i].querySelector('.h-acc__btn').setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on !== was) {
          panels[i].classList.toggle('is-opening', on);
          panels[i].classList.toggle('is-closing', !on);
        }
      }
    });
  }

  /* 4. The diary: the next three Mondays, by the visitor's own calendar, in
     the date boxes of the three weekly pages. Today if it is a Monday, as the
     diary maker offers (defaultMonday in diary.js). The sums are in UTC, so a
     clock change can't move a day. */
  var dates = document.querySelectorAll('.h-week__date');
  if (dates.length) {
    var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    var now = new Date(), DAY = 86400000;
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    var monday = today + ((8 - new Date(today).getUTCDay()) % 7) * DAY;
    for (var w = 0; w < dates.length; w++) {
      var d = new Date(monday + w * 7 * DAY);
      dates[w].textContent = d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
    }
  }
})();
