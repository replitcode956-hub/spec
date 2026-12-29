// Report limits, kept in KV (binding STORE).
import { createHmac } from "node:crypto";

const DAILY_LIMIT = 10;

// IPv6 users get many addresses, so only the first four groups count.
function network(address) {
  if (!address.includes(":")) return address;
  const [head, tail = ""] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = address.includes("::") ? Array(Math.max(0, 8 - left.length - right.length)).fill("0") : [];
  return [...left, ...fill, ...right].slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}

// Only a keyed hash is stored, never the address itself.
export function anonymousKey(address) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return "anon:" + createHmac("sha256", secret).update("report:" + network(address)).digest("base64url");
}

export async function dailyUse(store, id) {
  const key = `count:${id}:${new Date().toISOString().slice(0, 10)}`;
  const used = Number(await store.get(key)) || 0;
  return { full: used >= DAILY_LIMIT, add: () => store.put(key, String(used + 1), { expirationTtl: 2 * 24 * 60 * 60 }) };
}
