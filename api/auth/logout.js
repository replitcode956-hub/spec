import { cookie, redirect } from "../../lib/session.js";
import { json } from "../../lib/http.js";

export function POST(request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Forbidden." }, 403);
  return redirect("/", [cookie("session", "", 0)]);
}
