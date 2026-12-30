import { remember } from "./remember.js";

const REPO = "saltybrand/Spectral";

async function fetchReleases() {
  const headers = { accept: "application/vnd.github+json", "user-agent": "spectral-site" };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, { headers });
  if (!response.ok) throw new Error("github");
  return (await response.json())
    .filter((release) => !release.draft && !release.prerelease)
    .map(({ tag_name, published_at, body, assets }) => ({
      tag_name,
      published_at,
      body,
      assets: assets.map(({ name, browser_download_url, size, digest, download_count }) => ({ name, browser_download_url, size, digest, download_count })),
    }));
}

export async function getReleases(env, ctx) {
  try {
    return await remember(env, ctx, "releases", 600, fetchReleases);
  } catch (error) {
    const earlier = await env?.STORE?.get("releases", "json").catch(() => null);
    if (earlier) return earlier.releases;
    throw error;
  }
}
