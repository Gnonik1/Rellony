/* The site's own pages share this one script (Phase 2a, December 2026). It
   does two things, each on its own, so that if one fails the other still works:
   Start free's campaign tags, and the header.

   1. Start free. Every Start free link on the site's own pages carries data-start (header,
   menu, hero, price, final, …) and goes to /rescue/start/. When a visitor arrives from
   a link with campaign tags (an advert's utm_source, utm_medium and
   utm_campaign, and gclid for later), they go on in each of those links, so
   the start page can keep them with the visitor's session. In the link only:
   no cookie, no storage, nothing sent from here.

   The rules are the ones the home page's SFBB band used until Phase 2a
   (SFBB Phase 1b): each value trimmed, 100 characters at most, gclid 200.

   When the page's own address carries none of those tags (Phase 3, December
   2026), each link says instead which of our pages and buttons it is:
   utm_source=rellony, utm_medium=site, utm_campaign=<page>.<button>, for
   example home.hero or sfbb-diary.article-aside, so the weekly funnel report
   can count where visitors start. An advert's or a partner's tags always win.
   <button> is the link's data-start. <page> is home, guides for the hub, and
   otherwise the folder name in the page's canonical link: read from the page
   itself, never from the address bar. The 404 page, the only one without a
   canonical, is served at whatever address the visitor typed, so it is always
   not-found; a canonical of any other shape gives other. Without this file
   (scripts off, or a page without it), the plain link works as before and the
   report says "not known".

   2. The header. styles.css keeps it on screen. On phones (below 37.5rem, the
   same line as in the CSS) it hides while the reader scrolls down and comes
   back as soon as they scroll up. The first Tab brings it back for the rest of
   the visit to the page, so a keyboard never has to look for it. This only
   switches two classes on it, is-hidden and is-raised (the shadow, whenever
   the page is not at its top); how they look is in styles.css.

   Its menu (below 52rem) is a <details>, which opens and closes by itself.
   This adds the rest: Escape closes it and returns to its button; a click
   outside it, Tab out of the header, and a click on a link to a section of
   the same page or into a new tab close it too. A link to another page leaves
   it open: closed, it would show the page behind it until the next one came.
   A link to the page itself closes it and goes to the top, without a reload.
   If Back then brings this page back as it was left, the menu closes at once.
   The page behind is held still in styles.css. Without this file the header
   just stays, and the menu still opens.

   It loads from the site header block, which _tools/sync-chrome.mjs writes
   into every page that carries the header; defer, so every link is in the
   document by the time it runs. */
(function () {
  try {
    var q = new URLSearchParams(location.search), keep = new URLSearchParams();
    ['utm_source', 'utm_medium', 'utm_campaign', 'gclid'].forEach(function (k) {
      var v = (q.get(k) || '').trim();
      if (v) keep.set(k, v.slice(0, k === 'gclid' ? 200 : 100));
    });
    var links = document.querySelectorAll('a[data-start]');
    if (keep.toString()) {
      for (var i = 0; i < links.length; i++) links[i].href = '/rescue/start/?' + keep.toString();
      return;
    }
    /* Our own page and button. The page's name comes from its canonical
       link, written in the page, never from the address bar. */
    var c = document.querySelector('link[rel="canonical"]');
    var at = c ? c.getAttribute('href') || '' : '';
    var m = /^https:\/\/rellony\.com\/(?:safer-food-better-business\/)?([a-z0-9-]{1,40})\/$/.exec(at);
    var page = !c ? 'not-found'
      : at === 'https://rellony.com/' ? 'home'
      : at === 'https://rellony.com/safer-food-better-business/' ? 'guides'
      : m ? m[1] : 'other';
    for (var j = 0; j < links.length; j++) {
      var button = links[j].getAttribute('data-start') || '';
      var own = new URLSearchParams();
      own.set('utm_source', 'rellony');
      own.set('utm_medium', 'site');
      own.set('utm_campaign', page + '.' + (/^[a-z0-9-]{1,30}$/.test(button) ? button : 'other'));
      links[j].href = '/rescue/start/?' + own.toString();
    }
  } catch (e) {}
})();

(function () {
  try {
    var head = document.querySelector('.rl-head');
    if (!head) return;
    var doc = document.documentElement;
    var phone = window.matchMedia('(max-width: 37.49rem)');
    var STEP = 8;      /* px of scrolling one way before the header follows */
    var HOLD = 600;    /* ms the header stays after a jump or a focus */
    var menu = head.querySelector('.rl-menu');
    var hidden = false, mark = 0, holdUntil = 0, holdEnd = 0, queued = false, keys = false;

    /* Where the page is. iOS scrolls past both ends and bounces back: held
       to the page's real range, the bounce is no movement at all. */
    var where = function () {
      var end = doc.scrollHeight - Math.max(window.innerHeight, doc.clientHeight);
      return Math.max(0, Math.min(window.pageYOffset, end));
    };

    /* mark is the highest point reached since the header showed, or the
       lowest since it hid: STEP away from it, the header changes. */
    var update = function () {
      queued = false;
      var y = where(), now = Date.now();
      /* a long smooth jump outlasts HOLD: wait while it moves, up to holdEnd */
      if (now < holdUntil && y !== mark) holdUntil = Math.max(holdUntil, Math.min(now + 150, holdEnd));
      if (!phone.matches || keys || (menu && menu.open) || y <= head.offsetHeight || now < holdUntil) {
        hidden = false;
        mark = y;
      } else if (hidden) {
        mark = Math.max(mark, y);
        if (mark - y >= STEP) { hidden = false; mark = y; }
      } else {
        mark = Math.min(mark, y);
        if (y - mark >= STEP) { hidden = true; mark = y; }
      }
      head.classList.toggle('is-hidden', hidden);
      head.classList.toggle('is-raised', y > 0);
    };
    var queue = function () {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(update);
    };

    /* Show it, and let the scroll that a jump or a focus causes pass. */
    var wait = function () {
      holdUntil = Date.now() + HOLD;
      holdEnd = holdUntil + 1400;
    };
    var hold = function () { wait(); update(); };

    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    if (phone.addEventListener) phone.addEventListener('change', update);
    else phone.addListener(update);
    head.addEventListener('focusin', hold);
    /* The first Tab: the header is back, and in its place at once, before the
       browser moves the focus. If it were still sliding in, the browser would
       scroll the page to meet it. */
    document.addEventListener('keydown', function first(e) {
      if (e.key !== 'Tab') return;
      document.removeEventListener('keydown', first, true);
      keys = true;
      head.style.transition = 'none';
      update();
      head.getBoundingClientRect();
      head.style.transition = '';
    }, true);

    if (menu) {
      var button = menu.querySelector('summary');
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' || !menu.open) return;
        menu.open = false;
        button.focus();
      });
      /* Whether a click on this link opens it in this tab. */
      var plain = function (a, e) {
        return !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) && !e.defaultPrevented &&
          (!a.target || a.target === '_self') && !a.hasAttribute('download');
      };
      document.addEventListener('click', function (e) {
        if (!menu.open) return;
        var inside = menu.contains(e.target), a = inside && e.target.closest('a[href]');
        if (inside && !a) return;
        var here = a && a.origin === location.origin && a.pathname === location.pathname;
        if (a && !here && plain(a, e)) return;
        menu.open = false;
        if (!here || a.hash || !plain(a, e)) return;
        e.preventDefault();
        /* At once, whatever the stylesheet says: a smooth scroll started as
           the menu lets go of the page has been seen not to move it at all. */
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      /* the middle button, which opens a link in a new tab */
      document.addEventListener('auxclick', function (e) {
        if (menu.open && e.button === 1 && menu.contains(e.target) && e.target.closest('a[href]')) menu.open = false;
      });
      /* Back or Forward to this page, kept by the browser with its menu open:
         closed before it is seen, so without the fade. */
      window.addEventListener('pageshow', function (e) {
        if (!e.persisted || !menu.open) return;
        menu.open = false;
        if (menu.getAnimations) menu.getAnimations({ subtree: true }).forEach(function (x) { x.finish(); });
      });
      document.addEventListener('focusin', function (e) {
        if (menu.open && !head.contains(e.target)) menu.open = false;
      });
      menu.addEventListener('toggle', hold);
    }

    window.addEventListener('hashchange', hold);
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (a && a.hash && a.host === location.host && a.pathname === location.pathname) hold();
    });
    /* A page opened at a section (Price, from another page) makes its jump
       while it loads, and browsers may correct it once everything is in. */
    window.addEventListener('load', function () { if (location.hash) hold(); });
    /* The first look at the page waits for its first frame: measuring it any
       earlier would lay the whole page out twice. */
    wait();
    queue();
  } catch (e) {}
})();
