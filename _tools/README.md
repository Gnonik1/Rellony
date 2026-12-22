# _tools — repo tooling, never published

GitHub Pages builds this site with Jekyll, which does not publish folders whose name starts with an
underscore. Nothing in here is served at rellony.com.

## sync-chrome.mjs — the one site header and footer, and the cache versions

One footer on every page, and one header on every content page. Their source is `chrome/header.html` and
`chrome/footer.html`. Each page holds a copy between marker comments (`site-header:start` …
`site-header:end`, `site-footer:start` … `site-footer:end`).

The header holds its links twice: in the bar, for wide screens, and in the menu, for the rest. Change both. The
script marks the page's own link in each (the guides mark Guides) and adds "You are here" in the menu. If a link is
added or renamed, measure again where the bar fits on one row: the 52rem in `styles.css`.

- Header and footer: the home page, `/property-check/`, `/about/`, `/sample-report/`, `/terms/`,
  `/privacy/`, `404.html`, the guides (`/safer-food-better-business/` and its articles), `/rescue/terms/` (with its 1.0 and 1.1 archives), `/rescue/refunds/` and
  `/legal/`. The last five allow no scripts in their Content-Security-Policy, so their header comes without
  the `site.js` line.
- Footer only: the SFBB funnel pages `/rescue/start/`, `/rescue/q/`, `/rescue/preview/`, `/rescue/review/`,
  `/r/`, `/p/` and `/stop/`, which keep their own logo-only header. `rescue/js/dom.js` finds the footer
  (`.rl-foot`) to hide the phone's sticky bar while it is on screen.

Versions: every link to `/styles.css`, `/home.css`, `/guides.css`, `/rescue/rescue.css`, `/site.js`, `/home.js` or
`/guides.js`, on any page, carries `?v=` and the first 8 hex characters of that file's SHA-256. GitHub Pages lets browsers cache
files for 10 minutes; this way a page never pairs new HTML with an old stylesheet, and a file that didn't
change keeps its cache. The funnel's ES modules are not versioned.

- Edit `chrome/header.html` or `chrome/footer.html`, never the copies in the pages.
- `node _tools/sync-chrome.mjs` writes the copies and the versions. Run it after editing any of the seven
  versioned files too.
- `node _tools/sync-chrome.mjs --check` writes nothing. It exits 1 if any page differs or a version is out
  of date. Run it before every commit that touches a page, a versioned file or the chrome files.

## build-guides.mjs — the guide articles

Writes the articles under `/safer-food-better-business/` from the Markdown files in `guides/`, all from one
template in the script. The hub, `/safer-food-better-business/index.html`, is written by hand.

- To change an article, edit its file in `guides/`, never the page. Then run both scripts, in this order:
  `node _tools/build-guides.mjs`, then `node _tools/sync-chrome.mjs` (which adds the header, the footer and
  the versions).
- To add one: its Markdown file in `guides/`, its entry in `GUIDES` at the top of the script (file, slug,
  publication date and time in UTC, `alt`, and which sections are checklists or checks), its four images in
  `/share/`, its line in `PAGES` in `sync-chrome.mjs`, its address in `sitemap.xml` and its card on the hub, with
  its number and reading time (the script works both out, and `--check` names the right ones). Then run both
  scripts.
- The four images are named from the slug, letter case included: `[slug]-og.jpg` (1200×630), for the link
  previews (`og:image`, `twitter:image`), and `[slug]-16x9.jpg`, `[slug]-4x3.jpg` and `[slug]-1x1.jpg`, the
  `image` of the Article in the JSON-LD, for Google. `alt` says what the `-og` image shows. The script, `--check`
  too, stops if one of the four is missing or `alt` is missing or empty.
- `node _tools/build-guides.mjs --check` writes nothing. It exits 1 if a page differs from its Markdown, if a
  guide is missing from one of those places, if the hub's number or reading time for it is wrong, or if a date is
  still `TODO(Giorgi)`. Run it with the other
  `--check` before every commit that touches a guide.
- The script stops, with the file and the line, on any Markdown it doesn't support. The comment at its top
  lists what it does.
- The files in `guides/` aren't served at rellony.com, but this repo is public: keep research notes out of
  them.
- The links in each article's Sources section are watched: once a week the workflow "Source watch", in Rellony-rescue,
  compares them with its baseline and emails Giorgi if one has changed. Check the article again then, and change its
  "Checked on" date. A new source must be added to that baseline, or the run fails.
