import { randomBytes } from "node:crypto";
import { cookie, redirect } from "../../lib/session.js";
import { json } from "../../lib/http.js";

export function GET(request) {
  const { DISCORD_CLIENT_ID, SITE_URL } = process.env;
  if (!DISCORD_CLIENT_ID || !SITE_URL) return json({ error: "Login is not set up yet." }, 503);
  const state = randomBytes(24).toString("base64url");
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: new URL("/api/auth/callback", SITE_URL).href,
    response_type: "code",
    scope: "identify",
    state,
  });
  const wanted = request && new URL(request.url).searchParams.get("next");
  const next = ["admin", "sales", "community", "dashboard", "ticket", "buy", "team", "docs", "info", "terms"].includes(wanted) ? wanted : "";
  return redirect(url.href, [cookie("oauth_state", state, 600), cookie("next", next, next ? 600 : 0)]);
}
