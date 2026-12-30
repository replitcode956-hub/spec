import { cookie, createSession, readCookie, redirect } from "../../lib/session.js";
import { json } from "../../lib/http.js";

const WEEK = 7 * 24 * 60 * 60;

export async function GET(request) {
  const { DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, SITE_URL } = process.env;
  if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET || !SITE_URL) return json({ error: "Login is not set up yet." }, 503);

  const query = new URL(request.url).searchParams;
  const code = query.get("code");
  const state = query.get("state");
  const clearState = cookie("oauth_state", "", 0);
  if (!code || !state || state !== readCookie(request, "oauth_state")) return redirect("/", [clearState]);

  try {
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: new URL("/api/auth/callback", SITE_URL).href,
      }),
    });
    if (!tokenResponse.ok) throw new Error("token");
    const { access_token } = await tokenResponse.json();

    const userResponse = await fetch("https://discord.com/api/v10/users/@me", {
      headers: { authorization: `Bearer ${access_token}` },
    });
    if (!userResponse.ok) throw new Error("user");
    const { id, username, global_name, avatar } = await userResponse.json();

    const session = createSession({ id, name: global_name || username, avatar }, WEEK);
    const pages = { admin: "/admin", sales: "/admin/sales", community: "/admin/community", dashboard: "/dashboard/", ticket: "/ticket/", buy: "/buy/", team: "/team/", docs: "/docs/", info: "/info/", terms: "/terms/" };
    const next = readCookie(request, "next");
    const target = Object.hasOwn(pages, next) ? pages[next] : "/";
    return redirect(target, [clearState, cookie("next", "", 0), cookie("session", session, WEEK)]);
  } catch {
    return redirect("/", [clearState]);
  }
}
