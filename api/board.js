// The day's board. One best time for each player on today's ride, kept for eight days.
// It needs a Redis store: in Vercel, Storage, then Upstash for Redis, then connect it to this project. Vercel fills in the two settings below.
//   GET  /api/board?ride=2026-12-25    the ten best, how many there are, and where you stand
//   POST /api/board {ride, name, secs, kept, tries, falls, splits}
// Kept: the name somebody typed, their time, and a number their own device made up. Nothing else about them.
const crypto = require("node:crypto");
const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, KEY = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
let store = async cmds => { const r = await fetch(URL_() + "/pipeline", { method: "POST", headers: { Authorization: "Bearer " + KEY(), "content-type": "application/json" }, body: JSON.stringify(cmds) }); if (!r.ok) throw Error("store " + r.status); return (await r.json()).map(x => { if (x.error) throw Error("store: " + x.error); return x.result; }); };
let ready = () => !!(URL_() && KEY());

const near = ride => { const m = /^(\d{4})-(\d\d)-(\d\d)(\.2)?$/.exec(ride || ""); if (!m) return false; const t = Date.UTC(+m[1], m[2] - 1, +m[3]); return Math.abs(Date.now() - 43200000 - t) < 1.6 * 86400000; }; // today, somewhere in the world
const RUDE = /fuck|shit|cunt|nigg|fagg|rape|nazi|hitler|bitch|whore|slut|penis|vagina|porn/i;
const clean = n => { const s = String(n || "").normalize("NFKC").replace(/[^\p{L}\p{M}\p{N} '.\-]/gu, "").replace(/\s+/g, " ").trim(), out = [...s].slice(0, 16).join("").trim(); return !out ? "" : RUDE.test(out.replace(/[^\p{L}\p{N}]/gu, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s")) ? "Rider" : out; };
const whole = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
// a time nobody could have ridden is turned away. This stops the lazy cheat, not a determined one
// .2 after the date: the longer rides, of seven stretches, on a board of their own
const honest = b => { const long = b.ride.endsWith(".2"), n = long ? 7 : 6; return typeof b.secs === "number" && b.secs >= (long ? 84 : 62) && b.secs < 1800 && whole(b.kept, 0, 3) && whole(b.tries, 1, 9999) && whole(b.falls, 0, 99) && Array.isArray(b.splits) && b.splits.length === n && b.splits.every((x, i) => typeof x === "number" && x - (b.splits[i - 1] ?? 0) >= 8) && b.secs >= b.splits[n - 1] - 0.2; };

async function read(ride, id) {
  const z = "majhul:times:" + ride, h = "majhul:riders:" + ride, [flat, total, rank, mine] = await store([["ZRANGE", z, 0, 9, "WITHSCORES"], ["ZCARD", z], ["ZRANK", z, id || "-"], ["ZSCORE", z, id || "-"]]);
  const ids = flat.filter((_, i) => i % 2 === 0), want = [...ids, ...(rank !== null && rank > 9 ? [id] : [])], said = want.length ? (await store([["HMGET", h, ...want]]))[0] : [];
  const row = (i, place, tenths) => ({ place, secs: tenths / 10, you: want[i] === id, ...(() => { try { return JSON.parse(said[i]); } catch { return { name: "Rider" }; } })() });
  return { top: ids.map((_, i) => row(i, i + 1, +flat[i * 2 + 1])), total, you: rank === null ? null : rank < 10 ? { place: rank + 1 } : row(10, rank + 1, +mine) };
}
const body = async req => { if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body) : req.body; let s = ""; for await (const c of req) { s += c; if (s.length > 4000) throw Error("long"); } return JSON.parse(s || "{}"); };

module.exports = async (req, res) => {
  const say = (code, o) => { res.statusCode = code; res.setHeader("content-type", "application/json; charset=utf-8"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(o)); };
  if (!ready()) return say(503, { error: "no store yet" });
  try {
    const id = /^[0-9a-f]{32}$/.test(req.headers["x-rider"] || "") ? req.headers["x-rider"] : "";
    if (req.method === "GET") { const ride = new URL(req.url, "http://x").searchParams.get("ride"); return near(ride) ? say(200, await read(ride, id)) : say(400, { error: "not a ride of today" }); }
    if (req.method !== "POST") return say(405, { error: "GET or POST" });
    let b; try { b = await body(req); } catch { return say(400, { error: "unreadable" }); }
    const name = clean(b?.name); if (!id || !name || !near(b.ride) || !honest(b)) return say(400, { error: "not a time" });
    // at most twelve times a minute from one place. The address itself is never stored, only a scrambled form, for two minutes
    const from = crypto.createHash("sha256").update(String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "") + b.ride).digest("hex").slice(0, 20), gate = `majhul:gate:${from}:${Math.floor(Date.now() / 60000)}`;
    const [n] = await store([["INCR", gate], ["EXPIRE", gate, 120]]); if (n > 12) return say(429, { error: "too many" });
    const z = "majhul:times:" + b.ride, h = "majhul:riders:" + b.ride, tenths = Math.round(b.secs * 10), [old] = await store([["ZSCORE", z, id]]), better = old === null || tenths < +old, life = 8 * 86400;
    const keep = old === null || better ? { name, kept: b.kept, tries: b.tries, falls: b.falls } : null; if (keep) await store([["ZADD", z, "LT", tenths, id], ["HSET", h, id, JSON.stringify(keep)], ["EXPIRE", z, life], ["EXPIRE", h, life]]);
    return say(200, await read(b.ride, id));
  } catch { return say(500, { error: "the board didn't answer" }); }
};
module.exports.use = s => { store = s; ready = () => true; }; // the phone preview and the tests bring a store of their own
