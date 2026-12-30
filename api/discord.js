import { cached, json } from "../lib/http.js";
import { remember } from "../lib/remember.js";

const INVITE = "mistt";

async function fetchInvite() {
  const response = await fetch(`https://discord.com/api/v10/invites/${INVITE}?with_counts=true`);
  if (!response.ok) throw new Error("invite");
  const data = await response.json();
  if (!data.guild) throw new Error("invite");
  const { id, name, icon } = data.guild;
  return {
    guild: { id, name, icon },
    approximate_member_count: data.approximate_member_count,
    approximate_presence_count: data.approximate_presence_count,
  };
}

export async function GET(request, env, ctx) {
  try {
    return cached(await remember(env, ctx, "invite", 600, fetchInvite), 300);
  } catch {
    return json({ error: "invite unavailable" }, 502);
  }
}
