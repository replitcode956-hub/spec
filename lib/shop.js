import { json } from "./http.js";
import { readSession } from "./session.js";
import { isAdmin } from "./admin.js";
import { readPublic } from "./settings.js";
import { guildInfo, memberRoles, setBuyerRole } from "./discord-roles.js";
import { PRICE, discountValue, referralCode } from "./community.js";

export const METHODS = ["Steam Gift Card", "PayPal", "Other"];
const TICKET_CHANNEL = "1401384255241584700";
const PER_TICKET = 500;
const PER_DAY = 3;

const now = () => new Date().toISOString();
const clean = (value, limit) => (typeof value === "string" ? value.trim().slice(0, limit) : "");
const userIdOk = (id) => typeof id === "string" && /^\d{1,20}$/.test(id);

function session(request) {
  try { return readSession(request); } catch { return null; }
}

const sameOrigin = (request) => request.headers.get("origin") === new URL(request.url).origin;

async function body(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  const raw = await request.text();
  if (raw.length > 6000) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

const blockedRow = (db, id) => db.prepare("SELECT * FROM blocked WHERE user_id = ?").bind(id).first();
const paymentsOf = async (db, id) =>
  (await db.prepare("SELECT method, amount, at, ticket_id FROM payments WHERE user_id = ? ORDER BY id DESC").bind(id).all()).results;
const audit = (db, admin, action) =>
  db.prepare("INSERT INTO log (at, by_name, action) VALUES (?, ?, ?)").bind(now(), admin.name, action).run();

export const info = {
  async GET() {
    const guild = await guildInfo().catch(() => null);
    return json({
      price: PRICE,
      channelUrl: guild ? `https://discord.com/channels/${guild.guildId}/${TICKET_CHANNEL}` : "https://discord.gg/mistt",
      botReady: Boolean(guild),
      rolesFound: { buyer: Boolean(guild?.buyer), tracker: Boolean(guild?.tracker) },
      ticketAlerts: Boolean(process.env.TICKET_WEBHOOK_URL),
    });
  },
};

async function closeIdle(env) {
  const settings = await readPublic(env).catch(() => null);
  if (!settings?.idleDays) return;
  const cutoff = new Date(Date.now() - settings.idleDays * 24 * 60 * 60 * 1000).toISOString();
  const idle = `status = 'open' AND updated_at < ?
    AND COALESCE((SELECT staff FROM messages m WHERE m.ticket_id = tickets.id ORDER BY m.id DESC LIMIT 1), 1) = 1`;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO messages (ticket_id, author_id, author_name, staff, body, at)
      SELECT id, 'system', 'System', 1, ?, ? FROM tickets WHERE ${idle}`)
      .bind(`Closed after ${settings.idleDays} days without a reply.`, now(), cutoff),
    env.DB.prepare(`UPDATE tickets SET status = 'closed', updated_at = ? WHERE ${idle}`).bind(now(), cutoff),
  ]);
}

export const dashboard = {
  async GET(request, env) {
    const user = session(request);
    if (!user) return json({ error: "Log in first." }, 401);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    await closeIdle(env);
    const [roles, payments, ticket, blocked] = await Promise.all([
      memberRoles(user.id),
      paymentsOf(env.DB, user.id),
      env.DB.prepare("SELECT id, status, created_at, discount, referral FROM tickets WHERE user_id = ? ORDER BY id DESC").bind(user.id).first(),
      blockedRow(env.DB, user.id),
    ]);
    const paid = payments.length > 0 || roles.buyer === true;
    return json({
      price: PRICE - (await discountValue(env.DB, ticket?.discount)),
      referral: paid ? await referralCode(env.DB, user) : null,
      user: { id: user.id, name: user.name },
      roles,
      payments,
      paid,
      ticket: ticket || null,
      blocked: Boolean(blocked),
    });
  },
};

async function alertStaff(request, user, ticketId) {
  const webhook = process.env.TICKET_WEBHOOK_URL;
  if (!webhook) return;
  const link = new URL(`/admin/sales#${ticketId}`, request.url).href;
  await fetch(webhook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      content: `**New buy ticket #${ticketId}** from ${user.name.replace(/[*_`~|<>@]/g, "")} (<@${user.id}>)\n${link}`,
      allowed_mentions: { parse: [] },
    }),
  }).catch(() => {});
}

export const tickets = {
  async POST(request, env, ctx) {
    if (!sameOrigin(request)) return json({ error: "Forbidden." }, 403);
    const user = session(request);
    if (!user) return json({ error: "Log in first." }, 401);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    if (await blockedRow(env.DB, user.id)) return json({ error: "You cannot open tickets." }, 403);
    const settings = await readPublic(env).catch(() => null);
    if (settings?.maintenance && !isAdmin(user)) return json({ error: "The site is being updated. Try again soon." }, 503);

    const open = () => env.DB.prepare("SELECT id FROM tickets WHERE user_id = ? AND status = 'open'").bind(user.id).first();
    await closeIdle(env);
    const existing = await open();
    if (existing) return json({ id: existing.id });
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM tickets WHERE user_id = ? AND created_at > ?").bind(user.id, since).first();
    if (n >= PER_DAY) return json({ error: "Too many tickets today. Try again tomorrow." }, 429);

    const at = now();
    const made = await env.DB.prepare("INSERT OR IGNORE INTO tickets (user_id, user_name, created_at, updated_at) VALUES (?, ?, ?, ?)")
      .bind(user.id, user.name, at, at).run();
    const ticket = await open();
    if (made.meta.changes) {
      const alert = alertStaff(request, user, ticket.id);
      if (ctx?.waitUntil) ctx.waitUntil(alert); else await alert;
    }
    return json({ id: ticket.id });
  },
};

async function allowedTicket(env, user, id) {
  if (!Number.isInteger(id)) return null;
  const ticket = await env.DB.prepare("SELECT * FROM tickets WHERE id = ?").bind(id).first();
  return ticket && (ticket.user_id === user.id || isAdmin(user)) ? ticket : null;
}

export const messages = {
  async GET(request, env) {
    const user = session(request);
    if (!user) return json({ error: "Log in first." }, 401);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    const query = new URL(request.url).searchParams;
    const ticket = await allowedTicket(env, user, Number(query.get("ticket")));
    if (!ticket) return json({ error: "Ticket not found." }, 404);
    const { results } = await env.DB.prepare(
      "SELECT id, author_id, author_name, staff, body, at FROM messages WHERE ticket_id = ? AND id > ? ORDER BY id LIMIT ?",
    ).bind(ticket.id, Number(query.get("after")) || 0, PER_TICKET).all();
    return json({
      status: ticket.status,
      messages: results.map(({ author_id, author_name, staff, ...message }) => ({
        ...message, name: author_name, staff: Boolean(staff), mine: author_id === user.id,
      })),
    });
  },

  async POST(request, env) {
    if (!sameOrigin(request)) return json({ error: "Forbidden." }, 403);
    const user = session(request);
    if (!user) return json({ error: "Log in first." }, 401);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    const data = await body(request);
    const text = typeof data?.body === "string" ? data.body.trim() : "";
    if (!text || text.length > 1000) return json({ error: "Write between 1 and 1000 characters." }, 400);
    const ticket = await allowedTicket(env, user, data.ticket);
    if (!ticket) return json({ error: "Ticket not found." }, 404);
    if (ticket.status !== "open") return json({ error: "This ticket is closed." }, 409);
    const staff = isAdmin(user) && ticket.user_id !== user.id;
    if (!staff && (await blockedRow(env.DB, user.id))) return json({ error: "You cannot send messages." }, 403);
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM messages WHERE ticket_id = ?").bind(ticket.id).first();
    if (n >= PER_TICKET) return json({ error: "This ticket is full. Ask staff to open a new one." }, 409);
    const last = await env.DB.prepare("SELECT at FROM messages WHERE ticket_id = ? AND author_id = ? ORDER BY id DESC").bind(ticket.id, user.id).first();
    if (last && Date.now() - Date.parse(last.at) < 1500) return json({ error: "Slow down a little." }, 429);
    if (staff) {
      await env.DB.prepare("UPDATE tickets SET claimed_id = ?, claimed_name = ? WHERE id = ? AND claimed_id IS NULL").bind(user.id, user.name, ticket.id).run();
      const { claimed_id, claimed_name } = await env.DB.prepare("SELECT claimed_id, claimed_name FROM tickets WHERE id = ?").bind(ticket.id).first();
      if (claimed_id !== user.id) return json({ error: `${claimed_name} claimed this ticket. Take it over to reply.` }, 409);
    }
    const at = now();
    await env.DB.prepare("INSERT INTO messages (ticket_id, author_id, author_name, staff, body, at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(ticket.id, user.id, user.name, staff ? 1 : 0, text, at).run();
    await env.DB.prepare("UPDATE tickets SET updated_at = ? WHERE id = ?").bind(at, ticket.id).run();
    return json({ ok: true });
  },
};

export const sales = {
  async GET(request, env) {
    const user = session(request);
    if (!user || !isAdmin(user)) return json({ error: "You are not an admin." }, 403);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    await closeIdle(env);
    const all = async (sql) => (await env.DB.prepare(sql).all()).results;
    const [ticketList, payments, blocked, log, totals, guild] = await Promise.all([
      all(`SELECT t.*,
        (SELECT body FROM messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_message,
        (SELECT staff FROM messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_staff,
        (SELECT method FROM payments p WHERE p.user_id = t.user_id ORDER BY p.id DESC LIMIT 1) AS method
        FROM tickets t ORDER BY (t.status = 'open') DESC, t.updated_at DESC LIMIT 100`),
      all("SELECT * FROM payments ORDER BY id DESC LIMIT 500"),
      all("SELECT * FROM blocked ORDER BY at DESC"),
      all("SELECT * FROM log ORDER BY id DESC LIMIT 50"),
      env.DB.prepare("SELECT COUNT(*) AS sales, COUNT(DISTINCT user_id) AS buyers, COALESCE(SUM(amount), 0) AS revenue FROM payments").first(),
      guildInfo().catch(() => null),
    ]);
    const values = new Map();
    for (const code of new Set(ticketList.map((ticket) => ticket.discount))) values.set(code, await discountValue(env.DB, code));
    for (const ticket of ticketList) {
      const off = values.get(ticket.discount);
      ticket.price = PRICE - off;
      ticket.expired = Boolean(ticket.discount) && !off;
    }
    return json({
      me: user.id,
      tickets: ticketList,
      payments,
      blocked,
      log,
      totals: { ...totals, open: ticketList.filter((ticket) => ticket.status === "open").length },
      methods: METHODS,
      price: PRICE,
      bot: { ready: Boolean(guild), buyer: Boolean(guild?.buyer), tracker: Boolean(guild?.tracker), alerts: Boolean(process.env.TICKET_WEBHOOK_URL) },
    });
  },

  async POST(request, env) {
    if (!sameOrigin(request)) return json({ error: "Forbidden." }, 403);
    const user = session(request);
    if (!user || !isAdmin(user)) return json({ error: "You are not an admin." }, 403);
    if (!env?.DB) return json({ error: "Not set up on this host." }, 503);
    const data = await body(request);
    const db = env.DB;
    const id = Number.isInteger(data?.id) ? data.id : null;
    const target = userIdOk(data?.userId) ? data.userId : null;
    const done = async (action, extra = {}) => {
      await audit(db, user, action);
      return json({ ok: true, ...extra });
    };

    switch (data?.action) {
      case "lookup": {
        if (!target) break;
        const [roles, payments, blocked, latest] = await Promise.all([
          memberRoles(target),
          paymentsOf(db, target),
          blockedRow(db, target),
          db.prepare("SELECT id, user_name, status FROM tickets WHERE user_id = ? ORDER BY id DESC").bind(target).first(),
        ]);
        return json({ roles, payments, blocked: blocked || null, ticket: latest || null });
      }
      case "pay": {
        const amount = Number(data.amount);
        if (!target || !METHODS.includes(data.method) || !(amount >= 0 && amount <= 10000)) break;
        const codes = await db.prepare("SELECT discount, referral FROM tickets WHERE user_id = ? AND (id = ? OR status = 'open') ORDER BY (id = ?) DESC")
          .bind(target, id, id).first();
        const discount = codes?.discount && (amount < PRICE || (await discountValue(db, codes.discount))) ? codes.discount : null;
        await db.prepare("INSERT INTO payments (user_id, user_name, method, amount, note, ticket_id, at, by_name, discount, referral) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(target, clean(data.name, 80) || target, data.method, amount, clean(data.note, 300), id, now(), user.name, discount, codes?.referral ?? null).run();
        return done(`Marked ${target} paid: ${data.method} $${amount}`);
      }
      case "unpay": {
        if (!id) break;
        await db.prepare("DELETE FROM payments WHERE id = ?").bind(id).run();
        return done(`Removed payment #${id}`);
      }
      case "claim": {
        if (!id) break;
        const result = await db.prepare(`UPDATE tickets SET claimed_id = ?, claimed_name = ? WHERE id = ?${data.force === true ? "" : " AND (claimed_id IS NULL OR claimed_id = ?)"}`)
          .bind(...[user.id, user.name, id, ...(data.force === true ? [] : [user.id])]).run();
        if (!result.meta.changes) return json({ error: "Someone else claimed this ticket first." }, 409);
        return done(`Claimed ticket #${id}`);
      }
      case "unclaim": {
        if (!id) break;
        await db.prepare("UPDATE tickets SET claimed_id = NULL, claimed_name = NULL WHERE id = ?").bind(id).run();
        return done(`Released ticket #${id}`);
      }
      case "close":
      case "reopen": {
        if (!id) break;
        const status = data.action === "close" ? "closed" : "open";
        const result = await db.prepare("UPDATE OR IGNORE tickets SET status = ?, updated_at = ? WHERE id = ?").bind(status, now(), id).run();
        if (!result.meta.changes) return json({ error: "That user already has an open ticket." }, 409);
        return done(`${status === "closed" ? "Closed" : "Reopened"} ticket #${id}`);
      }
      case "delete": {
        if (!id) break;
        await db.prepare("DELETE FROM messages WHERE ticket_id = ?").bind(id).run();
        await db.prepare("DELETE FROM tickets WHERE id = ?").bind(id).run();
        return done(`Deleted ticket #${id} and its chat`);
      }
      case "block": {
        if (!target) break;
        await db.prepare("INSERT OR REPLACE INTO blocked (user_id, reason, at, by_name) VALUES (?, ?, ?, ?)")
          .bind(target, clean(data.reason, 200), now(), user.name).run();
        return done(`Blocked ${target}`);
      }
      case "unblock": {
        if (!target) break;
        await db.prepare("DELETE FROM blocked WHERE user_id = ?").bind(target).run();
        return done(`Unblocked ${target}`);
      }
      case "giveRole":
      case "removeRole": {
        if (!target) break;
        const give = data.action === "giveRole";
        const problem = await setBuyerRole(target, give);
        if (problem) return json({ error: problem }, 502);
        return done(`${give ? "Gave" : "Removed"} Buyer role: ${target}`);
      }
      case "clearReports": {
        await env.STORE.put("reports", "[]");
        return done("Deleted all reports");
      }
      default:
        break;
    }
    return json({ error: "Check the values and try again." }, 400);
  },
};
