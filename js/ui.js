// Everything on the page that isn't the desert. No game rules live here.
import { CAST, SOUNDS, PHOTOS, SOURCES, UI, PRIVACY } from "./words.js";
import { counting, setCounting, said } from "./count.js";
import { weave } from "./cloth.js";
const ns = "http://www.w3.org/2000/svg";

export const $ = s => document.querySelector(s);
export const el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };

// Thumbs or keys? Guess from the device and the size of the window, then go by what the player really uses.
const coarse = matchMedia("(pointer: coarse)"), little = () => Math.min(innerWidth, innerHeight) < 480; let used = null, was = little();
export const touch = () => used ?? (coarse.matches || little());
export function hands(how) { if (how !== undefined) used = how; else if (little() !== was) { was = !was; used = null; } document.body.classList.toggle("fingers", touch()); }
coarse.addEventListener("change", () => { used = null; hands(); }); hands();
// The strip a phone keeps clear for its camera. An iPhone reports the same strip on both sides, though the camera is on one of them,
// and Chrome there has already moved the page out of its way and still reports it: obeyed as told, the page gives up the same space twice.
const iphone = /iP(hone|od)/.test(navigator.userAgent), told = el("i"); told.style.cssText = "position:fixed;visibility:hidden;padding:0 env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px)"; document.body.append(told);
export function sides({ l, r, w, long, angle }) {
  if (long - w >= Math.max(l, r) - 2) return [0, 0]; // the page is already clear of it
  if (l && r) { if (angle === 90) r = Math.min(r, 18); else if (angle === 270 || angle === -90) l = Math.min(l, 18); } // the side without the camera only has round corners
  return [l, r];
}
export function edges(w, h) {
  const s = document.documentElement.style, c = getComputedStyle(told), l = parseFloat(c.paddingLeft) || 0, r = parseFloat(c.paddingRight) || 0;
  if (!iphone || w <= h || !(l || r)) { s.removeProperty("--sl"); s.removeProperty("--sr"); return; }
  const [a, b] = sides({ l, r, w, long: Math.max(screen.width, screen.height), angle: screen.orientation?.angle ?? window.orientation }); s.setProperty("--sl", a + "px"); s.setProperty("--sr", b + "px");
}
// an iPhone only gives a page the whole screen from the Home Screen
export const canFill = iphone && !navigator.standalone && !matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
// what the right thumb does at this moment, and which control the lesson is about
export function thumb(label = "", teach = "") { const b = $("#b-hold"); if (b.textContent !== label) b.textContent = label; document.body.classList.toggle("still", !label); if (document.body.dataset.teach !== teach) document.body.dataset.teach = teach; }
const BUZZ = { hooked: 35, surge: 45, leap: 35, cable: 60, crash: 140, graze: 50, struck: 140, lost: 90, reached: 90, thump: 10 }; // phones that can shake
export const buzz = name => { if (BUZZ[name] && touch() && navigator.userActivation?.hasBeenActive !== false) try { navigator.vibrate?.(BUZZ[name]); } catch {} };
export const button = (textContent, onclick, cls = "") => el("button", { type: "button", textContent, onclick, className: "btn " + cls });
const link = (href, t) => el("a", { href, target: "_blank", rel: "noopener", textContent: t });

// what is written over the desert: title, verse, ask, last. Extras is a solid page at the side, pause a small box. Pass nothing to clear it
export function panel(cls, ...children) {
  const p = $("#panel"); p.className = cls || ""; p.replaceChildren(...children.filter(Boolean)); p.hidden = !cls;
  if (cls) { p.scrollTop = 0; (p.querySelector("[data-focus]") || p.querySelector("button"))?.focus({ preventScroll: true }); }
  else document.activeElement?.blur?.();
  document.body.classList.toggle("panelled", !!cls && cls !== "pause");
}

// a teaching or story line, high on the screen where thumbs don't cover it
const KEYS = /the left and right arrows|\bSpace\b|\bS\b/g;
export function line(text = "") {
  const l = $("#line"); if (l.dataset.t === (text || "")) return; l.dataset.t = text ||= "";
  const out = []; let at = 0; if (!touch()) for (const m of text.matchAll(KEYS)) { out.push(text.slice(at, m.index)); if (m[0].length > 6) out.push(el("kbd", { textContent: "\u2190" }), " ", el("kbd", { textContent: "\u2192" })); else out.push(el("kbd", { textContent: m[0] })); at = m.index + m[0].length; }
  l.replaceChildren(...out, text.slice(at)); l.classList.toggle("on", !!text);
}

// the story cloth along the foot of the screen. A new panel weaves itself in
const still = matchMedia("(prefers-reduced-motion: reduce)");
export function cloth(o = {}) {
  const c = el("canvas", { className: "cloth" + (o.done || o.now !== undefined ? "" : " bare") }); c.setAttribute("aria-hidden", "true");
  const named = o.known ? 6 : 0; if (o.now === undefined || still.matches) weave(c, { ...o, named });
  else { let was = 0; const t0 = performance.now(), go = n => { const k = Math.max(0, Math.min(1, (n - t0) / 5200)); if (k - was > 0.008 || k === 1) { weave(c, { ...o, named, k: k * 0.999, was: was * 0.999 }); was = k; } if (k < 1 && (c.isConnected || n - t0 < 200)) requestAnimationFrame(go); }; weave(c, { ...o, named, k: 0 }); requestAnimationFrame(go); }
  c.fill = (n) => weave(c, { done: 6, named: n }); return c;
}

// the child singing over the ride itself: a name, two lines, the cloth. Nothing to press
export function song(o) {
  const s = $("#song"); if (!o) { s.classList.remove("on"); document.body.classList.remove("singing"); return; }
  document.body.classList.add("singing"); s.classList.add("on");
  const words = s.firstElementChild, id = o.done + ":" + (o.now ?? "");
  words.replaceChildren(...[o.name && (words.dataset.name === o.name ? el("h2", { textContent: o.name }) : el("h2", { className: "new", textContent: o.name })), o.lines && verse(o.lines)].filter(Boolean)); words.dataset.name = o.name || "";
  if (s.dataset.cloth !== id) { s.dataset.cloth = id; s.querySelector(".cloth")?.remove(); s.append(cloth(o)); }
}

// while riding: your three people, the goal, how far along the ride is, and the cables
const svg = (view, d, cls) => { const s = document.createElementNS(ns, "svg"); s.setAttribute("viewBox", view); s.setAttribute("aria-hidden", "true"); if (cls) s.setAttribute("class", cls); for (const q of [].concat(d)) { const p = document.createElementNS(ns, "path"); p.setAttribute("d", q); s.append(p); } return s; };
const MATE = "M8 1h4v1h1v4h-1v1h-1v1h3v1h1v6h-1v3h1v2h1v3H4v-3h1v-2h1v-3H5V9h1V8h3V7H8V6H7V2h1z", ROPE = "M3 0h2v20H3z", CUT = ["M3 0h2v5h1v2H4V6H3z", "M3 20v-4H2v-2h2v1h1v5z"];
let shown = "";
export function hud(o) {
  const h = $("#hud"), key = o ? JSON.stringify(o) : ""; if (key === shown) return; const was = shown ? JSON.parse(shown) : null; shown = key;
  h.classList.toggle("on", !!o); if (!o) return;
  const mates = $("#mates"); if (JSON.stringify(was?.crew) !== JSON.stringify(o.crew)) { mates.replaceChildren(...o.crew.map(a => svg("0 0 20 22", MATE, a ? "" : "gone"))); mates.setAttribute("aria-label", o.crew.filter(Boolean).length + " of your 3 people still aboard"); }
  $("#goal").textContent = o.goal || ""; const cl = $("#clock"); if (cl.textContent !== (o.clock || "")) { cl.textContent = o.clock || ""; }
  const r = $("#ropes"); if (JSON.stringify(was?.ropes) !== JSON.stringify(o.ropes)) { r.hidden = !o.ropes; if (o.ropes) { r.replaceChildren(...o.ropes.map(c => svg("0 0 8 20", c ? CUT : ROPE, c ? "gone" : ""))); r.setAttribute("aria-label", o.ropes.filter(c => !c).length + " cables left"); } }
  $("#thread i").style.width = o.along * 100 + "%";
  if (JSON.stringify(was?.knots) !== JSON.stringify(o.knots)) { for (const k of h.querySelectorAll("#thread b")) k.remove(); $("#thread").append(...o.knots.map(k => { const b = el("b"); b.style.left = k * 100 + "%"; return b; })); }
}
// where to head: over the thing itself, or at the edge of the screen on the side it lies
export function pointer(p) { const m = $("#mark"); m.classList.toggle("on", !!p); if (!p) { $("#far").classList.remove("on"); return; } m.style.transform = `translate(${p.x}px,${p.y}px) rotate(${p.edge ? p.turn : 0}rad)`; m.classList.toggle("edge", !!p.edge);
  const f = $("#far"); f.classList.toggle("on", !!p.far); f.textContent = p.far || ""; f.style.transform = `translate(${p.x}px,${p.y}px) translate(${p.edge ? (p.x > $("#stage").clientWidth / 2 ? "calc(-100% - 20px),-50%" : "20px,-50%") : "-50%,18px"})`; }

// a verse, one line at a time
export function verse(lines) {
  return el("div", { className: "song" }, ...lines.map((l, i) => { const p = el("p"); p.style.animationDelay = i * 0.9 + "s"; if (Array.isArray(l)) p.append(el("bdi", { className: "name", textContent: l[0] }), l[1]); else p.textContent = l; return p; }));
}

export function fade(on, text = "") { const f = $("#fade"); f.classList.toggle("on", on); f.firstElementChild.textContent = text; }

// the child's drum in the storm: a pulse on the side it comes from
export function drum(side) { const d = $(side < 0 ? "#drum-l" : side > 0 ? "#drum-r" : "#drum-c"); d.classList.remove("beat"); void d.offsetWidth; d.classList.add("beat"); }

// ---------- extras: People, Sounds, Sources ----------
const icon = on => { const s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path"); s.setAttribute("viewBox", "0 0 16 16"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", on ? "M3 2h4v12H3zM9 2h4v12H9z" : "M4 2l10 6-10 6z"); s.append(p); return s; };
const au = new Map();
export const hush = () => { for (const a of au.values()) a.pause(); };

export function extras({ view, back }) {
  const who = el("div", { id: "who" }), about = el("div", { id: "about" });
  about.setAttribute("aria-live", "polite");
  const show = id => { const c = CAST.find(x => x.id === id); about.replaceChildren(el("h2", { textContent: c.name }), el("p", { className: "quiet", textContent: c.line }), el("ul", {}, ...c.facts.map(f => el("li", { textContent: f })))); for (const b of who.children) b.setAttribute("aria-pressed", b.dataset.id === id); };
  for (const c of CAST) { const b = el("button", { type: "button", textContent: c.name, onclick: () => { show(c.id); view(c.id); } }); b.dataset.id = c.id; who.append(b); }
  show("all");

  const sounds = el("div", {}, el("p", { textContent: "Recordings from Freesound, all free to use. The cry is Lament #5 by womb_affliction, CC BY 4.0, changed here: slowed, reversed, cut up, filtered, layered and given an echo. The rest are public domain." }));
  for (const g of ["Voice", "Desert", "Worm", "People"]) {
    sounds.append(el("h2", { textContent: g }));
    for (const s of SOUNDS.filter(x => x.group === g)) {
      if (!au.has(s.id)) { const a = new Audio(); a.preload = "none"; a.src = s.src; au.set(s.id, a); }
      const a = au.get(s.id), b = el("button", { type: "button", ariaLabel: "Play " + s.name }, icon(false));
      const set = on => { b.classList.toggle("on", on); b.replaceChildren(icon(on)); b.ariaLabel = (on ? "Stop " : "Play ") + s.name; };
      const note = el("small", {}, link(s.page, s.name), ` by ${s.user}`, ...(s.lic ? [", ", link("https://creativecommons.org/licenses/by/4.0/", s.lic)] : []));
      b.onclick = () => { if (!a.paused) return a.pause(); hush(); a.currentTime = 0; a.play().catch(() => note.replaceChildren("This sound didn't load. Check your connection and try again.")); };
      a.onplay = () => set(true); a.onpause = a.onended = () => set(false);
      sounds.append(el("div", { className: "snd" }, b, el("div", {}, el("b", { textContent: s.use }), note)));
    }
  }
  const sources = el("div", {}, el("p", { textContent: SOURCES.land }), el("p", { textContent: SOURCES.gear }), el("h2", { textContent: "Models and movement" }), ...SOURCES.made.map(([href, name, what]) => el("p", { className: "made" }, link(href, name), el("br"), what)), el("h2", { textContent: "Photos" }),
    ...PHOTOS.map(p => el("figure", {}, el("img", { src: p.img, alt: p.took, loading: "lazy" }), el("figcaption", {}, p.took, el("small", {}, link(p.page, p.who), `, ${p.lic}`)))),
    el("p", { className: "quiet", textContent: SOURCES.tech }));

  const snd = el("button", { type: "button", className: "btn", disabled: said, onclick: () => { setCounting(!counting()); turn(); } }), turn = () => { snd.textContent = counting() ? "Count my rides: on" : "Count my rides: off"; }; turn();
  const privacy = el("div", {}, ...PRIVACY.count.map(t => el("p", { textContent: t })), snd, said ? el("p", { className: "quiet", textContent: PRIVACY.said }) : "", el("h2", { textContent: "Today's board" }), el("p", { textContent: PRIVACY.board }));

  const names = ["People", "Sounds", "Sources", "Privacy"], pages = [el("div", {}, who, about), sounds, sources, privacy], list = el("div", {});
  list.setAttribute("role", "tablist"); list.setAttribute("aria-label", "Extras");
  const tabs = names.map((n, i) => { const b = el("button", { type: "button", textContent: n, id: "tab" + i }); b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "page" + i); pages[i].id = "page" + i; pages[i].setAttribute("role", "tabpanel"); pages[i].setAttribute("aria-labelledby", "tab" + i); list.append(b); return b; });
  const open = (i, focus) => { tabs.forEach((b, k) => { b.setAttribute("aria-selected", k === i); b.tabIndex = k === i ? 0 : -1; pages[k].hidden = k !== i; }); hush(); view(i ? "all" : who.querySelector("[aria-pressed=true]").dataset.id); if (focus) tabs[i].focus(); };
  tabs.forEach((b, i) => { b.onclick = () => open(i); b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); open((i + d + names.length) % names.length, true); } }; });
  panel("extras", button(UI.back, back, "back"), list, ...pages);
  open(0);
}
