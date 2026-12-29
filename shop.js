const $ = (id) => document.getElementById(id);
const make = (tag, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });

async function api(url, data) {
  const response = await fetch(url, data ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) } : { cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || "Something went wrong."), { status: response.status });
  return result;
}

function chat(ticketId, onStatus) {
  const box = $("chat");
  const form = $("chat-form");
  const note = $("chat-status");
  let after = 0;
  let busy = false;
  let stopped = false;
  box.replaceChildren();

  async function load() {
    if (busy || stopped || document.hidden) return;
    busy = true;
    try {
      const data = await api(`/api/tickets/messages?ticket=${ticketId}&after=${after}`);
      if (stopped) return;
      for (const message of data.messages) {
        if (message.id <= after) continue;
        after = message.id;
        const item = make("div", "", message.mine ? "msg mine" : "msg");
        item.append(make("small", `${message.staff ? "Staff · " : ""}${message.name} · ${new Date(message.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`), make("p", message.body));
        box.append(item);
        box.scrollTop = box.scrollHeight;
      }
      const closed = data.status !== "open";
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
    if (!body) return;
    try {
      await api("/api/tickets/messages", { ticket: ticketId, body });
      input.value = "";
      note.textContent = "";
      await load();
    } catch (error) {
      note.textContent = error.message;
    }
  };

  load();
  const timer = setInterval(load, 3000);
  return () => { stopped = true; clearInterval(timer); };
}

async function buyPage() {
  const data = await api("/api/shop");
  $("channel").href = data.channelUrl;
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
  const start = (id) => {
    $("start").hidden = true;
    $("chat-section").hidden = false;
    $("ticket-title").textContent = `Ticket #${id}`;
    chat(id, (status) => ($("start").hidden = status === "open"));
  };
  if (data.ticket) start(data.ticket.id);
  else $("start").hidden = false;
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
if (document.body.dataset.page === "dashboard") accountPage(dashboardPage);
if (document.body.dataset.page === "ticket") accountPage(ticketPage);
