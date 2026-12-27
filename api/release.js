import { cached, json } from "../lib/http.js";

const REPO = "saltybrand/Spectral";

export async function GET() {
  const headers = { accept: "application/vnd.github+json", "user-agent": "spectral-site" };
  // Optional: a token raises GitHub's rate limit.
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers });
    if (!response.ok) return json({ error: "release unavailable" }, 502);
    const { tag_name, body, assets } = await response.json();
    return cached({
      tag_name,
      body,
      assets: assets.map(({ name, browser_download_url }) => ({ name, browser_download_url })),
    }, 300);
  } catch {
    return json({ error: "release unavailable" }, 502);
  }
}
