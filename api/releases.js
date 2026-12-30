import { cached, json } from "../lib/http.js";
import { getReleases } from "../lib/github.js";

export async function GET(request, env, ctx) {
  try {
    const published = await getReleases(env, ctx);
    const downloads = published
      .flatMap((release) => release.assets)
      .filter((asset) => asset.name.endsWith(".dll"))
      .reduce((total, asset) => total + asset.download_count, 0);
    const releases = published.map(({ tag_name, published_at, body }) => ({ tag_name, published_at, body }));
    return cached({ releases, downloads }, 600);
  } catch {
    return json({ error: "releases unavailable" }, 502);
  }
}
