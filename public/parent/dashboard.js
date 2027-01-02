"use strict";
/* Little Screen parent dashboard. One copy of the code, used in two places:
   - /parent/           the dashboard in any browser
   - app/parent.html    "I'm a parent" in the Little Screen app
   In the browser the server keeps the sign-in in a cookie this code can't read. The Android and iOS
   apps run from their own local address, where that cookie isn't sent, so they use a token instead. */
const IN_APP = Boolean(window.LS_APP);
const API = (window.LS_API || location.origin).replace(/\/$/, "");
const NATIVE = new URL(API).origin !== location.origin;
const session = {
  get() { try { return localStorage.getItem("ls.parentToken") || ""; } catch { return ""; } },
  set(t) { try { t ? localStorage.setItem("ls.parentToken", t) : localStorage.removeItem("ls.parentToken"); } catch {} TOKEN = t; }
};
let TOKEN = NATIVE ? session.get() : "";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const thumbOf = id => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const initial = s => esc((String(s || "?").replace(/^@/, "")[0] || "?").toUpperCase());
let toastT;
function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3000); }
async function api(method, path, body) {
  const headers = body ? { "content-type": "application/json" } : {};
  if (NATIVE) headers["x-ls-client"] = "app";
  if (TOKEN) headers.authorization = "Bearer " + TOKEN;
  let r;
  try { r = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: NATIVE ? "omit" : "same-origin" }); }
  catch { throw Object.assign(new Error("Can't reach Little Screen. Check the internet connection."), { offline: true }); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith("/api/auth")) { if (NATIVE) session.set(""); ME = null; render(); throw new Error(j.error || "Please sign in."); }
  if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
  if (NATIVE && j.token) session.set(j.token);
  return j;
}
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="5" width="28" height="20" rx="6" fill="var(--accent)"/><path d="M13 10.5v9l7.5-4.5z" fill="var(--accent-ink)"/><rect x="10" y="27" width="12" height="2.5" rx="1.25" fill="var(--sun)"/></svg>`;
const OUT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/></svg>`;

/* Google sign-in in the Android app. Google blocks its page inside apps, so it opens in the phone's
   browser, which returns to littlescreen://auth with a one-time code. The verifier never leaves this
   app until the swap, so a code picked up by another app is useless. */
const CAP = window.Capacitor;
const GOOGLE_NATIVE = Boolean(NATIVE && CAP?.getPlatform?.() === "android" && CAP.Plugins?.App && CAP.Plugins?.Browser);
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function startGoogle() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  localStorage.setItem("ls.googleVerifier", verifier);   // kept in storage because Android may close the app meanwhile
  await CAP.Plugins.Browser.open({ url: `${API}/api/auth/google?from=native&challenge=${challenge}&tz=${encodeURIComponent(tz())}` });
}
async function finishGoogle(link) {
  let u; try { u = new URL(link); } catch { return; }
  const verifier = localStorage.getItem("ls.googleVerifier");
  if (u.protocol !== "littlescreen:" || !verifier) return;   // not ours, or already used
  localStorage.removeItem("ls.googleVerifier");
  authMode = "login"; authNote = "";
  try {
    if (u.searchParams.get("error")) throw new Error(u.searchParams.get("error").slice(0, 200));
    await api("POST", "/api/auth/google/exchange", { code: u.searchParams.get("code") || "", verifier });
  } catch (e) { authNote = e.message; }
  await boot();
  if (ME && !ME.rules.whitelist.length) { TAB = "allow"; render(); }   // new account: start with channels
}

const EXT = IN_APP ? 'target="_blank" rel="noopener"' : "";

let ME = undefined, TAB = location.hash.slice(1) || "requests", authMode = "login";
let OPTS = { google: false, reset: false }, authNote = "";
// One-time values that arrive in the address: a reset token or a Google sign-in error.
const QS = new URLSearchParams(location.search);
let RESET_TOKEN = QS.get("reset") || "";
if (QS.get("auth_error")) authNote = QS.get("auth_error");
if (RESET_TOKEN) authMode = "reset";
if (location.search) history.replaceState(null, "", location.pathname + location.hash);
const TABS = [["requests", "Requests"], ["allow", "Allowed channels"], ["block", "Blocked channels"], ["videos", "Single videos"], ["words", "Blocked words"], ["devices", "Devices"], ["settings", "Settings"]];
if (!TABS.some(t => t[0] === TAB)) TAB = "requests";
let cache = { requests: null, devices: null, preview: null, code: null };

async function boot() {
  try { OPTS = await api("GET", "/api/auth/options"); } catch {}
  if (RESET_TOKEN) { ME = null; render(); return; }
  try { ME = await api("GET", "/api/me"); }
  catch (e) { if (e.offline) return offlineScreen(); ME = null; }
  render();
}
// No connection isn't the same as signed out, so don't ask for the password again.
function offlineScreen() {
  $("#app").innerHTML = `<div class="wrap auth"><div class="panel">
    <div class="brand" style="padding:0">${LOGO}<span>Little Screen</span></div>
    <div><h1>Can't connect</h1><p class="muted small" style="margin-top:6px">Check the internet connection, then try again.</p></div>
    <button class="btn primary" id="retry">Try again</button></div></div>`;
  $("#retry").onclick = boot;
}
function render() {
  const app = $("#app");
  if (ME === undefined) { app.innerHTML = ""; return; }
  if (!ME) { app.innerHTML = authHTML(); wireAuth(); return; }
  if (!TABS.some(t => t[0] === TAB)) TAB = "requests";   // e.g. signed in again after the kids mode screen
  app.innerHTML = shellHTML();
  wireShell();
  loadTab();
}

/* ---------- auth ---------- */
const GOOGLE_G = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };
function authHTML() {
  const head = (t, sub) => `<div class="brand" style="padding:0">${LOGO}<span>Little Screen</span></div><div><h1>${t}</h1><p class="muted small" style="margin-top:6px">${sub}</p></div>`;
  const note = authNote ? `<div class="msg bad">${esc(authNote)}</div>` : "";
  const foot = `<p class="small muted" style="text-align:center"><a href="${API}/privacy" ${EXT}>Privacy</a> · <a href="${API}/terms" ${EXT}>Terms</a></p>
    ${IN_APP ? `<p class="small" style="text-align:center"><button type="button" class="linkbtn" id="notParent">This is my child's device</button></p>` : ""}`;
  if (authMode === "forgot") return `<div class="wrap auth"><div class="panel">
    ${head("Reset your password", "Enter the email you signed up with. We'll send a link to choose a new password.")}
    <form id="forgotForm" class="field" style="gap:12px" novalidate>
      <div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email" required></div>
      <div id="authMsg"></div>
      <button class="btn primary">Send reset link</button>
    </form>
    <p class="small muted" style="text-align:center"><button class="linkbtn" data-mode="login">Back to sign in</button></p>${foot}</div></div>`;
  if (authMode === "reset") return `<div class="wrap auth"><div class="panel">
    ${head("Choose a new password", "You'll be signed out on other devices and signed in here.")}
    <form id="resetForm" class="field" style="gap:12px" novalidate>
      <div class="field"><label for="pw">New password</label><input id="pw" type="password" autocomplete="new-password" required minlength="8"><span class="muted small">At least 8 characters.</span></div>
      <div class="field"><label for="pw2">Type it again</label><input id="pw2" type="password" autocomplete="new-password" required minlength="8"></div>
      <div id="authMsg"></div>
      <button class="btn primary">Save new password</button>
    </form>
    <p class="small muted" style="text-align:center"><button class="linkbtn" data-mode="login">Back to sign in</button></p>${foot}</div></div>`;
  const signup = authMode === "signup";
  return `<div class="wrap auth"><div class="panel">
    ${head(signup ? "Create a parent account" : "Parent sign in", signup ? "Manage what your children can watch from any phone or computer." : "Manage channels, requests and devices.")}
    ${note}
    ${OPTS.google && GOOGLE_NATIVE ? `<button type="button" class="btn google" id="googleBtn">${GOOGLE_G}<span>Continue with Google</span></button><div class="or">or use email</div>` : ""}
    ${OPTS.google && !NATIVE ? `<a class="btn google" href="/api/auth/google?tz=${encodeURIComponent(tz())}${IN_APP ? "&from=app" : ""}">${GOOGLE_G}<span>Continue with Google</span></a><div class="or">or use email</div>` : ""}
    <form id="authForm" class="field" style="gap:12px" novalidate>
      <div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email" required></div>
      <div class="field"><div class="pw-label"><label for="pw">Password</label>${!signup && OPTS.reset ? `<button type="button" class="linkbtn small" data-mode="forgot">Forgot password?</button>` : ""}</div>
        <input id="pw" type="password" autocomplete="${signup ? "new-password" : "current-password"}" required minlength="8">${signup ? `<span class="muted small">At least 8 characters.</span>` : ""}</div>
      <div id="authMsg"></div>
      <button class="btn primary">${signup ? "Create account" : "Sign in"}</button>
    </form>
    ${OPTS.google && NATIVE && !GOOGLE_NATIVE && !signup ? `<p class="small muted">Do you sign in with Google? In the app, use your email and a password. ${OPTS.reset ? `Tap <b>Forgot password?</b> to create one.` : `Add one in the dashboard at <b>${esc(new URL(API).host)}/parent/</b>, under Settings.`}</p>` : ""}
    <p class="small muted" style="text-align:center">${signup ? "Already have an account?" : "New here?"} <button class="linkbtn" data-mode="${signup ? "login" : "signup"}">${signup ? "Sign in" : "Create an account"}</button></p>
    ${foot}
  </div></div>`;
}
function wireAuth() {
  $("#googleBtn")?.addEventListener("click", () => startGoogle().catch(() => toast("Couldn't open the browser. Use your email instead.")));
  $("#notParent")?.addEventListener("click", () => {
    try { localStorage.removeItem("ls.mode"); } catch {}
    location.replace("./index.html");
  });
  $$("[data-mode]").forEach(b => b.onclick = () => {
    const keep = $("#em")?.value || "";
    authMode = b.dataset.mode; authNote = ""; if (authMode !== "reset") RESET_TOKEN = "";
    render(); if ($("#em") && keep) $("#em").value = keep;
  });
  const busy = (f, on) => { const b = f.querySelector("button.primary"); if (b) b.disabled = on; };
  const fail = (f, err) => { $("#authMsg").innerHTML = `<div class="msg bad">${esc(err.message)}</div>`; busy(f, false); };
  $("#authForm")?.addEventListener("submit", async e => {
    e.preventDefault(); busy(e.target, true);
    try {
      await api("POST", authMode === "signup" ? "/api/auth/signup" : "/api/auth/login", { email: $("#em").value, password: $("#pw").value, tz: tz() });
      if (authMode === "signup") TAB = "allow";
      authNote = ""; await boot();
    } catch (err) { fail(e.target, err); }
  });
  $("#forgotForm")?.addEventListener("submit", async e => {
    e.preventDefault(); busy(e.target, true);
    try {
      await api("POST", "/api/auth/forgot", { email: $("#em").value });
      e.target.innerHTML = `<div class="msg good">If <b>${esc($("#em").value)}</b> has an account, a reset link is on its way. Check your inbox and spam folder (and Telegram, if you linked it). The link works for 1 hour.</div>`;
    } catch (err) { fail(e.target, err); }
  });
  $("#resetForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    if ($("#pw").value !== $("#pw2").value) return fail(e.target, new Error("The two passwords don't match."));
    busy(e.target, true);
    try {
      await api("POST", "/api/auth/reset", { token: RESET_TOKEN, password: $("#pw").value });
      RESET_TOKEN = ""; authMode = "login"; await boot(); toast("Password saved. You're signed in.");
    } catch (err) { fail(e.target, err); }
  });
}

/* ---------- shell ---------- */
function shellHTML() {
  return `<header class="bar"><div class="wrap">
      <div class="brand">${LOGO}<span>Little Screen</span></div><span class="pill">Parents</span><div class="spacer"></div>
      ${IN_APP ? `<button class="btn sm primary" id="kidsMode">Kids mode</button>` : ""}
      <button class="btn sm ghost lock-out" id="signOut" aria-label="Sign out" title="Sign out (${esc(ME.email)})">${OUT}<span>Sign out</span></button>
    </div></header>
    <main class="wrap">
      ${!ME.ytKey ? `<div class="msg bad">The server has no YouTube API key yet, so channels can't be looked up. Set <code>YT_API_KEY</code> in Railway.</div>` : ""}
      <div class="tabs" role="tablist">${TABS.map(([k, l]) => `<button class="tab" role="tab" aria-selected="${TAB === k}" data-tab="${k}">${l}${k === "requests" && ME.pending ? `<span class="badge">${ME.pending}</span>` : ""}</button>`).join("")}</div>
      <div id="tabBody"></div>
    </main>`;
}
function wireShell() {
  $$("[data-tab]").forEach(b => b.onclick = () => { TAB = b.dataset.tab; history.replaceState(null, "", "#" + TAB); render(); });
  $("#kidsMode")?.addEventListener("click", () => kidsModeScreen($("#tabBody")));
  $("#signOut").onclick = async () => { 
    try { await api("POST", "/api/auth/logout", {}); } catch (e) { return toast(e.message); }
    if (NATIVE) session.set("");
    ME = null; cache = { requests: null, devices: null, preview: null, code: null }; authMode = "login"; render();
  };
  $(".tab[aria-selected=true]")?.scrollIntoView({ inline: "nearest", block: "nearest" });
}
async function loadTab() {
  const body = $("#tabBody");
  const fns = { requests: tabRequests, allow: () => tabChannels("whitelist"), block: () => tabChannels("blacklist"), videos: tabVideos, words: tabWords, devices: tabDevices, settings: tabSettings };
  try { await fns[TAB](body); } catch (e) { body.innerHTML = `<div class="msg bad">${esc(e.message)}</div>`; }
}
async function refreshMe() { ME = await api("GET", "/api/me"); }

/* ---------- kids mode (app only): hand this phone to your child ---------- */
function kidsModeScreen(body) {
  TAB = "kids"; clearInterval(window._devPoll);
  $$("[data-tab]").forEach(b => b.setAttribute("aria-selected", "false"));
  const back = `<button class="btn" id="kidsCancel">Cancel</button>`;
  body.innerHTML = ME.pinSet ? `<div class="panel"><h2>Hand this phone to your child?</h2>
      <p>They'll see only the videos you allow. Your dashboard is locked until you come back.</p>
      <p><b>To come back:</b> tap the lock at the top, enter your PIN, then tap <b>Back to parent mode</b>.</p>
      <div id="kidsMsg"></div>
      <div class="row"><button class="btn primary" id="kidsGo">Switch to kids mode</button>${back}</div>
      <p class="muted small">Not sure of your PIN? Change it in Settings first.</p></div>`
    : `<div class="panel"><h2>Set a PIN first</h2>
      <p>You'll use it to come back to parent mode, so your child can't open the dashboard.</p>
      <div class="row"><button class="btn primary" id="kidsPin">Set a PIN</button>${back}</div></div>`;
  window.scrollTo(0, 0);
  const open = tab => { TAB = tab; history.replaceState(null, "", "#" + TAB); render(); };
  $("#kidsCancel").onclick = () => open("requests");
  $("#kidsPin")?.addEventListener("click", () => open("settings"));
  $("#kidsGo")?.addEventListener("click", async e => {
    e.currentTarget.disabled = true;
    try {
      const r = await api("POST", "/api/devices/kids-mode", { deviceId: localStorage.getItem("ls.kidsDevice") || "" });
      localStorage.setItem("ls.kidsDevice", r.deviceId);
      localStorage.setItem("ls.token", JSON.stringify(r.deviceToken));
      localStorage.setItem("ls.mode", '"child"');
      localStorage.removeItem("ls.feed");
      if (NATIVE) session.set("");
      location.replace("./index.html");
    } catch (err) { if ($("#kidsMsg")) { $("#kidsMsg").innerHTML = `<div class="msg bad">${esc(err.message)}</div>`; $("#kidsGo").disabled = false; } }
  });
}

/* ---------- requests ---------- */
async function tabRequests(body) {
  if (!cache.requests) body.innerHTML = `<div class="panel"><p class="muted">Loading requests…</p></div>`;
  cache.requests = (await api("GET", "/api/requests")).requests;
  const pending = cache.requests.filter(r => r.status === "pending"), done = cache.requests.filter(r => r.status !== "pending");
  const label = { approved: "Video approved", allowed: "Channel allowed", blocked: "Channel blocked", dismissed: "Dismissed" };
  body.innerHTML = `<div class="panel">
    <div><h2>Requests</h2><p class="muted small" style="margin-top:4px">When your child finds a video that isn't allowed, they can ask. Requests show up here${ME.telegram.linked ? " and in Telegram" : ""}.</p></div>
    <div class="list">${pending.length ? pending.map(r => `<div class="item" style="flex-wrap:wrap">
      <div class="vt"><img src="${thumbOf(r.video.id)}" alt=""></div>
      <div class="meta"><b>${esc(r.video.title)}</b><span class="muted small">${esc(r.video.channelTitle)} · ${esc(r.device || "a device")} · ${new Date(r.created_at).toLocaleString()}</span>
        <a class="small" href="https://www.youtube.com/watch?v=${esc(r.video.id)}" target="_blank" rel="noopener">Preview on YouTube</a></div>
      <div class="req-actions"><button class="btn sm primary" data-req="video" data-id="${r.id}">Approve video</button><button class="btn sm" data-req="channel" data-id="${r.id}">Allow channel</button><button class="btn sm danger" data-req="block" data-id="${r.id}">Block channel</button><button class="btn sm ghost" data-req="no" data-id="${r.id}">Dismiss</button></div>
    </div>`).join("") : `<div class="empty"><h3>No requests right now</h3><p class="muted small">You're all caught up.</p></div>`}</div>
  </div>
  ${done.length ? `<div class="panel"><h3>Past 7 days</h3><div class="list">${done.map(r => `<div class="item"><div class="vt"><img src="${thumbOf(r.video.id)}" alt=""></div><div class="meta"><b>${esc(r.video.title)}</b><span class="muted small">${esc(r.video.channelTitle)}</span></div><span class="status muted">${label[r.status] || esc(r.status)}</span></div>`).join("")}</div></div>` : ""}`;
  $$("[data-req]").forEach(b => b.onclick = async () => {
    $$("[data-req]").forEach(x => x.disabled = true);
    try { const r = await api("POST", "/api/requests/" + b.dataset.id, { action: b.dataset.req }); toast({ approved: "Video approved", allowed: "Channel allowed", blocked: "Channel blocked", dismissed: "Dismissed" }[r.status] || "Done"); }
    catch (e) { toast(e.message); }
    await refreshMe(); render();
  });
}

/* ---------- channels ---------- */
// Ideas by interest: [channel id, name, age, what it's about]. Ids rather than names, so a copycat channel
// can't take a suggestion's place. How they were chosen, and where from: docs/SUGGESTED-CHANNELS.md
const SUGGEST = [
  ["little", "ABCs and 123s", [
    ["UCG2CL6EUjG8TVT1Tpl9nJdg", "Ms Rachel", "2+", "First words, songs and movement"],
    ["UC2ri4rEb8abnNwXvTjg5ARw", "Khan Academy Kids", "2+", "Stories, letters and numbers"],
    ["UC_qs3c0ehDvZkbiEbOj6Drg", "Alphablocks", "2+", "Letter sounds and first reading"],
    ["UCPlwvN0w4qFSP1FllALB92w", "Numberblocks", "", "Counting and early maths"]
  ]],
  ["songs", "Songs", [
    ["UCJkWoS4RsldA1coEIot5yDA", "Mother Goose Club", "2–4", "Nursery rhymes"],
    ["UCe1VpF4wS_kdcjyTRSXBcnQ", "The Singing Walrus", "2–4", "Simple learning songs"],
    ["UC56cowXhoqRWHeqfSJkIQaA", "Bounce Patrol", "2–4", "Sing and move along"]
  ]],
  ["science", "Science", [
    ["UCRFIPG2u1DxKLNuE3y2SjHA", "SciShow Kids", "5–10", "Answers to “why?” questions"],
    ["UCgppk8qs5kcgtjaDi0mAzjw", "Socratica Kids", "2–10", "Reading, counting and science"],
    ["UCKCsVSA5THlkHbnkZTPm6-g", "Learn Bright", "5–10", "School subjects made simple"],
    ["UCONtPx56PSebXJOxbFv-2jQ", "Crash Course Kids", "8–10", "Primary school science"]
  ]],
  ["animals", "Animals", [
    ["UC97bMqA6HrUEw-yNqssyBrQ", "Leo the Wildlife Ranger", "2–4", "Cartoon wildlife adventures"],
    ["UCxEmDFo1yUbbxjEb9RjitVA", "Wild Kratts", "5–7", "Animal powers and habitats"],
    ["UCofXFskZSRZV7ehHPhOlfiA", "Dodo Kids", "5–7", "Kind animal stories"],
    ["UCXVCgDuD_QCkI7gTKU7-tpg", "Nat Geo Kids", "5–10", "Animal facts and nature"]
  ]],
  ["art", "Art and crafts", [
    ["UCN9v30nSomM-W1vVv3n-ULA", "Kylee Makes It", "2–7", "First art projects"],
    ["UC3hGM2kxOs8vRYCcvfH6vuw", "Mister Maker", "5–7", "Quick craft ideas"],
    ["UC5XMF3Inoi8R9nSI8ChOsdQ", "Art for Kids Hub", "5–10", "Step-by-step drawing"],
    ["UCjjRFKvjpU1L1eDmfBWcqig", "Red Ted Art", "8–10", "Paper crafts to follow"]
  ]],
  ["stories", "Stories and shows", [
    ["UCnBdzaRy-Ky9Vh54XJlFz1Q", "Storyline Online", "4+", "Actors read picture books"],
    ["UCvdUKabPUkx6p-zYlrxmJJw", "The StoryTime Family", "", "Books read aloud by theme"],
    ["UCrNnk0wFBnCS1awGjq_ijGQ", "PBS KIDS", "", "Daniel Tiger, Wild Kratts and more"]
  ]],
  ["move", "Yoga and dance", [
    ["UC5uIZ2KOZZeQDQo_Gsi_qbQ", "Cosmic Kids Yoga", "2–4", "Yoga told as stories"],
    ["UC2YBT7HYqCbbvzu3kKZ3wnw", "GoNoodle", "5–7", "Dance and stretch breaks"]
  ]],
  ["trucks", "Trucks and farms", [
    ["UChULBXQf9VDYAi3vRLu_U-w", "Gecko's Garage", "2–4", "Meet different vehicles"],
    ["UCslJxr8-nmxGaobFGGTFDbA", "TwentyTrucks", "2–4", "Songs about trucks"],
    ["UCURKSCTqhNYQpJU6tyINiSA", "Tractor Ted", "2–4", "Farm life and machines"]
  ]],
  ["older", "Curious older kids", [
    ["UCeiYXex_fwgYDonaTcSIk6w", "MinuteEarth", "8–10", "Short films about our planet"],
    ["UCtgUyLVqgkbkVgVZTHMkECQ", "Mission Unstoppable", "8–10", "Women working in science"],
    ["UCsooa4yRKGN_zEE8iknghZA", "TED-Ed", "9+", "Animated lessons on big questions"]
  ]]
];
let suggestTab = "little", suggestOpen = null;
function suggestHTML(rules) {
  const open = suggestOpen ?? !rules.whitelist.length;   // open by default only until the first channel is added
  const list = SUGGEST.find(s => s[0] === suggestTab)[2];
  const has = (l, id) => rules[l].some(c => c.id === id);
  return `<details class="ideas" id="ideas" ${open ? "open" : ""}><summary>Ideas by interest</summary>
    <div class="tags" role="group" aria-label="Interests">${SUGGEST.map(([k, l]) => `<button type="button" class="btn sm ${k === suggestTab ? "primary" : ""}" aria-pressed="${k === suggestTab}" data-interest="${k}">${l}</button>`).join("")}</div>
    <div class="list">${list.map(([id, name, age, about]) => `<div class="item"><div class="meta"><b>${esc(name)}</b><span class="muted small">${age ? `Age ${age} · ` : ""}${esc(about)}</span>
      <a class="small" href="https://www.youtube.com/channel/${id}" target="_blank" rel="noopener" aria-label="Look at ${esc(name)} on YouTube">Look first</a></div>
      ${has("whitelist", id) ? `<span class="pill ok">Allowed</span>` : has("blacklist", id) ? `<span class="pill">Blocked</span>` : `<button type="button" class="btn sm" data-sugg="${id}" aria-label="Allow ${esc(name)}">Allow</button>`}</div>`).join("")}</div>
    <p class="muted small">Picked from lists by Common Sense Media, WeAreTeachers and Care.com, who aren't connected to Little Screen. Channels change, so watch a few videos before you allow one.</p></details>`;
}
async function tabChannels(list) {
  const allow = list === "whitelist", rules = ME.rules, items = rules[list];
  const body = $("#tabBody");
  body.innerHTML = `<div class="panel">
    <div><h2>${allow ? "Allowed channels" : "Blocked channels"}</h2><p class="muted small" style="margin-top:4px">${allow ? "Every video from these channels can play, unless a blocked word or a setting stops it." : "Nothing from these channels ever plays, even from a shared link."}</p></div>
    ${allow ? `<div id="preview" class="msg small">Checking what your child sees…</div>` : ""}
    <form id="chForm" class="row"><input id="chIn" type="text" placeholder="@handle, channel link, or any video link from it" aria-label="Channel"><button class="btn ${allow ? "primary" : "danger"}">${allow ? "Allow channel" : "Block channel"}</button></form>
    <div id="chMsg"></div>
    ${allow ? suggestHTML(rules) : ""}
    <div class="list">${items.length ? items.map(c => `<div class="item"><div class="av">${c.thumb ? `<img src="${esc(c.thumb)}" alt="">` : initial(c.title)}</div>
      <div class="meta"><b>${esc(c.title)}</b><span class="muted small">${esc(c.handle || c.id)}</span></div>
      <button class="btn sm" data-del="${esc(c.id || c.handle)}">Remove</button></div>`).join("") : `<p class="muted">None yet.</p>`}</div>
  </div>`;
  const add = async input => {
    const m = $("#chMsg"); m.innerHTML = `<p class="muted small">Looking it up…</p>`;
    try { const r = await api("POST", "/api/rules/channels", { input, list }); toast(`${allow ? "Allowed" : "Blocked"}: ${r.channel.title}`); await refreshMe(); render(); }
    catch (e) { m.innerHTML = `<div class="msg bad">${esc(e.message)}</div>`; }
  };
  $("#chForm").onsubmit = e => { e.preventDefault(); add($("#chIn").value); };
  const wireIdeas = () => {
    $("#ideas")?.addEventListener("toggle", e => { suggestOpen = e.currentTarget.open; });
    $$("[data-interest]").forEach(b => b.onclick = () => { suggestTab = b.dataset.interest; suggestOpen = true; const y = window.scrollY; $("#ideas").outerHTML = suggestHTML(rules); wireIdeas(); window.scrollTo(0, y); $(`[data-interest="${suggestTab}"]`)?.focus({ preventScroll: true }); });
    $$("[data-sugg]").forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = "Adding…";
      try { const r = await api("POST", "/api/rules/channels", { input: b.dataset.sugg, list }); suggestOpen = true; toast(`Allowed: ${r.channel.title}`); await refreshMe(); const y = window.scrollY; render(); window.scrollTo(0, y); }
      catch (e) { toast(e.message); b.disabled = false; b.textContent = "Allow"; }
    });
  };
  wireIdeas();
  $$("[data-del]").forEach(b => b.onclick = async () => { await api("DELETE", "/api/rules/channels", { list, key: b.dataset.del }); await refreshMe(); render(); });
  if (allow && items.length) {
    try { const p = await api("GET", "/api/preview"); const el = $("#preview"); if (el) el.innerHTML = `Your child can choose from <b>${p.count}</b> videos right now.${p.failed.length ? ` <span style="color:var(--danger)">Some channels didn't load: ${esc(p.failed[0])}</span>` : ""}`; }
    catch (e) { const el = $("#preview"); if (el) el.hidden = true; }
  } else $("#preview")?.remove();
}

/* ---------- videos ---------- */
async function tabVideos(body) {
  const vids = ME.rules.videos;
  body.innerHTML = `<div class="panel"><div><h2>Single videos</h2><p class="muted small" style="margin-top:4px">Approve one video without opening up its whole channel. Approved videos skip the blocked-word and Shorts rules. A blocked channel still wins.</p></div>
    <form id="vForm" class="row"><input id="vIn" type="text" placeholder="Video link" aria-label="Video link"><button class="btn primary">Approve video</button></form><div id="vMsg"></div>
    <div class="list">${vids.length ? vids.map(v => `<div class="item"><div class="vt"><img src="${thumbOf(v.id)}" alt=""></div><div class="meta"><b>${esc(v.title)}</b><span class="muted small">${esc(v.channelTitle)}</span></div><button class="btn sm" data-delv="${esc(v.id)}">Remove</button></div>`).join("") : `<p class="muted">None yet.</p>`}</div></div>`;
  $("#vForm").onsubmit = async e => {
    e.preventDefault(); const m = $("#vMsg"); m.innerHTML = `<p class="muted small">Looking it up…</p>`;
    try { const r = await api("POST", "/api/rules/videos", { input: $("#vIn").value }); toast("Approved: " + r.video.title); await refreshMe(); render(); }
    catch (err) { m.innerHTML = `<div class="msg bad">${esc(err.message)}</div>`; }
  };
  $$("[data-delv]").forEach(b => b.onclick = async () => { await api("DELETE", "/api/rules/videos/" + encodeURIComponent(b.dataset.delv)); await refreshMe(); render(); });
}

/* ---------- words ---------- */
async function tabWords(body) {
  const kw = ME.rules.keywords;
  body.innerHTML = `<div class="panel"><div><h2>Blocked words</h2><p class="muted small" style="margin-top:4px">Videos with these words in the title, description or tags won't play, even from allowed channels. Separate several words with commas.</p></div>
    <form id="kwForm" class="row"><input id="kwIn" type="text" placeholder="e.g. prank, scary, challenge" aria-label="Words to block"><button class="btn danger">Block words</button></form>
    <div class="tags">${kw.length ? kw.map(k => `<span class="tagx">${esc(k)}<button data-delk="${esc(k)}" aria-label="Unblock ${esc(k)}">×</button></span>`).join("") : `<p class="muted">None yet.</p>`}</div></div>`;
  $("#kwForm").onsubmit = async e => { e.preventDefault(); await api("POST", "/api/rules/keywords", { words: $("#kwIn").value }); await refreshMe(); render(); };
  $$("[data-delk]").forEach(b => b.onclick = async () => { await api("DELETE", "/api/rules/keywords", { word: b.dataset.delk }); await refreshMe(); render(); });
}

/* ---------- devices ---------- */
const fmtMin = s => `${Math.floor(s / 60)} min`;
async function tabDevices(body) {
  const devs = (await api("GET", "/api/devices")).devices;
  const code = cache.code && cache.code.until > Date.now() ? cache.code : null;
  body.innerHTML = `<div class="panel">
    <div><h2>Devices</h2><p class="muted small" style="margin-top:4px">Each child's phone or tablet runs the Little Screen app. Rules you change here reach every device within a minute.</p></div>
    <div class="list">${devs.length ? devs.map(d => {
      const pct = d.limit ? Math.min(100, (d.sec / ((d.limit + d.extra) * 60)) * 100) : 0;
      const seen = d.lastSeen ? new Date(d.lastSeen) : null, online = seen && Date.now() - seen < 3 * 60e3;
      return `<div class="item" style="flex-wrap:wrap;align-items:flex-start">
        <div class="meta" style="flex-basis:220px"><b>${esc(d.name)}</b><span class="muted small">${online ? `<span class="pill ok">Online</span>` : seen ? "Last seen " + seen.toLocaleString() : "Not seen yet"}</span></div>
        <div style="flex:1 1 220px;display:grid;gap:6px;min-width:0">
          <div class="stat"><b>${fmtMin(d.sec)}</b><span class="muted small">watched today${d.limit ? ` of ${d.limit + d.extra} min` : " · no daily limit"}</span></div>
          ${d.limit ? `<div class="meter"><i class="${pct >= 100 ? "over" : ""}" style="width:${pct}%"></i></div>` : ""}
        </div>
        <div class="req-actions">${d.limit ? `<button class="btn sm" data-extra="15" data-id="${d.id}">+15 min today</button><button class="btn sm" data-extra="30" data-id="${d.id}">+30 min</button>` : ""}
          <button class="btn sm ghost" data-rename="${d.id}" data-name="${esc(d.name)}">Rename</button><button class="btn sm ghost" data-remove="${d.id}" style="color:var(--danger)">Remove</button></div>
      </div>`; }).join("") : `<div class="empty"><h3>No devices yet</h3><p class="muted small">Add your child's phone or tablet below.</p></div>`}</div>
  </div>
  <div class="panel"><h2>Add a device</h2>
    <p class="muted small">Install Little Screen on your child's device, choose <b>My child</b> (or open <code>${esc(API)}/app/</code> in its browser), then type this code.</p>
    ${code ? `<div class="code" aria-label="Pairing code">${code.code.replace(/(\d{3})(\d{3})/, "$1 $2")}</div><p class="muted small" style="text-align:center">Works once, for 15 minutes.</p>` : `<div><button class="btn primary" id="mkCode">Get a pairing code</button></div>`}
  </div>`;
  $("#mkCode")?.addEventListener("click", async () => { const r = await api("POST", "/api/devices/pair-code"); cache.code = { code: r.code, until: Date.now() + r.expiresInMin * 60e3 }; render(); });
  $$("[data-extra]").forEach(b => b.onclick = async () => { await api("PATCH", "/api/devices/" + b.dataset.id, { extraMin: +b.dataset.extra }); toast(`Added ${b.dataset.extra} minutes for today`); render(); });
  $$("[data-rename]").forEach(b => b.onclick = () => {
    const item = b.closest(".item");
    item.insertAdjacentHTML("beforeend", `<form class="row" style="width:100%"><input type="text" value="${b.dataset.name}" aria-label="Device name" maxlength="40"><button class="btn sm primary">Save name</button></form>`);
    const f = item.querySelector("form"); f.querySelector("input").focus(); b.disabled = true;
    f.onsubmit = async e => { e.preventDefault(); await api("PATCH", "/api/devices/" + b.dataset.rename, { name: f.querySelector("input").value }); render(); };
  });
  $$("[data-remove]").forEach(b => {
    let armed = 0;
    b.onclick = async () => {
      if (Date.now() - armed > 4000) { armed = Date.now(); b.textContent = "Tap again to remove"; return; }
      await api("DELETE", "/api/devices/" + b.dataset.remove); toast("Device removed. It will need a new code to pair again."); render();
    };
  });
  clearInterval(window._devPoll); window._devPoll = setInterval(() => { if (TAB === "devices" && document.visibilityState === "visible" && !$("#tabBody form")) tabDevices($("#tabBody")).catch(() => {}); }, 30000);
}

/* ---------- settings ---------- */
async function tabSettings(body) {
  try { await refreshMe(); } catch (e) { if (!ME) return; }   // shows a Telegram link made a moment ago
  const r = ME.rules, t = ME.telegram;
  const zones = (Intl.supportedValuesOf ? Intl.supportedValuesOf("timeZone") : [ME.tz]);
  body.innerHTML = `
  <div class="panel"><h2>Watch rules</h2>
    <label class="switch"><span><b>Block Shorts</b><br><span class="muted small">Hides videos tagged #shorts and anything one minute or shorter.</span></span><input type="checkbox" id="sShorts" ${r.blockShorts ? "checked" : ""}></label>
    <label class="switch"><span><b>Only “made for kids” videos</b><br><span class="muted small">Even on allowed channels, show only videos the channel marked as made for kids.</span></span><input type="checkbox" id="sKids" ${r.kidsOnly ? "checked" : ""}></label>
    <div class="field"><label for="sLimit">Daily watch time per device (minutes, 0 for no limit)</label><div class="row"><input id="sLimit" type="number" min="0" max="600" step="5" value="${r.dailyLimit}" style="max-width:160px;flex:0 0 160px"><button class="btn sm" id="sLimitSave">Save limit</button></div></div>
    <div class="field"><label for="sTz">Time zone (when the daily limit resets)</label><select id="sTz">${zones.map(z => `<option ${z === ME.tz ? "selected" : ""}>${esc(z)}</option>`).join("")}</select></div>
  </div>
  <div class="panel"><h2>Device PIN</h2>
    <p class="muted small">Grown-ups use this PIN on the child's device to add time or unpair it, and to leave kids mode on your own phone. It's checked on the server and never stored on the device.</p>
    <p>${ME.pinSet ? `<span class="pill ok">PIN is set</span>` : `<span class="pill warn">No PIN yet</span>`}</p>
    <form id="pinForm" class="row"><input id="pinIn" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="4 to 6 numbers" aria-label="New PIN"><button class="btn primary">${ME.pinSet ? "Change PIN" : "Set PIN"}</button></form>
  </div>
  <div class="panel"><h2>Telegram alerts</h2>
    ${!t.enabled ? `<p class="muted small">Not available on this server. Set <code>TELEGRAM_BOT_TOKEN</code> and <code>PUBLIC_URL</code> in Railway to turn it on.</p>`
      : t.linked ? `<p><span class="pill ok">Linked</span></p><p class="muted small">Requests arrive in Telegram with buttons to approve, allow, block or dismiss.</p><div><button class="btn sm danger" id="tgUnlink">Unlink Telegram</button></div>`
      : `<p class="muted small">Get each request in Telegram and answer it with one tap.</p><div><button class="btn primary" id="tgLink">Link Telegram</button></div><div id="tgOut"></div>`}
  </div>
  <div class="panel"><h2>Account</h2>
    <p class="muted small">Signed in as <b>${esc(ME.email)}</b> ${ME.google ? `<span class="pill ok">Google linked</span>` : ""}</p>
    ${!ME.hasPassword ? `<p class="muted small">You sign in with Google. Add a password if you also want to sign in with your email.</p>` : ""}
    <form id="pwForm" class="field" style="gap:10px">
      ${ME.hasPassword ? `<div class="field"><label for="pwCur">Current password</label><input id="pwCur" type="password" autocomplete="current-password"></div>` : ""}
      <div class="field"><label for="pwNew">${ME.hasPassword ? "New password" : "Password"}</label><input id="pwNew" type="password" autocomplete="new-password" minlength="8"></div>
      <div><button class="btn">${ME.hasPassword ? "Change password" : "Add password"}</button></div>
    </form>
  </div>
  <div class="panel"><h2>Delete account</h2>
    <p class="muted small">Permanently deletes your account, rules, devices and request history. Paired devices stop working.</p>
    <form id="delForm" class="row">${ME.hasPassword ? `<input id="delPw" type="password" autocomplete="current-password" placeholder="Your password" aria-label="Password to confirm">` : `<input id="delPw" type="text" autocomplete="off" placeholder="Type ${esc(ME.email)} to confirm" aria-label="Type your email to confirm">`}<button class="btn danger" id="delBtn">Delete my account</button></form>
    <div id="delMsg"></div>
  </div>`;
  const setRules = async (patch, msg) => { try { await api("PUT", "/api/rules/settings", patch); await refreshMe(); toast(msg); } catch (e) { toast(e.message); } };
  $("#sShorts").onchange = e => setRules({ blockShorts: e.target.checked }, e.target.checked ? "Shorts blocked" : "Shorts allowed");
  $("#sKids").onchange = e => setRules({ kidsOnly: e.target.checked }, e.target.checked ? "Only made-for-kids videos" : "All videos from allowed channels");
  $("#sLimitSave").onclick = () => { const v = parseInt($("#sLimit").value, 10) || 0; setRules({ dailyLimit: v }, v ? `Daily limit: ${v} min` : "No daily limit"); };
  $("#sTz").onchange = e => setRules({ tz: e.target.value }, "Time zone saved");
  $("#pinForm").onsubmit = async e => { e.preventDefault(); try { await api("PUT", "/api/pin", { pin: $("#pinIn").value }); await refreshMe(); toast("PIN saved"); render(); } catch (err) { toast(err.message); } };
  $("#tgLink")?.addEventListener("click", async () => {
    try { const r = await api("POST", "/api/telegram/link"); $("#tgOut").innerHTML = `<div class="msg small">Open this link on the phone with Telegram and tap <b>Start</b>:<br><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a><br>Then come back and tap <b>Settings</b> again.</div>`; }
    catch (err) { toast(err.message); }
  });
  $("#tgUnlink")?.addEventListener("click", async () => { await api("DELETE", "/api/telegram"); await refreshMe(); render(); toast("Telegram unlinked"); });
  $("#pwForm").onsubmit = async e => { e.preventDefault(); try { await api("PUT", "/api/account/password", { current: $("#pwCur")?.value || "", next: $("#pwNew").value }); toast(ME.hasPassword ? "Password changed" : "Password added"); await refreshMe(); render(); } catch (err) { toast(err.message); } };
  let armed = 0;
  $("#delForm").onsubmit = async e => {
    e.preventDefault();
    if (Date.now() - armed > 5000) { armed = Date.now(); $("#delBtn").textContent = "Tap again to delete forever"; return; }
    try { await api("DELETE", "/api/account", ME.hasPassword ? { password: $("#delPw").value } : { confirm: $("#delPw").value }); if (NATIVE) session.set(""); ME = null; authMode = "signup"; render(); toast("Your account was deleted."); }
    catch (err) { $("#delMsg").innerHTML = `<div class="msg bad">${esc(err.message)}</div>`; $("#delBtn").textContent = "Delete my account"; armed = 0; }
  };
}

// keep the request badge fresh
setInterval(async () => { if (ME && document.visibilityState === "visible") { const before = ME.pending; try { await refreshMe(); } catch { return; } if (ME.pending !== before) { const b = $(".tab[data-tab=requests]"); if (b) b.innerHTML = "Requests" + (ME.pending ? `<span class="badge">${ME.pending}</span>` : ""); if (TAB === "requests" && !$("#tabBody form")) loadTab(); } } }, 30000);
async function start() {
  if (GOOGLE_NATIVE) {
    CAP.Plugins.App.addListener("appUrlOpen", e => finishGoogle(e.url));
    // If Android closed the app during sign-in, the return link is what started it again.
    const link = localStorage.getItem("ls.googleVerifier") && (await CAP.Plugins.App.getLaunchUrl().catch(() => null))?.url;
    if (link?.startsWith("littlescreen:")) { await finishGoogle(link); if (ME !== undefined) return; }
  }
  boot();
}
if (window.LS_APP !== "child") start();
