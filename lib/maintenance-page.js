const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export const DEFAULT_MESSAGE = "We are updating Spectral. Check back soon.";

export const maintenancePage = (message) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="20">
<title>Updating · Spectral</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
@font-face { font-family:"Orbitron"; src:url("/fonts/orbitron-latin-800-normal.woff2") format("woff2"); font-weight:800; font-display:swap; }
* { box-sizing:border-box; margin:0; }
@font-face { font-family:"Space Grotesk"; src:url("/fonts/space-grotesk-latin-400-normal.woff2") format("woff2"); font-display:swap; }
body { min-height:100vh; display:grid; place-items:center; padding:24px; background:#000; color:#fff; font:16px/1.65 "Space Grotesk",system-ui,sans-serif; text-align:center; }
body::before { content:""; position:fixed; inset:0; background:radial-gradient(#a8a8a8 1px, transparent 1.5px) 0 0/28px 28px; opacity:.3; -webkit-mask-image:radial-gradient(ellipse at center, #000, transparent 70%); mask-image:radial-gradient(ellipse at center, #000, transparent 70%); }
main { position:relative; max-width:560px; display:grid; gap:20px; justify-items:center; }
h1 { font:800 clamp(2rem,10vw,4.5rem)/1 "Orbitron",system-ui,sans-serif; text-shadow:0 0 34px rgba(255,255,255,.35); }
.tag { display:flex; align-items:center; gap:10px; border:1px solid #2a2a2a; background:#0c0c0c; border-radius:999px; padding:6px 16px; font-size:.8rem; font-weight:800; letter-spacing:2px; text-transform:uppercase; }
.tag::before { content:""; width:8px; height:8px; border-radius:50%; background:#fff; animation:pulse 1.4s ease-in-out infinite; }
p { color:#a8a8a8; white-space:pre-wrap; overflow-wrap:anywhere; }
a { color:#000; background:#fff; border-radius:999px; padding:12px 28px; font-weight:700; text-decoration:none; }
.small { font-size:.8rem; }
@keyframes pulse { 50% { opacity:.2; } }
@media (prefers-reduced-motion:reduce) { .tag::before { animation:none; } }
</style>
</head>
<body>
<main>
<h1>SPECTRAL</h1>
<span class="tag">Updating</span>
<p>${escape(message || DEFAULT_MESSAGE)}</p>
<a href="https://discord.gg/mistt" target="_blank" rel="noopener noreferrer">Join our Discord</a>
<p class="small">This page checks again by itself.</p>
</main>
</body>
</html>`;
