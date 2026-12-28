// ADMIN_IDS is a comma-separated list of Discord user IDs. Unset means nobody is an admin.
export function isAdmin(user) {
  const ids = (process.env.ADMIN_IDS || "").split(",").map((id) => id.trim()).filter(Boolean);
  return Boolean(user && ids.includes(user.id));
}
