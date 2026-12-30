const $ = (id) => document.getElementById(id);
const make = (tag, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });

async function api(url, data) {
  const response = await fetch(url, data ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) } : { cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || "Something went wrong."), { status: response.status });
  return result;
}

const pageTitle = document.title;

function chat(ticketId, onStatus) {
  const box = $("chat");
  const form = $("chat-form");
  const note = $("chat-status");
  const send = form.querySelector("button");
  let after = 0;
  let busy = false;
  let stopped = false;
  let first = true;
  let closed = false;
  let unread = 0;
  let ticks = 0;
  let heard = Date.now();
  box.replaceChildren();

  async function load() {
    if (busy || stopped) return;
    busy = true;
    try {
      const data = await api(`/api/tickets/messages?ticket=${ticketId}&after=${after}`);
      if (stopped) return;
      const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      let own = false;
      let added = false;
      for (const message of data.messages) {
        if (message.id <= after) continue;
        after = message.id;
        added = true;
        heard = Date.now();
        own ||= message.mine;
        if (!first && !message.mine && document.hidden) unread++;
        const item = make("div", "", message.mine ? "msg mine" : "msg");
        const who = `${message.staff && message.name !== "System" ? "Staff · " : ""}${message.name}`;
        item.append(make("small", `${who} · ${new Date(message.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`), make("p", message.body));
        box.append(item);
      }
      if (added && (first || atBottom || own)) box.scrollTop = box.scrollHeight;
      first = false;
      if (unread) document.title = `(${unread}) ${pageTitle}`;
      closed = data.status !== "open";
      form.elements.body.disabled = closed;
      form.elements.body.placeholder = closed ? "This ticket is closed" : "Write a message";
      onStatus?.(data.status);
    } catch (error) {
      note.textContent = error.message;
    } finally {
      busy = false;
    }
  }

  form.onsubmit = async (event) => {
    event.preventDefault();
    const input = form.elements.body;
    const body = input.value.trim();
    if (!body || send.disabled) return;
    send.disabled = true;
    heard = Date.now();
    try {
      await api("/api/tickets/messages", { ticket: ticketId, body });
      input.value = "";
      note.textContent = "";
      await load();
    } catch (error) {
      note.textContent = error.message;
    } finally {
      send.disabled = false;
    }
  };

  const seen = () => {
    if (document.hidden) return;
    unread = 0;
    document.title = pageTitle;
    load();
  };
  document.addEventListener("visibilitychange", seen);
  load();
  const timer = setInterval(() => {
    const quiet = Date.now() - heard > 2 * 60 * 1000;
    const every = document.hidden ? (closed ? 0 : 5) : closed ? 10 : quiet ? 3 : 1;
    if (every && ++ticks % every === 0) load();
  }, 3000);
  return () => {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", seen);
    document.title = pageTitle;
  };
}

async function terms() {
  const [html, settings] = await Promise.all([
    fetch("/terms/").then((response) => (response.ok ? response.text() : "")),
    api("/api/status").catch(() => ({})),
  ]);
  const page = new DOMParser().parseFromString(html, "text/html");
  const text = (id) => page.getElementById(id)?.textContent.trim() || "";
  return { included: settings.termsIncluded || text("included"), refunds: settings.termsRefunds || text("refunds") };
}

async function buyPage() {
  terms().then(({ included, refunds }) => {
    if (!included || !refunds) return;
    $("included").textContent = included;
    $("refunds").textContent = refunds;
    $("before-paying").hidden = false;
  }).catch(() => {});
  const data = await api("/api/shop");
  $("channel").href = data.channelUrl;
}

async function teamPage() {
  const { team } = await api("/api/team");
  $("team").replaceChildren(...(team.length ? team.map((person) => {
    const card = make("div", "", "card person");
    const picture = person.avatar ? Object.assign(make("img"), { src: person.avatar, alt: "", width: 72, height: 72 }) : make("div", person.name.slice(0, 1).toUpperCase(), "initial");
    const roles = make("p", "", "roles");
    roles.append(...person.roles.map((role) => make("span", role)));
    card.append(picture, make("h3", person.name), make("p", person.title), roles);
    return card;
  }) : [make("p", "The team list is coming soon.")]));
}

async function termsPage() {
  const settings = await api("/api/status");
  if (settings.termsIncluded) $("included").textContent = settings.termsIncluded;
  if (settings.termsRefunds) $("refunds").textContent = settings.termsRefunds;
}

async function showGiveaways() {
  const { giveaways } = await api("/api/giveaways");
  $("giveaways").replaceChildren(...(giveaways.length ? giveaways.map((g) => {
    const card = make("div", "", "card");
    const over = g.winner_name || Date.parse(g.ends_at) <= Date.now();
    card.append(make("h3", g.prize), make("p", `${over ? "Ended" : "Ends"} ${new Date(g.ends_at).toLocaleString()} · ${g.entries} entered`, "small"));
    if (g.won) card.append(make("p", "You won! Open a ticket to claim it.", "big"));
    else if (g.winner_name) card.append(make("p", `Winner: ${g.winner_name}`));
    else if (over) card.append(make("p", "No winner."));
    else if (g.entered) card.append(make("p", "You are entered."));
    else {
      const enter = make("button", "Enter");
      enter.type = "button";
      enter.addEventListener("click", async () => {
        enter.disabled = true;
        try {
          await api("/api/giveaways", { id: g.id });
          await showGiveaways();
        } catch (error) {
          enter.disabled = false;
          card.append(make("p", error.message, "small"));
        }
      });
      card.append(enter);
    }
    return card;
  }) : [make("p", "No giveaways right now.")]));
}

function showPrice(data) {
  $("price").textContent = `Price: $${data.price} USD`;
  const used = [data.ticket.discount, data.ticket.referral].filter(Boolean);
  $("codes").textContent = used.length ? `Codes on this ticket: ${used.join(", ")}` : "";
}

const answer = (value, yes = "Yes", no = "No") => (value === null ? "Could not check" : value ? yes : no);

async function accountPage(render) {
  try {
    const data = await api("/api/me/dashboard");
    await render(data);
    $("content").hidden = false;
    $("page-status").textContent = "";
  } catch (error) {
    if (error.status === 401) {
      $("login-needed").hidden = false;
      $("page-status").textContent = "";
    } else {
      $("page-status").textContent = error.message;
    }
  }
}

function dashboardPage(data) {
  if (data.referral) {
    $("referral-section").hidden = false;
    $("referral").textContent = data.referral.code;
    $("referral-sales").textContent = `Sales from your code: ${data.referral.sales}`;
  }
  showGiveaways().catch((error) => $("giveaways").replaceChildren(make("p", error.message)));
  $("hello").textContent = data.user.name;
  $("paid").textContent = data.paid ? "Paid" : "Not paid";
  const latest = data.payments[0];
  $("method").textContent = latest ? `Paid with ${latest.method} · $${latest.amount}` : data.paid ? "You have the Buyer role. No payment record on the site." : "";
  $("buyer").textContent = answer(data.roles.buyer);
  $("tracker").textContent = answer(data.roles.tracker);
  $("ticket").textContent = data.ticket ? `#${data.ticket.id} · ${data.ticket.status}` : "None";
  $("ticket-link").textContent = data.ticket ? "Open ticket chat" : "Make a ticket";
  $("role-note").textContent = data.roles.member === false ? "You are not in our Discord server, so you have no roles there." : "";
  $("payments").replaceChildren(...(data.payments.length
    ? data.payments.map((p) => make("p", `${new Date(p.at).toLocaleDateString()} · ${p.method} · $${p.amount}`))
    : [make("p", "No payments recorded.")]));
}

function ticketPage(data) {
  terms().then(({ refunds }) => {
    if (!refunds) return;
    $("refunds").textContent = refunds;
    $("refund-line").hidden = false;
  }).catch(() => {});
  const start = (id) => {
    $("start").hidden = true;
    $("chat-section").hidden = false;
    $("ticket-title").textContent = `Ticket #${id}`;
    chat(id, (status) => ($("start").hidden = status === "open"));
  };
  $("code-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = event.target.elements.code;
    try {
      const { message } = await api("/api/codes", { code: input.value });
      input.value = "";
      $("code-status").textContent = message;
      showPrice(await api("/api/me/dashboard"));
    } catch (error) {
      $("code-status").textContent = error.message;
    }
  });
  if (data.ticket) {
    showPrice(data);
    start(data.ticket.id);
    $("code-form").hidden = data.ticket.status !== "open";
  }
  if (!data.ticket) $("start").hidden = false;
  $("open-ticket").addEventListener("click", async (event) => {
    event.target.disabled = true;
    try {
      await api("/api/tickets", {});
      location.reload();
    } catch (error) {
      $("page-status").textContent = error.message;
      event.target.disabled = false;
    }
  });
}

if (document.body.dataset.page === "buy") buyPage().catch(() => {});
if (document.body.dataset.page === "terms") termsPage().catch(() => {});
if (document.body.dataset.page === "team") teamPage().catch((error) => $("team").replaceChildren(make("p", error.message)));
if (document.body.dataset.page === "dashboard") accountPage(dashboardPage);
if (document.body.dataset.page === "ticket") accountPage(ticketPage);
