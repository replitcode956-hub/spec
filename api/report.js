import { json } from "../lib/http.js";
import { readSession } from "../lib/session.js";
import { readList, readPublic } from "../lib/settings.js";

const COOLDOWN_MS = 60_000;
// Best effort only: each server instance keeps its own map.
const lastSent = new Map();

export async function POST(request, env) {
  // Admins can close the form. If the setting cannot be read, the form stays open.
  const open = await readPublic(env).then((settings) => settings.showReport, () => true);
  if (!open) return json({ error: "Reports are closed right now." }, 403);

  const webhook = process.env.DISCORD_WEBHOOK_URL;
  if (!webhook) return json({ error: "Reports are not set up yet." }, 503);

  // Only accept the form on this site.
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Forbidden." }, 403);

  const raw = await request.text();
  if (raw.length > 8000) return json({ error: "Report is too long." }, 413);
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const kind = data?.kind === "suggestion" ? "Suggestion" : "Bug report";
  const message = typeof data?.message === "string" ? data.message.trim() : "";
  if (data?.website) return json({ ok: true }); // hidden field that only bots fill
  if (message.length < 10 || message.length > 1500) {
    return json({ error: "Write between 10 and 1500 characters." }, 400);
  }

  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const now = Date.now();
  if (now - (lastSent.get(address) || 0) < COOLDOWN_MS) return json({ error: "Wait a minute before sending again." }, 429);
  if (lastSent.size > 1000) lastSent.clear();
  lastSent.set(address, now);

  let user = null;
  try { user = readSession(request); } catch { /* login not configured */ }
  const author = user ? `${user.name} (<@${user.id}>)` : "Anonymous";

  try {
    const response = await fetch(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // allowed_mentions stops a report from pinging anyone.
      body: JSON.stringify({ content: `**${kind}** from ${author}\n${message}`, allowed_mentions: { parse: [] } }),
    });
    if (!response.ok) throw new Error();
  } catch {
    lastSent.delete(address);
    return json({ error: "Could not send. Try again later." }, 502);
  }
  // Keep a copy for the admin inbox. The report is already sent, so a storage error is ignored.
  if (env?.STORE) {
    try {
      const reports = await readList(env, "reports");
      const entry = { id: crypto.randomUUID(), at: new Date().toISOString(), kind, name: user?.name || "Anonymous", message };
      await env.STORE.put("reports", JSON.stringify([entry, ...reports].slice(0, 50)));
    } catch { /* inbox copy only */ }
  }
  return json({ ok: true });
}
