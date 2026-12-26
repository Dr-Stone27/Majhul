// How rides go, so the game can be made better: where they start, where they end, and how smoothly they run. The server is api/count.js.
// It never sends a name, and its number is not the one the board uses, so the two can't be put together. Anybody can turn it off under Extras.
import { touch } from "./ui.js"; import { level } from "./level.js";
const KEY = "nameless-driver-count", at = new URL("../api/count", import.meta.url).href, DAY = 86400000, today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / DAY);
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, write = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} };
const asked = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1"; // the browser has already said no for them
let me = read(), line = [], dead = false, frames = 0, time = 0;
export const counting = () => !me.off && !asked, said = asked;
export function setCounting(on) { line = []; me = on ? {} : { off: true }; if (on) begin(); else write(me); } // off forgets the number too
function begin() { if (!/^[0-9a-f]{32}$/.test(me.id || "")) me = { id: [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join(""), first: today(), visits: 0 }; me.visits++; write(me); }
export function count(what, about = {}) { if (dead || !counting() || !me.id) return; line.push({ what, about, t: performance.now() }); if (line.length > 60) line.shift(); if (line.length > 14) send(); }
export function opened(from) { if (!counting()) return; begin(); count("game opened", { visit: me.visits, days: Math.max(0, today() - me.first), from, installed: matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || navigator.standalone === true }); }
export const tick = ms => { if (ms < 1000) { frames++; time += ms; } }, smooth = fresh => { const n = time > 3000 ? Math.round(frames * 1000 / time) : undefined; if (fresh) frames = time = 0; return n; }; // pictures a second while riding
async function send(leaving) {
  if (!line.length || dead || !counting()) return; const list = line.splice(0), now = performance.now(), body = JSON.stringify({ id: me.id, phone: touch(), level: level.n, list: list.map(({ what, about, t }) => ({ what, about, ago: Math.round(now - t) })) });
  if (leaving && navigator.sendBeacon?.(at, new Blob([body], { type: "application/json" }))) return;
  try { const r = await fetch(at, { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }); if ([404, 405, 501, 503].includes(r.status)) dead = true; } catch { line = [...list, ...line].slice(-60); } // nobody is counting here, or no connection just now
}
setInterval(send, 15000); export const leaving = () => send(true);
