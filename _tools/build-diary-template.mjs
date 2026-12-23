// The FSA's diary pages for the free SFBB diary maker (Phase 4, December 2026).
//
// Takes the FSA's full "Safer food, better business for caterers" pack, the same file the paid pack fills
// (pinned below by its address and SHA-256, as in Rellony-rescue's rescue-sfbb-fieldmap.json → pack), keeps
// three of its 100 pages with their form fields, and writes them to
// safer-food-better-business/sfbb-diary/diary-pages.pdf, which the diary maker (/diary-pdf.mjs) copies week by week:
//
//   pack page 82    opening and closing checks (the owner's own checks go in 07 MA Opening checks 3 and 4,
//                   07 MA CLosing checks 4 and 5)
//   pack page 95    one week ("Week commencing:" is Text Field 4)
//   pack page 100   the 4-weekly review
//
//   node _tools/build-diary-template.mjs <pack.pdf>           write the file
//   node _tools/build-diary-template.mjs <pack.pdf> --check   write nothing; exit 1 if the file differs
//
// Download the pack from GOV.UK into a temporary folder, never into this repo: the full pack contains
// third-party photographs. The script stops if the file's SHA-256 isn't the pinned one, if the pack doesn't
// have 100 pages and 1,500 form fields, or if any of the three pages holds an image (the FSA's logo or a
// photograph would be one).
//
// What it keeps exactly as the FSA published it: each page's content stream (byte for byte), resources, page
// boxes, its footer link to food.gov.uk/sfbb, and every form field with its appearance.
// What it leaves out: each page's thumbnail (/Thumb), InDesign's private data (/PieceInfo, /LastModified),
// the page's place in the pack's structure tree (/StructParents, /StructParent; the tree isn't copied), and the
// form's other fonts: the pack's form lists 1.2 MB of fonts (Gabriola, Minion and others) that none of these
// fields use. They use Helvetica (/Helv) and ZapfDingbats (/ZaDb), which stay. Each field's /P points to its
// page here instead of the pack's.
// The file gets a title and a language, and no author, producer or dates, so it builds byte for byte the same.
//
// Node 18+, no dependencies beyond the site's vendored pdf-lib. This folder starts with an underscore, so
// GitHub Pages does not publish it; the repo itself is public.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const tools = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(tools, "..");
const {
  PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFObjectCopier, decodePDFRawStream,
} = await import(pathToFileURL(path.join(root, "rescue/vendor/pdf-lib.esm.min.js")).href);

export const PACK = {
  url: "https://assets.publishing.service.gov.uk/media/69c5247ecdfd19de13d0f6ca/sfbb-caterers-pack-fixed_0_3.pdf",
  sha256: "35b2eea9a33741cca907e0902847ca003fabc792bb4149216987102441952838",
  pages: 100,
  fields: 1500,
};
export const PAGES = [82, 95, 100];
export const OUT = "safer-food-better-business/sfbb-diary/diary-pages.pdf";
const TITLE = "Safer food, better business for caterers: diary pages";
const LANG = "en-GB";
const KEEP_FONTS = ["Helv", "ZaDb"];
const DROP_PAGE_KEYS = ["Thumb", "PieceInfo", "LastModified", "StructParents"];

const N = (s) => PDFName.of(s);
const stop = (msg) => { console.error(`build-diary-template: ${msg}`); process.exit(1); };

/** Every image in a page: its resources (and those of its forms), its annotations' appearances, inline images. */
export function imagesOn(page) {
  const ctx = page.doc.context;
  const found = [];
  const seen = new Set();
  const walkRes = (res, where) => {
    res = res instanceof PDFRef ? ctx.lookup(res) : res;
    if (!(res instanceof PDFDict)) return;
    const xo = res.lookup(N("XObject"));
    if (!(xo instanceof PDFDict)) return;
    for (const [k, ref] of xo.entries()) {
      const key = String(ref);
      if (seen.has(key)) continue;
      seen.add(key);
      const st = ctx.lookup(ref);
      const sub = st.dict.get(N("Subtype"));
      if (sub === N("Image")) found.push(`${where}: image ${k}`);
      else walkRes(st.dict.get(N("Resources")), `${where} form ${k}`);
    }
  };
  walkRes(page.node.Resources(), "page");
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => ctx.lookup(r)) : [contents];
  for (const s of streams) {
    const text = Buffer.from(s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getContents()).toString("latin1");
    if (/(^|\s)BI\s[\s\S]*?\sID\s/.test(text)) found.push("page: inline image");
  }
  const annots = page.node.Annots();
  for (const r of annots ? annots.asArray() : []) {
    const ap = ctx.lookup(r).lookup(N("AP"));
    if (!(ap instanceof PDFDict)) continue;
    for (const [, v] of ap.entries()) {
      const o = ctx.lookup(v);
      const states = o instanceof PDFDict ? o.entries().map(([, s]) => ctx.lookup(s)) : [o];
      for (const s of states) if (s?.dict) walkRes(s.dict.get(N("Resources")), "field appearance");
    }
  }
  return found;
}

const widgetsOf = (page) => {
  const annots = page.node.Annots();
  return (annots ? annots.asArray() : []).map((r) => [r, page.doc.context.lookup(r)]).filter(([, a]) => a.get(N("Subtype")) === N("Widget"));
};
const nameOf = (dict) => dict.lookup(N("T")).decodeText();
const rawContents = (page) => {
  const c = page.node.Contents();
  const list = c instanceof PDFArray ? c.asArray().map((r) => page.doc.context.lookup(r)) : [c];
  return Buffer.concat(list.map((s) => Buffer.from(s.getContents())));
};

export async function buildTemplate(packBytes) {
  const sha = crypto.createHash("sha256").update(packBytes).digest("hex");
  if (sha !== PACK.sha256) throw new Error(`the PDF isn't the pinned FSA pack (SHA-256 ${sha.slice(0, 12)}…, expected ${PACK.sha256.slice(0, 12)}…)`);
  const src = await PDFDocument.load(packBytes, { updateMetadata: false });
  const srcFields = src.getForm().getFields().length;
  if (src.getPageCount() !== PACK.pages || srcFields !== PACK.fields) throw new Error(`the pack has ${src.getPageCount()} pages and ${srcFields} fields, expected ${PACK.pages} and ${PACK.fields}`);

  const srcPages = PAGES.map((n) => src.getPage(n - 1));
  for (const [i, p] of srcPages.entries()) {
    const imgs = imagesOn(p);
    if (imgs.length) throw new Error(`pack page ${PAGES[i]} holds an image (${imgs.join(", ")}): stop and look at it`);
  }
  // What the template must keep, read before anything is touched.
  const expect = srcPages.map((p) => ({ contents: rawContents(p), fields: widgetsOf(p).map(([, w]) => nameOf(w)) }));

  // Tidy the three pages in the loaded copy (memory only), so that copying them takes nothing else along.
  for (const p of srcPages) {
    for (const k of DROP_PAGE_KEYS) p.node.delete(N(k));
    const annots = p.node.Annots();
    for (const r of annots ? annots.asArray() : []) {
      const a = src.context.lookup(r);
      a.delete(N("P"));
      a.delete(N("StructParent"));
    }
  }

  const out = await PDFDocument.create({ updateMetadata: false });
  const copied = await out.copyPages(src, PAGES.map((n) => n - 1));
  const fields = [];
  for (const page of copied) {
    out.addPage(page);
    for (const [ref, w] of widgetsOf(page)) {
      w.set(N("P"), page.ref);
      fields.push(ref);
    }
  }
  const srcForm = src.catalog.lookup(N("AcroForm"), PDFDict);
  const srcFonts = srcForm.lookup(N("DR"), PDFDict).lookup(N("Font"), PDFDict);
  const copier = PDFObjectCopier.for(src.context, out.context);
  const fonts = out.context.obj({});
  for (const k of KEEP_FONTS) fonts.set(N(k), copier.copy(srcFonts.get(N(k))));
  const form = out.context.obj({ Fields: fields, DA: srcForm.get(N("DA")), DR: { Font: fonts } });
  out.catalog.set(N("AcroForm"), out.context.register(form));
  out.setTitle(TITLE);
  out.setLanguage(LANG);
  const bytes = await out.save({ updateFieldAppearances: false });

  // Check what was written, fail closed.
  const back = await PDFDocument.load(bytes, { updateMetadata: false });
  if (back.getPageCount() !== PAGES.length) throw new Error("wrong page count in the template");
  for (const [i, p] of back.getPages().entries()) {
    if (!rawContents(p).equals(expect[i].contents)) throw new Error(`pack page ${PAGES[i]}: content stream differs from the pack`);
    const names = widgetsOf(p).map(([, w]) => nameOf(w));
    if (names.join("\n") !== expect[i].fields.join("\n")) throw new Error(`pack page ${PAGES[i]}: form fields differ from the pack`);
    if (imagesOn(p).length) throw new Error(`pack page ${PAGES[i]}: an image in the template`);
  }
  const all = back.getForm().getFields().map((f) => f.getName());
  if (all.length !== expect.flatMap((e) => e.fields).length || new Set(all).size !== all.length) throw new Error("the template's form doesn't list each field once");
  return bytes;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const files = args.filter((a) => a !== "--check");
  if (files.length !== 1) stop(`give the path of the FSA's pack, downloaded from ${PACK.url}`);
  let bytes;
  try { bytes = await buildTemplate(fs.readFileSync(files[0])); } catch (e) { stop(e.message); }
  const target = path.join(root, OUT);
  const now = fs.existsSync(target) ? fs.readFileSync(target) : null;
  const same = now !== null && Buffer.from(bytes).equals(now);
  if (check) {
    if (!same) stop(`${OUT} isn't what the pack gives: run this without --check`);
    console.log(`ok     ${OUT}  (${bytes.length} bytes)`);
  } else {
    if (!same) fs.writeFileSync(target, bytes);
    console.log(`${same ? "unchanged" : "wrote"}  ${OUT}  (${bytes.length} bytes)`);
  }
}
