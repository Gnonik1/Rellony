// /rescue/start/ — the free questions: F1 in three short steps, then F2.
//   /rescue/start/?c=CODE#n   step n (1–4) for that letter's session; no code: a website visitor
// Each step saves on Continue. The owner moves on at once; a save that fails is retried in the
// background, with a quiet "Not saved yet" until it goes through. Nothing is pre-selected: a tile is
// chosen only from an answer the owner saved before.
//
// A website visitor first tells us about the business (SFBB Phase 1a, decided by Giorgi on 10 Dec 2026),
// on three screens of step 1 that wait for the server, because what comes next depends on its answer:
//   #where   where the business is (Scotland and Northern Ireland stop at once) and whether it has been inspected
//   #find    its listing on the FSA's food hygiene ratings, by name and postcode — looked up by our function
//            `business`, never from this page; optional after "Not yet"
//   #rating  the rating the owner tells us, when it isn't listed, the listing shows none, or the lookup fails
// A rating of 0, from either, stops at once. A letter's business is the letter's: these screens never show.
// Coming back opens the first of these still to answer — a stop counts: #where, with its country chosen — and no step
// opens before them; step 1's Back always leads to #where.
import { call, campaignTags, normaliseCode, rawCode, session, sleep, startSession } from "./api.js";
import { arrivedFromOutside, busy, problem, show, welcomeBack } from "./cards.js";
import { h, newTab, skeleton, toast } from "./dom.js";
import { applyVisibility, firstField, readAnswer, renderQuestion, showError } from "./questions.js";
import { fmt, longDate, phrases, say } from "./text.js";

const PROGRESS = ["Your business", "What you cook", "Team and records", "Hygiene", "Free check"];
const STEPS = [
  { screen: "F1.1", title: "Your business", sub: "Three quick checks", lead: "Free · about 3 minutes · no account", ids: ["p.type", "p.formal", "p.harm"] },
  { screen: "F1.2", title: "What you cook and serve", sub: "So we only ask what applies to you", ids: ["p.food", "p.proc", "p.svc"] },
  { screen: "F1.3", title: "Your team, equipment and records", sub: "A few counts, and what you keep today", ids: ["p.staff", "p.equip", "p.fridges", "p.freezers", "p.system", "p.records"] },
  { screen: "F2", title: "Personal hygiene and handwashing", sub: "The basics officers check first" },
];
// The website visitor's business screens (drafts, for Giorgi's approval — SFBB Phase 1a)
const SCREENS = {
  where: { title: "Your business", sub: "Where it is, and whether it has been inspected", lead: "Free · about 4 minutes · no account" },
  find: { title: "Find your business", sub: { yes: "We'll use the rating the FSA publishes for it", not_yet: "If the council has listed it already, we'll use the FSA's record — or skip this" } },
  rating: { title: "Your food hygiene rating", sub: "As the officer gave it" },
};
const WEBSITE_ORDER = ["where", "find", "rating", 1, 2, 3, 4];
const NOT_SAVED = "Not saved yet — check your connection, we'll keep trying";
const OGL = "Ratings from the Food Standards Agency's public data, used under the Open Government Licence v3.0.";
const STATUS_TEXT = { awaiting_inspection: "Awaiting inspection", awaiting_publication: "Rating to be published", exempt: "Exempt from the scheme", other: "No rating shown" };

let code = null;          // the letter's code, or null for a website visitor
let bank = null;          // bank-client.json
let state = null;         // { profile, answers, business } as saved (kept up to date as the owner goes)
let evalCond = null;      // the generator's, loaded only for a screen that has conditions
let note = null;          // a line for the next screen ("we couldn't reach the FSA's ratings just now")

const previewUrl = () => (code ? `/rescue/preview/?c=${code}` : "/rescue/preview/");

// ---------------------------------------------------------------- the bank's questions for a step
function questionsOf(step) {
  const s = STEPS[step - 1];
  if (s.ids) return [{ title: null, questions: s.ids.map((id) => bank.profile.find((q) => q.id === id)) }];
  const methods = bank.screens.find((x) => x.id === "F2").methods;
  return bank.methods.filter((m) => methods.includes(m.id)).map((m) => ({ title: m.title, applies: m.applies, questions: m.questions }));
}
const into = (step) => (STEPS[step - 1].ids ? "profile" : "answers");
const businessQ = (id) => bank.business.find((q) => q.id === id);

// The business questions' answers as the bank's values (b.country, b.inspected), from what the session holds
const businessAnswers = () => {
  const b = state.business || {};
  return { "b.country": b.country ?? undefined, "b.inspected": b.inspected === true ? "yes" : b.inspected === false ? "not_yet" : undefined };
};
const ctx = (extra = {}) => ({ profile: { ...state.profile, ...(extra.profile || {}) }, answers: { ...state.answers, ...(extra.answers || {}) },
  business: { ...businessAnswers(), ...(extra.business || {}) } });
const holds = (cond, c) => !cond || cond === "always" || (evalCond ? evalCond(cond, c) : true);

// A step is complete when every question on it that can be seen has a saved answer.
function complete(step) {
  const held = state[into(step)];
  const c = ctx();
  return questionsOf(step).every((g) => !holds(g.applies, c) ||
    g.questions.every((q) => !holds(q.show_if, c) || q.optional || held[q.id] !== undefined));
}
const firstIncomplete = () => [1, 2, 3, 4].find((n) => !complete(n)) ?? null;
const hasConditions = () => !code || [1, 2, 3, 4].some((n) => questionsOf(n).some((g) => (g.applies && g.applies !== "always") ||
  g.questions.some((q) => q.show_if || (q.items || q.options || []).some((x) => x.show_if))));

// ---------------------------------------------------------------- the website visitor's business
const here = () => ["england", "wales"].includes(state.business?.country);
// The business screen to answer first, or null when the business is settled: #where while there is no country, the
// country is Scotland or Northern Ireland (a stop: Continue there shows it again) or the inspected answer is missing;
// then #find, or #rating for a listing without a rating. The server reads the business the same way (businessNeeds).
// Bug found by Giorgi on the live site (11 Dec 2026): a saved stop counted as settled, so coming back opened step 1.
function businessOpen() {
  if (code) return null;
  const b = state.business || {};
  if (!here() || b.inspected === null || b.inspected === undefined) return "where";
  if (b.inspected && !b.ratingSource) return b.listed ? "rating" : "find";
  return null;
}
// whether a business screen may be shown now (the owner can go back to one they've passed)
function allowed(screen) {
  if (screen === "where") return !code;
  if (screen === "find") return !code && here() && state.business?.inspected !== null && state.business?.inspected !== undefined;
  if (screen === "rating") return !code && here() && state.business?.inspected === true;
  return true;
}
// what the business now says: a stop goes to the free check at once; otherwise the next screen
function after(business) {
  state.business = business;
  const b = business || {};
  if (!here() || b.rating === 0) { location.assign(previewUrl()); return; }
  location.hash = b.inspected && !b.ratingSource ? (b.listed ? "#rating" : "#find") : "#1";
}

// One call to the function `business`, with the page's answer to what can go wrong. Returns the reply,
// or null when the page has already moved on (an old session, a business that has bought).
async function business(body) {
  const r = await call("business", { token: session.get()?.token, ...body }, 20000);
  if (r.status === 401) { expired(); return null; }
  if (r.status === 409 && r.data?.error === "bought") { location.replace(previewUrl()); return null; }
  if (r.status === 409 && r.data?.error === "where") { location.hash = "#where"; return null; }
  return r;
}

function frame(title, sub, lead, body, { focus = true } = {}) {
  const h1 = h("h1", { class: "rx-h1", tabindex: "-1" }, h("span", { class: "vh" }, "Step 1 of 5: "), fmt(title));
  document.title = fmt(`${title} · Rellony`);
  show(h("div", { class: "rx-flow rx-screen" },
    h("ol", { class: "rx-progress", "aria-label": "Your free check" },
      PROGRESS.map((p, i) => h("li", { "aria-current": i === 0 ? "step" : null }, h("span", {}, fmt(p))))),
    h("header", { class: "rx-screen-head" },
      h("p", { class: "rx-stepcount", "aria-hidden": "true" }, "Step 1 of 5"),
      h1,
      sub ? h("p", { class: "rx-lede" }, fmt(sub)) : null,
      lead ? h("p", { class: "rx-start-note" }, phrases(lead)) : null),
    note ? h("p", { class: "rx-well rx-note", role: "status" }, fmt(note)) : null,
    body));
  note = null;
  if (focus) { scrollTo(0, 0); h1.focus({ preventScroll: true }); }
}

// #where — where the business is, and whether it has been inspected
function renderWhere({ focus = true } = {}) {
  const s = SCREENS.where;
  const held = businessAnswers();
  const submit = h("button", { type: "submit", class: "btn" }, "Continue");
  const form = h("form", { class: "panel rx-form", novalidate: true },
    ["b.country", "b.inspected"].map((id) => renderQuestion(businessQ(id), held[id])),
    h("div", { class: "rx-form__foot" }, submit));
  frame(s.title, s.sub, s.lead, form, { focus });
  const refresh = () => evalCond && applyVisibility(form, ctx({ business: collect(form).answers }), evalCond);
  refresh();
  form.addEventListener("change", refresh);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submit.getAttribute("aria-busy") === "true") return;
    const { answers, missing } = collect(form);
    if (stopAt(form, missing)) return;
    submit.setAttribute("aria-busy", "true");
    const r = await business({ action: "where", country: answers["b.country"], inspected: answers["b.inspected"] });
    submit.removeAttribute("aria-busy");
    if (!r) return;
    if (r.status !== 200) { problem(() => route()); return; }
    const b = state.business = r.data.business;
    if (!here()) { location.assign(previewUrl()); return; }
    // the same answers as before keep what was found or told: on to step 1; otherwise "Find your business"
    location.hash = (b.inspected && b.ratingSource) || (b.inspected === false && b.listed) ? "#1" : "#find";
  });
}

// #find — the business's listing on the FSA's food hygiene ratings
function renderFind({ focus = true } = {}) {
  const s = SCREENS.find;
  const notYet = state.business?.inspected === false;
  const name = h("input", { type: "text", id: "find-name", name: "organization", autocomplete: "organization", maxlength: "100", "aria-describedby": "find-name-hint" });
  const postcode = h("input", { type: "text", id: "find-postcode", name: "postcode", autocomplete: "postal-code", maxlength: "10",
    autocapitalize: "characters", spellcheck: "false", class: "rx-postcode" });
  const go = h("button", { type: "submit", class: "btn" }, "Find my business");
  const results = h("div", { class: "rx-found", "aria-live": "polite" });
  const notListed = h("a", { class: "rx-quiet", href: notYet ? "#1" : "#rating" }, fmt(notYet ? "Skip — it isn't listed yet" : "It's not listed"));
  const form = h("form", { class: "panel rx-form rx-find", novalidate: true },
    h("div", { class: "field" }, h("label", { for: "find-name" }, "Business name"),
      h("p", { class: "hint", id: "find-name-hint" }, fmt("As it's registered with your council")), name),
    h("div", { class: "field" }, h("label", { for: "find-postcode" }, "Postcode"), postcode),
    h("div", { class: "rx-form__foot" }, go, h("a", { class: "backlink", href: "#where" }, "Back")),
    results,
    h("p", { class: "rx-find__out" }, notListed),
    h("p", { class: "rx-fine rx-find__source" }, fmt(OGL), " ",
      h("a", { href: "https://ratings.food.gov.uk/", target: "_blank", rel: "noopener noreferrer" }, "ratings.food.gov.uk", newTab())));
  frame(s.title, notYet ? s.sub.not_yet : s.sub.yes, null, form, { focus });
  name.addEventListener("input", () => clearFieldError(name));
  postcode.addEventListener("input", () => clearFieldError(postcode));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (go.getAttribute("aria-busy") === "true") return;
    const n = name.value.replace(/\s+/g, " ").trim(), pc = postcode.value.toUpperCase().replace(/\s+/g, "");
    let first = null;
    if (n.length < 2) { fieldError(name, "Enter the business name"); first ??= name; }
    if (!/^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$/.test(pc)) { fieldError(postcode, "Enter a full postcode, like SW1A 1AA"); first ??= postcode; }
    if (first) { first.focus(); return; }
    go.setAttribute("aria-busy", "true");
    const r = await business({ action: "search", name: n, postcode: pc });
    go.removeAttribute("aria-busy");
    if (!r) return;
    if (r.status === 502 || r.status === 429 || r.status === 0) { unreachable(notYet, results); return; }
    if (r.status !== 200) { problem(() => route()); return; }
    showListings(r.data.listings, results, notYet);
  });
}

// The FSA's ratings didn't answer (or this session has looked up enough): after "Yes" the owner tells us
// the rating; after "Not yet" they can go on without it.
function unreachable(notYet, results) {
  if (!notYet) { note = "We couldn't reach the FSA's ratings just now — tell us your rating instead."; location.hash = "#rating"; return; }
  results.replaceChildren(h("p", { class: "rx-well" }, fmt("We couldn't reach the FSA's ratings just now. You can go on without it.")),
    h("a", { class: "btn btn--secondary", href: "#1" }, "Continue"));
}

const ratingLine = (l) => (l.rating !== null ? `Food hygiene rating ${l.rating}${l.ratingDate ? ` · ${longDate(l.ratingDate)}` : ""}` : STATUS_TEXT[l.status] ?? STATUS_TEXT.other);

// Up to five matches: the owner picks theirs (text only — never the FSA's rating images or logo)
function showListings(listings, results, notYet) {
  if (!listings.length) {
    const none = h("p", { class: "rx-well", tabindex: "-1" }, fmt(notYet
      ? "We couldn't find a business with that name and postcode. Check the spelling or try a shorter name — or skip this below."
      : "We couldn't find a business with that name and postcode. Check the spelling, try a shorter name, or choose “It's not listed” below."));
    results.replaceChildren(none);
    none.focus();
    return;
  }
  const id = "found";
  const tiles = listings.map((l) => h("label", { class: "rx-option rx-listing" },
    h("input", { type: "radio", name: id, value: String(l.fhrsid) }),
    h("span", { class: "rx-tile__text" },
      h("strong", {}, l.name),
      h("span", { class: "rx-tile__hint" }, [l.address, l.postcode].filter(Boolean).join(", ")),
      h("span", { class: "rx-tile__hint rx-listing__rating" }, phrases([ratingLine(l), l.localAuthority].filter(Boolean).join(" · "))))));
  const pick = h("button", { type: "button", class: "btn" }, "This is my business");
  const group = h("fieldset", { class: "rx-q rx-found__list", id: "found-list", "data-type": "choice" },
    h("legend", {}, h("span", { class: "rx-ask" }, listings.length === 1 ? "Is this your business?" : "Which is your business?")),
    h("div", { class: "rx-q__body" }, h("div", { class: "rx-options" }, tiles)));
  results.replaceChildren(group, h("div", { class: "rx-form__foot" }, pick));
  group.querySelector("input").focus();
  pick.addEventListener("click", async () => {
    if (pick.getAttribute("aria-busy") === "true") return;
    const chosen = group.querySelector("input:checked");
    if (!chosen) { showError(group, "Choose your business, or “It's not listed”"); group.querySelector("input").focus(); return; }
    showError(group, false);
    pick.setAttribute("aria-busy", "true");
    const r = await business({ action: "pick", fhrsid: Number(chosen.value) });
    pick.removeAttribute("aria-busy");
    if (!r) return;
    if (r.status === 502 || r.status === 429 || r.status === 0 || r.status === 404) { unreachable(notYet, results); return; }
    if (r.status !== 200) { problem(() => route()); return; }
    if (r.data.needsRating) note = "The FSA's listing shows no rating for it yet — tell us the rating the officer gave you.";
    after(r.data.business);
  });
}

// #rating — the rating the owner tells us
function renderRating({ focus = true } = {}) {
  const s = SCREENS.rating;
  const b = state.business || {};
  const held = b.ratingSource === "self" ? (b.rating === null ? "not_sure" : String(b.rating)) : undefined;
  const submit = h("button", { type: "submit", class: "btn" }, "Continue");
  const form = h("form", { class: "panel rx-form", novalidate: true },
    renderQuestion(businessQ("b.rating"), held),
    h("p", { class: "rx-fine" }, fmt("Not sure? It's on the FSA's ratings website: "),
      h("a", { href: "https://ratings.food.gov.uk/", target: "_blank", rel: "noopener noreferrer" }, "ratings.food.gov.uk", newTab())),
    h("div", { class: "rx-form__foot" }, submit, h("a", { class: "backlink", href: "#find" }, "Back")));
  frame(s.title, s.sub, null, form, { focus });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submit.getAttribute("aria-busy") === "true") return;
    const { answers, missing } = collect(form);
    if (stopAt(form, missing)) return;
    submit.setAttribute("aria-busy", "true");
    const r = await business({ action: "self", rating: answers["b.rating"] });
    submit.removeAttribute("aria-busy");
    if (!r) return;
    if (r.status !== 200) { problem(() => route()); return; }
    after(r.data.business);
  });
}

function fieldError(input, text) {
  clearFieldError(input);
  input.before(h("p", { class: "form-error", id: `${input.id}-error` }, fmt(text)));
  input.setAttribute("aria-invalid", "true");
  input.setAttribute("aria-describedby", `${input.getAttribute("aria-describedby") || ""} ${input.id}-error`.trim());
}
function clearFieldError(input) {
  document.getElementById(`${input.id}-error`)?.remove();
  input.removeAttribute("aria-invalid");
  const rest = (input.getAttribute("aria-describedby") || "").split(" ").filter((x) => x && x !== `${input.id}-error`);
  if (rest.length) input.setAttribute("aria-describedby", rest.join(" ")); else input.removeAttribute("aria-describedby");
}

// ---------------------------------------------------------------- saving
// Latest answers per screen, waiting to be saved; one save at a time, in order.
const queue = new Map();
let flushing = null;

function save(screen, answers) {
  queue.set(screen, answers);
  return flush();
}

function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    let wait = 1000;
    let retaken = 0;
    while (queue.size) {
      const [screen, answers] = queue.entries().next().value;
      const r = await call("save-answers", { token: session.get()?.token, screen, bankVersion: bank.version, answers });
      if (r.status === 200) {
        if (queue.get(screen) === answers) queue.delete(screen);
        try { sessionStorage.removeItem("rx.reloaded"); } catch { /* no storage */ }
        toast(null);
        wait = 1000;
        continue;
      }
      if (r.status === 401 && code && retaken < 2) {
        // another device took over this letter's session: take it back, then save again
        retaken++;
        const again = await startSession(code);
        if (again.status === 200 || again.status === 201) continue;
      } else if (r.status === 401 && code) {
        queue.clear();
        toast(null);
        problem(() => location.reload());
        return false;
      } else if (r.status === 401) {
        queue.clear();
        toast(null);
        expired();
        return false;
      } else if (r.status === 409 && r.data?.error === "bought") {
        // the business has bought since this page loaded: the free check says so
        queue.clear();
        toast(null);
        location.replace(previewUrl());
        return false;
      } else if (r.status === 409) {
        // the questions changed since this page loaded: load them again (once)
        queue.clear();
        toast(null);
        reloadOnce();
        return false;
      } else if (r.status === 400) {
        queue.clear();
        toast(null);
        problem(() => location.reload());
        return false;
      }
      toast(fmt(NOT_SAVED));
      await sleep(wait);
      wait = Math.min(wait * 2, 15000);
    }
    return true;
  })().finally(() => { flushing = null; });
  return flushing;
}

function reloadOnce() {
  let tried = false;
  try { tried = sessionStorage.getItem("rx.reloaded") === "1"; sessionStorage.setItem("rx.reloaded", "1"); } catch { /* no storage */ }
  if (tried) problem(() => location.reload());
  else location.reload();
}

addEventListener("beforeunload", (e) => {
  if (queue.size) { e.preventDefault(); e.returnValue = ""; }
});

// A required question left unanswered stops the screen here: focus on the first, nothing saved.
function stopAt(form, missing) {
  form.querySelectorAll("fieldset.rx-q").forEach((fs) => showError(fs, missing.includes(fs)));
  if (!missing.length) return false;
  const fs = missing[0];
  firstField(fs).focus({ preventScroll: true });
  fs.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return true;
}

// ---------------------------------------------------------------- one step
function renderStep(step, { focus = true } = {}) {
  const s = STEPS[step - 1];
  const groups = questionsOf(step);
  const held = state[into(step)];
  const c = ctx();
  const fields = [];
  for (const g of groups) {
    if (!holds(g.applies, c)) continue;
    if (g.title) fields.push(h("h2", { class: "rx-method" }, say(g.title)));
    for (const q of g.questions) fields.push(renderQuestion(q, held[q.id]));
  }

  const submit = h("button", { type: "submit", class: "btn" }, step === 4 ? "See your free check" : "Continue");
  // a website visitor's step 1 comes after the business screens: Back goes to them
  const back = step > 1 ? `#${step - 1}` : code ? null : "#where";
  const form = h("form", { class: "panel rx-form", novalidate: true },
    fields,
    h("div", { class: "rx-form__foot" }, submit, back ? h("a", { class: "backlink", href: back }, "Back") : null));

  const title = h("h1", { class: "rx-h1", tabindex: "-1" }, h("span", { class: "vh" }, `Step ${step} of 5: `), fmt(s.title));
  document.title = fmt(`${s.title} · Rellony`);
  // the note "Free · about 3 minutes" is the first screen's: a website visitor saw it on #where
  const lead = s.lead && (code || step > 1) ? s.lead : null;
  show(h("div", { class: "rx-flow rx-screen" },
    h("ol", { class: "rx-progress", "aria-label": "Your free check" },
      PROGRESS.map((p, i) => h("li", { class: i < step - 1 ? "is-done" : null, "aria-current": i === step - 1 ? "step" : null }, h("span", {}, fmt(p))))),
    h("header", { class: "rx-screen-head" },
      h("p", { class: "rx-stepcount", "aria-hidden": "true" }, `Step ${step} of 5`),
      title,
      h("p", { class: "rx-lede" }, fmt(s.sub)),
      lead ? h("p", { class: "rx-start-note" }, phrases(lead)) : null),
    form));

  const refresh = () => {
    if (evalCond) applyVisibility(form, ctx({ [into(step)]: collect(form).answers }), evalCond);
  };
  refresh();
  form.addEventListener("change", refresh);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submit.getAttribute("aria-busy") === "true") return;
    const { answers, missing } = collect(form);
    // a required question stops the step here: nothing is saved and the page doesn't move on
    if (stopAt(form, missing)) return;
    const changed = Object.keys(answers).some((id) => JSON.stringify(answers[id]) !== JSON.stringify(held[id])) ||
      Object.keys(held).some((id) => form.querySelector(`fieldset[data-id="${CSS.escape(id)}"]`) && answers[id] === undefined);
    // what the owner sees from now on is what they answered, saved or not yet
    const ids = new Set([...form.querySelectorAll("fieldset.rx-q")].map((fs) => fs.dataset.id));
    state[into(step)] = { ...Object.fromEntries(Object.entries(held).filter(([id]) => !ids.has(id))), ...answers };
    // unchanged answers aren't sent again (a save still waiting in the queue goes on trying)
    const saving = changed ? save(s.screen, answers) : Promise.resolve(true);

    // a business we can't help, a formal notice, illness or an allergic reaction: straight to the screen that says so
    const gate = step === 1 && STEPS[0].ids.some((id) => ["out", "refer"].includes(scopeOf(id, answers[id])));
    if (step === 4 || gate) {
      submit.setAttribute("aria-busy", "true");
      const ok = (await saving) && (await flush());
      submit.removeAttribute("aria-busy");
      if (ok) location.assign(previewUrl());
      return;
    }
    location.hash = `#${step + 1}`;
  });

  if (focus) {
    scrollTo(0, 0);
    title.focus({ preventScroll: true });
  }
}

const scopeOf = (id, v) => bank.profile.find((q) => q.id === id)?.options?.find((o) => o.v === v)?.scope;

// The answers on a step, and the questions that still need one.
function collect(form) {
  const answers = {};
  const missing = [];
  form.querySelectorAll("fieldset.rx-q[data-id]").forEach((fs) => {
    if (fs.hidden) return;
    const v = readAnswer(fs);
    if (v !== undefined) answers[fs.dataset.id] = v;
    else if (!fs.hasAttribute("data-optional")) missing.push(fs);
  });
  return { answers, missing };
}

// ---------------------------------------------------------------- which step to show
function screenFromHash() {
  const raw = location.hash.slice(1);
  if (Object.hasOwn(SCREENS, raw)) return raw;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 4 ? n : null;
}

// welcome: a website visitor back to saved answers (SFBB Phase 1c) — the line goes on the first screen shown, or with
// them to the free check when everything is answered
function route({ initial = false, welcome = false } = {}) {
  let asked = screenFromHash();
  if (code && typeof asked === "string") asked = null;
  const open = businessOpen() ?? firstIncomplete();
  if (initial && !asked && open === null) { location.replace(previewUrl() + (welcome ? "#welcome" : "")); return; }
  // never past the first screen that still needs answers (#find and #rating settle the same thing, the rating:
  // either may be shown while it is open)
  const order = code ? [1, 2, 3, 4] : WEBSITE_ORDER;
  const at = (x) => order.indexOf(x === "rating" ? "find" : x);
  let screen = asked !== null && allowed(asked) ? asked : open ?? 4;
  if (open !== null && at(screen) > at(open)) screen = open;
  if (screen !== asked) history.replaceState(null, "", `#${screen}`);
  const opts = { focus: !initial };
  if (screen === "where") renderWhere(opts);
  else if (screen === "find") renderFind(opts);
  else if (screen === "rating") renderRating(opts);
  else renderStep(screen, opts);
  if (welcome) document.querySelector(".rx-screen-head")?.after(welcomeBack());
}

// ---------------------------------------------------------------- an old website session
function expired() {
  problem(() => { session.clear(); history.replaceState(null, "", location.pathname + location.search); load(); },
    "These answers are no longer saved — unpaid answers are deleted after 30 days", "Start again");
}

// ---------------------------------------------------------------- load
async function loadBank() {
  try {
    const res = await fetch("/rescue/js/bank-client.json", { cache: "no-cache" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function load() {
  const typed = rawCode();
  code = typed ? normaliseCode(typed) : null;
  if (typed && !code) { location.replace(`/r/?c=${encodeURIComponent(typed)}`); return; }
  busy(skeleton());
  const [r, b] = await Promise.all([startSession(code, campaignTags()), bank ?? loadBank()]);
  if (r.status === 404) { location.replace(`/r/?c=${code}`); return; }
  if (r.status === 410) { expired(); return; }
  if (!(r.status === 200 || r.status === 201) || !b) { problem(load); return; }
  // bought: the free answers are locked (corrections are made in the paid area); the free check says so
  if (r.data.bought) { location.replace(previewUrl()); return; }
  bank = b;
  state = { profile: r.data.profile || {}, answers: r.data.answers || {}, business: r.data.business ?? null };
  // back to saved answers: a website session that already existed (200, not 201), holding something, reached from outside
  const saved = Object.keys(state.profile).length > 0 || Object.keys(state.answers).length > 0 || !!state.business?.country;
  const welcome = !code && r.status === 200 && saved && arrivedFromOutside();
  if (!evalCond && hasConditions()) {
    try { ({ evalCond } = await import("./rescue-generator.mjs")); } catch { problem(load); return; }
  }
  route({ initial: true, welcome });
}

addEventListener("hashchange", () => { if (state) route(); });
load();
