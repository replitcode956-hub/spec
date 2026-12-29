import { json } from "../lib/http.js";
import { readPublic } from "../lib/settings.js";

export async function GET(request, env) {
  try {
    return json(await readPublic(env));
  } catch {
    return json({ error: "Status unavailable." }, 502);
  }
}
