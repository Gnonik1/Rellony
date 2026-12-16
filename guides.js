/* The guides' own script (Phase 2c, December 2026), on the hub and the
   articles. The pages work fully without it. It does two things in an article:

   1. On this page. Beside the article, on a wide screen, the link to the
      section being read gets aria-current="true", and the bar on the list's
      rail moves to it (guides.css draws both).
   2. Sources. The list is closed until asked for; a link to it opens it.

   Nothing is stored or sent. */
(function () {
  try {
    var sources = document.querySelector('#sources details');
    var links = [].slice.call(document.querySelectorAll('.g-toc a'));
    if (!sources || !links.length) return;

    var openSources = function (hash) { if (hash === '#sources') sources.open = true; };
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (a) openSources(a.hash);
    });
    window.addEventListener('hashchange', function () { openSources(location.hash); });
    openSources(location.hash);

    /* Each link with the parts of the page that are its section: the section
       itself, and any part outside it that says so (data-of). */
    var items = links.map(function (a) {
      var id = a.hash.slice(1);
      var parts = [document.getElementById(id)].concat([].slice.call(document.querySelectorAll('[data-of="' + id + '"]')));
      return { link: a, parts: parts.filter(Boolean) };
    });
    var list = document.querySelector('.g-toc ol');
    /* px from the top of the screen, just under where a jump stops: the section
       being read is the first that hasn't ended above this line */
    var LINE = 160;
    var now = null;

    var mark = function (item) {
      var a = item.link;
      if (now !== item) {
        if (now) now.link.removeAttribute('aria-current');
        a.setAttribute('aria-current', 'true');
        now = item;
      }
      var row = a.parentNode;
      list.style.setProperty('--bar-y', row.offsetTop + 'px');
      list.style.setProperty('--bar-h', row.offsetHeight + 'px');
      /* on a low screen the list itself scrolls: keep the mark in it */
      if (list.scrollHeight > list.clientHeight) {
        if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
        else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
      }
    };
    var read = function () {
      if (!list.offsetParent) return;   /* not shown on a narrow screen */
      var first = null, asked = null;
      items.forEach(function (item) {
        var below = item.parts.filter(function (p) { return p.getBoundingClientRect().bottom > LINE; })[0];
        if (!below) return;
        first = first || item;
        /* two sections side by side end together: then it is the one asked for */
        if (item.link.hash === location.hash && below.getBoundingClientRect().top <= LINE) asked = item;
      });
      mark(asked || first || items[items.length - 1]);
    };

    if ('IntersectionObserver' in window) {
      var seen = new IntersectionObserver(read, { rootMargin: '-' + LINE + 'px 0px 0px 0px' });
      items.forEach(function (item) { item.parts.forEach(function (p) { seen.observe(p); }); });
    }
    window.addEventListener('hashchange', read);
    window.addEventListener('resize', read);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(read);
    /* with the first frame, not before it: measuring now would lay the whole
       page out twice */
    window.requestAnimationFrame(read);
  } catch (e) {}
})();
