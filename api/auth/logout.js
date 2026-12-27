import { cookie, redirect } from "../../lib/session.js";

export function POST() {
  return redirect("/", [cookie("session", "", 0)]);
}
