import { cached, json } from "../lib/http.js";

const REPO = "saltybrand/Spectral";

export async function GET() {
  const headers = { accept: "application/vnd.github+json", "user-agent": "spectral-site" };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, { headers });
    if (!response.ok) return json({ error: "releases unavailable" }, 502);
    const published = (await response.json()).filter((release) => !release.draft && !release.prerelease);
    const downloads = published
      .flatMap((release) => release.assets)
      .filter((asset) => asset.name.endsWith(".dll"))
      .reduce((total, asset) => total + asset.download_count, 0);
    // Old builds are listed without file links on purpose.
    const releases = published.map(({ tag_name, published_at, body }) => ({ tag_name, published_at, body }));
    return cached({ releases, downloads }, 600);
  } catch {
    return json({ error: "releases unavailable" }, 502);
  }
}
