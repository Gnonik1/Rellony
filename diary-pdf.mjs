/**
 * Rellony — the free SFBB diary maker's PDF (Phase 4, December 2026). Runs in the visitor's browser (and in
 * Node for tests); nothing it is given leaves the device.
 *
 * makeDiary() takes the FSA's diary pages (diary-pages.pdf, made by _tools/build-diary-template.mjs from the
 * FSA's caterers pack) and returns one PDF: our cover, the FSA's opening and closing checks, then the FSA's week
 * page once for each week, with the FSA's 4-weekly review after every 4th week.
 *
 * The one rule: it fills in the dates, the business name and the visitor's own checks. Nothing else, ever: no
 * tick, note, person's name, signature or review answer. Those are the business's own food safety records.
 *
 * The FSA's pages stay as the FSA published them: every copy of a page shares the FSA's own content stream and
 * resources, untouched. Each copy gets its own form fields ("w01 …" for week 1, "r1 …" for review 1), so
 * typing on Monday of week 1 never fills Monday of another week. Each field keeps the FSA's appearance and
 * settings; only "Week commencing" (Text Field 4) and the four own-check boxes get text, sized with the paid
 * pack's own fitText(), measured as the text is drawn (widthOf). Every field stays editable.
 *
 * For reading on a screen: each date and review on the cover links to its page, and the file has bookmarks
 * (cover, checks, each week by its date, each review). Nothing on the FSA's pages changes for them.
 *
 * The cover is Rellony's (the FSA's re-use guidance: don't change the pack's style or layout, so our name goes
 * on our own page, never on theirs). It replaces the FSA's diary front page (pack page 80), drawn as in the
 * design (phase4/design/cover.dc.html) in the PDF's standard Helvetica with real text, and the flat Rellony
 * lockup (/brand/rellony-lockup-flat.svg) drawn as vectors in its own colour. White paper, little ink.
 *
 * Dates are calendar days in UTC throughout, so a clock change or the visitor's time zone can never move a day.
 */
import {
  PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFPage, PDFString, PDFHexString, PDFOperator, PDFOperatorNames,
  StandardFonts, rgb, drawSvgPath, pushGraphicsState, popGraphicsState, setCharacterSpacing,
  setStrokingRgbColor, setLineWidth, rectangle, stroke, fill, clip, endPath, beginMarkedContent, endMarkedContent,
  beginText, endText, setFontAndSize, showText, moveText, setFillingRgbColor, setFillingGrayscaleColor,
  setLineCap, setLineJoin, LineCapStyle, LineJoinStyle, moveTo, lineTo,
} from "./rescue/vendor/pdf-lib.esm.min.js";
import { toWinAnsi, fitText } from "./rescue/js/rescue-sfbb-fill.mjs";

export const LENGTHS = [4, 12, 26, 52];
export const NAME_MAX = 60;
export const CHECK_MAX = 100;
export const DIARY_URL = "https://rellony.com/diary/";
export const OGL_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/";

const DAY = 86400000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// ------------------------------------------------------------------------------------------------ dates (UTC)

/** "2027-01-04" → that day at 00:00 UTC (ms). Throws on anything that isn't a real calendar day. */
export function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) throw new Error(`not a date: ${s}`);
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new Error(`not a date: ${s}`);
  return t;
}
/** The Monday of the week a day falls in (Monday to Sunday), as ms UTC. */
export function mondayOf(t) { return t - ((new Date(t).getUTCDay() + 6) % 7) * DAY; }
/** "4 January 2027", or "4 January" without the year. */
export function longDate(t, year = true) { const d = new Date(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year ? " " + d.getUTCFullYear() : ""}`; }
/** "4 Jan" */
export function shortDate(t) { const d = new Date(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`; }

/** A diary's days: first Monday, each week's Monday, the last Sunday and the Monday after. */
export function diaryDays(first, weeks) {
  if (!LENGTHS.includes(weeks)) throw new Error(`a diary is ${LENGTHS.join(", ")} weeks long, not ${weeks}`);
  if (new Date(first).getUTCDay() !== 1) throw new Error("a diary starts on a Monday");
  const mondays = Array.from({ length: weeks }, (_, i) => first + i * 7 * DAY);
  const last = first + (weeks * 7 - 1) * DAY;
  return { first, last, next: last + DAY, lastMonday: mondays[weeks - 1], mondays };
}
/** "4 January to 28 March 2027"; "4 to 31 January 2027" within a month; "28 December 2026 to 21 March 2027" across a new year. */
export function rangeText(first, last) {
  const a = new Date(first), b = new Date(last);
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${longDate(first)} to ${longDate(last)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${longDate(first, false)} to ${longDate(last)}`;
  return `${a.getUTCDate()} to ${longDate(last)}`;
}
/** Pages in a diary: cover, checks, the weeks and a review after every 4th week. */
export const pagesFor = (weeks) => 2 + weeks + Math.floor(weeks / 4);

// ------------------------------------------------------------------------------------------------ text

/**
 * A text's width as it is drawn. pdf-lib draws text without kerning (one string per line, no adjustments), but
 * its widthOfTextAtSize() takes kerning off ("AV", "Yo"), so it measures some texts narrower than they come
 * out. This is the sum of the single characters' widths: what the page shows. Used for everything we draw.
 * One more fix: pdf-lib writes "Ÿ" as WinAnsi code 159, which readers draw as the capital, but measures it
 * as the small "ÿ" (500 or 556 instead of 667). The capital is exactly as wide as "Y", in both fonts.
 */
const unitWidths = new WeakMap();
export function widthOf(font, text, size) {
  let m = unitWidths.get(font);
  if (!m) unitWidths.set(font, (m = new Map()));
  let w = 0;
  for (const ch of text) {
    let u = m.get(ch);
    if (u === undefined) m.set(ch, (u = font.widthOfTextAtSize(ch === "Ÿ" ? "Y" : ch, 1)));
    w += u;
  }
  return w * size;
}
/** The font as the paid pack's fitText() sees it, measured as drawn (fitText itself stays as the pack uses it). */
const asDrawn = (font) => Object.assign(Object.create(font), { widthOfTextAtSize: (text, size) => widthOf(font, text, size) });

/** The characters of a text that the PDF's standard font can't print (they would come out as "?"). */
export function unprintable(text) {
  const bad = new Set();
  for (const ch of String(text ?? "").normalize("NFC")) if (ch !== "?" && toWinAnsi(ch).text === "?") bad.add(ch);
  return [...bad];
}
function printable(text, what) {
  const bad = unprintable(text);
  if (bad.length) { const e = new Error(`${what} has characters the diary's font can't print: ${bad.join(" ")}`); e.code = "unprintable"; e.chars = bad; throw e; }
  return toWinAnsi(text).text;
}
/** The file name: "SFBB diary, The Example Grill, 4 January to 28 March 2027.pdf", safe on Windows. */
export function fileName(name, first, last) {
  const clean = String(name ?? "").replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  return `SFBB diary, ${clean ? clean + ", " : ""}${rangeText(first, last)}.pdf`;
}

// ------------------------------------------------------------------------------------------------ the template

// The template's three pages and the fields each must have, so a wrong or changed file fails before anything is made.
const CHECKS_FIELDS = { opening: ["07 MA Opening checks 3", "07 MA Opening checks 4"], closing: ["07 MA CLosing checks 4", "07 MA CLosing checks 5"] };
const WEEK_DATE = "Text Field 4";
const TEMPLATE = { checks: 4, week: 39, review: 31 };   // form fields on each (each page also has the FSA's footer link)

const N = (s) => PDFName.of(s);
const isWidget = (ctx, r) => ctx.lookup(r).get(N("Subtype")) === N("Widget");
const nameOf = (d) => d.lookup(N("T")).decodeText();
const annotRefs = (node) => { const a = node.Annots(); return a ? a.asArray() : []; };

/**
 * The appearance of a box we fill, drawn as the FSA's own box is: its background colour if it has one, the
 * text (one line, black as the box's /DA says), then its outline if it has one. "Week commencing" has a
 * border width of 0, the thinnest line a printer can make, as the FSA's own appearance draws it. pdf-lib's
 * own appearance would drop that line (it reads 0 as "no border") and clip the text 1 pt inside the box, which
 * cuts the descenders in a box only 10 pt high; this one centres the text's full height and clips at the box.
 */
function fsaBox(size) {
  return (field, widget, font) => {
    const { width: w, height: h } = widget.getRectangle();
    const mk = widget.getAppearanceCharacteristics();
    const bg = mk?.getBackgroundColor(), bc = mk?.getBorderColor();
    const bw = widget.getBorderStyle()?.getWidth() ?? 1;
    const asc = font.heightAtSize(size, { descender: false }), all = font.heightAtSize(size);
    const y = (h - all) / 2 + (all - asc);
    const ops = [];
    if (bg?.length === 3) ops.push(pushGraphicsState(), setFillingRgbColor(bg[0], bg[1], bg[2]), rectangle(0, 0, w, h), fill(), popGraphicsState());
    ops.push(beginMarkedContent("Tx"), pushGraphicsState(), rectangle(0.5, 0.5, w - 1, h - 1), clip(), endPath(),
      beginText(), setFillingGrayscaleColor(0), setFontAndSize(font.name, size), moveText(2, y), showText(font.encodeText(field.getText() ?? "")), endText(),
      popGraphicsState(), endMarkedContent());
    if (bc?.length === 3) ops.push(pushGraphicsState(), setStrokingRgbColor(bc[0], bc[1], bc[2]), setLineWidth(bw), rectangle(bw / 2, bw / 2, w - bw, h - bw), stroke(), popGraphicsState());
    return ops;
  };
}

/**
 * Take out every object nothing in the file points to any more: the FSA's appearance of a box we filled (each
 * filled box has its own now) and the template's spare parts. Fonts pdf-lib writes when it saves are kept.
 */
function dropUnused(doc) {
  const ctx = doc.context;
  const seen = new Set();
  const stack = [ctx.trailerInfo.Root, ctx.trailerInfo.Info];
  while (stack.length) {
    const o = stack.pop();
    if (o instanceof PDFRef) { if (!seen.has(o)) { seen.add(o); stack.push(ctx.lookup(o)); } }
    else if (o instanceof PDFDict) { for (const [, v] of o.entries()) stack.push(v); }
    else if (o instanceof PDFArray) { for (const v of o.asArray()) stack.push(v); }
    else if (o?.dict instanceof PDFDict) stack.push(o.dict);
  }
  const unused = ctx.enumerateIndirectObjects().map(([ref]) => ref).filter((ref) => !seen.has(ref));
  for (const ref of unused) ctx.delete(ref);
  return unused.length;
}

/** A copy of a dictionary or array whose own direct parts are new objects too; indirect objects stay shared. */
function cloneDirect(o, ctx) {
  if (o instanceof PDFDict) { const d = ctx.obj({}); for (const [k, v] of o.entries()) d.set(k, cloneDirect(v, ctx)); return d; }
  if (o instanceof PDFArray) { const a = ctx.obj([]); for (const v of o.asArray()) a.push(cloneDirect(v, ctx)); return a; }
  return o;
}

/** A new page that shares the template page's content and resources, with its own annotations and fields. */
function copyPage(doc, tpl, prefix, fields) {
  const ctx = doc.context;
  const leaf = tpl.node.clone(ctx);
  leaf.delete(N("Parent"));
  leaf.delete(N("Annots"));
  const ref = ctx.register(leaf);
  const annots = ctx.obj([]);
  for (const r of annotRefs(tpl.node)) {
    const a = cloneDirect(ctx.lookup(r), ctx);
    if (a.get(N("Subtype")) === N("Widget")) {
      if (prefix) a.set(N("T"), PDFHexString.fromText(`${prefix} ${nameOf(a)}`));
      a.set(N("P"), ref);
      const wr = ctx.register(a);
      annots.push(wr);
      fields.push(wr);
    } else annots.push(ctx.register(a));
  }
  leaf.set(N("Annots"), annots);
  return PDFPage.of(leaf, ref, doc);
}

// ------------------------------------------------------------------------------------------------ the cover

const A4W = 595.276, A4H = 841.89;
const CQ = A4W / 100;                          // the design's 1cqw on an A4 page
const LEFT = 8.5 * CQ, RIGHT = A4W - 8.5 * CQ, WIDTH = RIGHT - LEFT;
const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const C = { ink: hex("#1C1A15"), olive: hex("#454B37"), olive2: hex("#3A4030"), muted: hex("#5C584C"), rule: hex("#B9B7AA"), tint: hex("#EEF0E7") };
// Where a line of text sits in its CSS line box (Arial's metrics, as the design is drawn in a browser).
const ASC = 0.905, DESC = 0.212;
const baseline = (top, size, lh) => top + ((lh - ASC - DESC) / 2) * size + ASC * size;
const COPYRIGHT = "©Crown copyright material from “Safer food, better business” Food Standards Agency, (29 January 2020) used under the terms of the Open Government Licence v3. The diary pages are the FSA’s own; this cover is Rellony’s and was not produced by the FSA. The FSA doesn’t endorse Rellony.";
const OGL_TEXT = "Open Government Licence v3";

/** The flat lockup's paths, read from its SVG: fail closed on anything but plain filled paths. */
export function parseLogo(svg) {
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!vb) throw new Error("logo: no viewBox");
  const tags = svg.match(/<(?!\/)[a-z]+/g).map((t) => t.slice(1));
  if (tags.some((t) => t !== "svg" && t !== "path") || /transform=|<g|<use|style=/.test(svg)) throw new Error("logo: only plain paths are drawn");
  const paths = [...svg.matchAll(/<path ([^>]*?)\/?>/g)].map(([, attrs]) => {
    const fill = /fill="(#[0-9A-Fa-f]{6})"/.exec(attrs)?.[1];
    const d = /\sd="([^"]+)"/.exec(" " + attrs)?.[1];
    if (!fill || !d) throw new Error("logo: a path without its own fill or data");
    return { fill, d, evenOdd: /fill-rule="evenodd"/.test(attrs) };
  });
  return { width: +vb[1], height: +vb[2], paths };
}

/** A line of text. Its width w runs from the first character's start to the last one's end, as drawn. */
function text(page, s, { x, top, size, lh, font, color, align = "left", tc = 0 }) {
  const w = widthOf(font, s, size) + tc * Math.max(0, [...s].length - 1);
  const left = align === "right" ? x - w : x;
  const y = A4H - baseline(top, size, lh);
  if (tc) page.pushOperators(pushGraphicsState(), setCharacterSpacing(tc));
  page.drawText(s, { x: left, y, size, font, color });
  if (tc) page.pushOperators(popGraphicsState());
  return { x: left, y, w };
}

/** Greedy wrap; a word longer than the line breaks anywhere (CSS overflow-wrap: anywhere). */
function wrap(s, max, width) {
  const lines = [];
  let line = "";
  for (const word of s.split(" ")) {
    const tryLine = line ? line + " " + word : word;
    if (width(tryLine) <= max) { line = tryLine; continue; }
    if (line) lines.push(line);
    line = "";
    let rest = word;
    while (width(rest) > max) {
      let n = rest.length;
      while (n > 1 && width(rest.slice(0, n)) > max) n--;
      lines.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    line = rest;
  }
  if (line) lines.push(line);
  return lines;
}
/** As few lines as the greedy wrap, but as even as they can be (CSS text-wrap: balance). */
function balance(s, max, width) {
  const n = wrap(s, max, width).length;
  if (n <= 1) return wrap(s, max, width);
  let lo = 0, hi = max;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (wrap(s, mid, width).length <= n) hi = mid; else lo = mid; }
  return wrap(s, hi, width);
}

function roundedBox(page, x, top, size, stroke, radius) {
  const i = stroke / 2, s = size - stroke, r = Math.max(0, radius - i);
  const d = `M${r} 0 H${s - r} Q${s} 0 ${s} ${r} V${s - r} Q${s} ${s} ${s - r} ${s} H${r} Q0 ${s} 0 ${s - r} V${r} Q0 0 ${r} 0 Z`;
  page.drawSvgPath(d, { x: x + i, y: A4H - top - i, borderColor: C.olive, borderWidth: stroke });
}

function linkAnnot(doc, page, rect, url) {
  const ctx = doc.context;
  const a = ctx.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], F: 4, A: { Type: "Action", S: "URI", URI: PDFString.of(url) } });
  page.node.addAnnot(ctx.register(a));
}
/** Where a link or bookmark goes: the top of a page, at the zoom the reader has. */
const toTop = (ctx, pageRef) => ctx.obj([pageRef, "XYZ", 0, A4H, null]);
/** A link over a line of text drawn by text(), to another page of the diary. */
function pageLink(doc, page, t, size, pageRef, says) {
  const ctx = doc.context;
  const a = ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [t.x, t.y - DESC * size, t.x + t.w, t.y + ASC * size], Border: [0, 0, 0], F: 4, Contents: PDFHexString.fromText(says), Dest: toTop(ctx, pageRef) });
  page.node.addAnnot(ctx.register(a));
}
/** The bookmarks a reader lists beside the pages: [title, page ref] in order, one level. */
function bookmarks(doc, items) {
  const ctx = doc.context;
  const rootRef = ctx.nextRef();
  const refs = items.map(() => ctx.nextRef());
  items.forEach(([title, pageRef], i) => {
    const o = ctx.obj({ Title: PDFHexString.fromText(title), Parent: rootRef, Dest: toTop(ctx, pageRef) });
    if (i > 0) o.set(N("Prev"), refs[i - 1]);
    if (i < refs.length - 1) o.set(N("Next"), refs[i + 1]);
    ctx.assign(refs[i], o);
  });
  ctx.assign(rootRef, ctx.obj({ Type: "Outlines", First: refs[0], Last: refs.at(-1), Count: refs.length }));
  doc.catalog.set(N("Outlines"), rootRef);
}

// The cover's ink colour, as a form field's /DA writes it.
const INK_DA = "0.110 0.102 0.082 rg";

/**
 * The cover. Its tick boxes and name box are made here, not with pdf-lib's form API: pdf-lib's own appearance
 * for a box adds a square outline round our rounded one, and sets a fixed text size that cuts a long name.
 * A tick box shows nothing when empty (the rounded box is on the page) and only a tick when ticked; the name
 * box has no text until the owner types, then the reader sizes it to fit (/DA size 0).
 *   targets: { weeks: [page ref of week 1, …], reviews: [page ref of review 1, …] } for the links on the dates.
 */
async function drawCover(doc, page, opts) {
  const { name, days, weeks, logo, helv, bold, targets } = opts;
  const ctx = doc.context;
  const acro = doc.catalog.lookup(N("AcroForm"), PDFDict);
  const fields = acro.lookup(N("Fields"), PDFArray);
  const widget = (dict) => {
    const ref = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Widget", F: 4, P: page.ref, ...dict }));
    page.node.addAnnot(ref);
    fields.push(ref);
  };
  const rows = Math.ceil(weeks / 4);
  const pad = (rows > 10 ? 0.8 : rows > 5 ? 1.3 : 1.9) * CQ;
  const cellH = 2.35 * 1.2 * CQ;                       // the line box (taller than the 2.6cqw minimum)
  const rowH = 0.12 * CQ + 2 * pad + cellH;
  const fr = WIDTH / 5.25;
  const logoW = 27 * CQ, logoH = logoW * logo.height / logo.width;

  // The bottom block, from the page's foot up: copyright, then the logo row and its rule.
  const small = 1.5 * CQ, smallLh = 1.5;
  const copy = wrap(COPYRIGHT, WIDTH, (t) => widthOf(helv, t, small));
  const copyTop = A4H - 6.5 * CQ - copy.length * small * smallLh;
  const footRowH = Math.max(logoH, 2 * 2.35 * 1.4 * CQ);
  const footRowBottom = copyTop - 2.6 * CQ;
  const footTop = footRowBottom - footRowH - 3 * CQ - 0.12 * CQ;

  // The top block: its height for a given name size, so the name can shrink until everything fits.
  const designSize = Math.min(name.length > 34 ? 6.4 : name.length > 20 ? 8.2 : 10.5, rows > 10 ? 7.4 : 10.5) * CQ;
  const gap = (rows > 10 ? 4.5 : 7) * CQ;
  // The name is set tight (CSS letter-spacing -0.025em): the space after every character but the last is narrower.
  const nameWidth = (size) => (t) => widthOf(bold, t, size) - 0.025 * size * Math.max(0, t.length - 1);
  const layout = (size) => {
    let y = 9 * CQ;
    const title = y; y += 2.7 * 1.2 * CQ;
    let lines = [], nameTop = 0, lineY = 0;
    if (name) { y += 2.6 * CQ; nameTop = y; lines = balance(name, WIDTH, nameWidth(size)); y += lines.length * size * 1.02; }
    else { y += 11 * CQ; lineY = y; y += 0.25 * CQ + 1.2 * CQ + 2.1 * 1.3 * CQ; }
    y += 3 * CQ; const range = y; y += 3.5 * 1.3 * CQ;
    y += gap; const table = y; y += 0.3 * CQ + 1.4 * CQ + 1.95 * 1.3 * CQ + 1.4 * CQ;
    const body = y; y += rows * rowH;
    y += 1.8 * CQ; const tick = y; y += 1.95 * 1.4 * CQ;
    return { title, lines, nameTop, lineY, range, table, body, tick, bottom: y, size };
  };
  // At least 3cqw between "Tick off…" and the foot's rule; a long name at 52 weeks gets smaller to keep it.
  const room = footTop - 3 * CQ;
  let L = layout(designSize);
  while (L.bottom > room && L.size > 18) L = layout(L.size - 0.5);
  if (L.bottom > room) throw new Error("the cover doesn't fit on one page");

  text(page, "SFBB diary", { x: LEFT, top: L.title, size: 2.7 * CQ, lh: 1.2, font: bold, color: C.olive });
  if (name) {
    L.lines.forEach((line, i) => text(page, line, { x: LEFT, top: L.nameTop + i * L.size * 1.02, size: L.size, lh: 1.02, font: bold, color: C.ink, tc: -0.025 * L.size }));
  } else {
    page.drawRectangle({ x: LEFT, y: A4H - L.lineY - 0.25 * CQ, width: WIDTH, height: 0.25 * CQ, color: C.ink });
    text(page, "Business name", { x: LEFT, top: L.lineY + 0.25 * CQ + 1.2 * CQ, size: 2.1 * CQ, lh: 1.3, font: helv, color: C.muted });
    // A box on the line to type the name: Helvetica Bold in the cover's ink, sized by the reader to fit.
    const h = 7.5 * CQ, bottom = A4H - L.lineY + 0.6 * CQ;
    const empty = ctx.register(ctx.formXObject([beginMarkedContent("Tx"), endMarkedContent()], { BBox: [0, 0, WIDTH, h] }));
    widget({ FT: "Tx", T: PDFHexString.fromText("cover business name"), Rect: [LEFT, bottom, RIGHT, bottom + h], MaxLen: NAME_MAX, Q: 0, DA: PDFString.of(`/HeBo 0 Tf ${INK_DA}`), AP: { N: empty } });
    acro.lookup(N("DR"), PDFDict).lookup(N("Font"), PDFDict).set(N("HeBo"), bold.ref);
  }
  text(page, rangeText(days.first, days.last), { x: LEFT, top: L.range, size: 3.5 * CQ, lh: 1.3, font: helv, color: C.olive2 });

  // The table: a heavy rule, the headings, then a row for each 4 weeks with the review at its end.
  page.drawRectangle({ x: LEFT, y: A4H - L.table - 0.3 * CQ, width: WIDTH, height: 0.3 * CQ, color: C.olive });
  const headTop = L.table + 0.3 * CQ + 1.4 * CQ;
  text(page, "Week commencing", { x: LEFT, top: headTop, size: 1.95 * CQ, lh: 1.3, font: bold, color: C.olive });
  text(page, "4-weekly review", { x: LEFT + 4 * fr + 1.6 * CQ, top: headTop, size: 1.95 * CQ, lh: 1.3, font: bold, color: C.olive });
  // Every tick box shares two appearances: empty, and a tick in the cover's ink.
  const box = 2 * CQ;
  const tick = [[0.25, 0.5], [0.43, 0.31], [0.76, 0.7]].map(([x, y]) => [x * box, y * box]);
  const ticked = ctx.register(ctx.formXObject([
    setStrokingRgbColor(C.ink.red, C.ink.green, C.ink.blue), setLineWidth(0.13 * box), setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round),
    moveTo(...tick[0]), lineTo(...tick[1]), lineTo(...tick[2]), stroke(),
  ], { BBox: [0, 0, box, box] }));
  const unticked = ctx.register(ctx.formXObject([], { BBox: [0, 0, box, box] }));
  const tickBox = (fieldName, x, top) => {
    roundedBox(page, x, top, box, 0.2 * CQ, 0.3 * CQ);
    widget({ FT: "Btn", T: PDFHexString.fromText(fieldName), Rect: [x, A4H - top - box, x + box, A4H - top], DA: PDFString.of(`/ZaDb 0 Tf ${INK_DA}`), MK: { CA: PDFString.of("4") }, AS: "Off", AP: { N: { Yes: ticked, Off: unticked } } });
  };
  for (let r = 0; r < rows; r++) {
    const top = L.body + r * rowH;
    const full = (r + 1) * 4 <= weeks;
    if (full) page.drawRectangle({ x: LEFT + 4 * fr, y: A4H - top - rowH, width: WIDTH - 4 * fr, height: rowH, color: C.tint });
    page.drawRectangle({ x: LEFT, y: A4H - top - 0.12 * CQ, width: WIDTH, height: 0.12 * CQ, color: C.rule });
    const contentTop = top + 0.12 * CQ + pad;
    const boxTop = contentTop + (cellH - box) / 2;
    for (let c = 0; c < 4; c++) {
      const w = r * 4 + c;
      if (w >= weeks) continue;
      const x = LEFT + c * fr;
      tickBox(`cover w${String(w + 1).padStart(2, "0")}`, x, boxTop);
      const t = text(page, shortDate(days.mondays[w]), { x: x + box + 1.2 * CQ, top: contentTop, size: 2.35 * CQ, lh: 1.2, font: helv, color: C.ink });
      pageLink(doc, page, t, 2.35 * CQ, targets.weeks[w], `Week commencing ${longDate(days.mondays[w])}`);
    }
    if (full) {
      const x = LEFT + 4 * fr + 1.6 * CQ;
      tickBox(`cover r${r + 1}`, x, boxTop);
      const t = text(page, `Review ${r + 1}`, { x: x + box + 1.2 * CQ, top: contentTop, size: 2.35 * CQ, lh: 1.2, font: helv, color: C.ink });
      pageLink(doc, page, t, 2.35 * CQ, targets.reviews[r], `Review ${r + 1}`);
    }
  }
  text(page, "Tick off each week as you finish it.", { x: LEFT, top: L.tick, size: 1.95 * CQ, lh: 1.4, font: helv, color: C.muted });

  // The foot: a rule, the logo with the next diary's date beside it, then the copyright and licence.
  page.drawRectangle({ x: LEFT, y: A4H - footTop - 0.12 * CQ, width: WIDTH, height: 0.12 * CQ, color: C.rule });
  const scale = logoW / logo.width;
  for (const p of logo.paths) {
    const ops = drawSvgPath(p.d, { x: LEFT, y: A4H - (footRowBottom - logoH), scale, color: hex(p.fill) });
    page.pushOperators(...ops.map((op) => (p.evenOdd && op.name === PDFOperatorNames.FillNonZero ? PDFOperator.of(PDFOperatorNames.FillEvenOdd) : op)));
  }
  const say = 2.35 * CQ, sayLh = 1.4;
  const line2Top = footRowBottom - say * sayLh;
  text(page, `Next diary from ${longDate(days.next)}`, { x: RIGHT, top: line2Top - say * sayLh, size: say, lh: sayLh, font: helv, color: C.ink, align: "right" });
  const make = text(page, "Make it free at rellony.com/diary", { x: RIGHT, top: line2Top, size: say, lh: sayLh, font: bold, color: C.ink, align: "right" });
  linkAnnot(doc, page, [make.x, make.y - DESC * say, make.x + make.w, make.y + ASC * say], DIARY_URL);

  // The copyright lines, and a link over the words "Open Government Licence v3", on each line they reach.
  const s = COPYRIGHT.indexOf(OGL_TEXT), e = s + OGL_TEXT.length;
  let at = 0;
  copy.forEach((line, i) => {
    const t = text(page, line, { x: LEFT, top: copyTop + i * small * smallLh, size: small, lh: smallLh, font: helv, color: C.muted });
    const a = Math.max(s, at) - at, b = Math.min(e, at + line.length) - at;
    if (a < b) {
      const w = (n) => widthOf(helv, line.slice(0, n), small);
      linkAnnot(doc, page, [t.x + w(a), t.y - DESC * small, t.x + w(b), t.y + ASC * small], OGL_URL);
    }
    at += line.length + 1;
  });
}

// ------------------------------------------------------------------------------------------------ the diary

/**
 * Make a diary. Returns { bytes, pages, fileName, title }; throws, and makes nothing, if anything is wrong.
 *   template  the bytes of diary-pages.pdf
 *   logoSvg   the text of /brand/rellony-lockup-flat.svg
 *   name      the business name, optional, at most 60 characters
 *   first     the first Monday, "YYYY-MM-DD"
 *   weeks     4, 12, 26 or 52
 *   checks    { opening: [up to 2], closing: [up to 2] }, the owner's own checks, optional
 */
export async function makeDiary({ template, logoSvg, name = "", first, weeks, checks = {} }) {
  const days = diaryDays(parseDay(first), weeks);
  const biz = String(name ?? "").replace(/\s+/g, " ").trim();
  if (biz.length > NAME_MAX) throw new Error(`the business name is longer than ${NAME_MAX} characters`);
  const own = { opening: (checks.opening ?? []).map((c) => String(c ?? "").replace(/\s+/g, " ").trim()), closing: (checks.closing ?? []).map((c) => String(c ?? "").replace(/\s+/g, " ").trim()) };
  for (const k of ["opening", "closing"]) {
    if (own[k].length > 2) throw new Error(`at most two own ${k} checks`);
    if (own[k].some((c) => c.length > CHECK_MAX)) throw new Error(`an own check is longer than ${CHECK_MAX} characters`);
  }
  const bizText = printable(biz, "The business name");
  const ownText = { opening: own.opening.map((c) => printable(c, "A check")), closing: own.closing.map((c) => printable(c, "A check")) };
  const logo = parseLogo(logoSvg);

  const doc = await PDFDocument.load(template, { updateMetadata: false });
  const ctx = doc.context;
  const tpl = doc.getPages();
  const count = (p) => annotRefs(p.node).filter((r) => isWidget(ctx, r)).length;
  if (tpl.length !== 3 || count(tpl[0]) !== TEMPLATE.checks || count(tpl[1]) !== TEMPLATE.week || count(tpl[2]) !== TEMPLATE.review) throw new Error("diary-pages.pdf isn't the expected template");
  const tplNames = new Set(tpl.flatMap((p) => annotRefs(p.node).filter((r) => isWidget(ctx, r)).map((r) => nameOf(ctx.lookup(r)))));
  for (const n of [...CHECKS_FIELDS.opening, ...CHECKS_FIELDS.closing, WEEK_DATE]) if (!tplNames.has(n)) throw new Error(`diary-pages.pdf has no field ${n}`);

  // The pages, in order, each a copy of a template page with its own fields.
  const fields = [];
  const checksPage = doc.addPage(copyPage(doc, tpl[0], "", fields));
  const targets = { weeks: [], reviews: [] };
  for (let w = 1; w <= weeks; w++) {
    targets.weeks.push(doc.addPage(copyPage(doc, tpl[1], `w${String(w).padStart(2, "0")}`, fields)).ref);
    if (w % 4 === 0) targets.reviews.push(doc.addPage(copyPage(doc, tpl[2], `r${w / 4}`, fields)).ref);
  }
  // The template's own three pages go, with their annotations: nothing in the file points to them any more.
  for (let i = 0; i < 3; i++) doc.removePage(0);
  for (const p of tpl) { for (const r of annotRefs(p.node)) ctx.delete(r); const a = p.node.get(N("Annots")); if (a instanceof PDFRef) ctx.delete(a); ctx.delete(p.ref); }
  doc.catalog.lookup(N("AcroForm"), PDFDict).set(N("Fields"), ctx.obj(fields));

  // Fill in the dates and the owner's checks: nothing else.
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const measured = asDrawn(font);
  const byName = new Map(form.getFields().map((f) => [f.getName(), f]));
  const put = (fieldName, value) => {
    const f = byName.get(fieldName);
    if (!f) throw new Error(`no field ${fieldName}`);
    const fitted = fitText(f, measured, value);
    if (fitted.cut) { const e = new Error(`"${value}" doesn't fit its box`); e.code = "too-long"; throw e; }
    const hadFlags = f.acroField.dict.has(N("Ff"));
    f.setFontSize(fitted.size);
    f.setText(fitted.text);
    // pdf-lib's setText writes "no rich text" as /Ff 0; the FSA's box has no /Ff, which means the same.
    if (!hadFlags && f.acroField.getFlags() === 0) f.acroField.dict.delete(N("Ff"));
    f.updateAppearances(font, fsaBox(fitted.size));
  };
  days.mondays.forEach((t, i) => put(`w${String(i + 1).padStart(2, "0")} ${WEEK_DATE}`, longDate(t)));
  for (const k of ["opening", "closing"]) ownText[k].forEach((c, i) => { if (c) put(CHECKS_FIELDS[k][i], c); });

  const cover = doc.insertPage(0, [A4W, A4H]);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  await drawCover(doc, cover, { name: bizText, days, weeks, logo, helv: font, bold, targets });
  bookmarks(doc, [
    ["Cover", cover.ref],
    ["Opening and closing checks", checksPage.ref],
    ...days.mondays.flatMap((t, i) => [[`Week commencing ${longDate(t)}`, targets.weeks[i]], ...((i + 1) % 4 === 0 ? [[`Review ${(i + 1) / 4}`, targets.reviews[(i + 1) / 4 - 1]]] : [])]),
  ]);

  const file = fileName(biz, days.first, days.last);
  const title = file.replace(/\.pdf$/, "");
  doc.setTitle(title, { showInWindowTitleBar: true });
  doc.setLanguage("en-GB");
  dropUnused(doc);
  const bytes = await doc.save({ updateFieldAppearances: false });
  return { bytes, pages: doc.getPageCount(), fileName: file, title, range: rangeText(days.first, days.last), next: days.next, lastMonday: days.lastMonday };
}
