import { cached, json } from "../lib/http.js";

const INVITE = "mistt";

export async function GET() {
  try {
    const response = await fetch(`https://discord.com/api/v10/invites/${INVITE}?with_counts=true`);
    if (!response.ok) return json({ error: "invite unavailable" }, 502);
    const data = await response.json();
    if (!data.guild) return json({ error: "invite unavailable" }, 502);
    const { id, name, icon } = data.guild;
    return cached({
      guild: { id, name, icon },
      approximate_member_count: data.approximate_member_count,
      approximate_presence_count: data.approximate_presence_count,
    }, 300);
  } catch {
    return json({ error: "invite unavailable" }, 502);
  }
}
