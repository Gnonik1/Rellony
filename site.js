/* The one Start free script (Phase 2a, December 2026).

   Every Start free link on the site's own pages carries data-start (header,
   hero, price, final) and goes to /rescue/start/. When a visitor arrives from
   a link with campaign tags (an advert's utm_source, utm_medium and
   utm_campaign, and gclid for later), they go on in each of those links, so
   the start page can keep them with the visitor's session. In the link only:
   no cookie, no storage, nothing sent from here.

   The rules are the ones the home page's SFBB band used until Phase 2a
   (SFBB Phase 1b): each value trimmed, 100 characters at most, gclid 200.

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
    if (!keep.toString()) return;
    var links = document.querySelectorAll('a[data-start]');
    for (var i = 0; i < links.length; i++) links[i].href = '/rescue/start/?' + keep.toString();
  } catch (e) {}
})();
