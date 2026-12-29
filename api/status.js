import { json } from "../lib/http.js";
import { readSession } from "../lib/session.js";
import { isAdmin } from "../lib/admin.js";

// Stored in Cloudflare KV (binding STORE). Hosts without it report that it is not set up.
// Hosts without the storage (Vercel) show what was saved on the Cloudflare site.
const SOURCE = "https://spec.ladder71963.workers.dev/api/status";

export async function GET(request, env) {
  if (!env?.STORE) {
    try {
      const response = await fetch(SOURCE);
      if (!response.ok) throw new Error();
      const { status, announcement } = await response.json();
      return json({ status, announcement });
    } catch {
      return json({ error: "Status unavailable." }, 502);
    }
  }
  return json((await env.STORE.get("site", "json")) || { status: "", announcement: "" });
}

export async function POST(request, env) {
  if (!env?.STORE) return json({ error: "Not set up on this host." }, 503);
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Forbidden." }, 403);
  let user = null;
  try { user = readSession(request); } catch { /* login not configured */ }
  if (!isAdmin(user)) return json({ error: "You are not an admin." }, 403);

  let data;
  try {
    data = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const { status, announcement } = data || {};
  if (typeof status !== "string" || typeof announcement !== "string" || status.length > 100 || announcement.length > 500) {
    return json({ error: "Status is limited to 100 characters and the announcement to 500." }, 400);
  }
  await env.STORE.put("site", JSON.stringify({ status: status.trim(), announcement: announcement.trim() }));
  return json({ ok: true });
}
