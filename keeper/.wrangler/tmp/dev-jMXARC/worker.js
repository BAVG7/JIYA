var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var TURNS = {
  "/start": /* @__PURE__ */ __name((d) => ({ grant_type: "authorization_code", code: text(d.code) }), "/start"),
  // after someone said yes at Google
  "/renew": /* @__PURE__ */ __name((d) => ({ grant_type: "refresh_token", refresh_token: text(d.key) }), "/renew")
  // every hour or so, by itself
};
var text = /* @__PURE__ */ __name((value) => {
  if (typeof value !== "string" || !value || value.length > 2048) throw 0;
  return value;
}, "text");
async function askGoogle(env, about) {
  const res = await fetch((env.TEST_GOOGLE || "https://oauth2.googleapis.com") + "/token", { method: "POST", body: new URLSearchParams({ client_id: env.CLIENT_ID, client_secret: env.GOOGLE_SECRET.trim(), ...about }), signal: AbortSignal.timeout(1e4) });
  return { ok: res.ok, busy: res.status >= 500 || res.status === 429, data: await res.json().catch(() => ({})) };
}
__name(askGoogle, "askGoogle");
var worker_default = {
  async fetch(request, env) {
    const from = request.headers.get("Origin"), ours = env.ORIGINS.split(" ").includes(from), path = new URL(request.url).pathname;
    const answer = /* @__PURE__ */ __name((status, data2) => new Response(data2 ? JSON.stringify(data2) : null, { status, headers: {
      "Cache-Control": "no-store",
      Vary: "Origin",
      ...data2 ? { "Content-Type": "application/json" } : {},
      ...ours ? { "Access-Control-Allow-Origin": from, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type, X-Requested-With", "Access-Control-Max-Age": "86400" } : {}
    } }), "answer");
    if (!ours) return answer(403);
    if (request.method === "OPTIONS") return answer(204);
    if (request.method === "GET" && path === "/ready") return answer(200, { ready: !!env.GOOGLE_SECRET });
    if (request.method !== "POST" || !["/start", "/renew", "/forget"].includes(path)) return answer(404);
    if (request.headers.get("X-Requested-With") !== "XmlHttpRequest") return answer(403);
    let data, about;
    try {
      const body = await request.text();
      if (body.length > 8e3) throw 0;
      data = JSON.parse(body);
      about = path === "/forget" ? { token: text(data.key) } : TURNS[path](data);
    } catch (e) {
      return answer(400, { said: "wrong" });
    }
    if (!env.GOOGLE_SECRET) return answer(503, { said: "broken" });
    try {
      if (path === "/forget") {
        await fetch((env.TEST_GOOGLE || "https://oauth2.googleapis.com") + "/revoke", { method: "POST", body: new URLSearchParams(about), signal: AbortSignal.timeout(1e4) });
        return answer(200, { said: "forgotten" });
      }
      let got = await askGoogle(env, path === "/start" ? { ...about, redirect_uri: "postmessage" } : about);
      if (path === "/start" && got.data.error === "redirect_uri_mismatch") got = await askGoogle(env, { ...about, redirect_uri: from });
      if (got.ok && got.data.access_token) return answer(200, { access_token: got.data.access_token, expires_in: got.data.expires_in, ...got.data.refresh_token ? { key: got.data.refresh_token } : {} });
      return got.busy ? answer(502, { said: "busy" }) : got.data.error === "invalid_grant" ? answer(401, { said: "gone" }) : answer(503, { said: "broken", why: /^[a-z_]{1,40}$/.test(got.data.error) ? got.data.error : "unknown" });
    } catch (e) {
      return answer(502, { said: "busy" });
    }
  }
};

// C:/Users/Jimmy/AppData/Local/Temp/claude/s/910192187989/scratchpad/push/tools/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// C:/Users/Jimmy/AppData/Local/Temp/claude/s/910192187989/scratchpad/push/tools/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-By76R5/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// C:/Users/Jimmy/AppData/Local/Temp/claude/s/910192187989/scratchpad/push/tools/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-By76R5/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
