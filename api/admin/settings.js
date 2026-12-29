import { json } from "../../lib/http.js";
import { readSession } from "../../lib/session.js";
import { isAdmin } from "../../lib/admin.js";
import { readStored } from "../../lib/settings.js";

function currentAdmin(request) {
  try {
    const user = readSession(request);
    return isAdmin(user) ? user : null;
  } catch {
    return null;
  }
}

export async function GET(request, env) {
  if (!currentAdmin(request)) return json({ error: "You are not an admin." }, 403);
  if (!env?.STORE) return json({ error: "Not set up on this host." }, 503);
  return json(await readStored(env));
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
  const limits = { status: 100, announcement: 500, linkUrl: 300, linkText: 40, expires: 30 };
  const next = {};
  for (const [key, limit] of Object.entries(limits)) {
    const value = data?.[key] ?? "";
    if (typeof value !== "string" || value.length > limit) return json({ error: `${key} is too long or invalid.` }, 400);
    next[key] = value.trim();
  }
  if (next.linkUrl && !/^https:\/\/[^\s]+$/.test(next.linkUrl)) return json({ error: "The link must start with https://" }, 400);
  if (next.expires && Number.isNaN(Date.parse(next.expires))) return json({ error: "The end time is not valid." }, 400);
  for (const key of ["pauseDownload", "showVouches", "showReport"]) next[key] = data[key] === true;

  const previous = await readStored(env);
  const entry = { at: new Date().toISOString(), by: user.name, status: next.status, announcement: next.announcement };
  await env.STORE.put("site", JSON.stringify({ ...next, history: [entry, ...previous.history].slice(0, 10) }));
  return json({ ok: true });
}
