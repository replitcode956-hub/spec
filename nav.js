(() => {
  const bar = document.querySelector("nav.top");
  if (!bar) return;
  const toggle = bar.querySelector(".menu-button");
  if (toggle) {
    bar.classList.add("js");
    const set = (open) => {
      bar.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? "Close" : "Menu";
    };
    toggle.addEventListener("click", () => set(!bar.classList.contains("open")));
    bar.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => set(false)));
  }

  const login = document.getElementById("login");
  if (!login) return;
  const returnTo = { "/dashboard/": "dashboard", "/ticket/": "ticket", "/buy/": "buy", "/team/": "team", "/docs/": "docs", "/info/": "info", "/terms/": "terms" }[location.pathname];
  if (returnTo) login.href = `/api/auth/login?next=${returnTo}`;
  fetch("/api/auth/me")
    .then((response) => response.json())
    .then(({ user }) => {
      if (!user) return;
      document.getElementById("username").textContent = user.name;
      const avatar = document.getElementById("avatar");
      if (user.avatar) avatar.src = `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`;
      else avatar.hidden = true;
      login.hidden = true;
      document.getElementById("account").hidden = false;
    })
    .catch(() => {});
})();
