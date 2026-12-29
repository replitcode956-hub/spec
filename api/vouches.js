import { cached, json } from "../lib/http.js";
import { readList } from "../lib/settings.js";

export async function GET(request, env) {
  const { VOUCH_CHANNEL_ID: channel } = process.env;
  const token = (process.env.DISCORD_BOT_TOKEN || "").trim().replace(/^["']|["']$/g, "").replace(/^Bot\s+/i, "");
  if (!token || !/^\d{17,20}$/.test(channel || "")) return json({ error: "Vouches are not set up yet." }, 503);
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return json({ error: "The saved bot token is not a valid token format." }, 503);
  try {
    const messages = [];
    let complete = false;
    for (let page = 0; page < 30 && !complete; page++) {
      const before = messages.length ? `&before=${messages.at(-1).id}` : "";
      const response = await fetch(`https://discord.com/api/v10/channels/${channel}/messages?limit=100${before}`, {
        headers: { authorization: `Bot ${token}`, "user-agent": "DiscordBot (https://github.com/replitcode956-hub/spec, 1.0)" },
      });
      if (!response.ok) return json({ error: "vouches unavailable", discordStatus: response.status }, 502);
      const batch = await response.json();
      messages.push(...batch);
      complete = batch.length < 100;
    }
    const rated = messages
      .filter((message) => !message.author.bot && /^[+-]rep\b/i.test(message.content.trim()));
    const allPositive = rated.filter((message) => message.content.trim().startsWith("+"));
    const hidden = new Set((env?.STORE ? await readList(env, "hidden-vouches") : []).map((vouch) => vouch.date));
    const positive = allPositive.filter((message) => !hidden.has(message.timestamp));
    const vouches = positive.slice(0, 60).map(({ author, content, timestamp }) => ({
      name: author.global_name || author.username,
      text: content.trim().slice(4).replace(/<[^>]*>/g, "").trim().slice(0, 300),
      date: timestamp,
    })).filter((vouch) => vouch.text);
    const blank = messages.filter((message) => !message.author.bot && !message.content).length;
    return cached({ vouches, positive: positive.length, negative: rated.length - allPositive.length, read: messages.length, blank, complete }, 300);
  } catch (error) {
    return json({ error: "vouches unavailable", reason: error.name }, 502);
  }
}
