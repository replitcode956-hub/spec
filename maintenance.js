(() => {
  const DEFAULT_MESSAGE = "We are updating Spectral. Check back soon.";
  const css = `
#down { position:fixed; inset:0; z-index:50; display:grid; place-content:center; justify-items:center; gap:20px; padding:24px; text-align:center; background:#000; color:#fff; overflow:auto; }
#down h2 { font:800 clamp(2rem,10vw,4.5rem)/1 "Orbitron",system-ui,sans-serif; margin:0; color:#fff; }
#down p { color:#a8a8a8; max-width:560px; white-space:pre-wrap; overflow-wrap:anywhere; }
#down span { border:1px solid #2a2a2a; border-radius:999px; padding:6px 16px; font-size:.8rem; font-weight:800; letter-spacing:2px; text-transform:uppercase; }
#down a { color:#000; background:#fff; border-radius:999px; padding:12px 28px; font-weight:700; text-decoration:none; }
#down-note { position:fixed; left:12px; bottom:12px; z-index:50; background:#fff; color:#000; border:1px solid #000; border-radius:999px; padding:8px 16px; font-weight:700; font-size:.85rem; }`;
  const make = (tag, text = "", id = "") => Object.assign(document.createElement(tag), { textContent: text, id });
  let admin = null;

  async function isAdmin() {
    if (admin === null) {
      admin = await fetch("/api/admin/me", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => data?.admin === true, () => false);
    }
    return admin;
  }

  async function show(settings) {
    const allowed = settings.maintenance && (await isAdmin());
    let screen = document.getElementById("down");
    let note = document.getElementById("down-note");
    if (!settings.maintenance || allowed) screen?.remove();
    if (!allowed) note?.remove();
    if (!settings.maintenance) return;
    if (!document.getElementById("down-style")) document.head.append(make("style", css, "down-style"));
    if (allowed) {
      if (!note) document.body.append(make("div", "Site is shut down. Only admins can see it.", "down-note"));
      return;
    }
    if (!screen) {
      screen = make("div", "", "down");
      screen.setAttribute("role", "alert");
      const link = Object.assign(make("a", "Join our Discord"), { href: "https://discord.gg/mistt", target: "_blank", rel: "noopener noreferrer" });
      screen.append(make("h2", "SPECTRAL"), make("span", "Updating"), make("p"), link);
      document.body.append(screen);
    }
    screen.querySelector("p").textContent = settings.maintenanceMessage || DEFAULT_MESSAGE;
  }

  async function poll() {
    if (document.hidden) return;
    try {
      const response = await fetch("/api/status", { cache: "no-store" });
      if (!response.ok) return;
      const settings = await response.json();
      document.dispatchEvent(new CustomEvent("site-settings", { detail: settings }));
      await show(settings);
    } catch {
      return;
    }
  }

  poll();
  setInterval(poll, 20 * 1000);
  document.addEventListener("visibilitychange", poll);
})();
