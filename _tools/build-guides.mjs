// The guide articles under /safer-food-better-business/ (Phase 2b, December 2026; their layout, Phase 2c).
//
// Reads each Markdown file in _tools/guides/ and writes its page from the one template below.
//
//   node _tools/build-guides.mjs           write the pages; reports each as "changed" or "unchanged"
//   node _tools/build-guides.mjs --check   write nothing; exit 1 if a page differs from what the script would
//                                          write, if a guide is missing from the sync list, the sitemap or the
//                                          hub, if the hub's number or reading time for it is out of date, or if
//                                          a publication date is still TODO(Giorgi)
//
// Either way the script stops first if one of a guide's four images is missing from /share/ or its alt is
// missing or empty (see GUIDES below).
//
// Then run _tools/sync-chrome.mjs, which fills the header and footer and puts ?v= on the stylesheet links.
// This script leaves those parts alone: it keeps the blocks a page already has, and its --check skips them
// (sync-chrome.mjs --check covers exactly them). The two checks can run in either order.
//
// A new guide: add its Markdown file here in guides/, its entry in GUIDES (with its alt), its four images in
// /share/, its line in PAGES in sync-chrome.mjs, its address in sitemap.xml and its card on the hub, then run
// both scripts. --check names whatever is missing. The hub itself (/safer-food-better-business/index.html) is written by hand.
//
// The Markdown file. First the title as "# …", then the lines "Suggested title (n characters): …",
// "Meta description (n characters): …" and "Checked on: 13 December 2026", then the sections. The first
// section becomes the card at the top, and the last one before the "---" line the call-to-action card. After
// "---" comes "## Sources", a plain list of links, which the page shows above that card. Supported: headings 1
// to 3, one-line paragraphs, "- " and "1. " lists, **bold**, *italic*, [links](…) and "> " block quotes. Anything else stops the script with the file and the line: it never
// guesses. Straight quotes and apostrophes become curly in the text, the descriptions and the JSON-LD; the
// Markdown keeps them straight, and addresses are never touched.
//
// The page shows the article's text word for word. What it adds around it: the guide's number, the number of
// sources, the sections' numbers, the "On this page" lists and, on the cards in Related guides, each guide's
// reading time (the article's words, its headings and the call to action included, at WORDS_A_MINUTE, rounded
// up), which the hub's cards show too. What it moves: in a check (see checks below) the opening words "What it
// means:" and "If it fails:" become the label above the paragraph.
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
// A guide's share images, named from its slug: "og" for the link previews, the rest the Article's image.
const SHARE = "share";
const ARTICLE_IMAGES = ["16x9", "4x3", "1x1"];
const imageOf = (g, kind) => `/${SHARE}/${g.slug}-${kind}.jpg`;

// In the hub's order, which is also the guides' numbers and the order of "Related guides".
// published: when the page went live, in UTC, as YYYY-MM-DDThh:mm:ss+00:00 (the time of the commit that added
// it). For the JSON-LD only: the sitemap has its own dates.
// alt: what the guide's share image shows, for og:image:alt and twitter:image:alt. The images are in /share/,
// named from the slug: [slug]-og.jpg (1200×630) for the link previews, and [slug]-16x9.jpg, [slug]-4x3.jpg and
// [slug]-1x1.jpg, the Article's image in the JSON-LD.
// ticks: the sections whose lists are checklists (the home's ticks).
// pair: two sections next to each other, each a paragraph and a list, shown as two cards side by side. What
// follows the second list goes under both.
// areas: a section where three bold lines each name a list; each becomes a card.
// checks: the sections where every ### is a check: a card with "What it means:" and "If it fails:" side by
// side. The script stops if a check lacks either, unless its heading is in plain: then its text is one piece.
// tool (Phase 4): a file here in _tools/ that goes between the olive band and the article, full width, with
// script, the one script that makes it work (loaded with defer on this page only; add it to VERSIONED in
// sync-chrome.mjs). The page's <head> hides the tool without scripts; the file brings its own line for that.
// label: a word on the hub's card, after its number: "02 · Free diary maker · 6 min read".
// updated: when the page last changed in a way that counts (the tool went live), in published's format. The
// JSON-LD's dateModified is the latest of published, updated and the "Checked on" day, and the sitemap's
// lastmod for the page may not be earlier than updated.
const GUIDES = [
  { file: "2026-12-14-A2-how-to-fill-in-sfbb.md", slug: "how-to-fill-in", published: "2026-12-16T08:09:24+00:00", alt: "The Safe method completion record, with Hot holding ticked as not relevant" },
  { file: "2026-12-14-A1-sfbb-diary.md", slug: "sfbb-diary", published: "2026-12-16T08:09:24+00:00", alt: "A week in the diary, with opening and closing checks ticked and one problem written down", ticks: ["The opening checks", "The closing checks"], pair: ["The opening checks", "The closing checks"],
    tool: "diary-maker.html", script: "/diary.js", label: "Free diary maker", updated: "2026-12-23T17:00:00+00:00" },
  { file: "2026-12-14-A3-opening-closing-checks.md", slug: "opening-and-closing-checks", published: "2026-12-16T08:09:24+00:00", alt: "A list of opening checks, the first three ticked", checks: ["Opening checks", "Closing checks"], plain: ["Food preparation areas are clean and disinfected; cleaning done according to the schedule"] },
  { file: "2026-12-14-A4-sfbb-cleaning-schedule.md", slug: "cleaning-schedule", published: "2026-12-16T08:09:24+00:00", alt: "A cleaning schedule entry for a work surface: cleaned after use, with the method in steps" },
  { file: "2026-12-14-A5-food-hygiene-inspection-checklist.md", slug: "food-hygiene-inspection-checklist", published: "2026-12-16T08:09:24+00:00", alt: "The three areas an officer checks: handling food, the premises and managing food safety", ticks: ["A checklist built from those three areas"], areas: "A checklist built from those three areas" },
];

// Text in Welsh, word for word as in the articles: it gets lang="cy", so a screen reader reads it as Welsh.
const WELSH = [
  "Bwyd mwy diogel, busnes gwell ar gyfer arlwywyr",
  "Ewch i food.gov.uk/ratings i ganfod sgôr hylendid bwyd ein busnes neu gofynnwch inni beth yw ein sgôr hylendid bwyd wrth archebu.",
];

const OGL = "Open Government Licence v3.0";
const WORDS_A_MINUTE = 220;
const MEANS = "What it means:";
const FAILS = "If it fails:";
// The first sentence of every call to action, which the card beside the article repeats; and the price in it.
const FREE_CHECK = "Rellony starts with a free check of your kitchen: it takes about 4 minutes, with no payment.";
const PRICE = "£74";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const checking = process.argv.includes("--check");
const lf = (s) => s.replace(/\r\n/g, "\n");
const read = (rel) => lf(fs.readFileSync(path.join(root, rel), "utf8"));
const stop = (msg) => { console.error(`STOP  ${msg}`); process.exit(1); };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (s) => esc(s).replace(/"/g, "&quot;");
const addressOf = (g) => `${HUB}${g.slug}/`;
const two = (n) => String(n).padStart(2, "0");
const idOf = (heading) => heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const ALL_BOLD = /^<strong>(?:(?!<\/strong>).)*<\/strong>$/;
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
  const last = blocks.findLastIndex((b) => b.type === "h2");
  const second = blocks.findIndex((b, i) => i > 0 && b.type === "h2");
  const cta = blocks.slice(last);
  if (second < 0 || second === last) stop(`_tools/guides/${g.file}: expected at least three sections; the first is the card at the top, the last one the call-to-action card`);
  for (const b of cta.slice(1)) if (b.type !== "p" || b.ogl) fail(b.line, "the last section is the call-to-action card: plain paragraphs only");
  if (cta.length < 2) fail(cta[0].line, "the call-to-action card has no text");

  const where = `_tools/guides/${g.file}`;
  if (!cta[1].html.startsWith(`${FREE_CHECK} `)) fail(cta[1].line, `the call to action doesn't start with "${FREE_CHECK}"`);
  if (!cta.some((b) => b.type === "p" && b.html.includes(PRICE))) fail(cta[0].line, `the call to action doesn't name ${PRICE}, the price the card shows`);

  // the sections between the first and the last, each { title, html, id, blocks, … }
  const sections = [];
  for (const b of blocks.slice(0, last)) {
    if (b.type === "h2") sections.push({ title: b.text, html: b.html, id: idOf(b.text), blocks: [] });
    else sections.at(-1).blocks.push(b);
  }
  const taken = new Set(["main", "sources", "start-h", "related-h", "toc-h"]);
  for (const x of sections) { if (!x.id || taken.has(x.id)) stop(`${where}: the section "${x.title}" needs an id of its own`); taken.add(x.id); }
  const section = (name, what) => {
    const found = sections.filter((x) => x.title === name);
    if (found.length !== 1) stop(`${where}: expected one section "${name}" (${what} in GUIDES), found ${found.length}`);
    return found[0];
  };

  if (g.pair) {
    const [a, b] = g.pair.map((name) => section(name, "pair"));
    if (sections.indexOf(b) !== sections.indexOf(a) + 1) stop(`${where}: "${a.title}" and "${b.title}" aren't next to each other (pair in GUIDES)`);
    for (const x of [a, b]) if (x.blocks[0]?.type !== "p" || x.blocks[1]?.type !== "ul") stop(`${where}: "${x.title}" isn't a paragraph and then a list (pair in GUIDES)`);
    if (a.blocks.length !== 2) stop(`${where}: "${a.title}" has more than a paragraph and a list (pair in GUIDES)`);
    a.pairWith = b;
    b.paired = true;
  }
  if (g.areas) {
    const x = section(g.areas, "areas");
    const at = x.blocks.map((b, i) => (b.type === "p" && ALL_BOLD.test(b.html) ? i : -1)).filter((i) => i >= 0);
    if (at.length !== 3 || at.some((i, n) => x.blocks[i + 1]?.type !== "ul" || (n && i !== at[n - 1] + 2))) stop(`${where}: "${x.title}" hasn't three bold lines, each with its list, in a row (areas in GUIDES)`);
    x.areas = { from: at[0], to: at[2] + 2 };
  }
  const plain = new Set(g.plain ?? []);
  for (const name of g.checks ?? []) {
    const x = section(name, "checks");
    x.checks = [];
    for (const b of x.blocks) {
      if (b.type === "h3") { x.checks.push({ title: b.text, html: b.html, line: b.line, blocks: [] }); continue; }
      if (!x.checks.length || b.type !== "p" || b.ogl) fail(b.line, `in "${name}" there are only checks: "### …" and its paragraphs`);
      x.checks.at(-1).blocks.push(b);
    }
    if (!x.checks.length) stop(`${where}: "${name}" has no checks (checks in GUIDES)`);
    for (const c of x.checks) {
      if (!c.blocks.length) fail(c.line, "this check has no text");
      const means = c.blocks.filter((b) => b.html.startsWith(`${MEANS} `)).length, fails = c.blocks.filter((b) => b.html.startsWith(`${FAILS} `)).length;
      if (plain.delete(c.title)) {
        if (means || fails) fail(c.line, "this check has a label, so it can't be in plain (GUIDES)");
        c.plain = true;
        continue;
      }
      if (means !== 1 || !c.blocks[0].html.startsWith(`${MEANS} `)) fail(c.line, `this check needs one paragraph that starts "${MEANS}", and it comes first`);
      if (fails !== 1) fail(c.line, `this check needs one paragraph that starts "${FAILS}"`);
      const at = c.blocks.findIndex((b) => b.html.startsWith(`${FAILS} `));
      const without = (b, label) => ({ ...b, html: b.html.slice(label.length + 1) });
      c.means = c.blocks.slice(0, at).map((b, i) => (i ? b : without(b, MEANS)));
      c.fails = c.blocks.slice(at).map((b, i) => (i ? b : without(b, FAILS)));
    }
  }
  if (plain.size) stop(`${where}: no check is called "${[...plain][0]}" (plain in GUIDES)`);

  const words = blocks.flatMap((b) => b.items ?? [b.html]).join(" ").replace(/<[^>]+>/g, "").split(/\s+/).filter(Boolean).length;
  return {
    ...g, h1, h1Plain: curly(h1Text), title: `${curly(suggested)} · Rellony`, description: curly(description), marks,
    toolHtml: g.tool ? read(`_tools/${g.tool}`) : "",
    checked: `${on[3]}-${two(month)}-${on[1].padStart(2, "0")}`, checkedText: `${on[1]} ${on[2]} ${on[3]}`,
    number: two(GUIDES.indexOf(g) + 1), minutes: Math.ceil(words / WORDS_A_MINUTE), sections, cta, sources,
  };
}

// ------------------------------------------------------------------ the parts → the page
const ARROW = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const CHEVRON = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
const WARNING = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3 2 21h20L12 3Z"/><path d="M12 10v5"/><path d="M12 18h.01"/></svg>';

function block(b) {
  const li = (x) => `        <li>${x}</li>`;
  const tick = (x) => `        <li><span class="h-list__tick" aria-hidden="true">✓</span><span>${x}</span></li>`;
  if (b.type === "ul" && b.ticks) return `      <ul class="h-list">\n${b.items.map(tick).join("\n")}\n      </ul>`;
  if (b.type === "ul" || b.type === "ol") return `      <${b.type}>\n${b.items.map(li).join("\n")}\n      </${b.type}>`;
  if (b.type === "quote") return `      <blockquote><p>${b.items.join(" ")}</p></blockquote>`;
  if (b.type === "p") {
    // a paragraph that is all bold names the list under it
    const cls = b.ogl ? ' class="g-ogl"' : ALL_BOLD.test(b.html) ? ' class="g-label"' : "";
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
  const modified = published === TODO ? checkedAt : [checkedAt, published, a.updated].filter(Boolean).sort().at(-1);
  const url = SITE + addressOf(a);
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${url}#article`,
        headline: a.h1Plain,
        image: ARTICLE_IMAGES.map((kind) => SITE + imageOf(a, kind)),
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

const text = (blocks) => `    <div class="g-text">
${blocks.map(block).join("\n").replace(/^\n/, "")}
    </div>`;

// a section's heading: its number in "On this page", and how many checks it holds
const heading = (x, n) => `    <div class="g-h2">
      <span class="g-mono" aria-hidden="true">${two(n)}</span>
      <h2>${x.html}</h2>${x.checks ? `
      <span class="g-mono g-h2__count">${x.checks.length} checks</span>` : ""}
    </div>`;

function checkCard(c, n) {
  const p = (b) => `<p>${b.html}</p>`;
  const body = c.plain ? `<div class="g-check__one">${c.blocks.map(p).join("")}</div>` : `<div class="g-check__means">
          <p class="g-mono g-check__label">${MEANS.slice(0, -1)}</p>
          ${c.means.map(p).join("\n          ")}
        </div>
        <div class="g-check__fails">
          <p class="g-mono g-check__label">${WARNING}${FAILS.slice(0, -1)}</p>
          ${c.fails.map(p).join("\n          ")}
        </div>`;
  return `      <div class="g-card g-check">
        <div class="g-check__head"><span class="g-mono" aria-hidden="true">${two(n)}</span><h3>${c.html}</h3></div>
        ${body}
      </div>`;
}

const pairCard = (x, n) => `      <section class="g-card g-pair__card" id="${x.id}">
        <span class="g-mono" aria-hidden="true">${two(n)}</span>
        <h2>${x.html}</h2>
    ${text(x.blocks.slice(0, 2)).trim()}
      </section>`;

// one section, with its number; the second of a pair is written with the first
function sectionHtml(x, n) {
  if (x.paired) return "";
  if (x.pairWith) {
    const rest = x.pairWith.blocks.slice(2);
    return `    <div class="g-pair">
${pairCard(x, n)}
${pairCard(x.pairWith, n + 1)}
    </div>${rest.length ? `
    <div class="g-pair__rest" data-of="${x.pairWith.id}">
${text(rest)}
    </div>` : ""}`;
  }
  let body;
  if (x.checks) body = `    <div class="g-checks">\n${x.checks.map((c, i) => checkCard(c, i + 1)).join("\n")}\n    </div>`;
  else if (x.areas) {
    const { from, to } = x.areas;
    const cards = [];
    for (let i = from; i < to; i += 2) cards.push(`      <div class="g-card g-area">\n    ${text(x.blocks.slice(i, i + 2)).trim()}\n      </div>`);
    body = [from && text(x.blocks.slice(0, from)), `    <div class="g-areas">\n${cards.join("\n")}\n    </div>`, to < x.blocks.length && text(x.blocks.slice(to))].filter(Boolean).join("\n");
  } else body = text(x.blocks);
  return `    <section class="g-sec" id="${x.id}">
${heading(x, n)}
${body}
    </section>`;
}

// the links of "On this page", beside the article and, on a phone, under the first card
const contents = (a, pad) => [...a.sections, { id: "sources", html: "Sources" }]
  .map((x, i) => `${pad}<li><a href="#${x.id}"><span class="g-mono" aria-hidden="true">${two(i + 1)}</span>${x.html}</a></li>`).join("\n");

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
<meta property="og:image" content="${SITE}${imageOf(a, "og")}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${attr(a.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${attr(a.title)}">
<meta name="twitter:description" content="${attr(a.description)}">
<meta name="twitter:image" content="${SITE}${imageOf(a, "og")}">
<meta name="twitter:image:alt" content="${attr(a.alt)}">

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
<script src="/guides.js" defer></script>${a.script ? `
<script src="${a.script}" defer></script>` : ""}${a.toolHtml ? `
<noscript><style>.g-maker { display: none; }</style></noscript>` : ""}
<script type="application/ld+json">
${jsonLd(a)}
</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>

<!-- site-header:start -->
<!-- site-header:end -->

<main id="main" class="g-page${a.toolHtml ? " g-page--tool" : ""}">
<article>
  <header class="g-hero h-on-olive">
    <div class="g-shell g-grid">
      <p class="g-mono g-hero__side">Guide ${a.number} of ${two(all.length)}</p>
      <div>
        <nav class="g-mono g-crumbs" aria-label="Breadcrumb">
          <ol>
            <li><a href="/">Home</a></li>
            <li><a href="${HUB}">${HUB_NAME}</a></li>
          </ol>
        </nav>
        <h1 class="g-h1">${a.h1}</h1>
        <p class="g-mono g-meta"><span>Checked on <time datetime="${a.checked}">${a.checkedText}</time></span> <span>${a.sources.length} sources</span></p>
      </div>
    </div>
  </header>

${a.toolHtml ? `${a.toolHtml}\n` : ""}  <div class="g-shell g-grid g-main">
  <aside class="g-aside">
    <div class="g-aside__in">
      <nav class="g-toc" aria-labelledby="toc-h">
        <p class="g-mono" id="toc-h">On this page</p>
        <ol>
${contents(a, "          ")}
        </ol>
      </nav>
      <div class="g-card g-aside__card">
        <p class="g-mono">Free check first</p>
        <p>${FREE_CHECK}</p>
        <a class="h-btn h-btn--dark" href="/rescue/start/" data-start="article-aside">Start free</a>
      </div>
    </div>
  </aside>

  <div class="g-body">
    <section class="g-card g-short" id="${a.sections[0].id}">
    <h2>${a.sections[0].html}</h2>
${text(a.sections[0].blocks)}
    </section>

    <details class="g-fold">
      <summary>On this page<span class="g-mono">${a.sections.length + 1} sections</span>${CHEVRON}</summary>
      <ol>
${contents(a, "        ")}
      </ol>
    </details>

${a.sections.map((x, i) => (i ? sectionHtml(x, i + 1) : "")).filter(Boolean).join("\n\n")}

    <section class="g-sources" id="sources">
      <details>
        <summary><h2>Sources</h2><span class="g-mono g-chip">${a.sources.length}</span><span class="g-more"><span>Show all</span>${CHEVRON}</span></summary>
        <ul>
${a.sources.map((s) => `          <li>${s}</li>`).join("\n")}
        </ul>
      </details>
    </section>

    <section class="g-cta h-on-olive" aria-labelledby="start-h">
      <div class="g-cta__text">
        <h2 id="start-h">${a.cta[0].html}</h2>
${a.cta.slice(1).map((b) => `        <p>${b.html}</p>`).join("\n")}
      </div>
      <div class="g-cta__price">
        <p class="g-mono">Free check first, then</p>
        <p class="g-cta__amt">${PRICE}</p>
        <a class="h-btn g-cta__btn" href="/rescue/start/" data-start="article">Start free${ARROW}</a>
      </div>
    </section>

    <section class="g-related" aria-labelledby="related-h">
      <h2 id="related-h">Related guides</h2>
      <ul>
${all.filter((x) => x !== a).map((x) => `        <li class="g-card g-link"><span class="g-mono">${x.number} · ${x.minutes} min</span><a href="${addressOf(x)}">${x.h1}</a>${ARROW}</li>`).join("\n")}
      </ul>
    </section>
  </div>
  </div>
</article>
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
// the files in /share/, by their exact names: GitHub Pages tells letter case apart, Windows doesn't
const shared = new Set(fs.existsSync(path.join(root, SHARE)) ? fs.readdirSync(path.join(root, SHARE)) : []);
for (const g of GUIDES) {
  if (!fs.existsSync(path.join(tools, "guides", g.file))) stop(`_tools/guides/${g.file}: missing`);
  if (g.published !== TODO && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/.test(g.published)) stop(`GUIDES, ${g.slug}: published must be YYYY-MM-DDThh:mm:ss+00:00`);
  if (typeof g.alt !== "string" || !g.alt.trim()) stop(`GUIDES, ${g.slug}: alt is missing or empty (the text of its share image)`);
  if (g.updated !== undefined && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/.test(g.updated)) stop(`GUIDES, ${g.slug}: updated must be YYYY-MM-DDThh:mm:ss+00:00`);
  if (g.tool !== undefined && (!/^[a-z0-9-]+\.html$/.test(g.tool) || !fs.existsSync(path.join(tools, g.tool)))) stop(`GUIDES, ${g.slug}: the tool _tools/${g.tool} is missing`);
  if (g.tool !== undefined && !/^\/[a-z0-9-]+\.js$/.test(g.script ?? "")) stop(`GUIDES, ${g.slug}: a tool needs its script, as "/name.js"`);
  if (g.script !== undefined && !fs.existsSync(path.join(root, g.script.slice(1)))) stop(`GUIDES, ${g.slug}: the script ${g.script} is missing`);
  for (const kind of ["og", ...ARTICLE_IMAGES]) {
    if (!shared.has(imageOf(g, kind).slice(SHARE.length + 2))) stop(`GUIDES, ${g.slug}: the image ${imageOf(g, kind)} is missing from /${SHARE}/ (its name comes from the slug, letter case included)`);
  }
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
  const card = hub.split("<li ").find((x) => x.includes(`<a href="${addressOf(a)}">`)) ?? "";
  const label = a.label ? `${a.label} · ` : "";
  if (!new RegExp(`>${a.number} · ${a.label ? label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "(Start here · )?"}${a.minutes} min read<`).test(card)) missing.push(`${addressOf(a)}: its card on the hub doesn't say "${a.number} · ${label}${a.minutes} min read"`);
  if (a.updated) {
    const lastmod = new RegExp(`<loc>${SITE}${addressOf(a)}</loc>\\s*<lastmod>(\\d{4}-\\d{2}-\\d{2})</lastmod>`).exec(sitemap);
    if (lastmod && lastmod[1] < a.updated.slice(0, 10)) missing.push(`sitemap.xml: the lastmod of ${addressOf(a)} is earlier than its updated, ${a.updated.slice(0, 10)}`);
  }
  if (a.published === TODO) missing.push(`${a.slug}: published is still ${TODO}`);
}
if (!hub.includes(`>Guides · ${guides.length}<`)) missing.push(`the hub doesn't say "Guides · ${guides.length}"`);
if (sitemap.includes(TODO)) missing.push(`sitemap.xml: a lastmod is still ${TODO}`);
if (checking) problems.push(...missing);
else for (const m of missing) console.log(`still to do  ${m}`);
if (problems.length) {
  for (const p of problems) console.error(`FAIL  ${p}`);
  process.exit(1);
}
console.log(checking ? `ok: all ${guides.length} guides match their Markdown` : "done: now run node _tools/sync-chrome.mjs");
