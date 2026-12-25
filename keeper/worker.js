// The small helper that keeps the Google sign-in alive, so nobody has to reconnect their backup every hour. It runs at Cloudflare, so nobody's computer has to be on.
// Google only renews a sign-in for whoever knows the password of this app, and that password can't be in a public page. So this holds the password, and nothing else.
// The lasting key of a person stays on their own phone. It passes through here to be renewed and is never kept or written down. The journal itself never comes here: it goes from the phone to Google.
const TURNS = {
  "/start": d => ({grant_type:"authorization_code", code:text(d.code)}), // after someone said yes at Google
  "/renew": d => ({grant_type:"refresh_token", refresh_token:text(d.key)}), // every hour or so, by itself
};
const text = value => { if(typeof value !== "string" || !value || value.length > 2048) throw 0; return value; };

async function askGoogle(env, about) {
  const res = await fetch((env.TEST_GOOGLE || "https://oauth2.googleapis.com") + "/token", {method:"POST", body:new URLSearchParams({client_id:env.CLIENT_ID, client_secret:env.GOOGLE_SECRET.trim(), ...about}), signal:AbortSignal.timeout(10000)});
  return {ok:res.ok, busy:res.status >= 500 || res.status === 429, data:await res.json().catch(() => ({}))};
}

export default {
  async fetch(request, env) {
    const from = request.headers.get("Origin"), ours = env.ORIGINS.split(" ").includes(from), path = new URL(request.url).pathname;
    const answer = (status, data) => new Response(data ? JSON.stringify(data) : null, {status, headers:{"Cache-Control":"no-store", Vary:"Origin", ...(data ? {"Content-Type":"application/json"} : {}),
      ...(ours ? {"Access-Control-Allow-Origin":from, "Access-Control-Allow-Methods":"GET, POST", "Access-Control-Allow-Headers":"Content-Type, X-Requested-With", "Access-Control-Max-Age":"86400"} : {})}});
    if(!ours) return answer(403);
    if(request.method === "OPTIONS") return answer(204);
    if(request.method === "GET" && path === "/ready") return answer(200, {ready:!!env.GOOGLE_SECRET});
    if(request.method !== "POST" || !["/start", "/renew", "/forget"].includes(path)) return answer(404);
    if(request.headers.get("X-Requested-With") !== "XmlHttpRequest") return answer(403);
    let data, about; try { const body = await request.text(); if(body.length > 8000) throw 0; data = JSON.parse(body); about = path === "/forget" ? {token:text(data.key)} : TURNS[path](data); } catch(e) { return answer(400, {said:"wrong"}); }
    if(!env.GOOGLE_SECRET) return answer(503, {said:"broken"});
    try {
      if(path === "/forget") { await fetch((env.TEST_GOOGLE || "https://oauth2.googleapis.com") + "/revoke", {method:"POST", body:new URLSearchParams(about), signal:AbortSignal.timeout(10000)}); return answer(200, {said:"forgotten"}); }
      // A code belongs to the window it came from. Google knows that window as "postmessage", or by the address of the page.
      let got = await askGoogle(env, path === "/start" ? {...about, redirect_uri:"postmessage"} : about);
      if(path === "/start" && got.data.error === "redirect_uri_mismatch") got = await askGoogle(env, {...about, redirect_uri:from});
      if(got.ok && got.data.access_token) return answer(200, {access_token:got.data.access_token, expires_in:got.data.expires_in, ...(got.data.refresh_token ? {key:got.data.refresh_token} : {})});
      // "gone": this key or code doesn't work anymore, so the person has to say yes again. "broken": something is wrong with this helper itself. "busy": try again later.
      return got.busy ? answer(502, {said:"busy"}) : got.data.error === "invalid_grant" ? answer(401, {said:"gone"}) : answer(503, {said:"broken", why:/^[a-z_]{1,40}$/.test(got.data.error) ? got.data.error : "unknown"});
    } catch(e) { return answer(502, {said:"busy"}); }
  },
};
