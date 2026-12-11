// /rescue/preview/ — the free check, or the screen that says we can't help.
//   /rescue/preview/?c=CODE   for that letter's session; no code: a website visitor's own session
// The price panel holds the checkout (checkout.js: email, order summary, S3, PayPal's buttons); after
// payment the page becomes "Payment received", with the way into the paid questions. A session whose
// business has bought shows that instead, with its private link (or a way to have it emailed again).
import { call, normaliseCode, orderLink, rawCode, session, sleep, startSession } from "./api.js";
import { arrivedFromOutside, busy, linkAgain, problem, scoreCard, show, welcomeBack } from "./cards.js";
import { checkout } from "./checkout.js";
import { GET, item, NOT } from "./scope.js";
import { h, hairline, newTab, skeleton, stickyBar } from "./dom.js";
import { fmt, money, phrases, say } from "./text.js";

// where the free check sends a visitor with something unanswered: F1's steps and F2 ("missing"), or a website
// visitor's business screen ("business": where, find or rating — the server reads the business first, 11 Dec 2026).
// B1 and B2 are the preview function's names before that fix, for the minutes between the site and the function.
const STEP_OF = { "F1.1": 1, "F1.2": 2, "F1.3": 3, F2: 4, B1: "where", B2: "find" };
const BUSINESS_SCREENS = new Set(["where", "find", "rating"]);
const PILL = { "Today": "today", "Do first": "first", "Important": "important", "Good practice": "good" };

let code = null;
const startUrl = (step) => `/rescue/start/${code ? `?c=${code}` : ""}${step ? `#${step}` : ""}`;
const selfUrl = () => `/rescue/preview/${code ? `?c=${code}` : ""}`;

// ---------------------------------------------------------------- the free check
const em = (text) => h("em", {}, text);

function gapItem(g) {
  const said = g.said ? `${g.said.kind === "chose" ? "You said" : "Not ticked"}: ${say(g.said.text)}` : null;
  return h("li", { class: "rx-gap" },
    h("span", { class: `rx-tag rx-tag--${PILL[g.pill] ?? "good"}` }, g.pill),
    h("strong", { class: "rx-gap__title" }, say(g.fix)),
    said ? h("p", { class: "rx-gap__said" }, said) : null);
}

function officerSection(gaps) {
  if (!gaps.length) return null;
  return h("section", { class: "rx-card", id: "gaps-officer", "aria-labelledby": "h-officer" },
    h("h2", { id: "h-officer" }, "What the officer looks for"),
    h("p", { class: "rx-card__sub" }, "Where you are, from your answers"),
    h("ul", { class: "rx-gaps" }, gaps.map((g) => h("li", { class: "rx-gap" },
      g.urgent ? h("span", { class: "rx-tag rx-tag--today" }, "Today") : null,
      h("strong", { class: "rx-gap__title" }, say(g.title)),
      g.detail ? h("p", {}, say(g.detail)) : null))));
}

// Scrolls at once, without the page's smooth scrolling (styles.css), in every browser.
function jumpBy(dy) {
  if (Math.abs(dy) < 1) return;
  const root = document.documentElement;
  const was = root.style.scrollBehavior;
  root.style.scrollBehavior = "auto";
  scrollBy(0, dy);
  root.style.scrollBehavior = was;
}

function answersSection(gaps) {
  if (!gaps.length) return null;
  const open = gaps.filter((g) => g.open);
  const more = gaps.filter((g) => !g.open);
  const section = h("section", { class: "rx-card", id: "gaps-answers", "aria-labelledby": "h-answers" },
    h("h2", { id: "h-answers" }, "Hygiene and handwashing"),
    h("p", { class: "rx-card__sub" }, "What to fix, most urgent first"));
  // Today and Do first are open; Important and Good practice fold (shown open when nothing else is)
  if (!open.length || !more.length) {
    section.append(h("ul", { class: "rx-gaps" }, gaps.map(gapItem)));
    return section;
  }
  const rest = h("ul", { class: "rx-gaps", id: "gaps-more", hidden: true }, more.map(gapItem));
  const toggle = h("button", { type: "button", "aria-expanded": "false", "aria-controls": "gaps-more" }, `Show ${more.length} more`);
  toggle.addEventListener("click", () => {
    const opening = rest.hidden;
    const before = toggle.getBoundingClientRect().top;
    rest.hidden = !opening;
    toggle.setAttribute("aria-expanded", String(opening));
    toggle.textContent = opening ? "Show fewer" : `Show ${more.length} more`;
    // Closing shortens the page above the button: scroll with it, so the button stays under the
    // finger and the next card follows (the page's own anchor; the browser's is off in rescue.css)
    if (!opening) jumpBy(toggle.getBoundingClientRect().top - before);
  });
  section.append(h("ul", { class: "rx-gaps" }, open.map(gapItem)), rest, h("p", { class: "rx-more" }, toggle));
  return section;
}

function scopeSection(counts) {
  const { applicableMethods: some, totalMethods: all } = counts;
  const count = some === all
    ? h("p", { class: "rx-scope__count" }, "All ", h("strong", {}, String(all)), fmt(" safe methods in the FSA's pack apply to your kitchen"))
    : h("p", { class: "rx-scope__count" }, "Of the ", h("strong", {}, String(all)), fmt(" safe methods in the FSA's pack, "), h("strong", {}, String(some)), " apply to your kitchen");
  return h("section", { class: "rx-card rx-scope", "aria-labelledby": "h-scope" },
    h("h2", { id: "h-scope" }, fmt("What Rellony does — and doesn't")),
    h("div", { class: "rx-scope__cols" },
      h("div", { class: "rx-scope__does" }, h("h3", {}, "What you get"), count, h("ul", {}, GET.map(item))),
      h("div", {}, h("h3", {}, "What Rellony does not do"), h("ul", {}, NOT.map(item)))),
    h("p", { class: "rx-sample" },
      h("a", { href: "/rescue/sample.pdf", target: "_blank", rel: "noopener" }, "See a sample plan (PDF)", newTab()),
      fmt(" — "), em("our plan for a fictional new business")));
}

// The price as the server gives it (settings.price_gbp): the one place the pages take it from (Phase 1b, C5)
const pounds = (price) => `£${money(price)}`;

function pricePanel(v) {
  const exit = h("div", { class: "rx-exit" });
  const ask = h("button", { type: "button", class: "linkish" }, "Not for you right now?");
  ask.addEventListener("click", () => exitQuestion(exit));
  exit.append(ask);
  return h("section", { class: "panel rx-price", id: "price", "aria-labelledby": "h-price" },
    h("div", { class: "rx-price__head rx-olive" },
      h("h2", { id: "h-price" }, h("span", {}, fmt("Build your full system —")), " ", h("span", { class: "price__figure" }, pounds(v.price))),
      h("ul", { class: "rx-price__points" },
        h("li", {}, fmt("About 12 more minutes of questions")),
        h("li", {}, fmt("Your pack as soon as you finish — our software checks it first")),
        h("li", {}, fmt(`${pounds(v.price)} in total — we don't add VAT or any other charge`)))),
    checkout({ code, businessName: v.businessName, price: v.price, onPaid: (paid) => paidScreen({ ...paid, price: v.price }) }),
    exit);
}

// Checkout closed while we move to the FSA's new pack (SFBB Phase 1c: the weekly check found the pinned pack changed):
// in place of the price panel, and no bar to it on a phone. Draft wording, for Giorgi's approval.
function closedPanel() {
  return h("section", { class: "panel rx-price rx-closed", id: "price", "aria-labelledby": "h-closed" },
    h("div", { class: "rx-price__head rx-olive" },
      h("h2", { id: "h-closed" }, fmt("Temporarily unavailable")),
      h("p", {}, fmt("Rellony is temporarily unavailable while we move to the FSA's new "), em("Safer food, better business"),
        fmt(" pack. You haven't been charged. Your free check stays here, and your answers are saved."))));
}

// ---------------------------------------------------------------- after payment (page copy §7)
function paidScreen({ ref, email, price }) {
  document.title = "Payment received · Rellony";
  document.querySelector(".rx-sticky")?.remove();
  const title = h("h1", { class: "rx-h1", tabindex: "-1" }, "Payment received");
  show(h("div", { class: "rx-done" },
    title,
    hairline(),
    h("section", { class: "panel rx-action rx-olive", "aria-label": "Finish your system" },
      h("p", { class: "rx-action__lead" }, fmt("Let's finish your system — about 12 minutes. Your answers save as you go.")),
      h("a", { class: "btn", href: "/rescue/q/", id: "main-action" }, "Finish your system"),
      h("p", { class: "btn-note" }, fmt(`We've emailed a private link to ${email} so you can carry on later on any device.`))),
    h("p", { class: "rx-done__ref rx-fine" }, phrases(`Order ${ref} · ${pounds(price)} · PayPal emails you its own receipt`))));
  scrollTo(0, 0);
  title.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- a business that has bought
function boughtScreen(v) {
  // this browser holds the order's private link: straight to the pack page (it opens the questions
  // while they're unfinished)
  if (orderLink.get()) { location.replace("/p/"); return; }
  document.title = "Already bought · Rellony";
  show(h("div", { class: "rx-done" },
    h("h1", { class: "rx-h1", tabindex: "-1" }, fmt("You've already bought your pack")),
    v.businessName ? h("p", { class: "rx-lede" }, fmt(`For ${v.businessName}`)) : null,
    hairline(),
    h("section", { class: "panel rx-action rx-olive", "aria-label": "Your private link" },
      h("p", { class: "rx-action__lead" }, fmt("Your questions and your pack page open from the private link we emailed to the address used to pay.")),
      linkAgain({ code, olive: true }))));
}

// "Not for you right now?": one question, one tap. Stored only as the funnel event
// exit_reason on the session; no email is sent because of it.
function exitQuestion(box) {
  const REASONS = [["price", "The price"], ["trust", "I'm not sure I can trust it"], ["no_need", "I don't need it"], ["other", "Something else"]];
  const options = REASONS.map(([reason, label]) => {
    const b = h("button", { type: "button", class: "rx-option rx-option--button", "data-reason": reason }, fmt(label));
    b.addEventListener("click", () => (reason === "other" ? addNote(b) : send(reason, null, b)));
    return b;
  });
  const group = h("div", { class: "rx-exit-q", role: "group", "aria-labelledby": "exit-ask" },
    h("p", { class: "rx-ask", id: "exit-ask" }, fmt("What's the main reason?")),
    h("div", { class: "rx-options" }, options));
  box.replaceChildren(group);
  options[0].focus();

  function addNote(button) {
    options.forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    if (group.querySelector(".rx-exit-note")) return;
    const note = h("textarea", { id: "exit-note", maxlength: "140", rows: "2" });
    const go = h("button", { type: "button", class: "btn" }, "Send");
    go.addEventListener("click", () => send("other", note.value.trim() || null, go));
    group.append(h("div", { class: "rx-exit-note" },
      h("div", { class: "field" }, h("label", { for: "exit-note" }, "Anything to add? (optional)"), note), go));
    note.focus();
  }

  async function send(reason, note, button) {
    if (button.getAttribute("aria-busy") === "true") return;
    button.setAttribute("aria-busy", "true");
    for (let i = 0; i < 3; i++) {
      const r = await call("preview", { token: session.get()?.token, exit: { reason, note } });
      if (r.status === 200 || (r.status >= 400 && r.status < 500)) break;      // a 4xx won't change on a retry
      await sleep(800 * (i + 1));
    }
    const link = h("a", { href: selfUrl() }, `${location.host}${selfUrl()}`);
    const thanks = h("p", { class: "rx-well", tabindex: "-1" }, fmt("Thanks — that helps us improve. Your free check stays here if you change your mind: "), link);
    box.replaceChildren(thanks);
    thanks.focus();
  }
}

function freeCheck(v) {
  document.title = "Your free check · Rellony";
  const officer = officerSection(v.profileGaps);
  const price = v.closed ? closedPanel() : pricePanel(v);
  // a visitor from the website has no letter, so no published scores: no score card or rule
  show(
    h("h1", { class: "rx-h1", tabindex: "-1" }, "Your free check"),
    h("p", { class: "rx-lede" }, v.scores ? "From your published scores and the answers you just gave" : "From the answers you just gave"),
    hairline(),
    h("div", { class: "rx-grid" },
      h("div", { class: "rx-stack" },
        v.scores ? scoreCard(v.scores, v.r10) : null,
        officer,
        answersSection(v.freeGaps),
        scopeSection(v.counts)),
      h("div", { class: "rx-stack rx-aside" }, price)));

  // the phone's bar: from the start, hidden while the price panel (or the footer) is on screen
  if (v.closed) return;
  const jump = h("a", { class: "btn", href: "#price" }, fmt(`Build your full system — ${pounds(v.price)}`));
  const bar = h("div", { class: "rx-sticky", hidden: true }, jump);
  document.body.append(bar);
  stickyBar(bar, { hide: [price] });
}

// ---------------------------------------------------------------- when we can't help
// change: the start-page screen whose answer brought the owner here ("Change my answer"); never for a
// rating from a letter. Scotland, Northern Ireland and illness or an allergic reaction are drafts for
// Giorgi's approval (SFBB Phase 1a); G8 (rating 5) no longer refers (decided 10 Dec 2026).
const REFER = {
  G1: { h1: "This needs direct help", text: (c) => `A rating of 0 means urgent improvement is required. That needs direct help from ${c}'s food team or a food safety professional, not a self-help service. Use the contact details in your council's letter. You haven't been charged.` },
  G2: { h1: "This needs direct help", text: (c) => `You told us the council has served a formal notice or asked you to close. Notices have their own deadlines and rights of appeal, so please contact ${c}'s food team or a food safety professional now. You haven't been charged.`, change: 1 },
  G6: { h1: "This needs direct help", text: (c) => `You told us someone became ill or had an allergic reaction after eating your food. Please contact ${c}'s food safety team — this isn't something we can help with. You haven't been charged.`, change: 1 },
  G5: { h1: "This pack isn't the right one", text: null, change: 1 },
  G9: { h1: "Scotland has its own pack", text: () => "Food businesses in Scotland use CookSafe, from Food Standards Scotland, instead of Safer food, better business. You haven't been charged.",
        link: ["https://www.foodstandards.gov.scot/business-guidance/running-a-food-business/publications/cooksafe-guide", "CookSafe on Food Standards Scotland's website"], change: "where" },
  G10: { h1: "Northern Ireland has its own pack", text: () => "Food businesses in Northern Ireland use Safe Catering, from the Food Standards Agency in Northern Ireland, instead of Safer food, better business. You haven't been charged.",
         link: ["https://www.gov.uk/government/publications/safe-catering", "Safe Catering on GOV.UK"], change: "where" },
};

function refer(v) {
  const r = REFER[v.gate] ?? REFER.G2;
  const council = v.council || "your council";
  document.title = fmt(`${r.h1} · Rellony`);
  const message = r.text
    ? h("p", {}, fmt(r.text(council)))
    : h("p", {}, fmt("Rellony is built on the FSA's pack for caterers. For shops, manufacturers and care settings there are other "),
      em("Safer food, better business"), fmt(" packs — start with your council's food team. You haven't been charged."));
  // a rating of 0 the website visitor gave or picked can be changed (a mistap, the wrong listing); a letter's can't
  const change = r.change ?? (v.gate !== "G1" ? null : v.ratingSource === "self" ? "rating" : v.ratingSource === "fhrs" ? "find" : null);
  show(h("div", { class: "rx-narrow" },
    h("h1", { class: "rx-h1", tabindex: "-1" }, fmt(r.h1)),
    hairline(),
    h("section", { class: "rx-card rx-refer" },
      message,
      r.link ? h("p", {}, h("a", { href: r.link[0], target: "_blank", rel: "noopener noreferrer" }, fmt(r.link[1]), newTab())) : null,
      change ? h("a", { class: "rx-quiet", href: startUrl(change) }, "Change my answer") : null)));
}

// ---------------------------------------------------------------- load
async function load(retaken = false) {
  const typed = rawCode();
  code = typed ? normaliseCode(typed) : null;
  if (typed && !code) { location.replace(`/r/?c=${encodeURIComponent(typed)}`); return; }
  busy(skeleton());

  // this browser's token for this letter (or this visitor), taking the session back if another
  // device has it
  const held = session.get();
  if (!held || held.code !== code) {
    if (!code) { location.replace(startUrl()); return; }
    const s = await startSession(code);
    if (s.status === 404) { location.replace(`/r/?c=${code}`); return; }
    if (!(s.status === 200 || s.status === 201)) { problem(() => load()); return; }
  }

  // a website visitor back to saved answers (SFBB Phase 1c): sent on by the start page (#welcome), or arriving here
  const welcome = !code && (location.hash === "#welcome" || arrivedFromOutside());
  if (location.hash === "#welcome") history.replaceState(null, "", location.pathname + location.search);
  const r = await call("preview", { token: session.get()?.token });
  if (r.status === 200 && (r.data?.kind === "check" || r.data?.kind === "refer")) {
    if (r.data.kind === "check") freeCheck(r.data);
    else refer(r.data);
    if (welcome) { const h1 = document.querySelector("#app h1"); (h1?.nextElementSibling?.classList.contains("rx-lede") ? h1.nextElementSibling : h1)?.after(welcomeBack()); }
  }
  else if (r.status === 200 && r.data?.kind === "bought") boughtScreen(r.data);
  else if (r.status === 409 && r.data?.error === "missing") location.replace(startUrl(STEP_OF[r.data.screen] ?? 1));
  else if (r.status === 409 && r.data?.error === "business") location.replace(startUrl(BUSINESS_SCREENS.has(r.data.screen) ? r.data.screen : "where"));
  else if (r.status === 401 && code && !retaken) { const s = await startSession(code); if (s.status === 200 || s.status === 201) load(true); else problem(() => load()); }
  else if (r.status === 401) location.replace(startUrl());
  else problem(() => load());
}

load();
