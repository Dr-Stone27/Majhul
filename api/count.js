// Passes what the game counts on to PostHog. It needs one setting in Vercel: POSTHOG_KEY, the project's key (it starts with phc_).
// It finds out by itself whether the project is kept in the EU or the US. To see how it stands, open /api/count in a browser: it says so in words, and never shows the key.
// Only what is listed here gets through, so a name or anything else somebody types can never be passed on. No internet address is passed on either, only the country.
const RIDES = ["1 The call", "2 The raiders", "2 The boarding", "3 The sight", "4 The other worm", "5 The storm", "6 The ship", "today", "new", "friend"], n = (a, b) => x => typeof x === "number" && x >= a && x <= b, yes = x => typeof x === "boolean", of = (...l) => x => l.includes(x), word = x => typeof x === "string" && /^[a-z_ ]{1,20}$/.test(x);
const ride = of(...RIDES), part = n(0, 40), secs = n(0, 36000), falls = n(0, 999), kept = n(0, 3), fps = n(0, 400), tries = n(1, 9999);
const ALLOWED = {
  "game opened": { visit: n(1, 1e5), days: n(0, 1e4), from: of("self", "friend"), installed: yes },
  "ride started": { ride, part, tries, again: yes }, "fell": { ride, part, why: word }, "ride finished": { ride, secs, falls, kept, fps, tries, medal: of("gold", "silver", "bronze", "none"), runs: n(0, 999), spice: n(0, 999), looks: n(0, 999), best: yes },
  "story finished": { secs, kept }, "friend challenged": { ride }, "joined the board": { place: n(1, 1e6) }, "left": { during: word, ride, part, secs, fps }
};
// PostHog says "Ok" to a batch even when it doesn't know the key, so the key is asked about first, in both places. `at` is the address that knows it
const PLACES = () => process.env.POSTHOG_HOST ? { "your own address": process.env.POSTHOG_HOST.replace(/\/+$/, "") } : { EU: "https://eu.i.posthog.com", US: "https://us.i.posthog.com" }, KEY = () => (process.env.POSTHOG_KEY || "").trim();
let found = null, asked = 0, using = false;
async function find() {
  if (found && (found.at || Date.now() - asked < 60000)) return found; asked = Date.now(); if (!KEY()) return found = { why: "POSTHOG_KEY isn't set in Vercel" };
  if (KEY().startsWith("phx_")) return found = { why: "POSTHOG_KEY is a personal key. The game needs the project's key, which starts with phc_" };
  let dumb = false; for (const [where, at] of Object.entries(PLACES())) try { const r = await fetch(at + "/flags/?v=2", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ api_key: KEY(), distinct_id: "is-the-key-known" }), signal: AbortSignal.timeout(4000) }); if (r.ok) return found = { where, at }; if (r.status !== 401) dumb = true; } catch { dumb = true; }
  return found = { why: dumb ? "PostHog didn't answer. Try again in a minute" : "PostHog doesn't know this key, in the EU or the US. Copy the project's key again" };
}
let pass = async batch => { const { at, why } = await find(); if (!at) throw Error(why); const r = await fetch(at + "/batch/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ api_key: KEY(), batch }), signal: AbortSignal.timeout(6000) }); if (!r.ok) throw Error("posthog " + r.status); }, ready = () => !!KEY();
const body = async req => { if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body) : req.body; let s = ""; for await (const c of req) { s += c; if (s.length > 40000) throw Error("long"); } return JSON.parse(s || "{}"); };

module.exports = async (req, res) => {
  const say = (code, o) => { res.statusCode = code; res.setHeader("content-type", "application/json; charset=utf-8"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(o)); };
  if (req.method === "GET" && !using) { const f = await find(); return say(200, f.at ? { counting: true, kept_in: f.where } : { counting: false, why: f.why }); }
  if (!ready()) return say(503, { error: "not counting yet" }); if (req.method !== "POST") return say(405, { error: "POST only" });
  const site = req.headers["sec-fetch-site"]; if (site && site !== "same-origin") return say(403, { error: "only from the game" });
  let b; try { b = await body(req); } catch { return say(400, { error: "unreadable" }); }
  if (!/^[0-9a-f]{32}$/.test(b?.id || "") || !Array.isArray(b.list) || !b.list.length || b.list.length > 60) return say(400, { error: "not a count" });
  const land = String(req.headers["x-vercel-ip-country"] || ""), all = { $process_person_profile: false, $geoip_disable: true, phone: b.phone === true, ...(n(1, 4)(b.level) ? { level: b.level } : {}), ...(/^[A-Z]{2}$/.test(land) ? { country: land } : {}) }, now = Date.now();
  const batch = b.list.filter(q => q && Object.hasOwn(ALLOWED, q.what)).map(q => ({ event: q.what, distinct_id: b.id, timestamp: new Date(now - (n(0, 6 * 3600000)(q.ago) ? q.ago : 0)).toISOString(), properties: { ...all, ...Object.fromEntries(Object.entries(ALLOWED[q.what]).filter(([k, ok]) => ok(q.about?.[k])).map(([k]) => [k, q.about[k]])) } }));
  if (!batch.length) return say(400, { error: "nothing known" });
  try { await pass(batch); return say(200, { counted: batch.length }); } catch (e) { return say(found?.why && !found.at ? 503 : 502, { error: found?.why || (/^posthog \d+$/.test(e.message) ? e.message : "posthog didn't answer") }); }
};
module.exports.use = f => { using = true; pass = f; ready = () => true; }; // the phone preview and the tests look on instead
