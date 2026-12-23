/* The free SFBB diary maker, on /safer-food-better-business/sfbb-diary/ only (Phase 4, December 2026).

   The form and the preview are in the page (_tools/diary-maker.html, put there by _tools/build-guides.mjs);
   this makes them work. Without it the page shows one line instead, with the FSA's own diary on GOV.UK.

   Nothing the visitor types leaves the device. The diary is made here, in the browser, by /diary-pdf.mjs
   from the FSA's pages (diary-pages.pdf). That module, pdf-lib (524 KB) and the pages load only when
   "Make my diary" is pressed, and no request carries anything typed. Nothing goes into cookies, storage
   or the address bar. A finished diary is counted as a page view of /go/diary-made/, the way the property
   check counts its steps (countStep below): only that path, never what was typed.

   Dates are calendar days in UTC, as in diary-pdf.mjs, so a clock change or the visitor's time zone can
   never move a day. Only "today" is the visitor's own: the day their calendar shows.

   The checks on the form ("can't print", "too long for its line") give the same answer the diary does:
   the same characters and the same widths (Helvetica, as the PDF draws it, without kerning), the same
   smallest size (6 pt) and the same boxes. The tests compare the two. */
(function () {
  "use strict";
  var root = document.getElementById("diary-maker");
  if (!root || !window.Blob || !window.URL || !URL.createObjectURL || !window.fetch) return;

  var PDF_MODULE = "/diary-pdf.mjs";
  var TEMPLATE = "/safer-food-better-business/sfbb-diary/diary-pages.pdf";
  var LOGO = "/brand/rellony-lockup-flat.svg";
  var GUIDE = "https://rellony.com/safer-food-better-business/sfbb-diary/";
  var COUNT = "/go/diary-made/";
  var DAY = 86400000;
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var NAME_MAX = 60, CHECK_MAX = 100;

  /* ------------------------------------------------------------------ dates (UTC) */
  function parseDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t : null;
  }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  function mondayOf(t) { return t - ((new Date(t).getUTCDay() + 6) % 7) * DAY; }
  function longDate(t, year) { var d = new Date(t); return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + (year === false ? "" : " " + d.getUTCFullYear()); }
  function dayMonth(t) { return longDate(t, false); }
  function shortDate(t) { var d = new Date(t); return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()].slice(0, 3); }
  /* as rangeText() in diary-pdf.mjs: "4 to 31 January 2027", "4 January to 28 March 2027",
     "28 December 2026 to 21 March 2027" */
  function rangeText(first, last) {
    var a = new Date(first), b = new Date(last);
    if (a.getUTCFullYear() !== b.getUTCFullYear()) return longDate(first) + " to " + longDate(last);
    if (a.getUTCMonth() !== b.getUTCMonth()) return longDate(first, false) + " to " + longDate(last);
    return a.getUTCDate() + " to " + longDate(last);
  }
  function lastDay(first, weeks) { return first + (weeks * 7 - 1) * DAY; }
  function pagesFor(weeks) { return 2 + weeks + Math.floor(weeks / 4); }
  /* this week's Monday if today is a Monday, otherwise next Monday; today as the visitor's calendar shows it */
  function defaultMonday() {
    var now = new Date(), today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return today + ((8 - new Date(today).getUTCDay()) % 7) * DAY;
  }

  /* ------------------------------------------------------------------ what the diary can print */
  /* Helvetica's widths in 1000ths of the size: characters 32 to 126, then 160 to 255, then the rest of
     WinAnsi (as rescue-sfbb-fill.mjs lists them; "Ÿ" is as wide as "Y"). */
  var LOW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  var HIGH = [278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
  var EXTRA = { 0x20ac: 556, 0x201a: 222, 0x0192: 556, 0x201e: 333, 0x2026: 1000, 0x2020: 556, 0x2021: 556, 0x02c6: 333, 0x2030: 1000, 0x0160: 667, 0x2039: 333, 0x0152: 1000, 0x017d: 611, 0x2018: 222, 0x2019: 222, 0x201c: 333, 0x201d: 333, 0x2022: 350, 0x2013: 556, 0x2014: 1000, 0x02dc: 333, 0x2122: 1000, 0x0161: 500, 0x203a: 333, 0x0153: 944, 0x017e: 500, 0x0178: 667 };
  /* what the paid pack's toWinAnsi() writes instead of a character the font hasn't got */
  var SUBSTITUTE = { "−": "-", "‐": "-", "‑": "-", "‒": "-", "―": "-", "≤": "<=", "≥": ">=", "≈": "~", "→": "->", "←": "<-", " ": " ", " ": " ", " ": " ", "​": "", "′": "'", "″": "\"" };
  function units(ch) {
    var cp = ch.codePointAt(0);
    if (cp >= 0x20 && cp <= 0x7e) return LOW[cp - 0x20];
    if (cp >= 0xa0 && cp <= 0xff) return HIGH[cp - 0xa0];
    return EXTRA[cp];
  }
  /* as diary-pdf.mjs: spaces of any kind become one, ends trimmed */
  function tidy(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  /* the characters the diary can't print (it would print "?"); each once */
  function unprintable(s) {
    var bad = [];
    for (var ch of String(s || "").normalize("NFC")) {
      if (units(ch) === undefined && !(ch in SUBSTITUTE) && "\n\t\r".indexOf(ch) < 0 && bad.indexOf(ch) < 0) bad.push(ch);
    }
    return bad;
  }
  /* the text as the diary writes it (toWinAnsi), for measuring */
  function asWritten(s) {
    var out = "";
    for (var ch of String(s || "").normalize("NFC")) out += units(ch) !== undefined ? ch : ch in SUBSTITUTE ? SUBSTITUTE[ch] : " ";
    return out.replace(/ {2,}/g, " ").trim();
  }
  /* An own check fits if it fits its box at the smallest size the fill uses, 6 pt. The room is the box's
     width less the fill's padding (fitText: 2 pt each side and 2 more): the four boxes are 501.1653 pt
     wide, the last closing one 501.1649. */
  var ROOM = { "dm-open-1": 495.1653, "dm-open-2": 495.1653, "dm-close-1": 495.1653, "dm-close-2": 495.1649 };
  function fitsCheck(id, s) {
    var w = 0;
    for (var ch of asWritten(tidy(s))) w += units(ch) || 0;
    return (w / 1000) * 6 <= ROOM[id];
  }

  /* ------------------------------------------------------------------ the page's parts */
  var $ = function (id) { return document.getElementById(id); };
  var form = $("dm-form"), ready = $("dm-ready"), failed = $("dm-error");
  var nameIn = $("dm-name"), fromIn = $("dm-from"), fromNote = $("dm-from-note"), pagesNote = $("dm-pages");
  var make = $("dm-make"), makeLabel = make.querySelector("span") || make, status = $("dm-status");
  var own = $("dm-own");
  var checkIds = ["dm-open-1", "dm-close-1", "dm-open-2", "dm-close-2"];
  var page = $("dm-page"), cover = $("dm-cover"), week = $("dm-week"), weekImg = $("dm-week-img"), weekDate = $("dm-week-date");
  var where = $("dm-where"), prev = $("dm-prev"), next = $("dm-next");

  var state = { first: defaultMonday(), weeks: 12, view: 0 };
  var made = null;          // the last diary made: { url, fileName, lastMonday, … }
  var busy = false;

  function weeksPicked() {
    var on = form.querySelector('input[name="dm-weeks"]:checked');
    var n = on ? +on.value : 12;
    return [4, 12, 26, 52].indexOf(n) >= 0 ? n : 12;
  }

  /* ------------------------------------------------------------------ messages next to a field */
  function say(input, text) {
    var msg = $(input.id + "-msg");
    msg.textContent = text || "";
    msg.hidden = !text;
    if (text) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }
  function listChars(bad) {
    var shown = bad.slice(0, 6).join(" ");
    return bad.length > 6 ? shown + " and others" : shown;
  }
  /* returns true if the field is fine */
  function checkName() {
    var bad = unprintable(nameIn.value);
    say(nameIn, bad.length ? "The diary can’t print " + listChars(bad) + ". Write the name in Latin letters; accents such as é are fine." : "");
    return !bad.length;
  }
  function checkOwn(id) {
    var input = $(id), bad = unprintable(input.value);
    if (bad.length) say(input, "The diary can’t print " + listChars(bad) + ". Write the check in Latin letters; accents such as é are fine.");
    else if (!fitsCheck(id, input.value)) say(input, "Too long for its line in the diary. Shorten it a little.");
    else say(input, "");
    return input.getAttribute("aria-invalid") !== "true";
  }
  function checkFrom() {
    var t = parseDay(fromIn.value);
    if (t === null) {
      fromNote.textContent = "Choose a day: your diary starts on the Monday of its week.";
      fromIn.setAttribute("aria-invalid", "true");
      return false;
    }
    fromIn.removeAttribute("aria-invalid");
    state.first = mondayOf(t);
    fromNote.textContent = "First page: Monday " + longDate(state.first) + (state.first !== t ? ", the Monday of that week" : "");
    return true;
  }

  /* ------------------------------------------------------------------ the preview */
  function coverRows(first, weeks) {
    var rows = Math.ceil(weeks / 4), html = "";
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < 4; c++) {
        var w = r * 4 + c;
        html += w < weeks ? '<span class="g-cover__cell"><span class="g-cover__box"></span>' + shortDate(first + w * 7 * DAY) + "</span>" : '<span class="g-cover__cell"></span>';
      }
      html += (r + 1) * 4 <= weeks ? '<span class="g-cover__cell g-cover__review"><span class="g-cover__box"></span>Review ' + (r + 1) + "</span>" : '<span class="g-cover__cell g-cover__review g-cover__none"></span>';
    }
    return html;
  }
  /* the name's size, as cover.dc.html sets it (in 1/100 of the page's width) */
  function nameSize(name, weeks) {
    var rows = Math.ceil(weeks / 4);
    return Math.min(name.length > 34 ? 6.4 : name.length > 20 ? 8.2 : 10.5, rows > 10 ? 7.4 : 10.5);
  }
  function drawCover() {
    var name = tidy(nameIn.value), weeks = state.weeks, first = state.first, last = lastDay(first, weeks);
    var rows = Math.ceil(weeks / 4);
    cover.setAttribute("data-rows", rows > 10 ? "many" : rows > 5 ? "some" : "few");
    var nameEl = $("dm-cover-name");
    nameEl.textContent = name;
    nameEl.hidden = !name;
    $("dm-cover-blank").hidden = !!name;
    $("dm-cover-range").textContent = rangeText(first, last);
    $("dm-cover-rows").innerHTML = coverRows(first, weeks);
    $("dm-cover-next").textContent = longDate(last + DAY);
    /* as the PDF: a long name gets smaller until the page holds everything */
    var size = nameSize(name, weeks);
    nameEl.style.fontSize = size + "cqw";
    for (var i = 0; name && i < 40 && cover.scrollHeight > cover.clientHeight + 1 && size > 3; i++) {
      size -= 0.25;
      nameEl.style.fontSize = size + "cqw";
    }
  }
  function show(view) {
    var weeks = state.weeks;
    state.view = Math.max(0, Math.min(weeks, view));
    var first = state.first;
    if (state.view === 0) {
      cover.hidden = false;
      week.hidden = true;
      drawCover();
      var name = tidy(nameIn.value);
      page.setAttribute("aria-label", "Preview of the cover: " + (name ? name + ", " : "a line for the business name, ") + rangeText(first, lastDay(first, weeks)) +
        ", with a tick box for each week and each 4-weekly review.");
      where.textContent = "Cover";
    } else {
      if (!weekImg.getAttribute("src")) weekImg.setAttribute("src", weekImg.getAttribute("data-src"));
      var day = first + (state.view - 1) * 7 * DAY;
      weekDate.textContent = longDate(day);
      cover.hidden = true;
      week.hidden = false;
      page.setAttribute("aria-label", "Preview of week " + state.view + ": the FSA’s weekly page, week commencing " + longDate(day) + ". Every other box is empty.");
      where.textContent = "Week " + state.view + " of " + weeks;
    }
    prev.setAttribute("aria-disabled", String(state.view === 0));
    next.setAttribute("aria-disabled", String(state.view === weeks));
  }
  prev.addEventListener("click", function () { if (state.view > 0) show(state.view - 1); });
  next.addEventListener("click", function () { if (state.view < state.weeks) show(state.view + 1); });

  /* ------------------------------------------------------------------ the form */
  function pagesLine() { pagesNote.textContent = pagesFor(state.weeks) + "-page PDF, made on your device"; }
  nameIn.addEventListener("input", function () { checkName(); show(0); });
  function onDate() { if (checkFrom()) show(1); }
  fromIn.addEventListener("change", onDate);
  fromIn.addEventListener("input", onDate);
  form.addEventListener("change", function (e) {
    if (e.target.name !== "dm-weeks") return;
    state.weeks = weeksPicked();
    pagesLine();
    show(0);
  });
  checkIds.forEach(function (id) { $(id).addEventListener("input", function () { checkOwn(id); }); });

  /* every field fine? If not, the first one with a problem gets focus */
  function allFine() {
    var bad = [];
    if (!checkName()) bad.push(nameIn);
    if (!checkFrom()) bad.push(fromIn);
    checkIds.forEach(function (id) { if (!checkOwn(id)) bad.push($(id)); });
    if (!bad.length) return true;
    if (bad[0].closest("details")) bad[0].closest("details").open = true;
    bad[0].focus();
    return false;
  }

  /* ------------------------------------------------------------------ making it */
  function fetchOk(url) {
    return fetch(url, { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) throw new Error(url + ": " + r.status);
      return r;
    });
  }
  function save(url, fileName) {
    var a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.rel = "noopener";
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  /* iPhone and iPad (Phase 5): Safari can open a PDF made here instead of saving it, and there it can't be typed
     in, shared or saved. So the finished diary is kept as a file, nothing is saved by itself, and the main button
     opens the share sheet (Save to Files, Print) in the press itself, as iOS asks. If files can't be shared, or
     the sheet fails, the diary is saved as on every other device. The device test is deviceHints()'s in
     /rescue/js/pack.js. */
  var apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  function shareable(bytes, fileName) {
    if (!apple || !navigator.share || !navigator.canShare) return null;
    try {
      var file = new File([bytes], fileName, { type: "application/pdf" });
      return navigator.canShare({ files: [file] }) ? file : null;
    } catch (e) { return null; }
  }
  /* files only: a title or text would be shared as something of its own next to the PDF */
  function share(diary) {
    navigator.share({ files: [diary.file] }).catch(function (e) {
      /* the sheet was closed, or is still open */
      if (e && (e.name === "AbortError" || e.name === "InvalidStateError")) return;
      save(diary.url, diary.fileName);
    });
  }
  function setBusy(on) {
    busy = on;
    make.setAttribute("aria-disabled", String(on));
    form.setAttribute("aria-busy", String(on));
    make.classList.toggle("is-busy", on);
    makeLabel.textContent = on ? "Making your diary…" : "Make my diary";
    status.textContent = on ? "Making your diary…" : "";
  }
  function only(panel) {
    [form, ready, failed].forEach(function (p) { p.hidden = p !== panel; });
  }
  function go() {
    if (busy) return;
    setBusy(true);
    var weeks = state.weeks, first = state.first, name = nameIn.value;
    var checks = { opening: [$("dm-open-1").value, $("dm-open-2").value].filter(function (s) { return tidy(s); }),
                   closing: [$("dm-close-1").value, $("dm-close-2").value].filter(function (s) { return tidy(s); }) };
    Promise.all([import(PDF_MODULE), fetchOk(TEMPLATE).then(function (r) { return r.arrayBuffer(); }), fetchOk(LOGO).then(function (r) { return r.text(); })])
      .then(function (got) {
        return got[0].makeDiary({ template: new Uint8Array(got[1]), logoSvg: got[2], name: name, first: iso(first), weeks: weeks, checks: checks });
      })
      .then(function (r) {
        if (made) URL.revokeObjectURL(made.url);
        made = { url: URL.createObjectURL(new Blob([r.bytes], { type: "application/pdf" })), fileName: r.fileName, file: shareable(r.bytes, r.fileName), first: first, weeks: weeks, named: !!tidy(name), lastMonday: r.lastMonday };
        if (!made.file) save(made.url, made.fileName);
        showReady();
        countStep(COUNT);
      })
      .catch(function () { showFailed(); })
      .then(function () { setBusy(false); });
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    if (allFine()) go();
  });

  /* ------------------------------------------------------------------ ready, failed */
  function showReady() {
    var weeks = made.weeks, first = made.first;
    $("dm-range").textContent = longDate(first) + " to " + longDate(lastDay(first, weeks));
    $("dm-in-cover").textContent = made.named ? "Cover, with your business name" : "Cover";
    $("dm-in-weeks").textContent = String(weeks);
    $("dm-in-reviews").textContent = String(Math.floor(weeks / 4));
    $("dm-cal-day").textContent = dayMonth(made.lastMonday);
    $("dm-again").textContent = made.file ? "Save or print" : "Download again";
    only(ready);
    $("dm-ready-h").focus();
  }
  function showFailed() {
    only(failed);
    $("dm-error-h").focus();
  }
  $("dm-again").addEventListener("click", function () {
    if (!made) return;
    if (made.file) share(made); else save(made.url, made.fileName);
  });
  $("dm-change").addEventListener("click", function () { only(form); $("make-h").focus(); });
  $("dm-retry").addEventListener("click", function () { only(form); make.focus(); go(); });

  /* ------------------------------------------------------------------ the calendar date */
  /* An all-day event on the Monday of the last week, with an alert at 9 that morning. Made here. */
  function stamp(d) { return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }
  function icsDay(t) { return iso(t).replace(/-/g, ""); }
  /* a TEXT value: backslash, semicolon, comma and line breaks escaped (RFC 5545, 3.3.11) */
  function icsText(s) { return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
  function fold(line) {
    var out = [], s = line;
    while (s.length > 74) { out.push(s.slice(0, 74)); s = " " + s.slice(74); }
    out.push(s);
    return out.join("\r\n");
  }
  function calendar(lastMonday) {
    var uid = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)) + "@rellony.com";
    var text = "Your SFBB diary ends this Sunday. Make the next one, free: " + GUIDE;
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Rellony//SFBB diary maker//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VEVENT", "UID:" + uid, "DTSTAMP:" + stamp(new Date()),
      "DTSTART;VALUE=DATE:" + icsDay(lastMonday), "DTEND;VALUE=DATE:" + icsDay(lastMonday + DAY),
      "SUMMARY:" + icsText("Make your next SFBB diary"), "DESCRIPTION:" + icsText(text), "URL:" + GUIDE, "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsText("Make your next SFBB diary"), "TRIGGER;RELATED=START:PT9H", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
  }
  $("dm-cal").addEventListener("click", function () {
    if (!made) return;
    var url = URL.createObjectURL(new Blob([calendar(made.lastMonday)], { type: "text/calendar;charset=utf-8" }));
    save(url, "Make your next SFBB diary.ics");
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  });

  /* ------------------------------------------------------------------ counting a finished diary */
  /* As FUNNEL COUNTS in /property-check/index.html, which explains it: the Cloudflare beacon already on
     the page counts a same-page change of address as a page view, so the address goes to the path and
     straight back with replaceState (no history entry, no reload, no request of our own). With the
     Navigation API the trip back is hidden from the beacon; without it, a popstate lets it see the trip
     out. Only the path: nothing typed is ever in it. */
  var hasNavigationApi = !!(window.navigation && typeof window.navigation.addEventListener === "function");
  var returning = false;
  if (hasNavigationApi) window.navigation.addEventListener("navigate", function (e) { if (returning) e.stopImmediatePropagation(); }, true);
  function countStep(path) {
    if (!window.history || typeof history.replaceState !== "function") return;
    var here = location.pathname + location.search + location.hash, st = history.state;
    try {
      history.replaceState(st, "", path);
      if (!hasNavigationApi && typeof PopStateEvent === "function") window.dispatchEvent(new PopStateEvent("popstate", { state: st }));
    } catch (e) { /* the finally puts the address back */ } finally {
      returning = true;
      try { history.replaceState(st, "", here); } catch (e) {}
      returning = false;
    }
  }

  /* ------------------------------------------------------------------ start */
  if (apple) $("dm-saved").lastChild.data = "Made on your device";
  fromIn.value = iso(state.first);
  state.weeks = weeksPicked();
  checkFrom();
  pagesLine();
  checkName();
  checkIds.forEach(function (id) { if ($(id).value) checkOwn(id); });
  show(0);
  root.classList.add("is-on");
})();
