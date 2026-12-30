import { cached, json } from "../lib/http.js";
import { getReleases } from "../lib/github.js";

export async function GET(request, env, ctx) {
  try {
    const [latest] = await getReleases(env, ctx);
    if (!latest) return json({ error: "release unavailable" }, 502);
    const { tag_name, body, published_at, assets } = latest;
    return cached({
      tag_name,
      body,
      published_at,
      assets: assets.map(({ name, browser_download_url, size, digest }) => ({ name, browser_download_url, size, digest })),
    }, 300);
  } catch {
    return json({ error: "release unavailable" }, 502);
  }
}
