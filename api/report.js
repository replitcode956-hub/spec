import { json } from "../lib/http.js";
import { cookie, readCookie, readSession } from "../lib/session.js";
import { ALLOWED, hasBadLanguage, isSpam } from "../lib/language.js";
import { anonymousKey, dailyUse } from "../lib/limits.js";
import { readList, readPublic } from "../lib/settings.js";

const COOLDOWN_MS = 60_000;
const YEAR = 365 * 24 * 60 * 60;
const MAIN_SITE = "https://spec.ladder71963.workers.dev";
const UNAVAILABLE = "Reports are unavailable right now. Please try again later.";
const inFlight = new Set();
const lastSent = new Map();

export async function POST(request, env) {
  const open = await readPublic(env).then((settings) => settings.showReport && !settings.maintenance, () => true);
  if (!open) return json({ error: "Reports are closed right now." }, 403);

  const webhook = process.env.DISCORD_WEBHOOK_URL;
  if (!webhook) return json({ error: "Reports are not set up yet." }, 503);

  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Forbidden." }, 403);

  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Invalid request." }, 415);

  const raw = await request.text();
  if (raw.length > 8000) return json({ error: "Report is too long." }, 413);
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const kind = data?.kind === "suggestion" ? "Suggestion" : "Bug report";
  const message = typeof data?.message === "string" ? data.message.replace(/\r\n/g, "\n").trim() : "";
  if (data?.website) return json({ ok: true });
  if (message.length < 10 || message.length > 1500) {
    return json({ error: "Write between 10 and 1500 characters." }, 400);
  }
  if (!ALLOWED.test(message)) return json({ error: "Use only letters, numbers, spaces and , . / ? !" }, 400);
  if (hasBadLanguage(message)) return json({ error: "Please remove the bad language and send again." }, 400);

  if (isSpam(message)) return json({ error: "That looks like spam or code. Describe the problem in plain words." }, 400);
  const earlier = env?.STORE ? await readList(env, "reports").catch(() => null) : [];
  if (!earlier) return json({ error: UNAVAILABLE }, 503);
  if (earlier.some((report) => report.message.toLowerCase() === message.toLowerCase())) {
    return json({ error: "That has already been sent." }, 409);
  }

  const account = (() => { try { return readSession(request); } catch { return null; } })();
  if (account && env?.DB && (await env.DB.prepare("SELECT 1 FROM blocked WHERE user_id = ?").bind(account.id).first())) {
    return json({ error: "You cannot send reports." }, 403);
  }

  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  let user = null;
  try { user = readSession(request); } catch {  }

  const headers = {};
  let anonymous = null;
  let daily = null;
  if (!user) {
    if (!env?.STORE) return json({ error: `Log in to send a report, or use ${MAIN_SITE}` }, 401);
    anonymous = anonymousKey(address);
    const used = await env.STORE.get(anonymous).then((value) => ({ value }), () => null);
    if (!used) return json({ error: UNAVAILABLE }, 503);
    if (readCookie(request, "reported") || inFlight.has(anonymous) || used.value) {
      return json({ error: "You have used your one report. Log in with Discord to send more." }, 403);
    }
  } else if (env?.STORE) {
    daily = await dailyUse(env.STORE, user.id).catch(() => null);
    if (!daily) return json({ error: UNAVAILABLE }, 503);
    if (daily.full) return json({ error: "You have reached today's limit. Try again tomorrow." }, 429);
  }

  const sender = user?.id || address;
  const now = Date.now();
  if (now - (lastSent.get(sender) || 0) < COOLDOWN_MS) return json({ error: "Wait a minute before sending again." }, 429);
  if (lastSent.size > 1000) lastSent.clear();
  lastSent.set(sender, now);
  if (anonymous) inFlight.add(anonymous);

  const author = user ? `${user.name} (<@${user.id}>)` : "Anonymous";

  try {
    const response = await fetch(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: `**${kind}** from ${author}\n${message}`, allowed_mentions: { parse: [] } }),
    });
    if (!response.ok) throw new Error();
    if (anonymous) {
      await env.STORE.put(anonymous, "1").catch(() => {});
      headers["set-cookie"] = cookie("reported", "1", YEAR);
    }
    await daily?.add().catch(() => {});
  } catch {
    lastSent.delete(sender);
    return json({ error: "Could not send. Try again later." }, 502);
  } finally {
    inFlight.delete(anonymous);
  }
  if (env?.STORE) {
    try {
      const reports = await readList(env, "reports");
      const entry = { id: crypto.randomUUID(), at: new Date().toISOString(), kind, name: user?.name || "Anonymous", message };
      await env.STORE.put("reports", JSON.stringify([entry, ...reports].slice(0, 50)));
    } catch {  }
  }
  return json({ ok: true }, 200, headers);
}
