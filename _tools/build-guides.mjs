// The guide articles under /safer-food-better-business/ (Phase 2b, December 2026).
//
// Reads each Markdown file in _tools/guides/ and writes its page from the one template below.
//
//   node _tools/build-guides.mjs           write the pages; reports each as "changed" or "unchanged"
//   node _tools/build-guides.mjs --check   write nothing; exit 1 if a page differs from what the script would
//                                          write, if a guide is missing from the sync list, the sitemap or the
//                                          hub, or if a publication date is still TODO(Giorgi)
//
// Then run _tools/sync-chrome.mjs, which fills the header and footer and puts ?v= on the stylesheet links.
// This script leaves those parts alone: it keeps the blocks a page already has, and its --check skips them
// (sync-chrome.mjs --check covers exactly them). The two checks can run in either order.
//
// A new guide: add its Markdown file here in guides/, its entry in GUIDES, its line in PAGES in
// sync-chrome.mjs, its address in sitemap.xml and its card on the hub, then run both scripts. --check names
// whatever is missing. The hub itself (/safer-food-better-business/index.html) is written by hand.
//
// The Markdown file. First the title as "# …", then the lines "Suggested title (n characters): …",
// "Meta description (n characters): …" and "Checked on: 13 December 2026", then the sections. The first
// section becomes the panel at the top, and the last one before the "---" line the call-to-action card. After
// "---" comes "## Sources", a plain list of links, which the page shows under the card. Supported: headings 1 to 3, one-line paragraphs, "- " and "1. " lists, **bold**, *italic*,
// [links](…) and "> " block quotes. Anything else stops the script with the file and the line: it never
// guesses. Straight quotes and apostrophes become curly in the text, the descriptions and the JSON-LD; the
// Markdown keeps them straight, and addresses are never touched.
//
// Node 18+, no dependencies. This folder starts with an underscore, so GitHub Pages (Jekyll) does not
// publish it; the repo itself is public.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tools = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(tools, "..");
const SITE = "https://rellony.com";
const HUB = "/safer-food-better-business/";
const HUB_NAME = "Safer food, better business";
const TODO = "TODO(Giorgi)";

// In the hub's order, which is also the order of "Related articles".
// published: when the page went live, in UTC, as YYYY-MM-DDThh:mm:ss+00:00 (the time of the commit that added
// it). For the JSON-LD only: the sitemap has its own dates. ticks: the sections whose lists are checklists (the
// home's ticks).
// labels: the words set in bold where a paragraph starts with them.
const GUIDES = [
  { file: "2026-12-14-A2-how-to-fill-in-sfbb.md", slug: "how-to-fill-in", published: "2026-12-16T08:09:24+00:00" },
  { file: "2026-12-14-A1-sfbb-diary.md", slug: "sfbb-diary", published: "2026-12-16T08:09:24+00:00", ticks: ["The opening checks", "The closing checks"] },
  { file: "2026-12-14-A3-opening-closing-checks.md", slug: "opening-and-closing-checks", published: "2026-12-16T08:09:24+00:00", labels: ["What it means:", "If it fails:"] },
  { file: "2026-12-14-A4-sfbb-cleaning-schedule.md", slug: "cleaning-schedule", published: "2026-12-16T08:09:24+00:00" },
  { file: "2026-12-14-A5-food-hygiene-inspection-checklist.md", slug: "food-hygiene-inspection-checklist", published: "2026-12-16T08:09:24+00:00", ticks: ["A checklist built from those three areas"] },
];

// Text in Welsh, word for word as in the articles: it gets lang="cy", so a screen reader reads it as Welsh.
const WELSH = [
  "Bwyd mwy diogel, busnes gwell ar gyfer arlwywyr",
  "Ewch i food.gov.uk/ratings i ganfod sgôr hylendid bwyd ein busnes neu gofynnwch inni beth yw ein sgôr hylendid bwyd wrth archebu.",
];

const OGL = "Open Government Licence v3.0";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const checking = process.argv.includes("--check");
const lf = (s) => s.replace(/\r\n/g, "\n");
const read = (rel) => lf(fs.readFileSync(path.join(root, rel), "utf8"));
const stop = (msg) => { console.error(`STOP  ${msg}`); process.exit(1); };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (s) => esc(s).replace(/"/g, "&quot;");
const addressOf = (g) => `${HUB}${g.slug}/`;
const welshUsed = new Set();

// Straight quotes to curly. A mark opens after a space, a bracket, a dash, a slash or another opening mark,
// and closes (or is an apostrophe) everywhere else. Bold and italic stars in front of it don't count.
// Link addresses are set aside first.
const tally = { n: 0 };
function curly(text) {
  const kept = [];
  const s = text.replace(/\]\([^)]*\)/g, (m) => { kept.push(m); return `\u0001${kept.length - 1}\u0001`; });
  let out = "";
  for (const c of s) {
    if (c !== '"' && c !== "'") { out += c; continue; }
    const before = out.replace(/\*+$/, "").slice(-1);
    const opens = before === "" || /[\s([/–—“‘]/.test(before);
    out += c === '"' ? (opens ? "“" : "”") : (opens ? "‘" : "’");
    tally.n++;
  }
  return out.replace(/\u0001(\d+)\u0001/g, (_, n) => kept[n]);
}

// ------------------------------------------------------------------ one Markdown file → its parts
function parse(g) {
  const L = lf(fs.readFileSync(path.join(tools, "guides", g.file), "utf8")).replace(/\n$/, "").split("\n");
  const fail = (i, why) => stop(`_tools/guides/${g.file}:${i + 1}: ${why}\n      ${(L[i] ?? "(end of file)").slice(0, 100)}`);
  const take = (i, re, what) => re.exec(L[i] ?? "") || fail(i, `expected ${what}`);

  const h1Text = take(0, /^# (\S.*)$/, 'the title, "# …"')[1];
  take(1, /^$/, "an empty line");
  const suggested = take(2, /^Suggested title \(\d+ characters\): (\S.*)$/, '"Suggested title (n characters): …"')[1];
  const description = take(3, /^Meta description \(\d+ characters\): (\S.*)$/, '"Meta description (n characters): …"')[1];
  take(4, /^$/, "an empty line");
  const on = take(5, /^Checked on: (\d{1,2}) ([A-Z][a-z]+) (\d{4})$/, '"Checked on: 13 December 2026"');
  const month = MONTHS.indexOf(on[2]) + 1;
  if (!month) fail(5, "not a month");
  take(6, /^$/, "an empty line");
  take(7, /^## \S/, 'the first section, "## …", right after the header');

  tally.n = 0;
  const inline = (raw, i) => {
    if (/`|\\|!\[|<\/?[a-z]|(^|\s)_\S/i.test(raw)) fail(i, "Markdown this script doesn't support");
    let s = esc(curly(raw));
    const links = [];
    s = s.replace(/\[([^[\]]+)\]\(([^()\s]+)\)/g, (_, text, href) => {
      if (/[^\x21-\x7e]/.test(href)) fail(i, "an address has a character that must be percent-encoded");
      if (href.startsWith("/")) {
        if (href.startsWith(HUB) && href !== HUB && !GUIDES.some((x) => addressOf(x) === href)) fail(i, `links to a guide that isn't in GUIDES: ${href}`);
        if (!href.startsWith(HUB) && !fs.existsSync(path.join(root, href, "index.html"))) fail(i, `links to a page that doesn't exist: ${href}`);
      } else if (!href.startsWith("https://")) fail(i, `an address that is neither https:// nor a page of this site: ${href}`);
      // GOV.UK's Welsh pages end in .cy
      links.push(`<a href="${href}"${href.endsWith(".cy") ? ' hreflang="cy"' : ""}>${text}</a>`);
      return `\u0002${links.length - 1}\u0002`;
    });
    s = s.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "<strong>$1</strong>").replace(/\*(\S(?:.*?\S)?)\*/g, "<em>$1</em>");
    if (/[*[\]]/.test(s)) fail(i, "an unmatched *, [ or ]");
    s = s.replace(/\u0002(\d+)\u0002/g, (_, n) => links[n]);
    for (const w of WELSH) if (s.includes(w)) { s = s.replace(w, () => `<span lang="cy">${w}</span>`); welshUsed.add(w); }
    return s;
  };

  // blocks: { type: "h2" | "h3" | "p" | "ul" | "ol" | "quote", html | items, line }
  const h1 = inline(h1Text, 0);
  const blocks = [];
  let sep = -1;
  for (let i = 7; i < L.length; i++) {
    const s = L[i];
    if (s === "") continue;
    if (s === "---") { sep = i; break; }
    if (L[i - 1] !== "") fail(i, "expected an empty line before this one");
    let m;
    if ((m = /^(#{2,3}) (\S.*)$/.exec(s))) { blocks.push({ type: `h${m[1].length}`, html: inline(m[2], i), text: m[2], line: i }); continue; }
    if (/^#/.test(s)) fail(i, "only the title is a level 1 heading, and levels stop at 3");
    const kind = /^- \S/.test(s) ? "ul" : /^\d+\. \S/.test(s) ? "ol" : /^> \S/.test(s) ? "quote" : "p";
    if (kind === "p") {
      if (/^(\s|\||>|[-+*] |\d+[.)]\s|-{2,}|={2,}|\*{3,})/.test(s)) fail(i, "Markdown this script doesn't support");
      if ((L[i + 1] ?? "") !== "") fail(i + 1, "a paragraph is one line, with an empty line after it");
      blocks.push({ type: "p", html: inline(s, i), line: i });
      continue;
    }
    if (blocks.at(-1)?.type === kind) fail(i, "an empty line inside a list or a quote, or two in a row");
    const items = [];
    const first = i;
    for (; L[i]; i++) {
      const item = { ul: /^- (\S.*)$/, ol: /^(?:\d+)\. (\S.*)$/, quote: /^> (\S.*)$/ }[kind].exec(L[i]);
      if (!item) fail(i, "expected another item, or an empty line");
      if (kind === "ol" && !L[i].startsWith(`${items.length + 1}. `)) fail(i, `expected number ${items.length + 1}`);
      items.push(inline(item[1], i));
    }
    blocks.push({ type: kind, items, line: first });
  }
  const marks = tally.n;
  if (sep < 0) fail(L.length, 'no "---" line before the Sources');

  // Sources: "---", "", "## Sources", "", then links only
  if (L[sep - 1] !== "") fail(sep, "expected an empty line before this one");
  take(sep + 1, /^$/, "an empty line");
  take(sep + 2, /^## Sources$/, '"## Sources" right after "---"');
  take(sep + 3, /^$/, "an empty line");
  const sources = [];
  const seen = new Set();
  for (let i = sep + 4; i < L.length; i++) {
    const m = take(i, /^- (\[[^[\]]+\]\((https:\/\/[^()\s]+)\))$/, "a source: - [text](https://…)");
    if (seen.has(m[2])) fail(i, "the same address twice");
    seen.add(m[2]);
    sources.push(inline(m[1], i));
  }
  if (!sources.length) fail(L.length, "no sources");

  // what the page needs from the text
  const ogl = blocks.filter((b) => b.type === "p" && b.html.includes(OGL));
  if (ogl.length !== 1) stop(`_tools/guides/${g.file}: expected exactly one paragraph with "${OGL}", found ${ogl.length}`);
  ogl[0].ogl = true;
  for (const name of g.ticks ?? []) {
    const at = blocks.findIndex((b) => b.type === "h2" && b.text === name);
    if (at < 0) stop(`_tools/guides/${g.file}: no section "${name}" (a checklist in GUIDES)`);
    const end = blocks.findIndex((b, i) => i > at && b.type === "h2");
    const lists = blocks.slice(at, end < 0 ? undefined : end).filter((b) => b.type === "ul");
    if (!lists.length) stop(`_tools/guides/${g.file}: the section "${name}" has no list to tick (a checklist in GUIDES)`);
    for (const l of lists) l.ticks = true;
  }
  for (const name of g.labels ?? []) {
    const named = blocks.filter((b) => b.type === "p" && b.html.startsWith(`${name} `));
    if (!named.length) stop(`_tools/guides/${g.file}: no paragraph starts with "${name}" (a label in GUIDES)`);
    for (const b of named) b.html = `<strong>${name}</strong>${b.html.slice(name.length)}`;
  }
  const last = blocks.findLastIndex((b) => b.type === "h2");
  const second = blocks.findIndex((b, i) => i > 0 && b.type === "h2");
  const cta = blocks.slice(last);
  if (second < 0 || second === last) stop(`_tools/guides/${g.file}: expected at least three sections; the first is the panel at the top, the last one the call-to-action card`);
  for (const b of cta.slice(1)) if (b.type !== "p" || b.ogl) fail(b.line, "the last section is the call-to-action card: plain paragraphs only");
  if (cta.length < 2) fail(cta[0].line, "the call-to-action card has no text");

  return {
    ...g, h1, h1Plain: curly(h1Text), title: `${curly(suggested)} · Rellony`, description: curly(description), marks,
    checked: `${on[3]}-${String(month).padStart(2, "0")}-${on[1].padStart(2, "0")}`, checkedText: `${on[1]} ${on[2]} ${on[3]}`,
    short: blocks.slice(0, second), body: blocks.slice(second, last), cta, sources,
  };
}

// ------------------------------------------------------------------ the parts → the page
function block(b) {
  const li = (x) => `        <li>${x}</li>`;
  const tick = (x) => `        <li><span class="h-list__tick" aria-hidden="true">✓</span><span>${x}</span></li>`;
  if (b.type === "ul" && b.ticks) return `      <ul class="h-list">\n${b.items.map(tick).join("\n")}\n      </ul>`;
  if (b.type === "ul" || b.type === "ol") return `      <${b.type}>\n${b.items.map(li).join("\n")}\n      </${b.type}>`;
  if (b.type === "quote") return `      <blockquote><p>${b.items.join(" ")}</p></blockquote>`;
  if (b.type === "p") {
    // a paragraph that is all bold names the list under it
    const cls = b.ogl ? ' class="g-ogl"' : /^<strong>(?:(?!<\/strong>).)*<\/strong>$/.test(b.html) ? ' class="g-label"' : "";
    return `      <p${cls}>${b.html}</p>`;
  }
  return `\n      <${b.type}>${b.html}</${b.type}>`;
}

// The Organization on the home page, for the publisher: one copy of those details, there.
const org = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(read("index.html"))[1])["@graph"].find((x) => x["@type"] === "Organization");
// Everything after the footer, as /about/ has it: the analytics line with its comment, and the touch listener.
const tail = read("about/index.html").split("<!-- site-footer:end -->")[1];
if (!org || !tail || tail.split("<!-- Cloudflare Web Analytics -->").length !== 2) stop("index.html or about/index.html: can't read the Organization or the end of the page");

function jsonLd(a) {
  // both are UTC in one format, so the later one is also the greater string
  const published = a.published;
  const checkedAt = `${a.checked}T00:00:00+00:00`;
  const modified = published === TODO || checkedAt > published ? checkedAt : published;
  const url = SITE + addressOf(a);
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${url}#article`,
        headline: a.h1Plain,
        description: a.description,
        inLanguage: "en-GB",
        mainEntityOfPage: url,
        datePublished: published,
        dateModified: modified,
        author: { "@type": "Organization", name: org.name, url: org.url },
        publisher: { "@type": "Organization", "@id": org["@id"], name: org.name, url: org.url, logo: org.logo },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: HUB_NAME, item: SITE + HUB },
          { "@type": "ListItem", position: 3, name: a.h1Plain, item: url },
        ],
      },
    ],
  };
  return JSON.stringify(data, null, 2).replace(/</g, "\\u003c");
}

const text = (blocks) => blocks.map(block).join("\n").replace(/^\n/, "");

function page(a, all) {
  const url = SITE + addressOf(a);
  return `<!DOCTYPE html>
<html lang="en-GB" class="home">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- This page is written by _tools/build-guides.mjs from a file in _tools/guides/: edit that, then run the script. -->
<title>${esc(a.title)}</title>
<meta name="description" content="${attr(a.description)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${url}">

<meta property="og:type" content="article">
<meta property="og:site_name" content="Rellony">
<meta property="og:locale" content="en_GB">
<meta property="og:title" content="${attr(a.title)}">
<meta property="og:description" content="${attr(a.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Rellony logo with the line “Know before you commit.”">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${attr(a.title)}">
<meta name="twitter:description" content="${attr(a.description)}">
<meta name="twitter:image" content="${SITE}/og-image.png">
<meta name="twitter:image:alt" content="Rellony logo with the line “Know before you commit.”">

<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/favicon-16.png" sizes="16x16" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">

<!-- The two latin files the first screen renders: the body face and the headings' face. -->
<link rel="preload" href="/fonts/ibm-plex-sans-400-600-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/archivo-600-700-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/home.css">
<link rel="stylesheet" href="/guides.css">
<script type="application/ld+json">
${jsonLd(a)}
</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>

<!-- site-header:start -->
<!-- site-header:end -->

<main id="main" class="g-page">
  <article class="g-col">
    <nav class="h-eyebrow g-crumbs" aria-label="Breadcrumb">
      <ol>
        <li><a href="/">Home</a></li>
        <li><a href="${HUB}">${HUB_NAME}</a></li>
      </ol>
    </nav>
    <h1 class="g-h1">${a.h1}</h1>
    <p class="g-date">Checked on: <time datetime="${a.checked}">${a.checkedText}</time></p>

    <div class="g-text g-short">
${text(a.short)}
    </div>

    <div class="g-text">
${text(a.body)}
    </div>

    <section class="h-final__card g-start" aria-labelledby="start-h">
      <div class="g-start__text">
        <h2 id="start-h">${a.cta[0].html}</h2>
${a.cta.slice(1).map((b) => `        <p>${b.html}</p>`).join("\n")}
      </div>
      <a class="h-btn h-btn--dark" href="/rescue/start/" data-start="article">Start free</a>
    </section>

    <section class="g-sources" aria-labelledby="sources-h">
      <h2 id="sources-h">Sources</h2>
      <ul>
${a.sources.map((s) => `        <li>${s}</li>`).join("\n")}
      </ul>
    </section>
  </article>

  <section class="g-col g-related" aria-labelledby="related-h">
    <h2 id="related-h">Related articles</h2>
    <ul>
${all.filter((x) => x !== a).map((x) => `      <li><a href="${addressOf(x)}">${x.h1}</a></li>`).join("\n")}
    </ul>
  </section>
</main>

<!-- site-footer:start -->
<!-- site-footer:end -->${tail}`;
}

// ------------------------------------------------------------------ the parts sync-chrome.mjs owns
const CHROME = ["site-header", "site-footer"].map((n) => new RegExp(`<!-- ${n}:start[^\\n]*?-->[\\s\\S]*?<!-- ${n}:end -->`));
const withoutChrome = (html) => CHROME.reduce((h, re) => h.replace(re, ""), html).replace(/\?v=[0-9a-f]{8}"/g, '"');
const keepChrome = (html, old) => CHROME.reduce((h, re) => { const had = re.exec(old); return had ? h.replace(re, () => had[0]) : h; }, html);

// ------------------------------------------------------------------ run
for (const f of fs.readdirSync(path.join(tools, "guides"))) if (!GUIDES.some((g) => g.file === f)) stop(`_tools/guides/${f}: not in GUIDES (add its entry, with its slug)`);
for (const g of GUIDES) {
  if (!fs.existsSync(path.join(tools, "guides", g.file))) stop(`_tools/guides/${g.file}: missing`);
  if (g.published !== TODO && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/.test(g.published)) stop(`GUIDES, ${g.slug}: published must be YYYY-MM-DDThh:mm:ss+00:00`);
}
const guides = GUIDES.map(parse);
for (const w of WELSH) if (!welshUsed.has(w)) stop(`WELSH: no article has this text: ${w.slice(0, 60)}`);

const problems = [];
const missing = [];
const sync = read("_tools/sync-chrome.mjs");
const sitemap = read("sitemap.xml");
const hubFile = `${HUB.slice(1)}index.html`;
const hub = fs.existsSync(path.join(root, hubFile)) ? read(hubFile) : "";
for (const a of guides) {
  const rel = `${addressOf(a).slice(1)}index.html`;
  const file = path.join(root, rel);
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  const want = page(a, guides);
  const same = old !== null && withoutChrome(old) === withoutChrome(want);
  if (same) console.log(`unchanged  ${rel}  (${a.marks} quotes made curly)`);
  else if (checking) problems.push(`${rel}: ${old === null ? "missing" : "differs from its Markdown"} (run node _tools/build-guides.mjs)`);
  else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, old === null ? want : keepChrome(want, old));
    console.log(`changed    ${rel}  (${a.marks} quotes made curly)`);
  }
  if (!sync.includes(`{ file: "${rel}", path: "${addressOf(a)}" }`)) missing.push(`${rel}: not in PAGES in _tools/sync-chrome.mjs`);
  if (!sitemap.includes(`<loc>${SITE}${addressOf(a)}</loc>`)) missing.push(`${addressOf(a)}: not in sitemap.xml`);
  if (!hub.includes(`<a href="${addressOf(a)}">${a.h1}</a>`)) missing.push(`${addressOf(a)}: no card with its title on the hub`);
  if (a.published === TODO) missing.push(`${a.slug}: published is still ${TODO}`);
}
if (sitemap.includes(TODO)) missing.push(`sitemap.xml: a lastmod is still ${TODO}`);
if (checking) problems.push(...missing);
else for (const m of missing) console.log(`still to do  ${m}`);
if (problems.length) {
  for (const p of problems) console.error(`FAIL  ${p}`);
  process.exit(1);
}
console.log(checking ? `ok: all ${guides.length} guides match their Markdown` : "done: now run node _tools/sync-chrome.mjs");
