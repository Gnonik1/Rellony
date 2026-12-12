# _tools — repo tooling, never published

GitHub Pages builds this site with Jekyll, which does not publish folders whose name starts with an
underscore. Nothing in here is served at rellony.com.

## sync-chrome.mjs — the one site header and footer

The home page, `/property-check/`, `/about/`, `/sample-report/`, `/terms/`, `/privacy/` and `404.html` share
one header and one footer. Their source is `chrome/header.html` and `chrome/footer.html`. Each page holds a
copy between marker comments (`site-header:start` … `site-header:end`, `site-footer:start` …
`site-footer:end`).

- Edit `chrome/header.html` or `chrome/footer.html`, never the copies in the pages.
- `node _tools/sync-chrome.mjs` writes the copies.
- `node _tools/sync-chrome.mjs --check` writes nothing. It exits 1 if any page differs. Run it before every
  commit that touches a page or the chrome files.

The SFBB pages (`/rescue/…`, `/r/`, `/p/`, `/stop/`, `/legal/`) keep their own header and footer on purpose.
