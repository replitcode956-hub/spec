import { cached, json } from "../lib/http.js";
import { readShared } from "../lib/settings.js";
import { remember } from "../lib/remember.js";

async function readChannel(channel, token) {
  const messages = [];
  let complete = false;
  for (let page = 0; page < 30 && !complete; page++) {
    const before = messages.length ? `&before=${messages.at(-1).id}` : "";
    const response = await fetch(`https://discord.com/api/v10/channels/${channel}/messages?limit=100${before}`, {
      headers: { authorization: `Bot ${token}`, "user-agent": "DiscordBot (https://github.com/replitcode956-hub/spec, 1.0)" },
    });
    if (!response.ok) throw Object.assign(new Error("discord"), { discordStatus: response.status });
    const batch = await response.json();
    messages.push(...batch);
    complete = batch.length < 100;
  }
  const rated = messages
    .filter((message) => !message.author.bot && /^[+-]rep\b/i.test(message.content.trim()));
  const positive = rated.filter((message) => message.content.trim().startsWith("+"));
  return {
    positive: positive.map(({ author, content, timestamp }) => ({
      name: author.global_name || author.username,
      text: content.trim().slice(4).replace(/<[^>]*>/g, "").trim().slice(0, 300),
      date: timestamp,
    })).slice(0, 260),
    total: positive.length,
    negative: rated.length - positive.length,
    read: messages.length,
    blank: messages.filter((message) => !message.author.bot && !message.content).length,
    complete,
  };
}

export async function GET(request, env, ctx) {
  const { VOUCH_CHANNEL_ID: channel } = process.env;
  const token = (process.env.DISCORD_BOT_TOKEN || "").trim().replace(/^["']|["']$/g, "").replace(/^Bot\s+/i, "");
  if (!token || !/^\d{17,20}$/.test(channel || "")) return json({ error: "Vouches are not set up yet." }, 503);
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return json({ error: "The saved bot token is not a valid token format." }, 503);
  try {
    const { positive, total, negative, read, blank, complete } = await remember(env, ctx, "vouches", 600, () => readChannel(channel, token));
    const removed = (env?.STORE && (await readShared(env, "hidden-vouches"))) || [];
    const hidden = new Set(removed.map((vouch) => vouch.date));
    const shown = positive.filter((vouch) => !hidden.has(vouch.date));
    const vouches = shown.slice(0, 60).filter((vouch) => vouch.text);
    return cached({ vouches, positive: total - (positive.length - shown.length), negative, read, blank, complete }, 300);
  } catch (error) {
    return json({ error: "vouches unavailable", ...(error.discordStatus ? { discordStatus: error.discordStatus } : { reason: error.name }) }, 502);
  }
}
