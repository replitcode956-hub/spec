import { json } from "../../lib/http.js";
import { currentAdmin } from "../../lib/admin.js";
import { readList } from "../../lib/settings.js";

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
    await env.STORE.put("hidden-vouches", JSON.stringify(hidden.slice(0, 200)));
    // Clears this data centre's copy; others expire within 5 minutes.
    await globalThis.caches?.default.delete(new Request(`${origin}/api/vouches`));
    return json({ ok: true });
  }

  return json({ error: "Unknown action." }, 400);
}
