// The one site header and the one site footer (Phase 2a, December 2026).
//
// Writes _tools/chrome/header.html and _tools/chrome/footer.html into every page listed in PAGES, between
// marker comments. Edit the two files in _tools/chrome/, never the blocks in the pages, then run:
//
//   node _tools/sync-chrome.mjs           write the blocks; reports each page as "changed" or "unchanged"
//   node _tools/sync-chrome.mjs --check   write nothing; exit 1 if any page differs, a marker is missing or
//                                         doubled, or a page is missing
//
// Node 18+, no dependencies. Run it from anywhere: paths are taken from this file's own location.
// The only difference between pages is aria-current="page" on the header link to the page itself.
// The SFBB pages (/rescue/…, /r/, /p/, /stop/, /legal/) are not listed on purpose: they keep their own
// header and footer. This folder starts with an underscore, so GitHub Pages (Jekyll) does not publish it.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tools = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(tools, "..");

// [file, the page's own path for aria-current (null: none)]
const PAGES = [
  ["index.html", "/"],
  ["property-check/index.html", "/property-check/"],
  ["about/index.html", "/about/"],
  ["sample-report/index.html", "/sample-report/"],
  ["terms/index.html", "/terms/"],
  ["privacy/index.html", "/privacy/"],
  ["404.html", null],
];

const BLOCKS = [
  { name: "site-header", source: "chrome/header.html", current: true },
  { name: "site-footer", source: "chrome/footer.html", current: false },
];

const lf = (s) => s.replace(/\r\n/g, "\n");
const check = process.argv.includes("--check");
const problems = [];

function startMarker(b) {
  return `<!-- ${b.name}:start · written by _tools/sync-chrome.mjs from _tools/${b.source}: edit there, then run it -->`;
}
function endMarker(b) {
  return `<!-- ${b.name}:end -->`;
}

// The block for one page. aria-current goes on a header link written exactly as <a href="PATH">, so the
// logo (which has a class before its href) never takes it.
function blockFor(b, partial, pagePath) {
  let body = partial;
  if (b.current && pagePath) {
    const plain = `<a href="${pagePath}">`;
    if (body.split(plain).length === 2) body = body.replace(plain, () => `<a href="${pagePath}" aria-current="page">`);
  }
  return `${startMarker(b)}\n${body}${body.endsWith("\n") ? "" : "\n"}${endMarker(b)}`;
}

const partials = new Map();
for (const b of BLOCKS) {
  const file = path.join(tools, b.source);
  if (!fs.existsSync(file)) { problems.push(`missing source _tools/${b.source}`); continue; }
  partials.set(b.name, lf(fs.readFileSync(file, "utf8")));
}

for (const [rel, pagePath] of PAGES) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) { problems.push(`${rel}: page missing`); continue; }
  const before = fs.readFileSync(file, "utf8");
  if (before.includes("\r\n")) { problems.push(`${rel}: has CRLF line endings (the repo is LF)`); continue; }
  let after = before;
  let ok = true;
  for (const b of BLOCKS) {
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
    const want = blockFor(b, partials.get(b.name), pagePath);
    after = after.replace(re, () => want);
  }
  if (!ok) continue;
  if (after === before) { console.log(`unchanged  ${rel}`); continue; }
  if (check) { problems.push(`${rel}: header or footer differs from _tools/chrome/ (run node _tools/sync-chrome.mjs)`); continue; }
  fs.writeFileSync(file, after);
  console.log(`changed    ${rel}`);
}

if (problems.length) {
  for (const p of problems) console.error(`FAIL  ${p}`);
  process.exit(1);
}
console.log(check ? `ok: all ${PAGES.length} pages match _tools/chrome/` : "done");
