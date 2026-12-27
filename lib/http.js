// Shared helpers. Kept outside api/ so Vercel does not expose them as routes.
export function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
}

// Lets Vercel's CDN serve one upstream reply to all visitors.
export function cached(data, seconds) {
  return json(data, 200, {
    "cache-control": `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${seconds}`,
  });
}
