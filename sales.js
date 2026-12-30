(() => {
  const userForm = $("user-form");
  const field = (name) => userForm.elements.namedItem(name);
  const REPLIES = [
    "Hi, thanks for your ticket. Which payment method do you want to use?",
    "We take Steam gift cards. It is $10 USD.",
    "Payment received, thank you.",
    "Is there anything else before I close this ticket?",
  ];
  let data = null;
  let selected = null;
  let stopChat = null;
  let chosenMethod = "";

  const button = (text, onClick) => {
    const element = make("button", text);
    element.type = "button";
    element.addEventListener("click", onClick);
    return element;
  };

  async function act(payload, output = $("chat-status")) {
    try {
      await api("/api/admin/sales", payload);
      output.textContent = "Done.";
      await load();
      return true;
    } catch (error) {
      output.textContent = error.message;
      return false;
    }
  }

  function row(cells, tag = "td") {
    const tr = document.createElement("tr");
    tr.append(...cells.map((cell) => {
      const td = document.createElement(tag);
      td.append(cell);
      return td;
    }));
    return tr;
  }

  function fill(id, nodes, empty) {
    $(id).replaceChildren(...(nodes.length ? nodes : [make("p", empty)]));
  }

  function select(ticket) {
    selected = ticket.id;
    chosenMethod = "";
    stopChat?.();
    $("chat-section").hidden = false;
    $("chat-status").textContent = "";
    history.replaceState(null, "", `#${ticket.id}`);
    stopChat = chat(ticket.id);
    showSelected();
    $("chat-section").scrollIntoView();
  }

  function showSelected() {
    const ticket = data.tickets.find((t) => t.id === selected);
    if (!ticket) {
      stopChat?.();
      $("chat-section").hidden = true;
      return;
    }
    $("ticket-title").textContent = `#${ticket.id} · ${ticket.user_name} · ${ticket.status}${ticket.method ? ` · paid with ${ticket.method}` : " · not paid"} · price $${ticket.price}${ticket.discount ? ` · code ${ticket.discount}${ticket.expired ? " (no longer valid)" : ""}` : ""}${ticket.referral ? ` · referred by ${ticket.referral}` : ""}${ticket.claimed_name ? ` · claimed by ${ticket.claimed_name}` : " · unclaimed"}`;
    const method = make("select");
    method.setAttribute("aria-label", "Payment method");
    method.append(...data.methods.map((m) => new Option(m)));
    method.value = chosenMethod || data.methods[0];
    method.addEventListener("change", () => (chosenMethod = method.value));
    const mine = ticket.claimed_id === data.me;
    const claim = button(mine ? "Release ticket" : ticket.claimed_id ? "Take over" : "Claim ticket", () => {
      if (mine) return act({ action: "unclaim", id: ticket.id });
      if (ticket.claimed_id && !confirm(`Take this ticket from ${ticket.claimed_name}?`)) return;
      act({ action: "claim", id: ticket.id, force: Boolean(ticket.claimed_id) });
    });
    $("ticket-actions").replaceChildren(
      claim,
      button("Download transcript", () => transcript(ticket)),
      method,
      button(`Mark paid ($${ticket.price})`, () => {
        if (confirm(`Mark ${ticket.user_name} as paid with ${method.value}?`)) act({ action: "pay", id: ticket.id, userId: ticket.user_id, name: ticket.user_name, method: method.value, amount: ticket.price });
      }),
      button("Give Buyer role", () => act({ action: "giveRole", userId: ticket.user_id })),
      button(ticket.status === "open" ? "Close ticket" : "Reopen ticket", () => act({ action: ticket.status === "open" ? "close" : "reopen", id: ticket.id })),
      button("Delete ticket and chat", () => {
        if (confirm("Delete this ticket and every message in it?")) act({ action: "delete", id: ticket.id });
      }),
      button("User details", () => {
        field("userId").value = ticket.user_id;
        field("name").value = ticket.user_name;
        lookup();
        userForm.scrollIntoView();
      }),
    );
  }

  async function transcript(ticket) {
    try {
      const { messages } = await api(`/api/tickets/messages?ticket=${ticket.id}&after=0`);
      const lines = [
        `Spectral ticket #${ticket.id}`,
        `User: ${ticket.user_name} (${ticket.user_id})`,
        `Status: ${ticket.status}`,
        `Opened: ${ticket.created_at}`,
        ...data.payments.filter((p) => p.user_id === ticket.user_id).map((p) => `Payment: ${p.at} ${p.method} $${p.amount} recorded by ${p.by_name}`),
        "",
        ...messages.map((m) => `[${m.at}] ${m.staff ? "Staff " : ""}${m.name}: ${m.body}`),
      ];
      const link = make("a");
      link.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
      link.download = `ticket-${ticket.id}.txt`;
      link.click();
      $("chat-status").textContent = "Transcript downloaded. It may contain gift card codes, so keep it private.";
    } catch (error) {
      $("chat-status").textContent = error.message;
    }
  }

  function showTickets() {
    const filter = $("filter").value;
    const query = $("search").value.trim().toLowerCase();
    const list = data.tickets.filter((t) => (filter === "all" || t.status === filter) && (!query || `${t.user_name} ${t.user_id} ${t.id}`.toLowerCase().includes(query)));
    fill("tickets", list.map((t) => {
      const card = make("div", "", "card");
      const waiting = t.status === "open" && !t.last_staff ? " · waiting for you" : "";
      card.append(make("h3", `#${t.id} · ${t.user_name} · ${t.status}${waiting}${t.claimed_name ? ` · ${t.claimed_name}` : ""}`), make("p", `${t.method ? `Paid with ${t.method}` : "Not paid"} · ${new Date(t.updated_at).toLocaleString()}`, "small"), make("p", t.last_message || "No messages yet", "notes"), button("Open chat", () => select(t)));
      return card;
    }), "No tickets here.");
  }

  async function lookup() {
    const output = $("user-result");
    if (!field("userId").reportValidity()) return;
    output.textContent = "Looking up...";
    try {
      const found = await api("/api/admin/sales", { action: "lookup", userId: field("userId").value.trim() });
      const yes = (v) => (v === null ? "unknown" : v ? "yes" : "no");
      output.textContent = [
        `In server: ${yes(found.roles.member)} · Buyer: ${yes(found.roles.buyer)} · Tracker: ${yes(found.roles.tracker)}`,
        `Payments: ${found.payments.map((p) => `${p.method} $${p.amount}`).join(", ") || "none"}`,
        `Latest ticket: ${found.ticket ? `#${found.ticket.id} (${found.ticket.status})` : "none"}`,
        `Blocked: ${found.blocked ? `yes ${found.blocked.reason}` : "no"}`,
      ].join("\n");
    } catch (error) {
      output.textContent = error.message;
    }
  }

  function render() {
    $("open").textContent = data.totals.open;
    $("buyers").textContent = data.totals.buyers;
    $("sales").textContent = data.totals.sales;
    $("revenue").textContent = `$${data.totals.revenue}`;
    const ok = (v) => (v ? "found" : "NOT found");
    $("bot").textContent = `Bot: ${data.bot.ready ? "connected" : "NOT connected"} · Buyer role ${ok(data.bot.buyer)} · Tracker role ${ok(data.bot.tracker)} · Ticket alerts ${data.bot.alerts ? "on" : "off (add TICKET_WEBHOOK_URL)"}`;
    if (!field("method").options.length) {
      field("method").append(...data.methods.map((m) => new Option(m)));
      field("amount").value = data.price;
    }
    showTickets();
    if (selected) showSelected();
    $("payments").replaceChildren(
      row(["Date", "User", "Method", "USD", "Note", "By", "Actions"], "th"),
      ...data.payments.map((p) => row([new Date(p.at).toLocaleDateString(), `${p.user_name} (${p.user_id})`, p.method, String(p.amount), [p.note, p.discount, p.referral].filter(Boolean).join(" · "), p.by_name, button("Remove", () => {
        if (confirm("Remove this payment record?")) act({ action: "unpay", id: p.id }, $("user-result"));
      })])),
    );
    fill("blocked", data.blocked.map((b) => {
      const line = make("div", "", "row");
      line.append(make("p", `${b.user_id} · ${b.reason || "no reason"} · by ${b.by_name}`), button("Unblock", () => act({ action: "unblock", userId: b.user_id }, $("user-result"))));
      return line;
    }), "Nobody is blocked.");
    $("log").replaceChildren(...data.log.map((l) => row([new Date(l.at).toLocaleString(), l.by_name, l.action])));
  }

  async function load() {
    data = await api("/api/admin/sales");
    render();
  }

  userForm.addEventListener("submit", (event) => event.preventDefault());
  userForm.querySelectorAll("[data-act]").forEach((element) => element.addEventListener("click", async () => {
    const action = element.dataset.act;
    if (action === "lookup") return lookup();
    if (!field("userId").reportValidity()) return;
    const userId = field("userId").value.trim();
    if (!confirm(`${element.textContent} for ${userId}?`)) return;
    await act({ action, userId, name: field("name").value, method: field("method").value, amount: Number(field("amount").value), note: field("note").value, reason: field("note").value }, $("user-result"));
  }));
  $("filter").addEventListener("change", showTickets);
  $("search").addEventListener("input", showTickets);
  $("quick").append(...REPLIES.map((text) => button(text.slice(0, 28) + "...", () => {
    $("chat-form").elements.body.value = text;
  })));
  $("clear-reports").addEventListener("click", () => {
    if (confirm("Delete every report in the inbox?")) act({ action: "clearReports" }, $("user-result"));
  });
  $("export").addEventListener("click", () => {
    const cell = (value) => `"${String(value).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const lines = [["date", "user_id", "user_name", "method", "usd", "note", "added_by", "discount", "referral"], ...data.payments.map((p) => [p.at, p.user_id, p.user_name, p.method, p.amount, p.note, p.by_name, p.discount || "", p.referral || ""])];
    const link = make("a");
    link.href = URL.createObjectURL(new Blob([lines.map((line) => line.map(cell).join(",")).join("\n")], { type: "text/csv" }));
    link.download = "payments.csv";
    link.click();
  });

  setInterval(() => { if (!document.hidden && data) load().catch(() => {}); }, 15000);
  load().then(() => {
    $("who").textContent = "";
    $("panel").hidden = false;
    const ticket = data.tickets.find((t) => `#${t.id}` === location.hash);
    if (ticket) select(ticket);
  }).catch((error) => ($("who").textContent = error.message));
})();
