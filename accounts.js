// accounts.js — arcade player accounts (username + password, no email) and the online leaderboard.
// Talks to Supabase directly with fetch (no library). The database side is in tools/supabase-setup.sql.
// The publishable key below is MEANT to be public: the database rules decide what anyone can do with it.
// Anti-cheat: scores only come from RUNS the server timed itself (start_run → ping_run every 10 s → finish_run);
// each report is checked against what the game makes possible, see tools/supabase-setup.sql.
(function () {
  "use strict";

  // ---------- SETTINGS ----------
  const SUPABASE_URL = "https://bmcvyjcirlbhehcuawdk.supabase.co";
  const SUPABASE_KEY = "sb_publishable_iBRDBtCqWcpZapwsakwv5A_aSOmpwkK";
  const EMAIL_DOMAIN = "players.vinendder.github.io";   // username → "<name>@<this>" behind the scenes; no mail is ever sent
  const NAME_RULE = /^[a-z0-9_]{3,16}$/;
  const MIN_PASSWORD = 6;
  const BIO_MAX = 160;
  // TITLES (players pick one for their profile; each has its own animation in arcade.css, .tt-<id> / .au-<id>).
  // The SERVER decides who has earned what from ONE clean Face Invaders game (_titles in tools/supabase-setup.sql):
  // keep the ids and rules here in step with it. need = [which progress, which number, target].
  const TITLES = [
    { id: "sparkborn",          name: "SPARKBORN",           tier: "TIER I · AWAKENING", rarity: "COMMON",       need: ["any", "kills", 100],       desc: "Kill 100 enemies in one game" },
    { id: "neon_revenant",      name: "NEON REVENANT",       tier: "TIER I · AWAKENING", rarity: "COMMON",       need: ["any", "bosses", 15],       desc: "Kill 15 bosses in one game" },
    { id: "crimson_outlaw",     name: "CRIMSON OUTLAW",      tier: "TIER I · AWAKENING", rarity: "COMMON",       need: ["any", "waves", 25],        desc: "Survive 25 waves in one game" },
    { id: "voidstrider",        name: "VOIDSTRIDER",         tier: "TIER I · AWAKENING", rarity: "UNCOMMON",     need: ["any", "powerups", 25],     desc: "Pick up 25 power-ups in one game" },
    { id: "solar_wraith",       name: "SOLAR WRAITH",        tier: "TIER I · AWAKENING", rarity: "UNCOMMON",     need: ["any", "lives", 20],        desc: "Lose 20 lives in one game" },
    { id: "starforged",         name: "STARFORGED",          tier: "TIER II",            rarity: "RARE",         need: ["hard", "kills", 1000],     desc: "Kill 1,000 enemies in one HARD game" },
    { id: "hollow_crown",       name: "THE HOLLOW CROWN",    tier: "TIER II",            rarity: "RARE",         need: ["hard", "bosses", 150],     desc: "Kill 150 bosses in one HARD game" },
    { id: "eclipsed_sovereign", name: "ECLIPSED SOVEREIGN",  tier: "TIER II",            rarity: "EPIC",         need: ["hard", "waves", 25],       desc: "Survive 25 waves in one HARD game" },
    { id: "astral_executioner", name: "ASTRAL EXECUTIONER",  tier: "TIER II",            rarity: "EPIC",         need: ["hard", "powerups", 25],    desc: "Pick up 25 power-ups in one HARD game" },
    { id: "freedom_unbound",    name: "FREEDOM: UNBOUND",    tier: "TIER V · TRANSCENDENT", rarity: "TRANSCENDENT", need: ["hard", "ganesh", 250],    desc: "Survive 250 waves in one HARD game as Ganesh" },
    { id: "omniversal_rupture", name: "THE OMNIVERSAL RUPTURE", tier: "TIER V · TRANSCENDENT", rarity: "TRANSCENDENT", need: ["hard", "varun", 250], desc: "Survive 250 waves in one HARD game as Varun" },
    { id: "godfall",            name: "EX MACHINA: GODFALL", tier: "TIER V · TRANSCENDENT", rarity: "TRANSCENDENT", need: ["hard", "vinendder", 250], desc: "Survive 250 waves in one HARD game as Vinendder" },
    { id: "point_null",         name: "POINT NULL: ZENITHIA", tier: "SECRET",            rarity: "SECRET",       need: ["hard", "nohit", 1e9],      desc: "???", secret: true }
  ];
  // ------------------------------

  const K_SESSION = "friends-account", K_BEST = "friends-account-best", K_PENDING = "friends-account-pending";
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  let session = store.get(K_SESSION, null);            // { access_token, refresh_token, expires_at, user: { id, username } }
  let bests = store.get(K_BEST, {});                   // { uid, runner, shooter } — cached so the menu shows them offline
  let pending = store.get(K_PENDING, {});              // { uid, finishes: [{ run, score, wave }] } — game overs sent later if offline
  if (session && bests.uid !== session.user.id) bests = { uid: session.user.id };
  const listeners = new Set();
  const changed = () => listeners.forEach((f) => { try { f(); } catch (e) {} });

  // ---------- Talking to Supabase ----------
  const friendly = (data, status) => {
    const m = String((data && (data.msg || data.message || data.error_description || data.error)) || "").toLowerCase();
    if (m.includes("invalid login")) return "WRONG NAME OR PASSWORD";
    if (m.includes("already registered") || m.includes("already exists")) return "THAT NAME IS TAKEN";
    if (m.includes("password")) return `PASSWORD NEEDS ${MIN_PASSWORD}+ CHARACTERS`;
    if (m.includes("not confirmed") || m.includes("confirm")) return "ACCOUNTS ARE STILL SWITCHED OFF (EMAIL CONFIRM IS ON)";
    if (m.includes("rate limit") || status === 429) return "TOO MANY TRIES — WAIT A MINUTE";
    if (m.includes("database error saving new user")) return "THAT NAME CAN'T BE USED";
    for (const t of ["bad icon", "title locked", "you cannot rate yourself", "finish a game before rating players", "too many ratings",
      "no such player", "bad mode", "too many runs", "banned"]) if (m.includes(t)) return t.toUpperCase();
    if (status === 404 || m.includes("could not find the function")) return "THE SERVER NEEDS THE NEW SETUP SCRIPT";
    return "SOMETHING WENT WRONG — TRY AGAIN";
  };
  async function call(path, { method = "GET", body, auth = false, headers = {} } = {}) {
    const h = Object.assign({ apikey: SUPABASE_KEY, "Content-Type": "application/json" }, headers);
    if (auth) h.Authorization = "Bearer " + (await accessToken());
    let r;
    try { r = await fetch(SUPABASE_URL + path, { method, headers: h, body: body == null ? undefined : JSON.stringify(body) }); }
    catch (e) { throw Object.assign(new Error("NO CONNECTION — CHECK YOUR INTERNET"), { offline: true }); }
    const text = await r.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!r.ok) throw Object.assign(new Error(friendly(data, r.status)), { status: r.status, data });
    return data;
  }

  function keep(s) {                                   // auth response → our session
    const user = s.user || {};
    const username = (user.user_metadata && user.user_metadata.username) || (user.email || "").split("@")[0];
    session = { access_token: s.access_token, refresh_token: s.refresh_token,
      expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: { id: user.id, username } };
    store.set(K_SESSION, session);
  }
  let refreshing = null;
  async function accessToken() {
    if (!session) throw new Error("NOT SIGNED IN");
    if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
    refreshing = refreshing || (async () => {
      try {
        const s = await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: session.refresh_token } });
        keep(s);
      } catch (e) {
        if (!e.offline) { drop(); changed(); }           // the session is dead (e.g. password was reset): sign out
        throw e;
      } finally { refreshing = null; }
    })();
    await refreshing;
    return session.access_token;
  }
  function drop() { session = null; bests = {}; store.set(K_SESSION, null); store.set(K_BEST, null); }

  // ---------- Accounts ----------
  const cleanName = (n) => String(n || "").trim().toLowerCase();
  function check(name, password) {
    if (!NAME_RULE.test(name)) return "NAME: 3-16 LETTERS, NUMBERS OR _";
    if (String(password || "").length < MIN_PASSWORD) return `PASSWORD NEEDS ${MIN_PASSWORD}+ CHARACTERS`;
    return null;
  }
  async function signUp(name, password) {
    name = cleanName(name);
    const bad = check(name, password); if (bad) throw new Error(bad);
    const s = await call("/auth/v1/signup", { method: "POST",
      body: { email: `${name}@${EMAIL_DOMAIN}`, password, data: { username: name } } });
    if (!s || !s.access_token) throw new Error("ACCOUNTS ARE STILL SWITCHED OFF (EMAIL CONFIRM IS ON)");
    keep(s); bests = { uid: session.user.id }; store.set(K_BEST, bests);
    changed();
    return session.user;
  }
  async function signIn(name, password) {
    name = cleanName(name);
    if (!name || !password) throw new Error("TYPE YOUR NAME AND PASSWORD");
    const s = await call("/auth/v1/token?grant_type=password", { method: "POST", body: { email: `${name}@${EMAIL_DOMAIN}`, password } });
    keep(s); bests = { uid: session.user.id }; store.set(K_BEST, bests);
    changed();
    refresh();
    return session.user;
  }
  async function signOut() {
    const t = session && session.access_token;
    drop(); changed();
    if (t) fetch(SUPABASE_URL + "/auth/v1/logout", { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + t } }).catch(() => {});
  }

  // ---------- Scores ----------
  // my best per game + mode (any pilot), cached for the menu and the in-game HI
  const bestKey = (game, mode = "normal") => (mode === "normal" ? game : game + ":" + mode);
  function setBest(game, v, mode = "normal") {
    if (!session) return;
    const k = bestKey(game, mode);
    bests.uid = session.user.id;
    bests[k] = Math.max(bests[k] || 0, v || 0);
    store.set(K_BEST, bests);
  }
  // loads my bests from the server and sends anything that was saved while offline
  async function refresh() {
    if (!session) return;
    try {
      await flush();
      const rows = await call(`/rest/v1/bests?select=game,mode,best&player_id=eq.${session.user.id}`, { auth: true });
      (rows || []).forEach((r) => setBest(r.game, r.best, r.mode));
      changed();
    } catch (e) {}
  }
  // A run = one game, timed by the server. startRun() right when the game starts; run.ping(score, wave) while playing;
  // run.finish(score, wave) at game over → { ranked, best, reason, offline }. run.taint(why) = never send it (console helpers).
  function startRun(game, pilot, mode = "normal") {
    if (!session) return null;
    const uid = session.user.id;
    const run = { id: null, game, mode, tainted: null, flag: null, error: null, done: false };
    run.ready = call("/rest/v1/rpc/start_run", { method: "POST", auth: true, body: { p_game: game, p_pilot: pilot, p_mode: mode } })
      .then((id) => (run.id = id)).catch((e) => (run.error = e));
    let busy = false;
    run.ping = async (score, wave = null) => {
      if (busy || run.done || run.tainted) return;
      busy = true;
      try {
        await run.ready; if (!run.id || run.done) return;
        const why = await call("/rest/v1/rpc/ping_run", { method: "POST", auth: true, body: { p_run: run.id, p_score: Math.floor(score), p_wave: wave } });
        if (why) run.flag = why;
      } catch (e) {} finally { busy = false; }
    };
    run.taint = (why) => { run.tainted = run.tainted || why; };
    // the page is closing: send the finish straight away (no waiting for a token refresh), it outlives the page
    run.finishNow = (score, wave = null, stats = null) => {
      if (run.done || run.tainted || !run.id || !session) return;
      run.done = true;
      try {
        fetch(SUPABASE_URL + "/rest/v1/rpc/finish_run", { method: "POST", keepalive: true,
          headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
          body: JSON.stringify({ p_run: run.id, p_score: Math.floor(score), p_wave: wave, p_stats: stats }) }).catch(() => {});
      } catch (e) {}
    };
    run.finish = async (score, wave = null, stats = null) => {
      if (run.done) return { ranked: false, reason: "already finished" };
      run.done = true;
      if (run.tainted) return { ranked: false, reason: run.tainted };
      await run.ready;
      if (!run.id) return { ranked: false, reason: run.error && run.error.offline ? "offline when the game started" : "the server didn't start this game" };
      const body = { p_run: run.id, p_score: Math.floor(score), p_wave: wave, p_stats: stats };
      try { return gotResult(run.game, run.mode, await call("/rest/v1/rpc/finish_run", { method: "POST", auth: true, body })); }
      catch (e) {
        if (!e.offline) return { ranked: false, reason: e.message };
        if (pending.uid !== uid) pending = { uid, finishes: [] };
        (pending.finishes = pending.finishes || []).push({ game: run.game, mode: run.mode, run: run.id, score: body.p_score, wave, stats });
        store.set(K_PENDING, pending);
        return { ranked: false, offline: true };
      }
    };
    return run;
  }
  function gotResult(game, mode, r) {
    r = r || {};
    if (r.best != null) setBest(game, r.best, mode);
    boardCache.clear();                                  // the boards may have changed
    changed();
    return { ranked: !!r.ranked, best: bests[bestKey(game, mode)] || 0, rank: r.rank || null, reason: r.reason || null };
  }
  // game overs that happened offline (the server still checks them against its own clock)
  async function flush() {
    if (!session || pending.uid !== session.user.id || !(pending.finishes || []).length) return;
    while (pending.finishes.length) {
      const f = pending.finishes[0];
      try { gotResult(f.game, f.mode || "normal", await call("/rest/v1/rpc/finish_run", { method: "POST", auth: true, body: { p_run: f.run, p_score: f.score, p_wave: f.wave, p_stats: f.stats || null } })); }
      catch (e) { if (e.offline) return; }
      pending.finishes.shift(); store.set(K_PENDING, pending);
    }
  }
  // ---------- Leaderboards ----------
  // game → mode (normal / hard) → pilot (null = overall) → period (all / week).
  // → { rows: [{ rank, username, icon, title, pilot, score, wave, secs, me }], me: { rank, score, ... } | null, total }
  // Answers are kept for 20 s so flipping between tabs doesn't ask the server again.
  const boardCache = new Map();
  async function leaderboard({ game, mode = "normal", pilot = null, period = "all" }, fresh) {
    const key = [game, mode, pilot, period, session ? session.user.id : ""].join("|"), hit = boardCache.get(key);
    if (hit && !fresh && Date.now() - hit.t < 20000) return hit.v;
    const v = await call("/rest/v1/rpc/leaderboard", { method: "POST", auth: !!session,
      body: { p_game: game, p_mode: mode, p_pilot: pilot, p_period: period, p_limit: 25 } });
    const out = { rows: (v && v.rows) || [], me: (v && v.me) || null, total: (v && v.total) || 0 };
    boardCache.set(key, { t: Date.now(), v: out });
    return out;
  }

  // ---------- Profiles ----------
  // → { username, icon, title, bio, joined, me, rating: { avg, count }, mine, achievements: [ids], stats: { games, secs, fav }, bests: [...] }
  async function profile(name) {
    return call("/rest/v1/rpc/get_profile", { method: "POST", auth: !!session, body: { p_username: String(name || "").toLowerCase() } });
  }
  async function setProfile({ icon, title, bio }) {
    if (!session) throw new Error("NOT SIGNED IN");
    await call("/rest/v1/rpc/set_profile", { method: "POST", auth: true, body: { p_icon: icon, p_title: title || null, p_bio: String(bio || "").slice(0, BIO_MAX) } });
    boardCache.clear();
  }
  // stars: 0.1 – 5.0, or null to take the rating back → { avg, count, mine }
  async function rate(name, stars) {
    if (!session) throw new Error("SIGN IN TO RATE PLAYERS");
    return call("/rest/v1/rpc/rate_player", { method: "POST", auth: true, body: { p_username: name, p_stars: stars } });
  }

  addEventListener("online", refresh);
  if (session) setTimeout(refresh, 1500);

  window.ACCOUNTS = {
    user: () => (session ? session.user : null),
    best: (game, mode = "normal") => (session && bests.uid === session.user.id ? bests[bestKey(game, mode)] || 0 : 0),
    signUp, signIn, signOut, startRun, refresh, leaderboard, profile, setProfile, rate,
    onChange: (f) => listeners.add(f),
    MIN_PASSWORD, BIO_MAX, TITLES
  };
})();
