import { json } from "../http.js";
import { currentAdmin } from "../admin.js";
import { keep, readList } from "../settings.js";

export async function POST(request, env) {
  const { origin } = new URL(request.url);
  if (request.headers.get("origin") !== origin) return json({ error: "Forbidden." }, 403);
  if (!currentAdmin(request)) return json({ error: "You are not an admin." }, 403);
  if (!env?.STORE) return json({ error: "Not set up on this host." }, 503);

  let data;
  try {
    data = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  try {
    if (data?.action === "deleteReport" && typeof data.id === "string") {
      const reports = await readList(env, "reports");
      await env.STORE.put("reports", JSON.stringify(reports.filter((report) => report.id !== data.id)));
      return json({ ok: true });
    }

    if ((data?.action === "hideVouch" || data?.action === "showVouch") && typeof data.date === "string" && data.date.length <= 40) {
      const hidden = (await readList(env, "hidden-vouches")).filter((vouch) => vouch.date !== data.date);
      if (data.action === "hideVouch") {
        hidden.unshift({ date: data.date, name: String(data.name || "").slice(0, 80), text: String(data.text || "").slice(0, 300) });
      }
      const stored = hidden.slice(0, 200);
      await env.STORE.put("hidden-vouches", JSON.stringify(stored));
      keep("hidden-vouches", stored);
      await globalThis.caches?.default.delete(new Request(`${origin}/api/vouches`));
      return json({ ok: true });
    }
  } catch {
    return json({ error: "Storage is unavailable right now. Cloudflare's free daily limit resets at 00:00 UTC." }, 503);
  }

  return json({ error: "Unknown action." }, 400);
}
