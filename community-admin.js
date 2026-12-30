(() => {
  const button = (text, onClick) => {
    const element = make("button", text);
    element.type = "button";
    element.addEventListener("click", onClick);
    return element;
  };
  const when = (iso) => new Date(iso).toLocaleString();

  async function act(payload) {
    try {
      await api("/api/admin/community", payload);
      $("result").textContent = "Done.";
      await load();
      return true;
    } catch (error) {
      $("result").textContent = error.message;
      alert(error.message);
      return false;
    }
  }

  function item(title, detail, buttons) {
    const card = make("div", "", "card");
    const row = make("div", "", "row");
    row.append(...buttons);
    card.append(make("h3", title), make("p", detail, "notes"), row);
    return card;
  }

  const fill = (id, nodes, empty) => $(id).replaceChildren(...(nodes.length ? nodes : [make("p", empty)]));

  function tableRow(cells, tag = "td") {
    const tr = document.createElement("tr");
    tr.append(...cells.map((cell) => make(tag, String(cell))));
    return tr;
  }

  async function load() {
    const data = await api("/api/admin/community");
    fill("giveaways", data.giveaways.map((g) => item(g.prize, `Ends ${when(g.ends_at)} · ${g.entries} entered · ${g.winner_name ? `Winner: ${g.winner_name} (${g.winner_id})` : "No winner yet"}`, [
      button(g.winner_id ? "Pick someone else" : "Pick winner now", () => {
        if (confirm("Pick a winner at random?")) act({ action: g.winner_id ? "redraw" : "draw", id: g.id });
      }),
      button("Delete", () => {
        if (confirm("Delete this giveaway and its entries?")) act({ action: "deleteGiveaway", id: g.id });
      }),
    ])), "No giveaways yet.");
    fill("discounts", data.discounts.map((c) => item(c.code, `$${c.amount_off} off · used ${c.uses}${c.max_uses ? ` of ${c.max_uses}` : ""}${c.expires_at ? ` · expires ${when(c.expires_at)}` : ""}`, [
      button("Delete", () => {
        if (confirm(`Delete ${c.code}?`)) act({ action: "deleteCode", code: c.code });
      }),
    ])), "No discount codes yet.");
    $("referrals").replaceChildren(tableRow(["Buyer", "Code", "Sales", "Brought in"], "th"), ...data.referrals.map((r) => tableRow([`${r.owner_name} (${r.owner_id})`, r.code, r.sales, r.brought])));
    fill("team", data.team.map((person) => item(person.name, `${person.title} · order ${person.position} · ${person.user_id}`, [
      button("Remove", () => {
        if (confirm(`Remove ${person.name} from the team page?`)) act({ action: "removeMember", userId: person.user_id });
      }),
    ])), "Nobody on the team page yet.");
  }

  const send = (id, action) => $(id).addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));
    for (const key of ["endsAt", "expiresAt"]) if (values[key]) values[key] = new Date(values[key]).toISOString();
    if (await act({ action, ...values })) event.target.reset();
  });
  send("giveaway-form", "newGiveaway");
  send("code-form", "newCode");
  send("team-form", "addMember");

  load().then(() => {
    $("who").textContent = "";
    $("panel").hidden = false;
  }).catch((error) => ($("who").textContent = error.message));
})();
