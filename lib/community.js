import { randomInt } from "node:crypto";
import { json } from "./http.js";
import { readSession } from "./session.js";
import { isAdmin } from "./admin.js";
import { readPublic } from "./settings.js";
import { memberProfile, memberRoles } from "./discord-roles.js";

export const PRICE = 10;
const DAY = 24 * 60 * 60 * 1000;
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const attempts = new Map();

const now = () => new Date().toISOString();
const clean = (value, limit) => (typeof value === "string" ? value.trim().slice(0, limit) : "");
const userIdOk = (id) => typeof id === "string" && /^\d{1,20}$/.test(id);
const sameOrigin = (request) => request.headers.get("origin") === new URL(request.url).origin;
const rows = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;

function session(request) {
  try { return readSession(request); } catch { return null; }
}

async function body(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  const raw = await request.text();
  if (raw.length > 4000) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function member(request, env) {
  if (!sameOrigin(request)) return { error: json({ error: "Forbidden." }, 403) };
  const user = session(request);
  if (!user) return { error: json({ error: "Log in first." }, 401) };
  if (!env?.DB) return { error: json({ error: "Not set up on this host." }, 503) };
  if (await env.DB.prepare("SELECT 1 FROM blocked WHERE user_id = ?").bind(user.id).first()) {
    return { error: json({ error: "Your account is blocked." }, 403) };
  }
  const settings = await readPublic(env).catch(() => null);
  if (settings?.maintenance && !isAdmin(user)) return { error: json({ error: "The site is being updated. Try again soon." }, 503) };
  return { user };
}

export async function discountValue(db, code) {
  if (!code) return 0;
  const found = await db.prepare("SELECT * FROM codes WHERE code = ? AND kind = 'discount'").bind(code).first();
  if (!found) return 0;
  if (found.expires_at && Date.parse(found.expires_at) <= Date.now()) return 0;
  if (found.max_uses) {
    const { n } = await db.prepare("SELECT COUNT(*) AS n FROM payments WHERE discount = ?").bind(code).first();
    if (n >= found.max_uses) return 0;
  }
  return Math.min(PRICE, found.amount_off);
}

export async function referralCode(db, user) {
  const read = () => db.prepare("SELECT code FROM codes WHERE kind = 'referral' AND owner_id = ?").bind(user.id).first();
  let found = await read();
  if (!found) {
    const code = "REF-" + Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
    await db.prepare("INSERT OR IGNORE INTO codes (code, kind, owner_id, owner_name, at) VALUES (?, 'referral', ?, ?, ?)")
      .bind(code, user.id, user.name, now()).run();
    found = await read();
  }
  const { n } = await db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM payments WHERE referral = ?").bind(found.code).first();
  return { code: found.code, sales: n };
}

export const applyCode = {
  async POST(request, env) {
    const { user, error } = await member(request, env);
    if (error) return error;
    const recent = (attempts.get(user.id) || []).filter((at) => Date.now() - at < 60_000);
    if (recent.length >= 8) return json({ error: "Too many tries. Wait a minute." }, 429);
    if (attempts.size > 1000) attempts.clear();
    attempts.set(user.id, [...recent, Date.now()]);
    const code = clean((await body(request))?.code, 24).toUpperCase();
    if (!/^[A-Z0-9-]{3,24}$/.test(code)) return json({ error: "That code does not look right." }, 400);
    const ticket = await env.DB.prepare("SELECT id FROM tickets WHERE user_id = ? AND status = 'open'").bind(user.id).first();
    if (!ticket) return json({ error: "Open a ticket first." }, 409);
    const found = await env.DB.prepare("SELECT kind, owner_id FROM codes WHERE code = ?").bind(code).first();
    if (found?.kind === "referral") {
      if (found.owner_id === user.id) return json({ error: "You cannot use your own referral code." }, 400);
      await env.DB.prepare("UPDATE tickets SET referral = ? WHERE id = ?").bind(code, ticket.id).run();
      return json({ message: "Referral code added." });
    }
    const off = found ? await discountValue(env.DB, code) : 0;
    if (!off) return json({ error: "That code is not valid." }, 404);
    await env.DB.prepare("UPDATE tickets SET discount = ? WHERE id = ?").bind(code, ticket.id).run();
    return json({ message: `$${off} off added.` });
  },
};

async function draw(db, giveaway, redraw = false) {
  const entrants = await rows(db, "SELECT user_id, user_name FROM entries WHERE giveaway_id = ? AND user_id NOT IN (SELECT user_id FROM blocked)", giveaway.id);
  const pool = redraw ? entrants.filter((entry) => entry.user_id !== giveaway.winner_id) : entrants;
  if (!pool.length) return false;
  const winner = pool[randomInt(pool.length)];
  await db.prepare(`UPDATE giveaways SET winner_id = ?, winner_name = ? WHERE id = ?${redraw ? "" : " AND winner_id IS NULL"}`)
    .bind(winner.user_id, winner.user_name, giveaway.id).run();
  return true;
}

async function drawEnded(db) {
  const ended = await rows(db, "SELECT * FROM giveaways WHERE winner_id IS NULL AND ends_at <= ? AND EXISTS (SELECT 1 FROM entries e WHERE e.giveaway_id = giveaways.id)", now());
  for (const giveaway of ended) await draw(db, giveaway);
}

export const giveaways = {
  async GET(request, env) {
    const user = session(request);
    if (!user) return json({ error: "Log in first." }, 401);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    await drawEnded(env.DB);
    const list = await rows(env.DB, `SELECT g.id, g.prize, g.ends_at, g.winner_id, g.winner_name,
      (SELECT COUNT(*) FROM entries e WHERE e.giveaway_id = g.id) AS entries,
      EXISTS (SELECT 1 FROM entries e WHERE e.giveaway_id = g.id AND e.user_id = ?) AS entered
      FROM giveaways g ORDER BY g.ends_at DESC LIMIT 10`, user.id);
    return json({ giveaways: list.map(({ winner_id, entered, ...item }) => ({ ...item, entered: Boolean(entered), won: winner_id === user.id })) });
  },

  async POST(request, env) {
    const { user, error } = await member(request, env);
    if (error) return error;
    const id = (await body(request))?.id;
    if (!Number.isInteger(id)) return json({ error: "Giveaway not found." }, 404);
    const giveaway = await env.DB.prepare("SELECT * FROM giveaways WHERE id = ?").bind(id).first();
    if (!giveaway || giveaway.winner_id || Date.parse(giveaway.ends_at) <= Date.now()) return json({ error: "This giveaway has ended." }, 409);
    if ((await memberRoles(user.id)).member !== true) return json({ error: "Join our Discord server to enter." }, 403);
    await env.DB.prepare("INSERT OR IGNORE INTO entries (giveaway_id, user_id, user_name, at) VALUES (?, ?, ?, ?)")
      .bind(id, user.id, user.name, now()).run();
    return json({ ok: true });
  },
};

async function saveProfile(db, userId, title, position) {
  const profile = await memberProfile(userId);
  if (!profile) return false;
  await db.prepare("INSERT OR REPLACE INTO team (user_id, title, position, name, avatar, roles, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(userId, title, position, profile.name, profile.avatar, JSON.stringify(profile.roles), now()).run();
  return true;
}

export const team = {
  async GET(request, env, ctx) {
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    const list = await rows(env.DB, "SELECT * FROM team ORDER BY position, name LIMIT 30");
    const stale = list.filter((person) => Date.now() - Date.parse(person.updated_at) > DAY).slice(0, 5);
    if (stale.length) {
      await env.DB.batch(stale.map((person) => env.DB.prepare("UPDATE team SET updated_at = ? WHERE user_id = ?").bind(now(), person.user_id)));
      const refresh = Promise.all(stale.map((person) => saveProfile(env.DB, person.user_id, person.title, person.position))).catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(refresh); else await refresh;
    }
    return json({ team: list.map(({ name, title, avatar, roles }) => ({ name, title, avatar, roles: JSON.parse(roles) })) });
  },
};

export const community = {
  async GET(request, env) {
    const user = session(request);
    if (!user || !isAdmin(user)) return json({ error: "You are not an admin." }, 403);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    const db = env.DB;
    await drawEnded(db);
    const [giveawayList, discounts, referrals, people] = await Promise.all([
      rows(db, "SELECT g.*, (SELECT COUNT(*) FROM entries e WHERE e.giveaway_id = g.id) AS entries FROM giveaways g ORDER BY g.id DESC LIMIT 50"),
      rows(db, "SELECT c.code, c.amount_off, c.max_uses, c.expires_at, (SELECT COUNT(*) FROM payments p WHERE p.discount = c.code) AS uses FROM codes c WHERE c.kind = 'discount' ORDER BY c.at DESC"),
      rows(db, `SELECT c.code, c.owner_id, c.owner_name, COUNT(DISTINCT p.user_id) AS sales, COALESCE(GROUP_CONCAT(p.user_name, ', '), '') AS brought
        FROM codes c LEFT JOIN payments p ON p.referral = c.code WHERE c.kind = 'referral' GROUP BY c.code ORDER BY sales DESC LIMIT 200`),
      rows(db, "SELECT user_id, title, position, name FROM team ORDER BY position, name"),
    ]);
    return json({ giveaways: giveawayList, discounts, referrals, team: people, price: PRICE });
  },

  async POST(request, env) {
    if (!sameOrigin(request)) return json({ error: "Forbidden." }, 403);
    const user = session(request);
    if (!user || !isAdmin(user)) return json({ error: "You are not an admin." }, 403);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    const data = await body(request);
    const db = env.DB;
    const id = Number.isInteger(data?.id) ? data.id : null;
    const done = async (action) => {
      await db.prepare("INSERT INTO log (at, by_name, action) VALUES (?, ?, ?)").bind(now(), user.name, action).run();
      return json({ ok: true });
    };

    switch (data?.action) {
      case "newGiveaway": {
        const prize = clean(data.prize, 100);
        const ends = Date.parse(data.endsAt);
        if (!prize || !(ends > Date.now())) return json({ error: "Enter a prize and an end time in the future." }, 400);
        await db.prepare("INSERT INTO giveaways (prize, ends_at, at, by_name) VALUES (?, ?, ?, ?)")
          .bind(prize, new Date(ends).toISOString(), now(), user.name).run();
        return done(`Started giveaway: ${prize}`);
      }
      case "draw":
      case "redraw": {
        const giveaway = id && (await db.prepare("SELECT * FROM giveaways WHERE id = ?").bind(id).first());
        if (!giveaway) break;
        if (!(await draw(db, giveaway, data.action === "redraw"))) return json({ error: "There is nobody else to pick." }, 409);
        return done(`${data.action === "redraw" ? "Redrew" : "Drew"} giveaway #${id}`);
      }
      case "deleteGiveaway": {
        if (!id) break;
        await db.prepare("DELETE FROM entries WHERE giveaway_id = ?").bind(id).run();
        await db.prepare("DELETE FROM giveaways WHERE id = ?").bind(id).run();
        return done(`Deleted giveaway #${id}`);
      }
      case "newCode": {
        const code = clean(data.code, 24).toUpperCase();
        const off = Number(data.amountOff);
        const uses = data.maxUses ? Number(data.maxUses) : null;
        const expires = data.expiresAt ? Date.parse(data.expiresAt) : null;
        if (!/^[A-Z0-9-]{3,24}$/.test(code) || code.startsWith("REF-")) return json({ error: "Use 3 to 24 letters, numbers or dashes. REF- is reserved." }, 400);
        if (!(off > 0 && off <= PRICE)) return json({ error: `The discount must be between $0 and $${PRICE}.` }, 400);
        if (uses !== null && !(Number.isInteger(uses) && uses > 0)) return json({ error: "Uses must be a whole number." }, 400);
        if (expires !== null && !(expires > Date.now())) return json({ error: "The expiry must be in the future." }, 400);
        const made = await db.prepare("INSERT OR IGNORE INTO codes (code, kind, amount_off, max_uses, expires_at, at) VALUES (?, 'discount', ?, ?, ?, ?)")
          .bind(code, off, uses, expires === null ? null : new Date(expires).toISOString(), now()).run();
        if (!made.meta.changes) return json({ error: "That code already exists." }, 409);
        return done(`Made code ${code}: $${off} off`);
      }
      case "deleteCode": {
        const code = clean(data.code, 24);
        await db.prepare("DELETE FROM codes WHERE code = ?").bind(code).run();
        return done(`Deleted code ${code}`);
      }
      case "addMember": {
        const title = clean(data.title, 60);
        const position = Number(data.position) || 0;
        if (!userIdOk(data.userId) || !title) break;
        if (!(await saveProfile(db, data.userId, title, position))) return json({ error: "The bot cannot find that user in the server." }, 404);
        return done(`Added to team: ${data.userId} as ${title}`);
      }
      case "removeMember": {
        if (!userIdOk(data.userId)) break;
        await db.prepare("DELETE FROM team WHERE user_id = ?").bind(data.userId).run();
        return done(`Removed from team: ${data.userId}`);
      }
      default:
        break;
    }
    return json({ error: "Check the values and try again." }, 400);
  },
};
