(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const make = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const tray = make("div", { id: "toasts" });
  tray.setAttribute("role", "status");
  document.body.append(tray);
  function toast(text, link) {
    const box = make("div", { className: "toast" }, make("span", { textContent: text }));
    if (link) box.append(make("a", { href: link[1], textContent: link[0] }));
    tray.replaceChildren(box);
    setTimeout(() => box.remove(), link ? 9000 : 2500);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast("Copied"); }
    catch { toast("Could not copy"); }
  }
  $$("main code").forEach((code) => {
    if (code.closest("pre") || code.nextElementSibling?.matches("button.copy")) return;
    code.tabIndex = 0;
    code.setAttribute("role", "button");
    code.title = "Click to copy";
    code.addEventListener("click", () => copy(code.textContent));
    code.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      copy(code.textContent);
    });
  });

  $("#download")?.addEventListener("click", () => toast("Next: put the DLL in BepInEx\\plugins.", ["Install guide", "/docs/#install"]));

  if (matchMedia("(hover: hover)").matches && !still.matches) {
    addEventListener("pointermove", (event) => {
      const card = event.target.closest?.(".card, details, .log-section");
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - box.left}px`);
      card.style.setProperty("--my", `${event.clientY - box.top}px`);
    }, { passive: true });
  }

  const nav = $("nav.top");
  const onScroll = () => nav?.classList.toggle("scrolled", scrollY > 8);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const footer = $("footer");
  if (footer) {
    const columns = [
      ["Menu", [["Download", "https://github.com/saltybrand/Spectral/releases/latest"], ["Install guide", "/docs/"], ["Menu info", "/info/"], ["Buy", "/buy/"]]],
      ["Community", [["Discord", "https://discord.gg/mistt"], ["Team", "/team/"], ["Vouches", "/#vouches"], ["Report a bug", "/#report"]]],
      ["Account", [["Dashboard", "/dashboard/"], ["Ticket", "/ticket/"], ["Terms and refunds", "/terms/"], ["Privacy", "/privacy/"]]],
    ];
    const map = make("nav", { className: "sitemap" }, ...columns.map(([title, links]) =>
      make("div", {}, make("h2", { textContent: title }), ...links.map(([label, href]) => make("a", { href, textContent: label })))));
    map.setAttribute("aria-label", "Site map");
    footer.prepend(map);
  }

  const steps = $$("#install ol li input");
  if (steps.length) {
    const bar = make("span");
    const label = make("p", { className: "small" });
    const meter = make("div", { className: "meter" }, bar);
    $("#install h2").after(meter, label);
    const update = () => {
      const done = steps.filter((step) => step.checked).length;
      bar.style.width = `${(done / steps.length) * 100}%`;
      label.textContent = done === steps.length ? "All steps done. Launch the game." : `${done} of ${steps.length} steps done`;
    };
    steps.forEach((step) => step.addEventListener("change", update));
    update();
  }

  const wanted = new URLSearchParams(location.search).get("issue");
  if (wanted) {
    const found = $$("#faq-list details").find((item) => $("summary", item)?.textContent === wanted);
    if (found) {
      found.open = true;
      found.closest("section")?.classList.add("seen");
      found.scrollIntoView({ block: "center" });
    }
  }

  const items = [
    ["Home", "Page", "/", "start"],
    ["Download the menu", "GitHub", "https://github.com/saltybrand/Spectral/releases/latest", "dll latest release get"],
    ["Install BepInEx 5", "Docs", "/docs/#bepinex", "setup guide"],
    ["Install the menu", "Docs", "/docs/#install", "setup guide plugins dll"],
    ["Common issues", "Docs", "/docs/#help", "help problem fix not working"],
    ["Controls", "Menu info", "/info/#controls", "keys buttons open menu f6"],
    ["Update log", "Menu info", "/info/#updates", "changes version release notes"],
    ["Module categories", "Menu info", "/info/#modules", "features mods"],
    ["Buy", "Page", "/buy/", "price payment steam gift card"],
    ["Open a ticket", "Account", "/ticket/", "support chat staff"],
    ["Dashboard", "Account", "/dashboard/", "paid role referral giveaway"],
    ["Team", "Page", "/team/", "developers staff"],
    ["Terms and refunds", "Page", "/terms/", "policy"],
    ["Privacy", "Page", "/privacy/", "data"],
    ["Join the Discord", "Discord", "https://discord.gg/mistt", "server community"],
    ["Report a bug or suggest something", "Home", "/#report", "feedback"],
    ["Switch light or dark theme", "Action", "", "colour color mode"],
  ];

  const input = make("input", { type: "search", placeholder: "Search pages and help", autocomplete: "off" });
  const list = make("ul", { id: "palette-list" });
  const empty = make("p", { textContent: "Nothing found.", hidden: true });
  const dialog = make("dialog", { className: "palette" }, input, list, empty);
  dialog.setAttribute("aria-label", "Search the site");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-label", "Search pages and help");
  input.setAttribute("aria-controls", "palette-list");
  input.setAttribute("aria-expanded", "true");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Results");
  document.body.append(dialog);

  let shown = [];
  let active = 0;
  let loaded = false;

  function run([, , href]) {
    dialog.close();
    if (!href) return $(".theme-toggle")?.click();
    location.assign(href);
  }

  function select(index) {
    if (!shown.length) return input.removeAttribute("aria-activedescendant");
    active = (index + shown.length) % shown.length;
    [...list.children].forEach((row, at) => row.setAttribute("aria-selected", String(at === active)));
    list.children[active].scrollIntoView({ block: "nearest" });
    input.setAttribute("aria-activedescendant", list.children[active].id);
  }

  function render() {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    shown = items.filter(([label, hint, , extra]) => {
      const text = `${label} ${hint} ${extra}`.toLowerCase();
      return words.every((word) => text.includes(word));
    }).slice(0, words.length ? 12 : items.length);
    list.replaceChildren(...shown.map((item, index) => {
      const row = make("li", { id: `palette-${index}` }, make("span", { textContent: item[0] }), make("small", { textContent: item[1] }));
      row.setAttribute("role", "option");
      row.addEventListener("click", () => run(item));
      row.addEventListener("pointermove", () => index !== active && select(index));
      return row;
    }));
    empty.hidden = shown.length > 0;
    select(0);
  }

  async function loadIssues() {
    if (loaded) return;
    loaded = true;
    try {
      const response = await fetch("/docs/");
      if (!response.ok) return;
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      page.querySelectorAll("#faq-list summary").forEach((summary) => {
        const title = summary.textContent;
        items.push([title, "Common issue", `/docs/?issue=${encodeURIComponent(title)}`, summary.parentElement.textContent]);
      });
      render();
    } catch {
      loaded = false;
    }
  }

  function open() {
    if (dialog.open) return;
    input.value = "";
    dialog.showModal();
    render();
    input.focus();
    loadIssues();
  }

  input.addEventListener("input", render);
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") { event.preventDefault(); select(active + 1); }
    if (event.key === "ArrowUp") { event.preventDefault(); select(active - 1); }
    if (event.key === "Enter" && shown[active]) { event.preventDefault(); run(shown[active]); }
  });
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
  addEventListener("keydown", (event) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
    const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
    const slash = event.key === "/" && !typing && !$("#faq-search");
    if (!shortcut && !slash) return;
    event.preventDefault();
    dialog.open ? dialog.close() : open();
  });

  const right = $("nav.top .nav-right");
  if (right) {
    const button = make("button", { type: "button", className: "search-button" });
    button.setAttribute("aria-label", "Search the site");
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
    button.append(make("kbd", { textContent: /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K" }));
    button.addEventListener("click", open);
    right.prepend(button);
  }

  const canvas = $("#hero-canvas");
  const pen = canvas?.getContext("2d");
  if (pen) {
    const pointer = { x: -999, y: -999 };
    let dots = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = true;
    let color = "#fff";

    const theme = () => (color = getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#fff");
    function size() {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      dots = Array.from({ length: Math.min(90, Math.round((width * height) / 14000)) }, () => ({
        x: Math.random() * width, y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
        r: Math.random() * 1.4 + 0.6,
      }));
    }
    function line(a, b, reach, strength) {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance > reach) return;
      pen.globalAlpha = (1 - distance / reach) * strength;
      pen.beginPath();
      pen.moveTo(a.x, a.y);
      pen.lineTo(b.x, b.y);
      pen.stroke();
    }
    function draw() {
      pen.clearRect(0, 0, width, height);
      pen.fillStyle = pen.strokeStyle = color;
      dots.forEach((dot, index) => {
        dot.x = (dot.x + dot.vx + width) % width;
        dot.y = (dot.y + dot.vy + height) % height;
        pen.globalAlpha = 0.45;
        pen.beginPath();
        pen.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
        pen.fill();
        for (let next = index + 1; next < dots.length; next++) line(dot, dots[next], 110, 0.18);
        line(dot, pointer, 180, 0.6);
      });
    }
    function loop() {
      draw();
      frame = requestAnimationFrame(loop);
    }
    function sync() {
      cancelAnimationFrame(frame);
      if (still.matches) return draw();
      if (visible && !document.hidden) loop();
    }

    theme();
    size();
    sync();
    new ResizeObserver(() => {
      if (canvas.clientWidth === width && canvas.clientHeight === height) return;
      size();
      sync();
    }).observe(canvas);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(canvas);
    new MutationObserver(() => { theme(); sync(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", sync);
    still.addEventListener("change", sync);
    canvas.parentElement.addEventListener("pointermove", (event) => {
      const box = canvas.getBoundingClientRect();
      pointer.x = event.clientX - box.left;
      pointer.y = event.clientY - box.top;
    });
    canvas.parentElement.addEventListener("pointerleave", () => (pointer.x = pointer.y = -999));
  }
})();
