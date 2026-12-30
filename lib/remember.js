const memory = new Map();
const pending = new Map();
const failed = new Map();
const RETRY_MS = 60 * 1000;

export async function remember(env, ctx, key, seconds, produce) {
  const age = (entry) => (entry ? Date.now() - entry.at : Infinity);
  let kept = memory.get(key);
  if (age(kept) >= seconds * 1000 && env?.STORE) {
    kept = (await env.STORE.get(`snapshot:${key}`, "json").catch(() => null)) || kept;
  }
  if (kept) memory.set(key, kept);
  if (age(kept) < seconds * 1000) return kept.value;
  if (kept && Date.now() - (failed.get(key) || 0) < RETRY_MS) return kept.value;

  if (!pending.has(key)) {
    pending.set(key, (async () => {
      try {
        const entry = { at: Date.now(), value: await produce() };
        memory.set(key, entry);
        failed.delete(key);
        await env?.STORE?.put(`snapshot:${key}`, JSON.stringify(entry))?.catch(() => {});
        return entry.value;
      } catch (error) {
        failed.set(key, Date.now());
        throw error;
      } finally {
        pending.delete(key);
      }
    })());
  }
  const work = pending.get(key);
  if (!kept) {
    ctx?.waitUntil?.(work.catch(() => {}));
    return work;
  }
  const safe = work.catch(() => kept.value);
  if (ctx?.waitUntil && age(kept) < seconds * 6 * 1000) {
    ctx.waitUntil(safe);
    return kept.value;
  }
  return safe;
}
