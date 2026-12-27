import { readSession } from "../../lib/session.js";
import { json } from "../../lib/http.js";

export function GET(request) {
  let user = null;
  try { user = readSession(request); } catch { /* login not configured */ }
  return json({ user: user && { id: user.id, name: user.name, avatar: user.avatar } });
}
