# _tools — repo tooling, never published

GitHub Pages builds this site with Jekyll, which does not publish folders whose name starts with an
underscore. Nothing in here is served at rellony.com.

## sync-chrome.mjs — the one site header and footer, and the cache versions

One footer on every page, and one header on every content page. Their source is `chrome/header.html` and
`chrome/footer.html`. Each page holds a copy between marker comments (`site-header:start` …
`site-header:end`, `site-footer:start` … `site-footer:end`).

- Header and footer: the home page, `/property-check/`, `/about/`, `/sample-report/`, `/terms/`,
  `/privacy/`, `404.html`, `/rescue/terms/` (with its 1.0 and 1.1 archives), `/rescue/refunds/` and
  `/legal/`. The last five allow no scripts in their Content-Security-Policy, so their header comes without
  the `site.js` line.
- Footer only: the SFBB funnel pages `/rescue/start/`, `/rescue/q/`, `/rescue/preview/`, `/rescue/review/`,
  `/r/`, `/p/` and `/stop/`, which keep their own logo-only header. `rescue/js/dom.js` finds the footer
  (`.rl-foot`) to hide the phone's sticky bar while it is on screen.

Versions: every link to `/styles.css`, `/home.css`, `/rescue/rescue.css`, `/site.js` or `/home.js`, on any
page, carries `?v=` and the first 8 hex characters of that file's SHA-256. GitHub Pages lets browsers cache
files for 10 minutes; this way a page never pairs new HTML with an old stylesheet, and a file that didn't
change keeps its cache. The funnel's ES modules are not versioned.

- Edit `chrome/header.html` or `chrome/footer.html`, never the copies in the pages.
- `node _tools/sync-chrome.mjs` writes the copies and the versions. Run it after editing any of the five
  versioned files too.
- `node _tools/sync-chrome.mjs --check` writes nothing. It exits 1 if any page differs or a version is out
  of date. Run it before every commit that touches a page, a versioned file or the chrome files.
