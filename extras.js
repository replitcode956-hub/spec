(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch {  } },
  };

  async function copy(text, button) {
    const label = button.textContent;
    try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; }
    catch { button.textContent = "Copy failed"; }
    setTimeout(() => (button.textContent = label), 1500);
  }
  const copyButton = (label, text) => {
    const button = make("button", { type: "button", className: "copy", textContent: label });
    button.addEventListener("click", () => copy(text(), button));
    return button;
  };

  document.body.prepend(make("a", { className: "skip", href: "#" + ($("main section")?.id || "top"), textContent: "Skip to content" }));
  const progress = make("div", { id: "progress" });
  const top = make("button", { id: "to-top", type: "button", textContent: "↑ Top", hidden: true });
  top.addEventListener("click", () => scrollTo({ top: 0 }));
  document.body.append(progress, top);

  const links = $$('nav a[href^="#"]:not(.brand), .subnav a');
  function onScroll() {
    const room = document.documentElement.scrollHeight - innerHeight;
    progress.style.transform = `scaleX(${room > 0 ? scrollY / room : 0})`;
    top.hidden = scrollY < 600;
    const current = links.filter((link) => {
      const section = $(link.getAttribute("href"));
      return section && section.getBoundingClientRect().top < 140;
    }).at(-1);
    links.forEach((link) => link.toggleAttribute("aria-current", false));
    current?.setAttribute("aria-current", "true");
  }
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const theme = make("button", { type: "button" });
  const applyTheme = (value) => {
    document.documentElement.dataset.theme = value;
    theme.textContent = value === "light" ? "Dark theme" : "Light theme";
  };
  theme.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    applyTheme(next);
    store.set("theme", next);
  });
  applyTheme(store.get("theme") === "light" ? "light" : "dark");
  theme.className = "theme-toggle";
  $("nav .nav-right")?.append(theme);

  $$("#settings code, #help code").forEach((code) => {
    if (code.textContent.includes("\\")) code.after(copyButton("Copy", () => code.textContent));
  });

  const search = $("#faq-search");
  search?.addEventListener("input", () => {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    $$("#faq-list details").forEach((item) => {
      item.hidden = !item.textContent.toLowerCase().includes(query);
      if (!item.hidden) shown++;
    });
    $("#faq-empty").hidden = shown > 0;
  });
  addEventListener("keydown", (event) => {
    if (search && event.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) {
      event.preventDefault();
      search.focus();
    }
  });

  const releases = $("#releases");
  const releaseSearch = make("input", { type: "search", placeholder: "Search release notes", ariaLabel: "Search release notes" });
  releases?.before(releaseSearch);
  releaseSearch.addEventListener("input", () => {
    const query = releaseSearch.value.trim().toLowerCase();
    $$("details", releases).forEach((item) => (item.hidden = !item.textContent.toLowerCase().includes(query)));
  });

  const done = new Set((store.get("install") || "").split(",").filter(Boolean));
  $$("#install ol li").forEach((step, index) => {
    const box = make("input", { type: "checkbox", checked: done.has(String(index)), ariaLabel: "Step done" });
    step.classList.toggle("done", box.checked);
    box.addEventListener("change", () => {
      step.classList.toggle("done", box.checked);
      box.checked ? done.add(String(index)) : done.delete(String(index));
      store.set("install", [...done].join(","));
    });
    step.prepend(box);
  });

  const message = $("#message");
  if (message) {
  const count = make("p", { className: "small" });
  message.after(count);
  const update = () => (count.textContent = `${message.value.length} / 1500`);
  message.value = store.get("draft") || "";
  update();
  message.addEventListener("input", () => { update(); store.set("draft", message.value); });
  $("#report-form").addEventListener("reset", () => { store.set("draft", ""); setTimeout(update); });
  }

  async function fileDetails() {
    const card = $("#file-info");
    if (!card) return;
    const response = await fetch("/api/release");
    if (!response.ok) return;
    const release = await response.json();
    const dll = release.assets.find((asset) => asset.name.endsWith(".dll"));
    if (!dll) return;
    const parts = [dll.name];
    if (dll.size) parts.push(`${(dll.size / 1048576).toFixed(2)} MB`);
    if (release.published_at) parts.push(`released ${new Date(release.published_at).toLocaleDateString(undefined, { dateStyle: "medium" })}`);
    const info = make("p", { className: "small", textContent: parts.join(" · ") });
    card.replaceChildren(info);
  }
  fileDetails().catch(() => {});

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add("seen"); observer.unobserve(entry.target); }
    }), { rootMargin: "0px 0px -40px 0px" });
    $$("main section").forEach((section) => { section.classList.add("fade"); observer.observe(section); });
  }
})();
