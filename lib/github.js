const REPO = "saltybrand/Spectral";
const HOUR = 60 * 60 * 1000;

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

export async function getReleases(env) {
  const saved = env?.STORE ? await env.STORE.get("releases", "json").catch(() => null) : null;
  try {
    const releases = await fetchReleases();
    if (env?.STORE && (!saved || Date.now() - saved.at > HOUR || saved.releases[0]?.tag_name !== releases[0]?.tag_name)) {
      await env.STORE.put("releases", JSON.stringify({ at: Date.now(), releases })).catch(() => {});
    }
    return releases;
  } catch (error) {
    if (saved) return saved.releases;
    throw error;
  }
}
