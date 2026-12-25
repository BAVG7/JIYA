// The small sender behind the notifications. It runs at Cloudflare, so nobody's computer has to be on.
// All it knows about a phone: the address Apple or Google gave it for notifications, which journal to open, two times and a time zone. Never a name, never a word from a journal.
// Whoever has the address of a phone can change or remove it, and only that phone and the push service know it. A phone is only kept after its push service took a first message.
import {DurableObject} from "cloudflare:workers";

const PAGES = ["index", "maya", "teen"], MOST = 50;
const PUSH_HOSTS = [/^[a-z0-9.-]+\.push\.apple\.com$/, /^fcm\.googleapis\.com$/]; // Apple, and Google for Chrome. Nothing else, so nobody can make this call other sites
const SPAN = {morning:["04:00", "11:59"], night:["17:00", "23:59"]};
const KEEP = 2 * 3600, LATE = 2 * 3600000; // a morning message that can't arrive within two hours is dropped: nobody needs "good morning" at noon

// Whatever day it was, these fit: nobody missed anything, nothing is late, and nothing private is on the screen of a phone on a table.
const SAYS = {
  morning:["Good morning", ["The sun's up. How did you sleep?", "What would make today a good one?", "One sentence is enough to start the day.", "How does your body feel this morning?", "A new day. What matters to you in it?", "Take a breath. I'm here when you want to talk.", "What's the first thing on your mind?"]],
  night:["Good evening", ["How was today?", "What was the best part of today?", "Anything you'd like to put down before you sleep?", "The day can rest now. So can you.", "What's one small thing you're thankful for?", "Is there something you'd like to let go of?", "What made you smile today?"]],
};
const WELCOME = {title:"Notifications are on", body:"This is how I'll say hello."};

const enc = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; parts.forEach(p => { out.set(p, at); at += p.length; }); return out; };
const CURVE = {name:"ECDH", namedCurve:"P-256"};

async function derive(secret, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({name:"HKDF", hash:"SHA-256", salt, info}, key, length * 8));
}
// RFC 8291: only the phone that made these keys can read the result. Apple and Google can't.
export async function encrypt(message, p256dh, auth) {
  const phone = unb64(p256dh), pair = await crypto.subtle.generateKey(CURVE, true, ["deriveBits"]), ours = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH", public:await crypto.subtle.importKey("raw", phone, CURVE, false, [])}, pair.privateKey, 256));
  const secret = await derive(shared, unb64(auth), join(enc.encode("WebPush: info\0"), phone, ours), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", await derive(secret, salt, enc.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM", iv:await derive(secret, salt, enc.encode("Content-Encoding: nonce\0"), 12)}, key, join(enc.encode(message), [2])));
  return join(salt, [0, 0, 16, 0], [ours.length], ours, sealed);
}

// ─── Time ───
const clocks = new Map();
function wallClock(at, zone) { // what the clock on the wall says there, as if it were UTC
  if(!clocks.has(zone)) clocks.set(zone, new Intl.DateTimeFormat("en-US", {timeZone:zone, hourCycle:"h23", year:"numeric", month:"numeric", day:"numeric", hour:"numeric", minute:"numeric", second:"numeric"}));
  const p = Object.fromEntries(clocks.get(zone).formatToParts(at).map(x => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
// The next moment after `after` that a clock in that time zone says "HH:MM", also when summer time starts or ends in between.
export function nextTime(time, zone, after) {
  const [hour, minute] = time.split(":").map(Number), here = new Date(wallClock(after, zone));
  for(let day = 0; day < 3; day++) {
    const wanted = Date.UTC(here.getUTCFullYear(), here.getUTCMonth(), here.getUTCDate() + day, hour, minute);
    let at = wanted; for(let i = 0; i < 2; i++) at -= wallClock(at, zone) - wanted;
    if(at > after) return at;
  }
}
const lineFor = (kind, at) => { const [title, lines] = SAYS[kind]; return {title, body:lines[Math.floor(at / 86400000) % lines.length]}; };

// ─── The one place that remembers ───
export class Sender extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS phones (endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, page TEXT, morning TEXT, night TEXT, zone TEXT, morningAt INTEGER, nightAt INTEGER)");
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
  async send(phone, {title, body}) {
    try {
      const says = JSON.stringify({web_push:8030, notification:{title, body, navigate:this.env.HOME + phone.page + ".html", lang:"en-US", tag:"jiya"}}), origin = new URL(phone.endpoint).origin;
      const res = await fetch(this.env.TEST_PUSH || phone.endpoint, {method:"POST", redirect:"manual", signal:AbortSignal.timeout(10000), body:await encrypt(says, phone.p256dh, phone.auth),
        headers:{Authorization:`vapid t=${await this.pass(origin)}, k=${this.open}`, "Content-Encoding":"aes128gcm", "Content-Type":"application/octet-stream", TTL:String(KEEP), Urgency:"high"}});
      await res.body?.cancel();
      if(res.ok) return "sent";
      console.warn("Not sent:", res.status); return res.status === 404 || res.status === 410 ? "gone" : "failed";
    } catch(e) { console.warn("Not sent:", e.name); return "failed"; }
  }
  async on(phone, hello) {
    const known = this.sql.exec("SELECT 1 FROM phones WHERE endpoint = ?", phone.endpoint).toArray().length;
    if(!known && this.sql.exec("SELECT COUNT(*) AS n FROM phones").one().n >= MOST) return "full";
    if(!known || hello) { const went = await this.send(phone, WELCOME); if(went !== "sent") { if(went === "gone") this.off(phone.endpoint); return went; } }
    const now = Date.now(), next = time => time ? nextTime(time, phone.zone, now) : null;
    this.sql.exec("INSERT OR REPLACE INTO phones VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", phone.endpoint, phone.p256dh, phone.auth, phone.page, phone.morning, phone.night, phone.zone, next(phone.morning), next(phone.night));
    await this.wait(); return "sent";
  }
  off(endpoint) { this.sql.exec("DELETE FROM phones WHERE endpoint = ?", endpoint); }
  async wait() { // sleeps until the next message is due
    const {at} = this.sql.exec("SELECT MIN(MIN(IFNULL(morningAt, 9e15), IFNULL(nightAt, 9e15))) AS at FROM phones").one();
    if(at && at < 9e15) await this.ctx.storage.setAlarm(at); else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    const now = Date.now(), due = [];
    for(const phone of this.sql.exec("SELECT * FROM phones").toArray()) for(const kind of ["morning", "night"]) {
      const at = phone[kind + "At"]; if(!at || at > now) continue;
      this.sql.exec(`UPDATE phones SET ${kind}At = ? WHERE endpoint = ?`, nextTime(phone[kind], phone.zone, now), phone.endpoint); // first the next one, so an error can never send the same message twice
      if(now - at < LATE) due.push([phone, kind, at]);
    }
    await this.wait();
    for(const [phone, kind, at] of due) if(await this.send(phone, lineFor(kind, at)) === "gone") this.off(phone.endpoint);
  }
}

// ─── What the journals ask ───
async function checked(data) {
  const {endpoint, p256dh, auth, page, zone} = data, time = kind => { const t = data[kind]; if(t === null || t === undefined) return null; if(!/^\d\d:\d\d$/.test(t) || t < SPAN[kind][0] || t > SPAN[kind][1] || t.slice(3) > "59") throw 0; return t; };
  const to = new URL(endpoint); if(to.protocol !== "https:" || to.port || to.username || endpoint.length > 1000 || !PUSH_HOSTS.some(x => x.test(to.hostname))) throw 0;
  if(!PAGES.includes(page) || typeof zone !== "string" || zone.length > 60 || unb64(auth).length !== 16) throw 0;
  await crypto.subtle.importKey("raw", unb64(p256dh), CURVE, false, []); wallClock(0, zone);
  return {endpoint, p256dh, auth, page, zone, morning:time("morning"), night:time("night")};
}
export default {
  async fetch(request, env) {
    const from = request.headers.get("Origin"), ours = env.ORIGINS.split(" ").includes(from), path = new URL(request.url).pathname;
    const answer = (status, data) => new Response(data ? JSON.stringify(data) : null, {status, headers:{"Cache-Control":"no-store", Vary:"Origin", ...(data ? {"Content-Type":"application/json"} : {}), ...(ours ? {"Access-Control-Allow-Origin":from, "Access-Control-Allow-Headers":"Content-Type", "Access-Control-Max-Age":"86400"} : {})}});
    if(!ours) return answer(403);
    if(request.method === "OPTIONS") return answer(204);
    const sender = env.SENDER.get(env.SENDER.idFromName("all"));
    if(request.method === "GET" && path === "/key") return answer(200, {key:await sender.key()});
    if(request.method !== "POST" || !["/on", "/off"].includes(path)) return answer(404);
    let data; try { const text = await request.text(); if(text.length > 4000) throw 0; data = JSON.parse(text); if(path === "/on") { const phone = await checked(data); data = {phone, hello:data.hello === true}; } else if(typeof data.endpoint !== "string") throw 0; } catch(e) { return answer(400, {said:"wrong"}); }
    if(path === "/off") { await sender.off(data.endpoint); return answer(200, {said:"off"}); }
    const said = await sender.on(data.phone, data.hello); return answer(said === "sent" ? 200 : said === "full" ? 403 : 502, {said});
  },
};
