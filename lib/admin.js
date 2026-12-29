import { readSession } from "./session.js";
export function isAdmin(user) {
  const ids = (process.env.ADMIN_IDS || "").split(",").map((id) => id.trim()).filter(Boolean);
  return Boolean(user && ids.includes(user.id));
}

export function currentAdmin(request) {
  try {
    const user = readSession(request);
    return isAdmin(user) ? user : null;
  } catch {
    return null;
  }
}
