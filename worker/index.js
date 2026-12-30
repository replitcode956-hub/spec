import * as release from "../api/release.js";
import * as releases from "../api/releases.js";
import * as vouches from "../api/vouches.js";
import * as status from "../api/status.js";
import * as adminSettings from "../lib/admin-api/settings.js";
import * as adminActions from "../lib/admin-api/actions.js";
import * as adminMe from "../lib/admin-api/me.js";
import adminPage from "../lib/admin-page.js";
import * as shop from "../lib/shop.js";
import salesPage from "../lib/sales-page.js";
import communityPage from "../lib/community-page.js";
import * as extra from "../lib/community.js";
import { maintenancePage } from "../lib/maintenance-page.js";
import { readPublic } from "../lib/settings.js";
import { isAdmin } from "../lib/admin.js";
import { readSession, redirect } from "../lib/session.js";
import { HEADERS, policy } from "../lib/security.js";
import * as discord from "../api/discord.js";
import * as report from "../api/report.js";
import * as login from "../api/auth/login.js";
import * as callback from "../api/auth/callback.js";
import * as me from "../api/auth/me.js";
import * as logout from "../api/auth/logout.js";
import { json } from "../lib/http.js";
import { network } from "../lib/limits.js";

const routes = {
  "/api/vouches": vouches,
  "/api/status": status,
  "/api/admin/me": adminMe,
  "/api/admin/actions": adminActions,
  "/api/admin/settings": adminSettings,
  "/api/release": release,
  "/api/releases": releases,
  "/api/discord": discord,
  "/api/report": report,
  "/api/auth/login": login,
  "/api/auth/callback": callback,
  "/api/auth/me": me,
  "/api/auth/logout": logout,
  "/api/shop": shop.info,
  "/api/me/dashboard": shop.dashboard,
  "/api/tickets": shop.tickets,
  "/api/tickets/messages": shop.messages,
  "/api/admin/sales": shop.sales,
  "/api/admin/community": extra.community,
  "/api/codes": extra.applyCode,
  "/api/giveaways": extra.giveaways,
  "/api/team": extra.team,
};
const cacheable = new Set(["/api/vouches", "/api/release", "/api/releases", "/api/discord"]);

function admin(request, env, origin, page, next) {
  let user = null;
  try { user = readSession(request); } catch {}
  if (!user) return redirect(`/api/auth/login?next=${next}`);
  if (!isAdmin(user)) return env.ASSETS.fetch(new Request(`${origin}/not-found`));
  const nonce = crypto.randomUUID().replaceAll("-", "");
  return new Response(page.replace("<script>", `<script nonce="${nonce}">`), {
    headers: {
      ...HEADERS,
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": policy(`'self' 'nonce-${nonce}'`),
    },
  });
}

async function shutdownPage(request, env) {
  const settings = await readPublic(env).catch(() => null);
  if (!settings?.maintenance) return null;
  try { if (isAdmin(readSession(request))) return null; } catch {}
  return new Response(maintenancePage(settings.maintenanceMessage), {
    status: 503,
    headers: {
      ...HEADERS,
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": "60",
      "content-security-policy": policy(),
    },
  });
}

function secured(response) {
  const copy = new Response(response.body, response);
  for (const [name, value] of Object.entries(HEADERS)) copy.headers.set(name, value);
  return copy;
}

async function tooMany(request, env) {
  const address = request.headers.get("cf-connecting-ip");
  if (!env?.LIMITER || !address) return null;
  const { success } = await env.LIMITER.limit({ key: network(address) }).catch(() => ({ success: true }));
  return success ? null : json({ error: "Too many requests. Wait a minute and try again." }, 429, { "retry-after": "60" });
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const api = pathname.startsWith("/api/");
    let response;
    try {
      response = (await tooMany(request, env)) || (await handle(request, env, ctx));
    } catch (error) {
      console.error(error);
      response = json({ error: "Something went wrong. Please try again." }, 500);
    }
    return api ? secured(response) : response;
  },
};

async function handle(request, env, ctx) {
  const { pathname, origin } = new URL(request.url);
  if (pathname === "/admin" || pathname === "/admin/") return admin(request, env, origin, adminPage, "admin");
  if (pathname === "/admin/sales" || pathname === "/admin/sales/") return admin(request, env, origin, salesPage, "sales");
  if (pathname === "/admin/community" || pathname === "/admin/community/") return admin(request, env, origin, communityPage, "community");
  const route = Object.hasOwn(routes, pathname) ? routes[pathname] : null;
  if (!route) {
    if (pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    return (await shutdownPage(request, env)) || env.ASSETS.fetch(request);
  }
  const method = request.method === "HEAD" ? "GET" : request.method;
  const handler = route[method];
  if (!handler) return new Response("Method not allowed", { status: 405 });

  const headers = new Headers(request.headers);
  headers.set("x-forwarded-for", request.headers.get("cf-connecting-ip") || "unknown");
  const incoming = new Request(request, { headers });

  if (method !== "GET" || !cacheable.has(pathname)) return handler(incoming, env, ctx);

  const key = new Request(origin + pathname);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const response = await handler(incoming, env, ctx);
  if (response.ok) ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
}
