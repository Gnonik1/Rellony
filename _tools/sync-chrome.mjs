// The one site header, the one site footer, and the cache versions of the site's own CSS and JS
// (Phase 2a, December 2026; Phase 2a.1 added the SFBB pages and the versions; Phase 2b the guides).
//
// Writes _tools/chrome/header.html and _tools/chrome/footer.html into every page listed in PAGES, between
// marker comments, and puts a version on every link to the site's own stylesheets and scripts. Edit the
// two files in _tools/chrome/, never the blocks in the pages, then run:
//
//   node _tools/sync-chrome.mjs           write the blocks and versions; reports each page as "changed"
//                                         or "unchanged"
//   node _tools/sync-chrome.mjs --check   write nothing; exit 1 if any page differs, a marker is missing or
//                                         doubled, or a page is missing
//
// Node 18+, no dependencies. Run it from anywhere: paths are taken from this file's own location.
// This folder starts with an underscore, so GitHub Pages (Jekyll) does not publish it.
//
// Header. The full header goes on the content pages. The SFBB funnel pages (/rescue/start/, /rescue/q/,
// /rescue/preview/, /rescue/review/, /r/, /p/, /stop/) keep their own logo-only header and take the
// footer only. The only differences between pages: the header's links to the page itself, or to the section
// it belongs to (the guides), carry aria-current="page", with "You are here" beside the one in the menu; and
// on pages whose Content-Security-Policy allows no scripts the header comes without its
// <script src="/site.js"> line (the browser would refuse it).
//
// Versions. GitHub Pages lets browsers cache files for 10 minutes, so just after a deploy a browser can
// show new HTML with old CSS. Every page in the site that links to one of the files in VERSIONED gets
// ?v= plus the first 8 hex characters of that file's SHA-256: when a file changes, its links change, and
// a file that didn't change keeps its cache. The funnel's ES modules are left alone (a modulepreload must
// match its import's URL exactly). After editing any file in VERSIONED, run this script again.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const tools = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(tools, "..");

// file; path: the page's own path for aria-current (null: none); header: false = footer only;
// script: false = the page's CSP allows no scripts, so the header goes without site.js
const PAGES = [
  { file: "index.html", path: "/" },
  { file: "property-check/index.html", path: "/property-check/" },
  { file: "about/index.html", path: "/about/" },
  { file: "sample-report/index.html", path: "/sample-report/" },
  { file: "terms/index.html", path: "/terms/" },
  { file: "privacy/index.html", path: "/privacy/" },
  { file: "404.html", path: null },
  { file: "safer-food-better-business/index.html", path: "/safer-food-better-business/" },
  { file: "safer-food-better-business/how-to-fill-in/index.html", path: "/safer-food-better-business/how-to-fill-in/" },
  { file: "safer-food-better-business/sfbb-diary/index.html", path: "/safer-food-better-business/sfbb-diary/" },
  { file: "safer-food-better-business/opening-and-closing-checks/index.html", path: "/safer-food-better-business/opening-and-closing-checks/" },
  { file: "safer-food-better-business/cleaning-schedule/index.html", path: "/safer-food-better-business/cleaning-schedule/" },
  { file: "safer-food-better-business/food-hygiene-inspection-checklist/index.html", path: "/safer-food-better-business/food-hygiene-inspection-checklist/" },
  { file: "rescue/terms/index.html", path: "/rescue/terms/", script: false },
  { file: "rescue/terms/1.0/index.html", path: "/rescue/terms/1.0/", script: false },
  { file: "rescue/terms/1.1/index.html", path: "/rescue/terms/1.1/", script: false },
  { file: "rescue/refunds/index.html", path: "/rescue/refunds/", script: false },
  { file: "legal/index.html", path: "/legal/", script: false },
  { file: "rescue/start/index.html", path: "/rescue/start/", header: false },
  { file: "rescue/q/index.html", path: "/rescue/q/", header: false },
  { file: "rescue/preview/index.html", path: "/rescue/preview/", header: false },
  { file: "rescue/review/index.html", path: "/rescue/review/", header: false },
  { file: "r/index.html", path: "/r/", header: false },
  { file: "p/index.html", path: "/p/", header: false },
  { file: "stop/index.html", path: "/stop/", header: false },
];

const BLOCKS = [
  { name: "site-header", source: "chrome/header.html", current: true },
  { name: "site-footer", source: "chrome/footer.html", current: false },
];

// a page under one of these takes the link to it as its own
const SECTIONS = ["/safer-food-better-business/"];
const HERE = '<span class="rl-menu__here">You are here</span>';

const VERSIONED = ["styles.css", "home.css", "guides.css", "rescue/rescue.css", "site.js", "home.js", "guides.js", "diary.js"];
const SITE_JS_LINE = '<script src="/site.js" defer></script>\n';

const lf = (s) => s.replace(/\r\n/g, "\n");
const check = process.argv.includes("--check");
const problems = [];

function startMarker(b) {
  return `<!-- ${b.name}:start · written by _tools/sync-chrome.mjs from _tools/${b.source}: edit there, then run it -->`;
}
function endMarker(b) {
  return `<!-- ${b.name}:end -->`;
}

// The block for one page. aria-current goes on the header's two links written exactly as <a href="PATH">, the
// one in the bar and the one in the menu, so the logo (which has a class before its href) never takes it. In
// the menu the name is a <span>, and "You are here" goes after it.
function blockFor(b, partial, page) {
  let body = partial;
  if (b.current && page.path) {
    const own = SECTIONS.find((s) => page.path.startsWith(s)) ?? page.path;
    const plain = `<a href="${own}">`;
    const links = body.split(plain).length - 1;
    if (links !== 0 && links !== 2) problems.push(`_tools/${b.source}: expected ${plain} twice, in the bar and in the menu, found ${links}`);
    body = body.replaceAll(plain, `<a href="${own}" aria-current="page">`)
      .replace(/(<a href="[^"]*" aria-current="page"><span>[^<]*<\/span>)/, (m) => m + HERE);
  }
  if (b.name === "site-header" && page.script === false) {
    if (body.split(SITE_JS_LINE).length !== 2) problems.push(`_tools/${b.source}: expected one line ${SITE_JS_LINE.trim()}`);
    body = body.replace(SITE_JS_LINE, "");
  }
  return `${startMarker(b)}\n${body}${body.endsWith("\n") ? "" : "\n"}${endMarker(b)}`;
}

const partials = new Map();
for (const b of BLOCKS) {
  const file = path.join(tools, b.source);
  if (!fs.existsSync(file)) { problems.push(`missing source _tools/${b.source}`); continue; }
  partials.set(b.name, lf(fs.readFileSync(file, "utf8")));
}

const versions = new Map();
for (const rel of VERSIONED) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) { problems.push(`missing ${rel}`); continue; }
  versions.set(rel, crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 8));
}
const versionRe = new RegExp(`(href|src)="/(${VERSIONED.map((v) => v.replace(/[.]/g, "\\.")).join("|")})(?:\\?v=[0-9a-f]{8})?"`, "g");
const versioned = (html) => html.replace(versionRe, (m, attr, rel) => `${attr}="/${rel}?v=${versions.get(rel)}"`);

// every .html file the site serves: not this folder, nothing hidden, no dependencies
function htmlFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name.startsWith("_") || e.name === "node_modules") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) htmlFiles(p, out);
    else if (e.name.endsWith(".html")) out.push(path.relative(root, p).split(path.sep).join("/"));
  }
  return out;
}

const pageFor = new Map(PAGES.map((p) => [p.file, p]));
for (const p of PAGES) if (!fs.existsSync(path.join(root, p.file))) problems.push(`${p.file}: page missing`);

let count = 0;
for (const rel of htmlFiles(root).sort()) {
  const file = path.join(root, rel);
  const before = fs.readFileSync(file, "utf8");
  const page = pageFor.get(rel);
  if (!page && !versionRe.test(before)) continue;
  versionRe.lastIndex = 0;
  count++;
  if (before.includes("\r\n")) { problems.push(`${rel}: has CRLF line endings (the repo is LF)`); continue; }
  let after = before;
  let ok = true;
  if (page) {
    for (const b of BLOCKS) {
      if (b.name === "site-header" && page.header === false) {
        if (after.includes(`<!-- ${b.name}:start`)) { problems.push(`${rel}: takes the footer only, but has a ${b.name} block`); ok = false; }
        continue;
      }
      if (!partials.has(b.name)) { ok = false; continue; }
      const re = new RegExp(`<!-- ${b.name}:start[^\\n]*?-->[\\s\\S]*?<!-- ${b.name}:end -->`, "g");
      const starts = after.split(`<!-- ${b.name}:start`).length - 1;
      const ends = after.split(endMarker(b)).length - 1;
      const found = after.match(re) || [];
      if (starts !== 1 || ends !== 1 || found.length !== 1) {
        problems.push(`${rel}: expected one ${b.name} block, found ${starts} start and ${ends} end marker(s)`);
        ok = false;
        continue;
      }
      const want = blockFor(b, partials.get(b.name), page);
      after = after.replace(re, () => want);
    }
  }
  if (!ok) continue;
  after = versioned(after);
  if (after === before) { console.log(`unchanged  ${rel}`); continue; }
  if (check) { problems.push(`${rel}: header, footer or a version differs (run node _tools/sync-chrome.mjs)`); continue; }
  fs.writeFileSync(file, after);
  console.log(`changed    ${rel}`);
}

if (problems.length) {
  for (const p of problems) console.error(`FAIL  ${p}`);
  process.exit(1);
}
console.log(`versions: ${[...versions].map(([f, v]) => `${f}?v=${v}`).join("  ")}`);
console.log(check ? `ok: all ${count} pages match _tools/chrome/ and the versions` : "done");
