const CONFIG = {
name: "Spectral",
repo: "saltybrand/Spectral",
features: [
["Movement", "Modules for how you get around."],
["Player", "Modules that affect your own player."],
["Visuals", "Modules that change what you see."],
["Fun", "Extra modules to play around with."],
["Room", "Modules and details for your current lobby."],
["Sound Board", "Sound modules in their own category."],
],
};

const byId = (id) => document.getElementById(id) || document.createElement("div");
const repoUrl = `https://github.com/${CONFIG.repo}`;

function element(tag, text, className = "") {
const node = document.createElement(tag);
node.textContent = text;
node.className = className;
return node;
}

function renderPage() {
byId("name").textContent = CONFIG.name;
byId("source").href = repoUrl;
byId("download").href = `${repoUrl}/releases/latest`;
byId("features").append(...CONFIG.features.map(([title, body]) => {
const card = element("div", "", "card");
card.append(element("h3", title), element("p", body));
return card;
}));
}

function parseNotes(body) {
const sections = [];
let title = "CHANGES";
let current = null;
for (const line of (body || "").split(/\r?\n/)) {
const heading = line.match(/^\s*#{1,6}\s+(.+?)\s*$/)
?? line.match(/^\s*[+-]\s+(added|fixed|removed|changed)\s*$/i);
const item = line.match(/^\s*[-*+]\s+(.+?)\s*$/);
if (heading) {
title = heading[1];
current = null;
} else if (item) {
if (!current) sections.push(current = { title, items: [] });
current.items.push(item[1].replace(/\*\*|`/g, ""));
}
}
return sections;
}

function renderLog(tag, sections) {
byId("log-title").textContent = `Update Log (${tag})`;
byId("log").replaceChildren(...sections.map(({ title, items }) => {
const box = element("div", "", "log-section");
const list = element("ul", "", "log-list");
list.append(...items.map((text) => element("li", text)));
box.append(element("span", title, "log-category"), list);
return box;
}));
}

const counted = new Set();

function stat(name, value) {
const tile = document.querySelector(`[data-stat="${name}"]`);
if (!tile || value === undefined || value === null) return;
const output = tile.querySelector("strong");
tile.hidden = false;
tile.parentElement.hidden = false;
const animate = typeof value === "number" && !counted.has(name) && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches;
counted.add(name);
if (!animate) {
output.textContent = typeof value === "number" ? value.toLocaleString() : value;
return;
}
const start = performance.now();
const step = (time) => {
const part = Math.min(1, Math.max(0, (time - start) / 900));
output.textContent = Math.round(value * (1 - (1 - part) ** 3)).toLocaleString();
if (part < 1) requestAnimationFrame(step);
};
requestAnimationFrame(step);
}

let shownRelease = "";

async function renderLatestRelease() {
try {
const release = await getJson("/api/release", `https://api.github.com/repos/${CONFIG.repo}/releases/latest`);
if (!release) return;
const dll = release.assets.find((asset) => asset.name === "Spectral.Menu.dll")
?? release.assets.find((asset) => asset.name.endsWith(".dll"));
const key = JSON.stringify([release.tag_name, release.body, dll?.browser_download_url]);
if (key === shownRelease) return;

byId("download").href = dll ? dll.browser_download_url : `${repoUrl}/releases/latest`;
byId("version").textContent = `Latest: ${release.tag_name}`;
stat("version", release.tag_name);
const sections = parseNotes(release.body);
if (sections.length) renderLog(release.tag_name, sections);
shownRelease = key;
} catch {
}
}

async function getJson(endpoint, fallback) {
try {
const response = await fetch(endpoint);
if (response.ok) return await response.json();
} catch {

}
const response = await fetch(fallback, { cache: "no-cache" });
return response.ok ? response.json() : null;
}

async function renderDiscord() {
try {
const invite = await getJson("/api/discord", "https://discord.com/api/v9/invites/mistt?with_counts=true");
if (!invite) return;
const { guild, approximate_member_count: members, approximate_presence_count: online } = invite;
if (!guild) return;
byId("discord-name").textContent = guild.name;
if (Number.isFinite(members)) stat("members", members);
if (Number.isFinite(members) && Number.isFinite(online)) {
byId("discord-counts").textContent = `${online.toLocaleString()} online · ${members.toLocaleString()} members`;
}
if (guild.icon) {
const image = element("img", "");
image.alt = "";
image.src = `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`;
byId("discord-icon").replaceChildren(image);
}
} catch {

}
}

const STATUS = "Status: check the Discord for the latest";

async function renderHistory() {
try {
const response = await fetch("/api/releases");
if (!response.ok) return;
const { releases, downloads } = await response.json();
byId("downloads").textContent = `${downloads.toLocaleString()} total downloads`;
stat("downloads", downloads);
byId("releases").replaceChildren(...releases.map(({ tag_name, published_at, body }) => {
const entry = element("details", "");
const date = new Date(published_at).toLocaleDateString(undefined, { dateStyle: "medium" });
entry.append(element("summary", `${tag_name} · ${date}`), element("p", body || "No release notes.", "notes"));
return entry;
}));
} catch {
}
}

const VOUCHES_SHOWN = 6;
const ROTATE_MS = 10 * 1000;
const REFRESH_MS = 5 * 60 * 1000;
let latestVouches = [];
let vouchStart = 0;

function showVouches() {
const count = Math.min(VOUCHES_SHOWN, latestVouches.length);
const shown = Array.from({ length: count }, (_, index) => latestVouches[(vouchStart + index) % latestVouches.length]);
byId("vouch-list").replaceChildren(...shown.map(({ name, text, date }) => {
const card = element("div", "", "card");
const title = element("h3", name);
title.dataset.letter = (Array.from(name)[0] || "?").toUpperCase();
card.append(title, element("p", text, "notes"), element("p", new Date(date).toLocaleDateString()));
return card;
}));
}

function rotateVouches() {
const list = byId("vouch-list");
if (document.hidden || list.matches(":hover") || latestVouches.length <= VOUCHES_SHOWN) return;
vouchStart = (vouchStart + VOUCHES_SHOWN) % latestVouches.length;
showVouches();
}

async function renderVouches() {
try {
const response = await fetch("/api/vouches");
if (!response.ok) return;
const { vouches, positive, negative, complete } = await response.json();
if (!positive && !negative) return;
byId("rep-up").textContent = positive.toLocaleString();
byId("rep-down").textContent = negative.toLocaleString();
byId("rep").hidden = false;
if (positive) stat("rep", positive);
if (!vouches.length) return;
byId("vouch-count").textContent = complete
? "Counted from our whole vouch channel. Showing recent +rep in turns."
: "Counted from the latest 3,000 messages in our vouch channel. Showing recent +rep in turns.";
latestVouches = vouches;
if (vouchStart >= vouches.length) vouchStart = 0;
showVouches();
} catch {
}
}

let defaultTagline = null;

function applySettings(settings) {
defaultTagline ??= byId("tagline").textContent;
const status = settings.status ? `Status: ${settings.status}` : STATUS;
byId("status").textContent = settings.pauseDownload ? `${status} · Downloads are paused` : status;
byId("tagline").textContent = settings.tagline || defaultTagline;
byId("tested").textContent = settings.gameVersion ? `Tested on Gorilla Tag ${settings.gameVersion}` : "";
byId("announcement-text").textContent = settings.announcement;
byId("announcement").hidden = !settings.announcement;
const link = byId("announcement-link");
link.hidden = !settings.linkUrl;
if (settings.linkUrl) {
link.href = settings.linkUrl;
link.textContent = settings.linkText || "Read more";
}
const hide = [];
if (settings.pauseDownload) hide.push("#download");
if (settings.showVouches === false) hide.push("#vouches", 'nav a[href$="#vouches"]');
if (settings.showReport === false) hide.push("#report", 'nav a[href$="#report"]');
let style = document.getElementById("switches");
if (!style) {
style = document.createElement("style");
style.id = "switches";
document.head.append(style);
}
style.textContent = hide.length ? `${hide.join(",")} { display:none !important; }` : "";
}

async function sendReport(event) {
event.preventDefault();
const form = event.target;
const status = byId("report-status");
const button = form.querySelector("button");
button.disabled = true;
status.textContent = "Sending...";
try {
const response = await fetch("/api/report", {
method: "POST",
headers: { "content-type": "application/json" },
body: JSON.stringify(Object.fromEntries(new FormData(form))),
});
const result = await response.json();
if (!response.ok) throw new Error(result.error);
form.reset();
status.textContent = "Sent. Thank you.";
} catch (error) {
status.textContent = error instanceof SyntaxError ? "Could not send. Try again later." : error.message;
}
button.disabled = false;
}

byId("report-form").addEventListener("submit", sendReport);
byId("message").addEventListener("input", (event) => {
const clean = event.target.value.replace(/[^A-Za-z0-9 \r\n,./?!]/g, "");
if (clean !== event.target.value) {
event.target.value = clean;
byId("report-status").textContent = "Only letters, numbers, spaces and , . / ? ! are allowed.";
}
});
renderHistory();
byId("status").textContent = STATUS;
document.addEventListener("site-settings", (event) => applySettings(event.detail));
if (document.getElementById("vouch-list")) {
renderVouches();
setInterval(renderVouches, REFRESH_MS);
setInterval(rotateVouches, ROTATE_MS);
}
renderPage();
if (document.getElementById("discord-name")) renderDiscord();
renderLatestRelease();
setInterval(renderLatestRelease, 10 * 60 * 1000);
