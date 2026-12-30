const API = "https://discord.com/api/v10";

export const botToken = () => (process.env.DISCORD_BOT_TOKEN || "").trim().replace(/^["']|["']$/g, "").replace(/^Bot\s+/i, "");

function discord(path, options = {}) {
  return fetch(API + path, {
    ...options,
    headers: { authorization: `Bot ${botToken()}`, "user-agent": "DiscordBot (https://github.com/replitcode956-hub/spec, 1.0)", ...options.headers },
  });
}

let cache = null;

export async function guildInfo() {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache;
  const channel = process.env.VOUCH_CHANNEL_ID;
  if (!botToken() || !/^\d{17,20}$/.test(channel || "")) return null;
  const channelResponse = await discord(`/channels/${channel}`);
  if (!channelResponse.ok) return null;
  const { guild_id: guildId } = await channelResponse.json();
  const rolesResponse = await discord(`/guilds/${guildId}/roles`);
  if (!rolesResponse.ok) return null;
  const roles = await rolesResponse.json();
  const find = (override, name) =>
    override || roles.find((role) => role.name.toLowerCase().replace(/[^a-z]/g, "") === name)?.id || null;
  cache = {
    at: Date.now(),
    guildId,
    buyer: find(process.env.BUYER_ROLE_ID, "buyer"),
    tracker: find(process.env.TRACKER_ROLE_ID, "tracker"),
  };
  return cache;
}

export async function guildProfile() {
  const info = await guildInfo();
  if (!info) return null;
  const response = await discord(`/guilds/${info.guildId}?with_counts=true`);
  return response.ok ? response.json() : null;
}

export async function memberRoles(userId) {
  const unknown = { checked: false, member: null, buyer: null, tracker: null };
  try {
    const guild = await guildInfo();
    if (!guild) return unknown;
    const response = await discord(`/guilds/${guild.guildId}/members/${userId}`);
    if (response.status === 404) return { checked: true, member: false, buyer: false, tracker: false };
    if (!response.ok) return unknown;
    const { roles } = await response.json();
    const has = (id) => (id ? roles.includes(id) : null);
    return { checked: true, member: true, buyer: has(guild.buyer), tracker: has(guild.tracker) };
  } catch {
    return unknown;
  }
}

export async function setBuyerRole(userId, give) {
  const guild = await guildInfo();
  if (!guild?.buyer) return "The bot cannot find a role named Buyer.";
  const response = await discord(`/guilds/${guild.guildId}/members/${userId}/roles/${guild.buyer}`, { method: give ? "PUT" : "DELETE" });
  if (response.ok) return null;
  if (response.status === 403) return "The bot needs Manage Roles, and its own role must sit above Buyer.";
  if (response.status === 404) return "That user is not in the server.";
  return "Discord refused the change.";
}

export async function memberProfile(userId) {
  try {
    const guild = await guildInfo();
    if (!guild) return null;
    const [memberResponse, rolesResponse] = await Promise.all([
      discord(`/guilds/${guild.guildId}/members/${userId}`),
      discord(`/guilds/${guild.guildId}/roles`),
    ]);
    if (!memberResponse.ok || !rolesResponse.ok) return null;
    const person = await memberResponse.json();
    const names = (await rolesResponse.json())
      .filter((role) => person.roles.includes(role.id))
      .sort((a, b) => b.position - a.position)
      .slice(0, 3)
      .map((role) => role.name);
    const hash = person.user.avatar;
    return {
      name: person.nick || person.user.global_name || person.user.username,
      avatar: hash ? `https://cdn.discordapp.com/avatars/${userId}/${hash}.png?size=128` : null,
      roles: names,
    };
  } catch {
    return null;
  }
}
