const SOURCE = "https://spec.ladder71963.workers.dev/api/status";

export const DEFAULTS = {
  status: "", announcement: "", tagline: "", gameVersion: "", linkUrl: "", linkText: "", expires: "",
  pauseDownload: false, showVouches: true, showReport: true, maintenance: false, maintenanceMessage: "", termsIncluded: "", termsRefunds: "", idleDays: 3,
};

const SHARED_MS = 60 * 1000;
const shared = new Map();

export function keep(key, value) {
  shared.set(key, { at: Date.now(), value });
}

export function forget() {
  shared.clear();
}

export async function readShared(env, key) {
  const kept = shared.get(key);
  if (kept && Date.now() - kept.at < SHARED_MS) return kept.value;
  if (kept) kept.at = Date.now();
  try {
    const value = await env.STORE.get(key, "json");
    keep(key, value);
    return value;
  } catch (error) {
    if (!kept) throw error;
    return kept.value;
  }
}

export async function readList(env, key) {
  return (await env.STORE.get(key, "json")) || [];
}

export async function readStored(env) {
  return { ...DEFAULTS, history: [], ...(await env.STORE.get("site", "json")) };
}

export function publicView(stored) {
  const view = Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, stored[key] ?? DEFAULTS[key]]));
  if (view.expires && Date.parse(view.expires) <= Date.now()) {
    view.announcement = view.linkUrl = view.linkText = "";
  }
  return view;
}

export async function readPublic(env) {
  if (env?.STORE) return publicView({ ...(await readShared(env, "site")) });
  const response = await fetch(SOURCE);
  if (!response.ok) throw new Error("settings unavailable");
  return publicView(await response.json());
}
