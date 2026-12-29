// Site settings saved from the admin page, stored in Cloudflare KV (binding STORE).
// Hosts without the storage (Vercel) read the public values from the Cloudflare site.
const SOURCE = "https://spec.ladder71963.workers.dev/api/status";

export const DEFAULTS = {
  status: "", announcement: "", tagline: "", gameVersion: "", linkUrl: "", linkText: "", expires: "",
  pauseDownload: false, showVouches: true, showReport: true,
};

export async function readList(env, key) {
  return (await env.STORE.get(key, "json")) || [];
}

export async function readStored(env) {
  return { ...DEFAULTS, history: [], ...(await env.STORE.get("site", "json")) };
}

// Only these fields leave the server; who edited what stays private.
export function publicView(stored) {
  const view = Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, stored[key] ?? DEFAULTS[key]]));
  if (view.expires && Date.parse(view.expires) <= Date.now()) {
    view.announcement = view.linkUrl = view.linkText = "";
  }
  return view;
}

export async function readPublic(env) {
  if (env?.STORE) return publicView(await readStored(env));
  const response = await fetch(SOURCE);
  if (!response.ok) throw new Error("settings unavailable");
  return publicView(await response.json());
}
