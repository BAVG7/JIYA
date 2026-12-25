// The small sender behind the notifications. It runs at Cloudflare, so nobody's computer has to be on.
// The phone writes every message itself, locks it so that only that same phone can open it, and leaves a list here for the coming days. So this only knows the address
// Apple or Google gave a phone for notifications, and at what moments to hand over which sealed message. It can't read them: no name, no goal, no character, no word.
// Whoever has the address of a phone can change or remove its list, and only that phone and the push service know it. A phone is only kept after its push service took a first message.
// The pause (`/knock/…`): someone can have their phone call a private link when they open an app they picked. Then this hands over one of the sealed messages the phone left for that,
// at most once in ten minutes. So it knows that the link was called, but not by which app, and still can't read a word.
import {DurableObject} from "cloudflare:workers";

const PUSH_HOSTS = [/^[a-z0-9.-]+\.push\.apple\.com$/, /^fcm\.googleapis\.com$/]; // Apple, and Google for Chrome. Nothing else, so nobody can make this call other sites
const MOST_PHONES = 50, MOST_MESSAGES = 60, AHEAD = 15 * 86400000;
const BREATHER = 10 * 60000, MOST_NUDGES = 24; // between two pauses, and how many messages for them a phone may leave
const KEEP = 2 * 3600, LATE = 2 * 3600000; // what can't arrive within two hours is dropped: nobody needs "good morning" at noon

const enc = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

export class Sender extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec("DROP TABLE IF EXISTS phones; CREATE TABLE IF NOT EXISTS doors (endpoint TEXT PRIMARY KEY, heard INTEGER); CREATE TABLE IF NOT EXISTS mail (endpoint TEXT, at INTEGER, body TEXT); CREATE TABLE IF NOT EXISTS knocks (key TEXT PRIMARY KEY, endpoint TEXT, last INTEGER); CREATE TABLE IF NOT EXISTS nudges (endpoint TEXT, since INTEGER, until INTEGER, body TEXT); CREATE INDEX IF NOT EXISTS due ON mail (at)");
    ctx.blockConcurrencyWhile(async () => {
      // The key that proves a message is ours is made here once and never leaves. A new one would mean every phone has to turn notifications on again.
      let keys = await ctx.storage.get("keys");
      if(!keys) {
        const pair = await crypto.subtle.generateKey({name:"ECDSA", namedCurve:"P-256"}, true, ["sign"]);
        keys = {own:await crypto.subtle.exportKey("jwk", pair.privateKey), open:b64(await crypto.subtle.exportKey("raw", pair.publicKey))};
        await ctx.storage.put("keys", keys);
      }
      this.open = keys.open; this.own = await crypto.subtle.importKey("jwk", keys.own, {name:"ECDSA", namedCurve:"P-256"}, false, ["sign"]); this.passes = new Map();
    });
  }
  key() { return this.open; }
  async pass(origin) { // RFC 8292. Reused for some hours, because Apple doesn't want a new one for every message
    const now = Date.now(), had = this.passes.get(origin); if(had && now - had.at < 6 * 3600000) return had.token;
    const head = [{typ:"JWT", alg:"ES256"}, {aud:origin, exp:Math.floor(now / 1000) + 12 * 3600, sub:this.env.CONTACT}].map(x => b64(enc.encode(JSON.stringify(x)))).join(".");
    const token = head + "." + b64(await crypto.subtle.sign({name:"ECDSA", hash:"SHA-256"}, this.own, enc.encode(head)));
    this.passes.set(origin, {at:now, token}); return token;
  }
  // "sent", "gone" when the phone turned it off, or "failed".
  async send(endpoint, body, keep = KEEP) {
    try {
      const res = await fetch(this.env.TEST_PUSH || endpoint, {method:"POST", redirect:"manual", signal:AbortSignal.timeout(10000), body:unb64(body),
        headers:{Authorization:`vapid t=${await this.pass(new URL(endpoint).origin)}, k=${this.open}`, "Content-Encoding":"aes128gcm", "Content-Type":"application/octet-stream", TTL:String(keep), Urgency:"high"}});
      await res.body?.cancel();
      if(res.ok) return "sent";
      console.warn("Not sent:", res.status); return res.status === 404 || res.status === 410 ? "gone" : "failed";
    } catch(e) { console.warn("Not sent:", e.name); return "failed"; }
  }
  // A new list takes the place of the old one.
  async on({endpoint, plan, hello, door}) {
    const known = this.sql.exec("SELECT 1 FROM doors WHERE endpoint = ?", endpoint).toArray().length;
    if(!known && !hello) return "new";
    if(!known && this.sql.exec("SELECT COUNT(*) AS n FROM doors").one().n >= MOST_PHONES) return "full";
    if(hello) { const went = await this.send(endpoint, hello); if(went !== "sent") { if(went === "gone") this.off(endpoint); return went; } }
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("INSERT OR REPLACE INTO doors VALUES (?, ?)", endpoint, Date.now()); this.sql.exec("DELETE FROM mail WHERE endpoint = ?", endpoint);
      plan.forEach(m => this.sql.exec("INSERT INTO mail VALUES (?, ?, ?)", endpoint, m.at, m.body));
      const last = door && this.sql.exec("SELECT last FROM knocks WHERE key = ?", door.key).toArray()[0]?.last || 0; this.shut(endpoint);
      if(door) { this.sql.exec("INSERT OR REPLACE INTO knocks VALUES (?, ?, ?)", door.key, endpoint, last); door.nudges.forEach(m => this.sql.exec("INSERT INTO nudges VALUES (?, ?, ?, ?)", endpoint, m.since, m.until, m.body)); }
    });
    await this.wait(); return "sent";
  }
  shut(endpoint) { this.sql.exec("DELETE FROM knocks WHERE endpoint = ?", endpoint); this.sql.exec("DELETE FROM nudges WHERE endpoint = ?", endpoint); }
  // Someone opened an app they picked. A message that comes minutes later is no use, so it is dropped after one.
  async knock(key) {
    const now = Date.now(), door = this.sql.exec("SELECT * FROM knocks WHERE key = ?", key).toArray()[0]; if(!door) return "unknown";
    if(now - door.last < BREATHER) return "quiet";
    const all = this.sql.exec("SELECT body FROM nudges WHERE endpoint = ? AND since <= ? AND until > ?", door.endpoint, now, now).toArray(); if(!all.length) return "quiet";
    this.sql.exec("UPDATE knocks SET last = ? WHERE key = ?", now, key);
    const went = await this.send(door.endpoint, all[Math.floor(Math.random() * all.length)].body, 60);
    if(went === "gone") this.off(door.endpoint); else if(went === "failed") this.sql.exec("UPDATE knocks SET last = 0 WHERE key = ?", key);
    return went;
  }
  off(endpoint) { this.shut(endpoint); this.sql.exec("DELETE FROM doors WHERE endpoint = ?", endpoint); this.sql.exec("DELETE FROM mail WHERE endpoint = ?", endpoint); }
  async wait() { // sleeps until the next message is due
    const {at} = this.sql.exec("SELECT MIN(at) AS at FROM mail").one();
    if(at) await this.ctx.storage.setAlarm(at); else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    const now = Date.now(), due = this.sql.exec("SELECT * FROM mail WHERE at <= ?", now).toArray();
    this.sql.exec("DELETE FROM mail WHERE at <= ?", now); // before sending, so an error can never send the same message twice
    this.sql.exec("DELETE FROM doors WHERE heard < ? AND endpoint NOT IN (SELECT endpoint FROM mail)", now - 90 * 86400000); // a phone nobody uses anymore
    await this.wait();
    for(const m of due) if(now - m.at < LATE && await this.send(m.endpoint, m.body) === "gone") this.off(m.endpoint);
  }
}

const KEY = /^[\w-]{22,64}$/;
function checked({endpoint, plan, hello, door}) {
  const to = new URL(endpoint), now = Date.now(), sealed = x => typeof x === "string" && x.length > 100 && x.length < 3000 && /^[\w-]+$/.test(x);
  if(to.protocol !== "https:" || to.port || to.username || endpoint.length > 1000 || !PUSH_HOSTS.some(x => x.test(to.hostname))) throw 0;
  if(!Array.isArray(plan) || plan.length > MOST_MESSAGES || hello !== undefined && !sealed(hello)) throw 0;
  if(!plan.every(m => Number.isInteger(m.at) && m.at > now - 60000 && m.at < now + AHEAD && sealed(m.body))) throw 0;
  if(door && !(KEY.test(door.key) && Array.isArray(door.nudges) && door.nudges.length <= MOST_NUDGES && door.nudges.every(m => Number.isInteger(m.since) && Number.isInteger(m.until) && m.until > m.since && m.until < now + AHEAD && sealed(m.body)))) throw 0;
  return {endpoint, plan, hello, door};
}
export default {
  async fetch(request, env) {
    const from = request.headers.get("Origin"), ours = env.ORIGINS.split(" ").includes(from), path = new URL(request.url).pathname;
    const answer = (status, data) => new Response(data ? JSON.stringify(data) : null, {status, headers:{"Cache-Control":"no-store", Vary:"Origin", ...(data ? {"Content-Type":"application/json"} : {}), ...(ours ? {"Access-Control-Allow-Origin":from, "Access-Control-Allow-Headers":"Content-Type", "Access-Control-Max-Age":"86400"} : {})}});
    const key = path.startsWith("/knock/") && path.slice(7); // Shortcuts on an iPhone calls this one, so it has no page behind it. The link itself is the secret
    if(key && KEY.test(key) && ["GET", "POST"].includes(request.method)) return answer(200, {said:await env.SENDER.get(env.SENDER.idFromName("all")).knock(key)});
    if(!ours) return answer(403);
    if(request.method === "OPTIONS") return answer(204);
    const sender = env.SENDER.get(env.SENDER.idFromName("all"));
    if(request.method === "GET" && path === "/key") return answer(200, {key:await sender.key()});
    if(request.method !== "POST" || !["/on", "/off"].includes(path)) return answer(404);
    let data; try { const text = await request.text(); if(text.length > 64000) throw 0; data = JSON.parse(text); if(path === "/on") data = checked(data); else if(typeof data.endpoint !== "string") throw 0; } catch(e) { return answer(400, {said:"wrong"}); }
    if(path === "/off") { await sender.off(data.endpoint); return answer(200, {said:"off"}); }
    const said = await sender.on(data); return answer({sent:200, new:409, full:403}[said] || 502, {said});
  },
};
