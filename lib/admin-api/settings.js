import { json } from "../http.js";
import { currentAdmin } from "../admin.js";
import { keep, readList, readStored } from "../settings.js";

const UNAVAILABLE = "Storage is unavailable right now. Cloudflare's free daily limit resets at 00:00 UTC.";

export async function GET(request, env) {
  if (!currentAdmin(request)) return json({ error: "You are not an admin." }, 403);
  if (!env?.STORE) return json({ error: "Not set up on this host." }, 503);
  try {
    return json({
      ...(await readStored(env)),
      reports: await readList(env, "reports"),
      hiddenVouches: await readList(env, "hidden-vouches"),
      canPost: Boolean(process.env.ANNOUNCE_WEBHOOK_URL),
    });
  } catch {
    return json({ error: UNAVAILABLE }, 503);
  }
}

export async function POST(request, env) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Forbidden." }, 403);
  const user = currentAdmin(request);
  if (!user) return json({ error: "You are not an admin." }, 403);
  if (!env?.STORE) return json({ error: "Not set up on this host." }, 503);

  let data;
  try {
    data = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const limits = { status: 100, announcement: 500, linkUrl: 300, linkText: 40, expires: 30, tagline: 120, gameVersion: 40, maintenanceMessage: 200, termsIncluded: 1500, termsRefunds: 1500 };
  const next = {};
  for (const [key, limit] of Object.entries(limits)) {
    const value = data?.[key] ?? "";
    if (typeof value !== "string" || value.length > limit) return json({ error: `${key} is too long or invalid.` }, 400);
    next[key] = value.trim();
  }
  if (next.linkUrl && !/^https:\/\/[^\s]+$/.test(next.linkUrl)) return json({ error: "The link must start with https://" }, 400);
  if (next.expires && Number.isNaN(Date.parse(next.expires))) return json({ error: "The end time is not valid." }, 400);
  for (const key of ["pauseDownload", "showVouches", "showReport", "maintenance"]) next[key] = data[key] === true;

  const idleDays = Number(data.idleDays ?? 3);
  if (!Number.isInteger(idleDays) || idleDays < 0 || idleDays > 30) return json({ error: "Idle days must be a whole number from 0 to 30." }, 400);
  next.idleDays = idleDays;

  const entry = { at: new Date().toISOString(), by: user.name, status: next.status, announcement: next.announcement, maintenance: next.maintenance };
  try {
    const previous = await readStored(env);
    const stored = { ...next, history: [entry, ...previous.history].slice(0, 10) };
    await env.STORE.put("site", JSON.stringify(stored));
    keep("site", stored);
  } catch {
    return json({ error: UNAVAILABLE }, 503);
  }
  return json({ ok: true, discord: data.postToDiscord === true ? await postToDiscord(next) : "not requested" });
}

async function postToDiscord({ status, announcement, linkUrl }) {
  const webhook = process.env.ANNOUNCE_WEBHOOK_URL;
  if (!webhook) return "not set up";
  const content = [status && `**Status:** ${status}`, announcement, linkUrl].filter(Boolean).join("\n");
  if (!content) return "nothing to post";
  try {
    const response = await fetch(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
    return response.ok ? "posted" : "failed";
  } catch {
    return "failed";
  }
}
