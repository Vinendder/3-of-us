// arcade.js — the easter egg: a game button (bottom right) that opens a retro arcade
// with two games (arcade-runner.js, arcade-shooter.js), a retro jukebox and 8-bit sound effects.
(function () {
  "use strict";

  // ---------- SETTINGS (edit these) ----------
  const FRIENDS = [   // faces live in media/arcade/faces/<key>-1.png ... -4.png
    { key: "ganesh",    name: "Ganesh",    color: "#2f7bff" },
    { key: "varun",     name: "Varun",     color: "#ff3b3b" },
    { key: "vinendder", name: "Vinendder", color: "#2bd96b" }
  ];
  const TRACKS = [    // track 1 plays on the menus; the other three play at random during games
    { title: "Retro Lounge",        artist: "BransBoynd", src: "media/arcade/music/retro-lounge.mp3", menu: true },
    { title: "Retro Music",         artist: "Kulakovka",  src: "media/arcade/music/retro-music.mp3" },
    { title: "Synthwave Retro 80s", artist: "ArpMedia",   src: "media/arcade/music/synthwave-80s.mp3" },
    { title: "Retro Game Music",    artist: "MoodMode",   src: "media/arcade/music/retro-game.mp3" }
  ];
  const BITS = ["🎮", "🕹️", "👾", "⭐", "🪙", "🎉", "🧸", "🎈", "💥", "🍬", "🏆", "🚀"];
  const CONFETTI = ["#ff3b3b", "#2f7bff", "#ffd23f", "#2bd96b", "#ff4fd8", "#33e1ff", "#ffffff"];
  // -------------------------------------------

  if (typeof PEOPLE !== "undefined") FRIENDS.forEach((f, i) => { if (PEOPLE[i]) f.name = PEOPLE[i].name; });
  FRIENDS.forEach((f) => (f.faces = [1, 2, 3, 4].map((n) => `media/arcade/faces/${f.key}-${n}.png`)));

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = matchMedia("(pointer: coarse)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const settings = Object.assign({ mode: "auto", loopIdx: 0, vol: 6, sfx: true, haptics: true, fps: true, lowGfx: false, diff: "normal",
    orient: isTouch && innerWidth > innerHeight ? "landscape" : "portrait" }, store.get("friends-arcade", {}));
  const saveSettings = () => store.set("friends-arcade", settings);
  const hiScores = store.get("friends-arcade-hi", {});         // guest high scores (this device only)
  const ACC = window.ACCOUNTS || null;                          // accounts.js: signed-in players keep their scores online
  const me = () => (ACC && ACC.user()) || null;
  // high score per game + mode (Face Invaders HARD has its own); guests keep "shooter:hard" on this device
  const hiKey = (id, mode) => (mode === "hard" ? id + ":hard" : id);
  const hiFor = (id, mode = "normal") => (me() ? ACC.best(id, mode) : hiScores[hiKey(id, mode)] || 0);
  let playMode = "normal";                                       // the mode of the game being played
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pad = (n, l = 6) => String(Math.max(0, Math.floor(n))).padStart(l, "0");

  // ---------- Pixel art (characters -> coloured squares) ----------
  const PAL = { w: "#f5f7ff", k: "#0b1033", K: "#1a1a2e", r: "#ff3b3b", g: "#2bd96b", y: "#ffd23f", c: "#33e1ff", b: "#2f7bff",
                B: "#1d4fc4", p: "#ff4fd8", s: "#f2c79a", o: "#ff8a1f", W: "#c9cff5", P: "#7b3bff" };
  const ART = {
    pad: ["...wwwwwwwwww...", "..wwwwwwwwwwww..", ".wwwkwwwwwwrwww.", "wwwkkkwwwwgwywww", "wwwwkwwwwwwcwwww",
          "wwwwwwwwwwwwwwww", "wwwwww....wwwwww", ".wwww......wwww.", "..ww........ww.."],
    runner: ["....KKKK....", "...KssssK...", "...KssssK...", "....KKKK....", "...bbbbbb...", "..bbbbbbbs..",
             ".s.bbbbbb...", "...bbbbbb...", "...KK..KK...", "..KK....KK..", ".KK......KK.", "yy........yy"],
    ship: [".....w.....", "....wbw....", "....wbw....", "...wwbww...", "...wcccw...", "..wwcccww..", ".rwwwwwwwr.",
           "rrwwbwbwwrr", "rwwbbwbbwwr", "r.wwwwwww.r", "..yy...yy..", "..y.....y.."]
  };
  function svgArt(map, extra = "") {
    const w = map[0].length, h = map.length;
    let rects = "";
    map.forEach((row, y) => [...row].forEach((ch, x) => { if (PAL[ch]) rects += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${PAL[ch]}"/>`; }));
    return `<svg viewBox="-1 -1 ${w + 2} ${h + 2}" shape-rendering="crispEdges" aria-hidden="true" ${extra}>${rects}</svg>`;
  }
  function drawArt(ctx, map, x, y, size, colors = PAL) {   // used by the games (canvas)
    map.forEach((row, j) => [...row].forEach((ch, i) => { if (colors[ch]) { ctx.fillStyle = colors[ch]; ctx.fillRect(x + i * size, y + j * size, size, size); } }));
  }

  // ---------- Player icons (profiles): 50 pictures in media/arcade/icons/icon-01.webp … icon-50.webp, all free ----------
  const ICON_COUNT = 50, DEFAULT_ICON = "01";
  const ICON_IDS = Array.from({ length: ICON_COUNT }, (_, i) => String(i + 1).padStart(2, "0"));
  const iconId = (id) => (ICON_IDS.includes(String(id)) ? String(id) : DEFAULT_ICON);
  const iconImg = (id) => `<img src="media/arcade/icons/icon-${iconId(id)}.webp" alt="" loading="lazy" decoding="async" draggable="false">`;

  // ---------- 8-bit sound effects (generated, no files) ----------
  let ac;
  function audioCtx() {
    if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); }
    if (ac.state === "suspended") ac.resume();
    return ac;
  }
  function tone({ type = "square", f = 440, f2, dur = 0.1, vol = 0.1, delay = 0 }) {
    const a = audioCtx(); if (!a || !settings.sfx) return;
    const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.03);
  }
  let noiseBuf;
  function noise({ dur = 0.3, vol = 0.2, lp = 1200, delay = 0 }) {
    const a = audioCtx(); if (!a || !settings.sfx) return;
    if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = noiseBuf; f.type = "lowpass"; f.frequency.setValueAtTime(lp, t); f.frequency.exponentialRampToValueAtTime(80, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + dur + 0.05);
  }
  const notes = (list, opts = {}) => list.forEach((f, i) => tone(Object.assign({ f, dur: 0.1, vol: 0.07, delay: i * (opts.gap || 0.07) }, opts)));
  const SFX = {
    shoot: () => tone({ f: 920, f2: 320, dur: 0.06, vol: 0.035 }),
    hit: () => noise({ dur: 0.07, vol: 0.12, lp: 3200 }),
    boom: () => { noise({ dur: 0.45, vol: 0.28, lp: 1000 }); tone({ type: "triangle", f: 140, f2: 40, dur: 0.4, vol: 0.18 }); },
    big: () => { noise({ dur: 1.2, vol: 0.4, lp: 800 }); tone({ type: "sawtooth", f: 100, f2: 28, dur: 1.1, vol: 0.2 }); },
    power: () => notes([523, 659, 784, 1047, 1319], { gap: 0.055, vol: 0.07 }),
    coin: () => { tone({ f: 988, dur: 0.06, vol: 0.06 }); tone({ f: 1319, dur: 0.14, vol: 0.06, delay: 0.06 }); },
    jump: () => tone({ f: 280, f2: 720, dur: 0.14, vol: 0.06 }),
    jump2: () => tone({ f: 420, f2: 1100, dur: 0.14, vol: 0.06 }),
    hurt: () => { tone({ type: "sawtooth", f: 420, f2: 70, dur: 0.32, vol: 0.12 }); noise({ dur: 0.2, vol: 0.12, lp: 2000 }); },
    select: () => tone({ f: 660, dur: 0.05, vol: 0.06 }),
    start: () => notes([392, 523, 659, 784, 1047], { gap: 0.07, vol: 0.08 }),
    over: () => notes([523, 392, 330, 262, 196], { type: "triangle", gap: 0.17, dur: 0.22, vol: 0.13 }),
    warn: () => notes([880, 660, 880, 660], { type: "square", gap: 0.18, dur: 0.15, vol: 0.06 }),
    pause: () => tone({ f: 440, f2: 660, dur: 0.08, vol: 0.06 })
  };

  // ---------- Recorded sound effects (in media/arcade/sfx) ----------
  // Each name can list several files; one is picked at random each time.
  // vol = loudness (0-1), gap = shortest time between two plays, perSec = most plays in any one second,
  // voices = how many copies can overlap (only used by the fallback player).
  // Sounds are decoded ONCE into memory and replayed from there (cheap). If that isn't possible
  // (Safari opening the site straight from disk blocks it) it falls back to a few <audio> copies.
  const SOUNDS = {
    explode:     { files: ["media/arcade/sfx/explode-1.mp3"], vol: 0.5,  gap: 0.07, perSec: 2, voices: 2 },   // aircraft / face enemies blowing up (underwater boom)
    bossExplode: { files: ["media/arcade/sfx/explode-2.mp3"], vol: 0.9,  gap: 0.3,  perSec: 2, voices: 2 },   // bosses only
    armHit:      { files: ["media/arcade/sfx/arm-hit-1.mp3", "media/arcade/sfx/arm-hit-2.mp3"], vol: 0.75, gap: 0.06, perSec: 2, voices: 2 },   // robot gauntlets hitting
    missileHit:  { files: ["media/arcade/sfx/missile-hit.mp3"],      vol: 0.4,  gap: 0.05, perSec: 2, voices: 2 },
    launch:      { files: ["media/arcade/sfx/launch-sequence.mp3"],  vol: 0.95, gap: 0,    perSec: 2, voices: 1 },   // before the missile barrage
    missileFire: { files: ["media/arcade/sfx/missile-fire.mp3"],     vol: 0.32, gap: 0.03, perSec: 2, voices: 2 },  // every single missile
    // HEAVENLY DAMNATION (Ganesh). rate = playback speed, offset = seconds to skip at the start.
    // group = only loaded when a game asks for it (these load when someone plays as Ganesh)
    freedom:     { group: "heavenly", files: ["media/arcade/sfx/freedom.m4a"],          vol: 1,    gap: 0,    perSec: 2, voices: 1 },   // FREEDOM called in
    bombHit:     { group: "heavenly", files: ["media/arcade/sfx/bomb-hit-1.m4a", "media/arcade/sfx/bomb-hit-2.m4a"], vol: 0.6, gap: 0.05, perSec: 2, voices: 2 },
    bombDrop:    { group: "heavenly", files: ["media/arcade/sfx/bomb-drop.m4a"],        vol: 0.45, gap: 0.05, perSec: 2, voices: 2 },   // the falling whistle
    rodWhistle:  { group: "heavenly", files: ["media/arcade/sfx/bomb-drop.m4a"],        vol: 0.35, gap: 0.05, perSec: 3, voices: 3 },   // RODS FROM GOD falling
    gatling:     { group: "heavenly", files: ["media/arcade/sfx/gatling.m4a"],          vol: 0.45, gap: 0.05, perSec: 2, voices: 2, rate: 3 },
    flyby:       { group: "heavenly", files: ["media/arcade/sfx/flyby.m4a"],            vol: 0.5,  gap: 0.05, perSec: 4, voices: 4, offset: 1.5 },  // cut off when the jet leaves the screen
    // SPACE RAPTURE (Varun): loaded when someone plays as him
    bonesCrack:  { group: "rapture",  files: ["media/arcade/sfx/bones-crack.mp3"],      vol: 1,    gap: 0.5,  perSec: 3, voices: 3, offset: 0.3 },  // played 3 times, 1 s apart: space cracks
    cero:        { group: "rapture",  files: ["media/arcade/sfx/cero.mp3"],             vol: 1,    gap: 0,    perSec: 1, voices: 1, offset: 0.5 },  // the black hole (skips the silent start)
    // loop = [from, to] seconds: keeps repeating that part until stopped
    ceroReverse: { group: "rapture",  files: ["media/arcade/sfx/cero-reverse.m4a"],     vol: 1,    gap: 0,    perSec: 1, voices: 1 },   // SPATIAL SHIFT: the black hole closing (cero backwards, ends sucked in at 3.05 s)
    chainHit:    { group: "rapture",  files: ["media/arcade/sfx/chain-hit.m4a"],        vol: 0.85, gap: 0.04, perSec: 6, voices: 4 },   // CHAIN RAPTURE: every hit (first 2 s of the lightning, silence trimmed)
    chainBlast:  { group: "rapture",  files: ["media/arcade/sfx/chain-blast.m4a"],      vol: 1,    gap: 0.2,  perSec: 2, voices: 2 },   // CHAIN RAPTURE: the shockwave (first 2 s; the file is boosted ~2x, then 1.5x again)
    spaceHum:    { group: "rapture",  files: ["media/arcade/sfx/space-hum.mp3"],        vol: 0.75, gap: 0,    perSec: 1, voices: 1, loop: [0.6, 9.3] }    // once the opening sounds are done, loops while the rapture stays on
  };
  const soundBufs = {}, soundPools = {}, soundTimes = {}, soundLive = {};
  let soundsLoading = false;
  // Opened from disk (file://) the browser can't fetch sound files, and Safari often refuses to play <audio> copies that
  // start a moment after a key press (the SPACE RAPTURE opening). So these groups come packed inside a script
  // (made by tools/pack-sounds.py) and play through Web Audio like on the live site.
  const SOUND_PACKS = { rapture: "media/arcade/sfx/pack-rapture.js" };
  const packState = {};                                      // group -> "loading" | "done" | "failed"
  const isFile = location.protocol === "file:";
  const packGroup = (src) => { for (const k in SOUNDS) if (SOUNDS[k].files.includes(src) && SOUNDS[k].group && SOUND_PACKS[SOUNDS[k].group]) return SOUNDS[k].group; return null; };
  function decodeInto(src, bytes) {
    const a = audioCtx();
    if (!a) { soundBufs[src] = false; return; }
    new Promise((ok, no) => a.decodeAudioData(bytes, ok, no))
      .then((buf) => { soundBufs[src] = buf; })
      .catch(() => { soundBufs[src] = false; });            // false = use the <audio> fallback
  }
  function decodePacked(src) {
    const b64 = (window.ARCADE_SFX || {})[src];
    if (!b64) { soundBufs[src] = false; return; }
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    decodeInto(src, u.buffer);
  }
  function loadPack(group) {
    if (packState[group]) return;
    packState[group] = "loading";
    const sc = document.createElement("script");
    sc.src = SOUND_PACKS[group];
    sc.onload = () => {
      packState[group] = "done";
      for (const src in soundBufs) if (soundBufs[src] === null && packGroup(src) === group) decodePacked(src);
    };
    sc.onerror = () => { packState[group] = "failed"; for (const src in soundBufs) if (soundBufs[src] === null && packGroup(src) === group) soundBufs[src] = false; };
    document.head.appendChild(sc);
  }
  function loadSrc(src) {
    if (soundBufs[src] !== undefined) return;
    const a = audioCtx();
    soundBufs[src] = null;                                     // null = still loading
    if (a && isFile) {
      const g = packGroup(src);
      if (g && packState[g] !== "failed") { if (packState[g] === "done") decodePacked(src); else loadPack(g); return; }
    }
    if (!a || isFile) { soundBufs[src] = false; return; }
    fetch(src).then((r) => r.arrayBuffer()).then((b) => decodeInto(src, b)).catch(() => { soundBufs[src] = false; });
  }
  // group = undefined: the everyday sounds (loaded when the arcade opens); otherwise only that group
  function loadSounds(group) {
    for (const k in SOUNDS) if (SOUNDS[k].group === group) SOUNDS[k].files.forEach((src) => { loadSrc(src); if (soundBufs[src] === false) poolFor(k, SOUNDS[k], src); });
  }
  // Safari (and iPhones) only let an <audio> copy play later if it was started once during a real tap / key press.
  // The rapture sounds start a moment AFTER the key press, so every copy is unlocked silently on the next press.
  function poolFor(key, S, src) {
    const pk = key + "|" + src;                                // each sound name has its own copies (two names can share a file)
    return soundPools[pk] || (soundPools[pk] = { i: 0, list: Array.from({ length: S.voices }, () => { const a = new Audio(src); a.preload = "auto"; return a; }) });
  }
  function unlockPools() {
    for (const pk in soundPools) for (const a of soundPools[pk].list) {
      if (a._unlocked || a._unlocking || a._live) continue;
      a._unlocking = true; a.muted = true;
      const pr = a.play();
      const done = () => { a._unlocking = false; if (!a._live) { try { a.pause(); a.currentTime = 0; } catch (e) {} } a.muted = false; };
      if (pr && pr.then) pr.then(() => { a._unlocked = true; done(); }, done); else { a._unlocked = true; done(); }
    }
  }
  ["keydown", "pointerdown", "touchend"].forEach((ev) => document.addEventListener(ev, unlockPools, true));
  function preloadSounds() {
    if (soundsLoading) return; soundsLoading = true;
    loadSounds(undefined);
  }
  function playFallback(key, S, src, vol) {
    const pool = poolFor(key, S, src), a = pool.list[pool.i++ % pool.list.length];
    a._live = true; a.muted = false; a.onended = () => { a._live = false; };
    try { a.currentTime = S.offset || 0; } catch (e) {}
    a.volume = Math.min(1, vol);
    a.ontimeupdate = S.loop ? () => { if (a.currentTime >= S.loop[1]) a.currentTime = S.loop[0]; } : null;
    a.loop = !!S.loop;
    if (S.rate) { a.preservesPitch = false; a.playbackRate = S.rate; }
    a.play().catch(() => {});
    return a;
  }
  // returns false when it couldn't play (so the game can fall back to a synth sound), true when it was
  // skipped on purpose, or a handle with stop() when it is playing (to cut it off early)
  function sound(key, volume = 1) {
    const S = SOUNDS[key];
    if (!S || !settings.sfx) return !!S;
    preloadSounds();
    const now = performance.now() / 1000, times = soundTimes[key] || (soundTimes[key] = []);
    while (times.length && now - times[0] >= 1) times.shift();
    if (times.length && now - times[times.length - 1] < S.gap) return true;   // too soon: skip quietly
    if (times.length >= (S.perSec || 2)) return true;                         // already played enough this second
    const src = S.files[Math.floor(Math.random() * S.files.length)];
    if (soundBufs[src] === undefined) loadSrc(src);           // not asked for yet: start loading it now
    const buf = soundBufs[src];
    const vol = S.vol * volume;                                // Web Audio can go above 1 (louder than the file)
    try {
      if (buf) {
        const a = audioCtx(), s = a.createBufferSource(), g = a.createGain();
        s.buffer = buf; if (S.rate) s.playbackRate.value = S.rate;
        if (S.loop) { s.loop = true; s.loopStart = S.loop[0]; s.loopEnd = S.loop[1]; }
        g.gain.value = vol; s.connect(g).connect(a.destination); s.start(0, S.offset || 0);
        const live = soundLive[key] || (soundLive[key] = new Set());
        live.add(s); s.onended = () => live.delete(s);
        times.push(now);
        return { stop(fade = 0.12) { try { const t = a.currentTime; g.gain.setTargetAtTime(0, t, fade / 3); s.stop(t + fade); } catch (e) {} } };
      } else if (buf === false) {
        const el = playFallback(key, S, src, vol);
        times.push(now);
        return { stop() { try { el.pause(); el._live = false; } catch (e) {} } };
      }
      return false;                                          // still loading: use the synth sound this time
    } catch (e) { return false; }
  }
  function stopSound(key) {
    const S = SOUNDS[key]; if (!S) return;
    if (soundLive[key]) { soundLive[key].forEach((s) => { try { s.stop(); } catch (e) {} }); soundLive[key].clear(); }
    S.files.forEach((src) => { const pl = soundPools[key + "|" + src]; if (pl) pl.list.forEach((a) => { try { a.pause(); a._live = false; } catch (e) {} }); });
  }

  // ---------- Haptics (phone buzz) ----------
  // Android: real vibration. iPhone (iOS 18+): Safari has no vibration API, so we tap a hidden
  // "switch" checkbox, which makes iOS play its own light haptic tick.
  const BUZZ = { kill: 12, pick: 25, hit: [55, 35, 55], boss: [90, 40, 160] };
  let hapticEl, lastBuzz = 0;
  function haptic(kind) {
    if (!settings.haptics || !isTouch) return;
    const now = performance.now();
    if (now - lastBuzz < (kind === "kill" ? 70 : 30)) return;
    lastBuzz = now;
    try {
      if (navigator.vibrate) { navigator.vibrate(BUZZ[kind] || 15); return; }
      if (!hapticEl) {
        hapticEl = document.createElement("label");
        hapticEl.setAttribute("aria-hidden", "true");
        hapticEl.style.cssText = "position:fixed;left:-200px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
        const box = document.createElement("input"); box.type = "checkbox"; box.setAttribute("switch", ""); box.tabIndex = -1;
        hapticEl.appendChild(box); document.body.appendChild(hapticEl);
      }
      hapticEl.click();
      if (kind === "hit" || kind === "boss") setTimeout(() => hapticEl.click(), 90);
    } catch (e) { /* no haptics here: fine */ }
  }

  // ---------- Arcade music (separate from the site's music, which steps aside) ----------
  const music = { audio: new Audio(), idx: -1, context: "menu", fade: null, history: [] };
  music.audio.preload = "auto";
  const volume = () => settings.vol / 10;
  function mFade(target, ms, done) {
    clearInterval(music.fade);
    const a = music.audio, from = a.volume, steps = 18; let i = 0;
    music.fade = setInterval(() => { i++; a.volume = Math.min(1, Math.max(0, from + (target - from) * (i / steps))); if (i >= steps) { clearInterval(music.fade); done && done(); } }, ms / steps);
  }
  function pickTrack() {
    const n = TRACKS.length, gameIdx = TRACKS.map((t, i) => i).filter((i) => !TRACKS[i].menu);
    if (settings.mode === "loop") return settings.loopIdx;
    if (settings.mode === "auto" && music.context === "menu") return 0;
    const pool = settings.mode === "shuffle" ? TRACKS.map((t, i) => i) : gameIdx;
    const block = music.history.slice(-Math.min(pool.length - 1, settings.mode === "shuffle" ? 2 : 1));
    const opts = pool.filter((i) => !block.includes(i));
    return opts[Math.floor(Math.random() * opts.length)] ?? pool[0];
  }
  function playTrack(i, force) {
    const a = music.audio;
    if (settings.mode === "off" || !open) { a.pause(); return renderJuke(); }
    if (i === music.idx && !a.paused && !force) return renderJuke();
    const go = () => {
      music.idx = i; music.history.push(i); music.history = music.history.slice(-6);
      a.src = TRACKS[i].src;
      a.loop = settings.mode === "loop" || (settings.mode === "auto" && music.context === "menu");
      a.volume = 0;
      a.play().then(() => mFade(volume(), 700)).catch(() => {});
      renderJuke();
    };
    if (!a.paused && a.src) mFade(0, 450, go); else go();
  }
  music.audio.addEventListener("ended", () => playTrack(pickTrack(), true));
  ["play", "pause"].forEach((t) => music.audio.addEventListener(t, renderJuke));
  function setContext(c) {
    music.context = c;
    if (settings.mode === "auto") {
      const wantMenu = c === "menu";
      if (wantMenu ? music.idx !== 0 : (music.idx <= 0)) playTrack(pickTrack());
      else { music.audio.loop = wantMenu; if (music.audio.paused) playTrack(music.idx, true); }
    } else if (music.audio.paused && settings.mode !== "off") playTrack(music.idx < 0 ? pickTrack() : music.idx, true);
  }

  // ---------- The game button ----------
  const btn = document.createElement("button");
  btn.className = "arcade-btn"; btn.type = "button"; btn.setAttribute("aria-label", "Open the secret arcade");
  btn.innerHTML = `<span class="ab-tag">PLAY</span>${svgArt(ART.pad)}`;
  document.body.appendChild(btn);

  let hovering = false;
  btn.addEventListener("pointerenter", () => (hovering = true));
  btn.addEventListener("pointerleave", () => (hovering = false));
  function burst(n = 6) {
    const r = btn.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (let i = 0; i < n; i++) {
      const el = document.createElement("span");
      const kind = Math.random();
      if (kind < 0.45) { el.className = "ab-bit"; el.textContent = BITS[Math.floor(Math.random() * BITS.length)]; el.style.fontSize = 14 + Math.random() * 12 + "px"; }
      else { el.className = "ab-bit " + (kind < 0.75 ? "conf" : "px"); el.style.background = CONFETTI[Math.floor(Math.random() * CONFETTI.length)]; }
      document.body.appendChild(el);
      const ang = (-100 - Math.random() * 110) * Math.PI / 180;     // up and to the left, away from the corner
      const dist = 70 + Math.random() * 120;
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist, spin = (Math.random() - 0.5) * 720;
      const x0 = cx - 8, y0 = cy - 8;
      el.animate([
        { transform: `translate(${x0}px, ${y0}px) scale(.2) rotate(0deg)`, opacity: 0 },
        { transform: `translate(${x0 + dx * 0.55}px, ${y0 + dy * 0.75}px) scale(1.1) rotate(${spin * 0.5}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${x0 + dx}px, ${y0 + dy + 70}px) scale(.8) rotate(${spin}deg)`, opacity: 0 }
      ], { duration: 1300 + Math.random() * 700, easing: "cubic-bezier(.2,.7,.4,1)", delay: i * 45 }).finished.then(() => el.remove());
    }
  }
  if (!reduce) setInterval(() => {
    if (open || hovering || document.hidden || document.documentElement.classList.contains("is-loading")) return;
    if (document.querySelector("#lb:not([hidden])")) return;
    burst(5 + Math.floor(Math.random() * 4));
  }, 2400);

  // ---------- The arcade screen ----------
  const root = document.createElement("div");
  root.id = "arcade"; root.hidden = true;
  root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Friendship Arcade");
  root.innerHTML = `
    <header class="ar-top">
      <button class="ar-pbtn red" data-ar="exit">&lt; EXIT</button>
      <div class="ar-logo">FRIENDSHIP <b>ARCADE</b></div>
      <button class="ar-pbtn pink" data-ar="juke">♪ MUSIC</button>
    </header>
    <section class="ar-screen ar-menu" data-screen="menu">
      <h1 class="ar-title">THE THREE<br>OF US<span>★ ARCADE ★</span></h1>
      <p class="ar-blink">SELECT A GAME</p>
      <div class="ar-cards">
        <button class="ar-card" data-game="runner">${svgArt(ART.runner)}<h3>FRIENDSHIP<br>RUNNER</h3>
          <p>Run, jump and duck through an endless neon city.</p><span class="hi" data-hi="runner"></span><span class="go">PLAY &gt;</span></button>
        <button class="ar-card" data-game="shooter">${svgArt(ART.ship)}<h3>FACE<br>INVADERS</h3>
          <p>Blast waves of our faces from the sky. Grab power-ups!</p><span class="hi" data-hi="shooter"></span><span class="go">PLAY &gt;</span></button>
      </div>
      <div class="ar-acct">
        <span class="who" data-who></span>
        <button class="ar-pbtn cyan" data-ar="account" data-acct-btn>SIGN IN</button>
        <button class="ar-pbtn" data-ar="board">🏆 LEADERBOARD</button>
      </div>
      <p class="ar-hint">${isTouch ? "Tap a game to start" : "Mouse, keyboard or touch · ESC to go back"}</p>
    </section>
    <section class="ar-screen ar-board" data-screen="board" hidden>
      <h2 class="ar-h2">HIGH SCORES</h2>
      <div class="ar-bnav">
        <div class="ar-btabs" data-bset="game"><button data-bv="runner">FRIENDSHIP RUNNER</button><button data-bv="shooter">FACE INVADERS</button></div>
        <div class="ar-btabs" data-bset="mode"><button data-bv="normal">NORMAL</button><button data-bv="hard">HARD</button></div>
        <div class="ar-btabs sm" data-bset="pilot"><button data-bv="">OVERALL</button>${FRIENDS.map((f) => `<button data-bv="${f.key}" style="--fc:${f.color}">${f.name.toUpperCase()}</button>`).join("")}</div>
        <div class="ar-btabs sm" data-bset="period"><button data-bv="all">ALL-TIME</button><button data-bv="week">THIS WEEK</button></div>
      </div>
      <ol class="ar-lb" data-lb></ol>
      <p class="ar-lbme" data-lbme></p>
      <div class="ar-row"><button class="ar-pbtn" data-ar="menu">&lt; BACK</button><button class="ar-pbtn cyan" data-ar="account" data-acct-btn>SIGN IN</button></div>
    </section>
    <section class="ar-screen ar-select" data-screen="select" hidden>
      <h2 class="ar-h2">PLAYER SELECT</h2>
      <p class="ar-sub" data-sub></p>
      <div class="ar-chars">${FRIENDS.map((f, i) => `<button class="ar-char" data-char="${i}" style="--fc:${f.color}"><canvas width="26" height="26"></canvas><b>${f.name.toUpperCase()}</b><div class="ar-stats" hidden></div></button>`).join("")}</div>
      <div class="ar-orient" hidden><span>SCREEN</span><button data-orient="portrait">PORTRAIT</button><button data-orient="landscape">LANDSCAPE</button></div>
      <div class="ar-orient ar-diff" hidden><span>MODE</span><button data-diff="normal">NORMAL</button><button data-diff="hard">HARD</button></div>
      <div class="ar-row"><button class="ar-pbtn" data-ar="menu">&lt; BACK</button><button class="ar-pbtn green" data-ar="start">START &gt;</button></div>
    </section>
    <section class="ar-screen ar-stage" data-screen="game" hidden>
      <button class="ar-pbtn red ar-imm-exit" data-ar="exit">&lt; EXIT</button>
      <div class="ar-canvas-wrap">
        <canvas></canvas>
        <button class="ar-pause-btn" data-ar="pause" aria-label="Pause">II</button>
        <div class="ar-touch"></div>
        <div class="ar-rotate" hidden><b>↻</b><span>TURN YOUR PHONE SIDEWAYS</span><small>or switch to PORTRAIT on the player select</small></div>
        <div class="ar-over" data-over hidden></div>
      </div>
    </section>
    <div class="ar-modal" data-acct hidden>
      <div class="ar-jbox ar-abox" role="dialog" aria-label="Player account"></div>
    </div>
    <div class="ar-modal" data-profm hidden>
      <div class="ar-jbox ar-pbox" role="dialog" aria-label="Player profile"></div>
      <span data-pnfx></span>
    </div>
    <div class="ar-juke" hidden>
      <div class="ar-jbox" role="dialog" aria-label="Arcade music">
        <div class="ar-jhead"><h2>♪ JUKEBOX</h2><button data-ar="jclose" aria-label="Close">✕</button></div>
        <div class="ar-jnow"><div class="ar-eq"><i></i><i></i><i></i><i></i><i></i></div>
          <div class="ar-marq"><small>NOW PLAYING</small><span data-now></span></div></div>
        <div class="ar-jctl"><button class="ar-pbtn cyan" data-j="prev" aria-label="Previous">◀◀</button>
          <button class="ar-pbtn green" data-j="toggle" aria-label="Play or pause">▶</button>
          <button class="ar-pbtn cyan" data-j="next" aria-label="Next">▶▶</button></div>
        <p class="ar-jlabel">PLAY MODE</p>
        <div class="ar-modes" role="radiogroup">
          <button role="radio" data-jmode="auto"><b>AUTO</b><small>Lounge on menus, random in games</small></button>
          <button role="radio" data-jmode="loop"><b>LOOP</b><small data-loopname></small></button>
          <button role="radio" data-jmode="shuffle"><b>SHUFFLE</b><small>All four at random</small></button>
          <button role="radio" data-jmode="off"><b>OFF</b><small>Silence</small></button>
        </div>
        <p class="ar-jlabel">TRACKS</p>
        <ol class="ar-tracks">${TRACKS.map((t, i) => `<li><button data-jtrack="${i}"><span class="n">${String(i + 1).padStart(2, "0")}</span>
          <span class="t">${t.title.toUpperCase()}<small>${t.artist}</small></span>${t.menu ? `<span class="tag">MENU</span>` : ""}</button></li>`).join("")}</ol>
        <p class="ar-jlabel">SOUND</p>
        <div class="ar-vol"><span class="lbl">MUSIC</span><div class="seg">${Array.from({ length: 10 }, (_, i) => `<button data-jvol="${i + 1}" aria-label="Volume ${i + 1}"></button>`).join("")}</div></div>
        <div class="ar-vol" style="margin-top:10px"><span class="lbl">SFX</span><button class="ar-toggle" data-j="sfx"></button></div>
        <div class="ar-vol" style="margin-top:10px"><span class="lbl">BUZZ</span><button class="ar-toggle" data-j="haptics"></button><small class="ar-buzznote">phone vibration on hits &amp; kills</small></div>
        <p class="ar-jlabel">DISPLAY</p>
        <div class="ar-vol"><span class="lbl">FPS</span><button class="ar-toggle" data-j="fps"></button><small class="ar-buzznote">frame counter under the score</small></div>
        <div class="ar-vol" style="margin-top:10px"><span class="lbl">LOW GFX</span><button class="ar-toggle" data-j="lowGfx"></button><small class="ar-buzznote">fewer particles &amp; effects, for slow phones</small></div>
      </div>
    </div>`;
  document.body.appendChild(root);
  const canvas = $(".ar-stage canvas", root), overEl = $("[data-over]", root), juke = $(".ar-juke", root);

  // ---------- Assets: font + face images (loaded the first time the arcade opens) ----------
  let assets;
  function loadAssets() {
    if (assets) return assets;
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = "https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap";
    document.head.appendChild(link);
    const img = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
    assets = Promise.all([
      Promise.all(FRIENDS.map((f) => Promise.all(f.faces.map(img)))),
      Promise.race([sleep(3000), new Promise((r) => { link.onload = r; link.onerror = r; })
        .then(() => document.fonts ? Promise.all([document.fonts.load('16px "Press Start 2P"'), document.fonts.load('20px VT323')]) : 0)]).catch(() => {})
    ]).then(([faces]) => { FRIENDS.forEach((f, i) => (f.img = faces[i].filter(Boolean))); });
    return assets;
  }
  // A face shrunk to a few pixels then blown up = a chunky retro sprite
  const faceCache = new Map();
  function pixelFace(img, px = 24, ring) {
    const key = img.src + px + (ring || "");
    if (faceCache.has(key)) return faceCache.get(key);
    const c = document.createElement("canvas"); c.width = c.height = px;
    const x = c.getContext("2d");
    x.imageSmoothingEnabled = true;
    x.save(); x.beginPath(); x.arc(px / 2, px / 2, px / 2 - (ring ? 1 : 0), 0, Math.PI * 2); x.clip();
    x.drawImage(img, 0, 0, px, px); x.restore();
    // crunch colours a little for a retro palette feel
    // Safari blocks reading pixels when the site is opened straight from a file (file://),
    // so this colour-crunch step is skipped there instead of crashing the game.
    try {
      const d = x.getImageData(0, 0, px, px), a = d.data;
      for (let i = 0; i < a.length; i += 4) { a[i] = Math.round(a[i] / 32) * 32; a[i + 1] = Math.round(a[i + 1] / 32) * 32; a[i + 2] = Math.round(a[i + 2] / 32) * 32; a[i + 3] = a[i + 3] > 120 ? 255 : 0; }
      x.putImageData(d, 0, 0);
    } catch (e) { /* pixels can't be read here: keep the plain (still pixelated) face */ }
    if (ring) { x.strokeStyle = ring; x.lineWidth = 1; x.beginPath(); x.arc(px / 2, px / 2, px / 2 - 0.5, 0, Math.PI * 2); x.stroke(); }
    faceCache.set(key, c);
    return c;
  }

  // ---------- Screens ----------
  let open = false, screen = "menu", gameId = null, game = null, charIdx = 0, paused = false, overState = null;  function show(name) {
    screen = name;
    root.classList.toggle("ar-ingame", name === "game");   // no scanline overlay on top of the moving game
    $$(".ar-screen", root).forEach((s) => {
      const on = s.dataset.screen === name;
      s.hidden = !on;
      if (on) { s.classList.remove("enter"); void s.offsetWidth; s.classList.add("enter"); }
    });
    setContext(name === "game" ? "game" : "menu");
  }
  function renderHi() { $$("[data-hi]", root).forEach((el) => (el.textContent = `HI-SCORE ${pad(hiFor(el.dataset.hi))}`)); renderAcct(); }

  // ---------- Accounts + leaderboard (accounts.js) ----------
  const acctEl = $("[data-acct]", root);
  let acctTab = "in", acctBusy = false, boardReq = 0;
  // the current ranked run (signed-in players): the server times it and checks the score every 10 s
  let run = null;
  setInterval(() => {
    if (!run || !game || paused || overState === "over" || !game.progress) return;
    const p = game.progress(); run.ping(p.score, p.wave);
  }, 10000);
  const NOT_RANKED = (why) => `✖ NOT RANKED — ${String(why || "").toUpperCase()}`;
  function renderAcct() {
    const u = me();
    $$("[data-acct-btn]", root).forEach((b) => { b.textContent = u ? "ACCOUNT" : "SIGN IN"; b.hidden = !ACC; });
    $$("[data-ar=board]", root).forEach((b) => (b.hidden = !ACC));
    const who = $("[data-who]", root);
    if (who) who.innerHTML = !ACC ? "" : u ? `PLAYER <b>${esc(u.username.toUpperCase())}</b>` : "PLAYING AS <b>GUEST</b>";
  }
  // ---------- Titles: animated name (.tt-<id>) + an aura around the profile icon (.au-<id>), all in arcade.css ----------
  const TITLES = ACC ? ACC.TITLES : [];
  const titleOf = (id) => TITLES.find((t) => t.id === id);
  // how many little moving parts (<i>) each aura needs (sparks, particles, blades, portals …)
  const AURA_BITS = { sparkborn: 4, neon_revenant: 8, crimson_outlaw: 3, voidstrider: 8, solar_wraith: 0, starforged: 6, hollow_crown: 5,
    eclipsed_sovereign: 0, astral_executioner: 5, freedom_unbound: 10, omniversal_rupture: 4, godfall: 5, point_null: 3 };
  function titleHtml(id) {
    const t = titleOf(id); if (!t) return "";
    const n = esc(t.name);
    if (id === "point_null")                    // the supreme one: glitch layers + the name cracks in two
      return `<span class="tt tt-point_null" data-t="${n}"><span class="a">${n}</span><span class="b" aria-hidden="true">${n}</span>
        <svg class="crk" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,11 9,8 17,13 26,6 33,12 41,9 47,15 55,7 62,12 70,5 78,13 86,8 93,12 100,9"/></svg></span>`;
    return `<span class="tt tt-${t.id}" data-t="${n}"><span>${n}</span></span>`;
  }
  // wraps an icon box in its title's aura
  function auraHtml(id, inner) {
    const t = titleOf(id);
    return t ? `<span class="aura au-${t.id}">${"<i></i>".repeat(AURA_BITS[t.id] || 0)}<b class="core">${inner}</b></span>` : inner;
  }
  // Point Null: the whole profile window loses its colour, bits of it vanish and a fracture flashes across
  const NULL_FX = `<div class="pn-fx" aria-hidden="true">${"<i></i>".repeat(9)}<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="8,0 22,18 17,31 35,47 31,58 52,71 49,83 66,100"/><polyline points="35,47 48,44 60,51"/></svg></div>`;
  const pilotName = (k) => (FRIENDS.find((f) => f.key === k) || { name: k || "?" }).name.toUpperCase();
  const pilotColor = (k) => (FRIENDS.find((f) => f.key === k) || { color: "#c9cff5" }).color;
  const gameName = (g) => (g === "runner" ? "RUNNER" : "INVADERS");
  const clock = (secs) => { secs = Math.max(0, Math.round(secs || 0)); const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60, x = String(secs % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const longTime = (secs) => { const m = Math.round((secs || 0) / 60); return m < 60 ? `${m} MIN` : `${Math.floor(m / 60)} H ${m % 60} MIN`; };
  const day = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }).toUpperCase(); } catch (e) { return ""; } };
  const stars = (v) => `<span class="ar-stars" aria-label="${v ? v.toFixed(1) : 0} out of 5 stars"><i style="width:${Math.max(0, Math.min(5, v || 0)) * 20}%"></i></span>`;

  function openAcct(tab) {
    if (!ACC) return;
    if (tab) acctTab = tab;
    acctEl.hidden = false; drawAcct("");
    $("input, button.ar-pbtn", acctEl)?.focus();
  }
  function closeAcct() { acctEl.hidden = true; }
  let acctMsg = ["", false], myProf = null;
  function drawAcct(msg, good = false) {
    if (msg === undefined) [msg, good] = acctMsg; else acctMsg = [msg, good];
    const box = $(".ar-abox", acctEl), u = me();
    const head = `<div class="ar-jhead"><h2>${u ? "★ PLAYER" : "★ PLAYERS"}</h2><button data-ar="aclose" aria-label="Close">✕</button></div>`;
    const note = `<p class="ar-amsg${good ? " good" : ""}" role="status">${esc(msg)}</p>`;
    if (u) {
      if (!myProf || myProf.username !== u.username) {
        myProf = { username: u.username, icon: DEFAULT_ICON };
        ACC.profile(u.username).then((p) => { if (p && me() && me().username === p.username) { myProf = p; if (!acctEl.hidden && !acctBusy) drawAcct(); } }).catch(() => {});
      }
      box.innerHTML = head + `<div class="ar-ahead">${auraHtml(myProf.title, `<span class="ar-pico">${iconImg(myProf.icon)}</span>`)}<div><p class="ar-aname">${esc(u.username.toUpperCase())}</p>
        ${myProf.title ? `<small class="ar-ptitle">${titleHtml(myProf.title)}</small>` : ""}</div></div>
        <div class="ar-abests"><span>RUNNER<b>${pad(ACC.best("runner"))}</b></span><span>INVADERS<b>${pad(ACC.best("shooter"))}</b></span></div>
        ${note}<p class="ar-asmall">Your best scores are saved online and follow you to any phone or computer.</p>
        <div class="ar-row"><button class="ar-pbtn green" data-prof="${esc(u.username)}">MY PROFILE</button><button class="ar-pbtn" data-ar="board">🏆 LEADERBOARD</button><button class="ar-pbtn red" data-ar="signout">SIGN OUT</button></div>`;
      return;
    }
    const up = acctTab === "up";
    box.innerHTML = head + `<div class="ar-btabs"><button data-atab="in" aria-selected="${!up}">SIGN IN</button><button data-atab="up" aria-selected="${up}">NEW PLAYER</button></div>
      <form class="ar-aform" data-aform novalidate>
        <label>NAME<input name="name" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="16" placeholder="3-16 letters, numbers or _"></label>
        <label>PASSWORD<input name="pw" type="password" autocomplete="${up ? "new-password" : "current-password"}" placeholder="${up ? `at least ${ACC.MIN_PASSWORD} characters` : ""}"></label>
        ${up ? `<label>PASSWORD AGAIN<input name="pw2" type="password" autocomplete="new-password"></label>` : ""}
        ${note}
        <button class="ar-pbtn green" type="submit"${acctBusy ? " disabled" : ""}>${acctBusy ? "…" : up ? "CREATE PLAYER" : "SIGN IN"}</button>
      </form>
      <p class="ar-asmall">${up ? "No email needed. Only games played while signed in count for the leaderboard." : "No email needed."} Forgot your password? Ask Vinendder to reset it.</p>`;
  }
  async function submitAcct(form) {
    if (acctBusy) return;
    const f = new FormData(form), name = f.get("name"), pw = f.get("pw"), up = acctTab === "up";
    if (up && pw !== f.get("pw2")) return drawAcct("THE PASSWORDS DON'T MATCH"), refill(form, name);
    acctBusy = true; drawAcct(up ? "CREATING…" : "SIGNING IN…", true); refill($("[data-aform]", acctEl), name, pw);
    try {
      const u = up ? await ACC.signUp(name, pw) : await ACC.signIn(name, pw);
      acctBusy = false; SFX.power(); haptic("pick");
      drawAcct(up ? `WELCOME, ${u.username.toUpperCase()}!` : `WELCOME BACK, ${u.username.toUpperCase()}!`, true);
    } catch (e) {
      acctBusy = false; SFX.hurt(); drawAcct(e.message); refill($("[data-aform]", acctEl), name);
    }
  }
  function refill(form, name, pw) {
    if (!form) return;
    form.elements.name.value = name || "";
    if (pw != null) form.elements.pw.value = pw;
    (name ? form.elements.pw : form.elements.name).focus();
  }

  // ---------- Leaderboards: game → NORMAL / HARD → OVERALL / one pilot → ALL-TIME / THIS WEEK ----------
  const board = { game: "shooter", mode: "normal", pilot: "", period: "all" };
  function openBoard(game) {
    if (!ACC) return;
    closeAcct(); closeProfile();
    if (game) board.game = game;
    show("board"); drawBoard();
  }
  async function drawBoard(fresh) {
    const list = $("[data-lb]", root), meEl = $("[data-lbme]", root), req = ++boardReq;
    $$("[data-bset]", root).forEach((set) => $$("[data-bv]", set).forEach((b) => b.setAttribute("aria-selected", b.dataset.bv === board[set.dataset.bset])));
    meEl.textContent = "";
    if (board.mode === "hard" && board.game !== "shooter") { list.innerHTML = `<li class="msg">HARD MODE IS FACE INVADERS ONLY</li>`; return; }
    list.innerHTML = `<li class="msg">LOADING…</li>`;
    try {
      const res = await ACC.leaderboard({ game: board.game, mode: board.mode, pilot: board.pilot || null, period: board.period }, fresh);
      if (req !== boardReq) return;
      const overall = !board.pilot, shooter = board.game === "shooter";
      list.classList.toggle("nowave", !shooter);
      list.innerHTML = !res.rows.length ? `<li class="msg">${board.period === "week" ? "NO SCORES THIS WEEK YET — BE THE FIRST!" : "NO SCORES YET — BE THE FIRST!"}</li>`
        : res.rows.map((r) => `<li class="${r.me ? "me" : ""}" data-prof="${esc(r.username)}" tabindex="0" role="button">
          <span class="rk">${r.rank <= 3 ? ["🥇", "🥈", "🥉"][r.rank - 1] : r.rank}</span><span class="ic${r.title ? " tg-" + esc(r.title) : ""}">${iconImg(r.icon)}</span>
          <span class="nm">${esc(r.username.toUpperCase())}<small>${r.title ? `<em>${titleHtml(r.title)}</em>` : ""}${overall ? `<i style="--fc:${pilotColor(r.pilot)}">AS ${esc(pilotName(r.pilot))}</i>` : ""}</small></span>
          ${shooter ? `<span class="wv">W${r.wave || 0}</span>` : ""}<span class="tm">${clock(r.secs)}</span><span class="sc">${pad(r.score)}</span></li>`).join("");
      const mine = res.me;
      meEl.textContent = !me() ? "SIGN IN TO GET ON THE BOARD"
        : !mine ? (board.period === "week" ? "YOU HAVEN'T SCORED HERE THIS WEEK" : "YOU'RE NOT ON THIS BOARD YET")
        : mine.rank > res.rows.length ? `YOUR RANK: #${mine.rank} OF ${res.total} · ${pad(mine.score)}${overall ? " AS " + pilotName(mine.pilot) : ""}`
        : `YOU'RE #${mine.rank} OF ${res.total}`;
      if (board.period === "week") meEl.textContent += " · RESETS MONDAY 00:00 IST";
    } catch (e) {
      if (req === boardReq) list.innerHTML = `<li class="msg">${esc(e.message)}</li>`;
    }
  }

  // ---------- Player profiles (tap a name on the board, or MY PROFILE) ----------
  const profEl = $("[data-profm]", root);
  let prof = null, profReq = 0;                       // prof = { data, edit, pick: { icon, title, bio }, msg, good }
  async function openProfile(name) {
    if (!ACC || !name) return;
    closeAcct();
    const req = ++profReq;
    prof = { data: null, edit: false, msg: "", good: false };
    profEl.classList.remove("pn"); $("[data-pnfx]", profEl).innerHTML = "";
    profEl.hidden = false; drawProfile();
    try {
      const d = await ACC.profile(name);
      if (req !== profReq) return;
      if (!d) { prof.msg = "THIS PLAYER ISN'T AVAILABLE"; return drawProfile(); }
      prof.data = d; drawProfile();
      if (d.me) { myProf = d; }
    } catch (e) { if (req === profReq) { prof.msg = e.message; drawProfile(); } }
  }
  function closeProfile() { profEl.hidden = true; profEl.classList.remove("pn"); $("[data-pnfx]", profEl).innerHTML = ""; prof = null; profReq++; }
  function drawProfile() {
    const box = $(".ar-pbox", profEl), d = prof && prof.data;
    const head = `<div class="ar-jhead"><h2>★ PROFILE</h2><button data-ar="pclose" aria-label="Close">✕</button></div>`;
    const note = prof.msg ? `<p class="ar-amsg${prof.good ? " good" : ""}" role="status">${esc(prof.msg)}</p>` : "";
    if (!d) { box.innerHTML = head + (note || `<p class="ar-asmall">LOADING…</p>`); return; }
    const earned = new Set(d.titles || []);
    const pn = d.title === "point_null" && !prof.edit, fx = $("[data-pnfx]", profEl);
    profEl.classList.toggle("pn", pn);
    if (pn !== !!fx.firstChild) fx.innerHTML = pn ? NULL_FX : "";
    if (prof.edit) {
      const pk = prof.pick;
      const icons = ICON_IDS.map((id) => `<button class="${pk.icon === id ? "on" : ""}" data-pick-icon="${id}" aria-label="Icon ${+id}" aria-pressed="${pk.icon === id}">${iconImg(id)}</button>`).join("");
      const titles = [`<button data-pick-title="" aria-pressed="${!pk.title}">NO TITLE</button>`]
        .concat(TITLES.filter((t) => earned.has(t.id)).map((t) => `<button data-pick-title="${t.id}" aria-pressed="${pk.title === t.id}">${titleHtml(t.id)}</button>`)).join("");
      box.innerHTML = head + `<p class="ar-jlabel">ICON</p><div class="ar-icons">${icons}</div>
        <p class="ar-jlabel">TITLE</p><div class="ar-titles">${titles}${earned.size ? "" : `<small>Earn titles in Face Invaders — see TITLES on your profile.</small>`}</div>
        <p class="ar-jlabel">BIO</p><textarea class="ar-bioin" data-bio maxlength="${ACC.BIO_MAX}" rows="3" placeholder="Say something about yourself">${esc(pk.bio)}</textarea>
        <small class="ar-count" data-biocount>${pk.bio.length}/${ACC.BIO_MAX}</small>
        ${note}<div class="ar-row"><button class="ar-pbtn" data-ar="pcancel">CANCEL</button><button class="ar-pbtn green" data-ar="psave">SAVE</button></div>`;
      return;
    }
    const r = d.rating || {}, st = d.stats || {};
    const bests = (d.bests || []).map((b) => `<li><span class="g">${gameName(b.game)}${b.mode === "hard" ? " · HARD" : ""}</span>
      <span class="p" style="--fc:${pilotColor(b.pilot)}">AS ${esc(pilotName(b.pilot))}</span>
      <span class="s">${pad(b.best)}</span><small>${b.game === "shooter" ? `WAVE ${b.wave || 0} · ` : ""}${clock(b.secs)} · ${day(b.at)}</small></li>`).join("");
    // titles: earned ones animate; locked ones show how close this player is (best single game)
    const P = d.progress || {};
    const tlist = TITLES.map((t) => {
      const got = earned.has(t.id), hide = t.secret && !got;
      const [m, k, goal] = t.need, cur = Math.min(goal, Number((P[m] || {})[k]) || 0);
      const bar = got || hide ? "" : `<span class="pg"><u style="width:${(cur / goal) * 100}%"></u></span><small class="pn">${cur.toLocaleString()} / ${goal.toLocaleString()}</small>`;
      const label = t.tier.includes(t.rarity) ? t.tier : `${t.rarity} · ${t.tier}`;
      const soon = "";
      return `<li class="${got ? "got" : ""}${hide ? " secret" : ""}"><span class="tr">${esc(label)}${soon}</span>
        <b>${got ? titleHtml(t.id) : hide ? "? ? ? ? ?" : esc(t.name)}</b><small>${hide ? "A secret title. Nobody knows how to earn it." : esc(t.desc)}${got ? " ✓" : ""}</small>${bar}</li>`;
    }).join("");
    const u = me();
    const rateBox = u && !d.me ? `<div class="ar-rate"><p class="ar-jlabel">YOUR RATING</p>
        <div class="ar-rrow"><input type="range" min="0.1" max="5" step="0.1" value="${d.mine ?? 3}" data-rate aria-label="Your rating, 0.1 to 5 stars">
        <span class="v" data-ratev>${Number(d.mine ?? 3).toFixed(1)} ★</span></div>
        <div class="ar-row"><button class="ar-pbtn green" data-ar="prate">${d.mine != null ? "UPDATE" : "RATE"}</button>${d.mine != null ? `<button class="ar-pbtn red" data-ar="punrate">REMOVE</button>` : ""}</div></div>`
      : !u ? `<p class="ar-asmall">Sign in to rate players.</p>` : "";
    box.innerHTML = head + `<div class="ar-phead">${auraHtml(d.title, `<span class="ar-pico big">${iconImg(d.icon)}</span>`)}<div>
        <p class="ar-aname">${esc(d.username.toUpperCase())}</p>${d.title ? `<small class="ar-ptitle big">${titleHtml(d.title)}</small>` : ""}
        <div class="ar-prate">${stars(r.avg)}<span>${r.count ? `${Number(r.avg).toFixed(1)} · ${r.count} RATING${r.count === 1 ? "" : "S"}` : "NO RATINGS YET"}</span></div></div></div>
      <p class="ar-bio">${d.bio ? esc(d.bio) : `<i>${d.me ? "No bio yet — tap EDIT PROFILE." : "No bio yet."}</i>`}</p>
      ${d.me ? `<div class="ar-row"><button class="ar-pbtn cyan" data-ar="pedit">EDIT PROFILE</button></div>` : ""}
      ${note}${rateBox}
      <p class="ar-jlabel">BEST SCORES</p>${bests ? `<ul class="ar-pbests">${bests}</ul>` : `<p class="ar-asmall">No ranked games yet.</p>`}
      <p class="ar-jlabel">STATS</p><div class="ar-pstats"><span>GAMES<b>${st.games || 0}</b></span><span>PLAYED<b>${longTime(st.secs)}</b></span>
        <span>FAVOURITE<b style="color:${pilotColor(st.fav)}">${st.fav ? esc(pilotName(st.fav)) : "—"}</b></span><span>JOINED<b>${day(d.joined)}</b></span></div>
      <p class="ar-jlabel">TITLES · ${earned.size}/${TITLES.length}</p><ul class="ar-tlist">${tlist}</ul>`;
  }
  async function saveProfile() {
    const pk = prof.pick;
    prof.msg = "SAVING…"; prof.good = true; drawProfile();
    try {
      await ACC.setProfile(pk);
      Object.assign(prof.data, { icon: pk.icon, title: pk.title || null, bio: pk.bio.trim() });
      myProf = prof.data; prof.edit = false; prof.msg = "SAVED!"; SFX.power();
    } catch (e) { prof.msg = e.message; prof.good = false; SFX.hurt(); }
    drawProfile();
    if (screen === "board") drawBoard(true);
  }
  async function rateProfile(starsVal) {
    const d = prof.data;
    try {
      const r = await ACC.rate(d.username, starsVal);
      d.rating = { avg: r.avg, count: r.count }; d.mine = r.mine; prof.msg = starsVal == null ? "RATING REMOVED" : "THANKS FOR RATING!"; prof.good = true; SFX.coin();
    } catch (e) { prof.msg = e.message; prof.good = false; SFX.hurt(); }
    drawProfile();
  }
  ACC?.onChange(() => { if (open) { renderHi(); if (!acctEl.hidden && !acctBusy) drawAcct(); } });
  profEl.addEventListener("input", (e) => {
    if (e.target.matches("[data-bio]") && prof && prof.pick) { prof.pick.bio = e.target.value; $("[data-biocount]", profEl).textContent = `${e.target.value.length}/${ACC.BIO_MAX}`; }
    if (e.target.matches("[data-rate]")) $("[data-ratev]", profEl).textContent = Number(e.target.value).toFixed(1) + " ★";
  });
  function renderChars() {
    $$(".ar-char", root).forEach((b, i) => {
      b.classList.toggle("on", i === charIdx);
      const f = FRIENDS[i], cv = $("canvas", b);
      if (f.img && f.img[0] && !cv.dataset.done) {
        const x = cv.getContext("2d"); x.imageSmoothingEnabled = false;
        x.drawImage(pixelFace(f.img[0], 26), 0, 0); cv.dataset.done = 1;
      }
    });
  }
  // Shooter pilots: show each friend's stats (they're edited at the top of arcade-shooter.js)
  function renderStats() {
    const G = window.ARCADE_GAMES && window.ARCADE_GAMES[gameId];
    $$(".ar-char", root).forEach((b, i) => {
      const box = $(".ar-stats", b), st = G && G.PILOTS && G.PILOTS[FRIENDS[i].key];
      box.hidden = !st;
      if (!st) return;
      const row = (l, v) => `<div class="st"><span>${l}</span><i>${Array.from({ length: 10 }, (_, k) => `<u class="${k < v ? "on" : ""}"></u>`).join("")}</i></div>`;
      box.innerHTML = row("ATK", st.attack) + row("HP", st.health) + row("SPD", st.speed) + row("BST", st.boost ?? st.fuel) + row("ACC", st.accuracy)
        + `<div class="ab">ABILITY: ${st.ability ? ((G.ABILITIES && G.ABILITIES[st.ability] && G.ABILITIES[st.ability].name) || String(st.ability)).toUpperCase() : "SOON"}</div>`;
    });
  }
  function renderDiff() {
    const box = $(".ar-diff", root);
    box.hidden = gameId !== "shooter";
    $$("[data-diff]", box).forEach((b) => b.setAttribute("aria-pressed", b.dataset.diff === settings.diff));
  }
  function renderOrient() {
    const box = $(".ar-orient", root), G = window.ARCADE_GAMES && window.ARCADE_GAMES[gameId];
    box.hidden = !(G && G.dims);
    $$("[data-orient]", box).forEach((b) => b.setAttribute("aria-pressed", b.dataset.orient === settings.orient));
  }
  function chooseGame(id) {
    gameId = id; SFX.select();
    $("[data-sub]", root).textContent = id === "runner" ? "Who's running today?" : "Who's flying the ship?";
    renderChars(); renderStats(); renderOrient(); renderDiff(); show("select");
  }

  // ---------- Starting / stopping games ----------
  let dims = { w: 960, h: 540 }, landscape = false;
  function fitCanvas() {
    if (!game) return;
    if (root.classList.contains("ar-immersive") && game.setLength) {
      const { aw, ah } = stageRoom();
      if (aw > 50 && ah > 50) {
        const L = Math.round(Math.max(640, Math.min(1300, 540 * aw / ah)));
        if (Math.abs(L - dims.w) > 12) { dims = { w: L, h: dims.h }; canvas.width = L; game.setLength(L); }
      }
    }
    const { aw, ah } = stageRoom();
    const s = Math.max(0.2, Math.min(aw / dims.w, ah / dims.h));
    canvas.style.width = Math.floor(dims.w * s) + "px"; canvas.style.height = Math.floor(dims.h * s) + "px";
    // landscape game on a phone held upright: ask them to turn it (and pause meanwhile)
    const sideways = landscape && isTouch && innerHeight > innerWidth;
    $(".ar-rotate", root).hidden = !sideways;
    if (sideways && !paused && overState !== "over" && overState !== "choose") setPaused(true);
  }
  addEventListener("resize", fitCanvas);
  addEventListener("orientationchange", () => setTimeout(fitCanvas, 250));
  window.visualViewport?.addEventListener("resize", fitCanvas);
  // free space for the game canvas (immersive phone mode has side panels for the controls, set as stage padding)
  function stageRoom() {
    const stage = $(".ar-stage", root), cs = getComputedStyle(stage), imm = root.classList.contains("ar-immersive");
    return {
      aw: stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - (imm ? 2 : 28),
      ah: Math.min(stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), imm ? innerHeight - 12 : Infinity) - (imm ? 2 : 28)
    };
  }

  const api = {
    SFX, FRIENDS, PAL, ART, drawArt, pixelFace, pad, isTouch,
    font: (px) => `${px}px "Press Start 2P", "Courier New", monospace`,
    hi: () => hiFor(gameId, playMode),
    low: () => !!settings.lowGfx,                     // LOW GFX (jukebox → DISPLAY): fewer particles and effects
    // FPS counter: games call this once per frame from their HUD (it counts frames and draws "60 FPS" if it's on)
    fps(ctx, x, y, size = 9) {
      const now = performance.now(), m = fpsMeter;
      if (now - m.last > 250) { m.t0 = now; m.n = 0; }          // after a pause: start counting again
      m.last = now; m.n++;
      if (now - m.t0 >= 500) { m.v = Math.round((m.n - 1) * 1000 / (now - m.t0)); m.n = 1; m.t0 = now; m.txt = m.v + " FPS"; }
      if (!settings.fps || !m.txt) return;
      ctx.font = `${size}px "Press Start 2P", "Courier New", monospace`; ctx.textAlign = "left";
      ctx.fillStyle = "#000"; ctx.fillText(m.txt, x + 2, y + 2);
      ctx.fillStyle = m.v >= 50 ? "#2bd96b" : m.v >= 30 ? "#ffd23f" : "#ff3b3b"; ctx.fillText(m.txt, x, y);
    },
    haptic, sound, stopSound, loadSounds,
    // dips the arcade music (on = true) for a big moment, and brings it back (on = false)
    duck(on) { try { if (!music.audio.paused) mFade(on ? volume() * 0.12 : volume(), on ? 250 : 900); } catch (e) {} },
    // a spoken / sampled clip (e.g. an ability shout); the music dips under it
    // loads a voice clip once, ahead of time (making a new one on every use stalled the game for a moment)
    preloadVoice(src) { try { if (!voiceClips[src]) { const a = (voiceClips[src] = new Audio(src)); a.preload = "auto"; a.load(); } } catch (e) {} },
    voice(src) {
      if (!settings.sfx) return;
      try {
        const a = voiceClips[src] || (voiceClips[src] = new Audio(src)); a.volume = 1;
        try { a.pause(); a.currentTime = 0; } catch (e) {}
        if (!music.audio.paused) mFade(volume() * 0.25, 200);
        a.onended = () => { if (!music.audio.paused) mFade(volume(), 600); };
        a.play().catch(() => {});
      } catch (e) {}
    },
    // updates an on-screen button (cooldown seconds, READY, glowing)
    button(key, st) {
      const b = $(`.ar-touch [data-key="${key}"]`, root); if (!b) return;
      const s = $("small", b), text = String(st.text ?? "");
      if (s.textContent !== text) s.textContent = text;
      if (st.label != null) { const l = $("b", b); if (l.textContent !== st.label) l.textContent = st.label; }
      ["ready", "cooldown", "active", "glow", "atk", "def"].forEach((c) => b.classList.toggle(c, st.cls === c));
    },
    // shows 3 upgrade cards and resolves with the picked id
    choose({ title, sub, cards }) {
      overState = "choose";
      showOver(`<h2>${title}</h2><p>${sub}</p><div class="ar-upgs">${cards.map((c, i) => `<button class="ar-upg" data-upg="${c.id}" style="--uc:${c.color}">
        <span class="k">${i + 1}</span><b>${c.name}</b><small>${c.desc}</small><span class="lv">${Array.from({ length: c.max }, (_, n) => `<u class="${n < c.level ? "on" : n === c.level ? "new" : ""}"></u>`).join("")}</span></button>`).join("")}</div>`);
      SFX.power(); haptic("pick");
      return new Promise((res) => { chooseDone = (id) => { hideOver(); document.activeElement?.blur?.(); res(id); }; });
    },
    gameOver(score, note, info = {}) {
      const best = hiFor(gameId, playMode), isNew = score > best, user = me(), id = gameId;
      if (!user && isNew) { hiScores[hiKey(id, playMode)] = Math.floor(score); store.set("friends-arcade-hi", hiScores); }
      if (playMode === "hard") note = "HARD · " + (note || "");
      SFX.over(); overState = "over";
      showOver(`<h2>GAME OVER</h2><p class="score">SCORE ${pad(score)}</p>${note ? `<p>${note}</p>` : ""}${isNew ? `<p class="new">★ NEW HIGH SCORE! ★</p>` : `<p>HI-SCORE ${pad(best)}</p>`}
        <p class="ar-cloud" data-cloud>${user ? (isNew ? "☁ SAVING…" : "") : isNew ? "SIGN IN ON THE MENU TO PUT YOUR SCORES ON THE LEADERBOARD" : ""}</p>
        <div class="ar-row"><button class="ar-pbtn green" data-ar="retry">PLAY AGAIN</button><button class="ar-pbtn" data-ar="tomenu">MENU</button></div>`);
      const r = run; run = null;
      if (user && r) {
        const line = (t) => { const el = $("[data-cloud]", overEl); if (el) el.textContent = t; };
        r.finish(score, info.wave ?? null, info.stats || null).then((res) => {
          if (res.offline) return line("☁ OFFLINE — IT WILL SAVE NEXT TIME YOU'RE ONLINE");
          if (!res.ranked) return line(NOT_RANKED(res.reason));
          const rank = res.rank ? ` · YOU'RE #${res.rank} OVERALL` : "";
          line(isNew ? `☁ NEW BEST SAVED${rank}` : `☁ COUNTED${rank}`);
        });
      } else if (user && isNew) $("[data-cloud]", overEl).textContent = NOT_RANKED("not a ranked game");
    }
  };
  const fpsMeter = { n: 0, t0: 0, last: 0, v: 0, txt: "" };
  const voiceClips = {};
  function showOver(html) { overEl.innerHTML = html; overEl.hidden = false; $("button", overEl)?.focus(); }
  function hideOver() { overEl.hidden = true; overEl.innerHTML = ""; overState = null; }
  let chooseDone = null;

  async function startGame() {
    await loadAssets();
    stopGame();
    const G = window.ARCADE_GAMES && window.ARCADE_GAMES[gameId];
    if (!G) return;
    landscape = !!G.dims && settings.orient === "landscape";
    // phones playing sideways: full-screen style (no top bar, controls in side panels)
    root.classList.toggle("ar-immersive", landscape && isTouch && !!G.joystick);
    hideOver(); show("game");
    let fieldLength = null;
    if (landscape && isTouch && G.joystick) {          // stretch the playfield to the phone's shape
      const { aw, ah } = stageRoom();
      if (aw > 50 && ah > 50) fieldLength = Math.round(Math.max(640, Math.min(1300, 540 * aw / ah)));
    }
    dims = G.dims ? G.dims({ landscape, length: fieldLength }) : { w: G.w, h: G.h };
    canvas.width = dims.w; canvas.height = dims.h;
    const pads = (G.touchFor && G.touchFor(FRIENDS[charIdx])) || G.touch || [{ key: "ArrowDown", label: "DUCK", side: "left" }, { key: "ArrowUp", label: "JUMP", side: "right" }];
    const tbox = $(".ar-touch", root), col = (side) => pads.filter((b) => b.side === side)
      .map((b) => b.stick ? `<div class="ar-stick" aria-label="Joystick"><i></i></div>`
        : `<button data-key="${b.key}" class="${b.big ? "big" : b.key.length === 1 || b.key === "Stance" ? "ab" : ""}"><b>${b.label}</b><small></small></button>`).join("");
    const many = pads.filter((b) => b.side === "right").length > 2;
    tbox.innerHTML = `<div class="col">${col("left")}</div><div class="col${many ? " grid" : ""}">${col("right")}</div>`;
    tbox.classList.add("show"); tbox.classList.toggle("single", pads.length === 1);
    stick.x = stick.y = 0; stick.active = false;
    root.classList.toggle("ar-land", landscape);
    if (landscape && isTouch) {             // Android can lock the screen sideways in fullscreen; iPhone shows the "turn" notice
      try { root.requestFullscreen?.().then(() => screen.orientation?.lock?.("landscape")).catch(() => {}); } catch (e) {}
    }
    paused = false; chooseDone = null;
    playMode = gameId === "shooter" && settings.diff === "hard" ? "hard" : "normal";
    run = me() ? ACC.startRun(gameId, FRIENDS[charIdx].key, playMode) : null;
    game = G.create(canvas, Object.assign({ mode: playMode, friend: FRIENDS[charIdx], landscape, fieldLength, stick: G.joystick && isTouch ? stick : null }, api));
    setTimeout(fitCanvas, 120); setTimeout(fitCanvas, 600);    fitCanvas();
    document.activeElement?.blur?.();                 // so SPACE never "clicks" a button mid-game
    SFX.start();
    game.start();
  }
  // Leaving a game early (EXIT, MENU, RESTART, closing the tab) still saves it with the score so far, like END RUN.
  // quick = the page is closing: send it in one go without waiting (keepalive)
  function saveLeftGame(quick) {
    const r = run; run = null;
    if (!game || !game.progress || overState === "over") return;
    const p = game.progress();
    const hk = hiKey(gameId, playMode);
    if (!me() && p.score > (hiScores[hk] || 0)) { hiScores[hk] = Math.floor(p.score); store.set("friends-arcade-hi", hiScores); }
    if (r) (quick ? r.finishNow : r.finish)(p.score, p.wave ?? null, p.stats || null);
  }
  addEventListener("pagehide", () => { if (game) saveLeftGame(true); });
  function stopGame() {
    if (game) saveLeftGame();
    if (game) { game.stop(); game = null; }
    run = null;
    hideOver(); paused = false; chooseDone = null;
    $(".ar-rotate", root).hidden = true;
    root.classList.remove("ar-immersive");
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }
  function setPaused(p) {
    if (!game || overState === "over" || overState === "choose" || p === paused) return;
    paused = p; game.pause(p); SFX.pause();    if (p) { overState = "pause"; showOver(`<h2>PAUSED</h2><div class="ar-row"><button class="ar-pbtn green" data-ar="resume">RESUME</button>
      <button class="ar-pbtn cyan" data-ar="retry">RESTART</button><button class="ar-pbtn red" data-ar="endrun">END RUN</button><button class="ar-pbtn" data-ar="tomenu">MENU</button></div>
      <p class="ar-cloud">END RUN, MENU, RESTART and EXIT all finish this game and keep your score</p>`); }
    else { hideOver(); document.activeElement?.blur?.(); }
  }
  // END RUN (pause menu): game over right now with the score so far, so it counts like any other finished game
  function endRun() {
    if (!game || overState !== "pause" || !game.progress) return;
    const p = game.progress();
    SFX.select();
    api.gameOver(p.score, p.wave != null ? "ENDED ON WAVE " + p.wave : "RUN ENDED", { wave: p.wave, stats: p.stats || null });
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden && screen === "game") setPaused(true); });

  // ---------- Open / close (a circle grows out of the button, like the theme switch) ----------
  function circle(open) {
    const r = btn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const kf = [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${rad}px at ${x}px ${y}px)` }];
    return root.animate(open ? kf : kf.reverse(), { duration: reduce ? 1 : open ? 750 : 550, easing: "cubic-bezier(.77,0,.18,1)", fill: "both" }).finished;
  }
  async function openArcade() {
    if (open) return;
    open = true; audioCtx(); loadAssets(); preloadSounds();
    window.BGM?.duck(true, "arcade");                      // the site's music steps aside
    document.documentElement.classList.add("arcade-open");
    root.hidden = false; renderHi(); renderJuke(); renderLowFx();
    show("menu");
    await circle(true);
    root.getAnimations().forEach((a) => a.cancel());
    if (open) document.documentElement.classList.add("arcade-cover");   // the site underneath stops drawing
    $(".ar-card", root)?.focus({ preventScroll: true });
  }
  async function closeArcade() {
    if (!open) return;
    stopGame(); closeJuke(true); closeAcct(); closeProfile();
    mFade(0, 450, () => music.audio.pause());
    open = false;
    document.documentElement.classList.remove("arcade-cover");
    await circle(false);
    root.hidden = true;
    document.documentElement.classList.remove("arcade-open");
    window.BGM?.duck(false, "arcade");
    btn.focus({ preventScroll: true });
  }
  btn.addEventListener("click", openArcade);

  // ---------- Jukebox ----------
  function openJuke() { juke.classList.remove("closing"); juke.hidden = false; renderJuke(); if (game && !paused) setPaused(true); }
  function closeJuke(now) {
    if (juke.hidden) return;
    if (now || reduce) { juke.hidden = true; return; }
    juke.classList.add("closing"); setTimeout(() => { juke.hidden = true; juke.classList.remove("closing"); }, 300);
  }
  function renderLowFx() { root.classList.toggle("ar-lowfx", !!settings.lowGfx); }
  function renderJuke() {
    const a = music.audio, playing = !a.paused && settings.mode !== "off";
    juke.classList.toggle("playing", playing);
    const t = TRACKS[music.idx] || TRACKS[0];
    $("[data-now]", juke).textContent = settings.mode === "off" ? "MUSIC IS OFF" : `${t.title.toUpperCase()} · ${t.artist.toUpperCase()}`;
    $('[data-j="toggle"]', juke).textContent = playing ? "❚❚" : "▶";
    $("[data-loopname]", juke).textContent = `Repeat "${TRACKS[settings.loopIdx].title}"`;
    $$("[data-jmode]", juke).forEach((b) => b.setAttribute("aria-checked", b.dataset.jmode === settings.mode));
    $$("[data-jtrack]", juke).forEach((b) => b.classList.toggle("on", +b.dataset.jtrack === music.idx && settings.mode !== "off"));
    $$("[data-jvol]", juke).forEach((b) => b.classList.toggle("on", +b.dataset.jvol <= settings.vol));
    const sfx = $('[data-j="sfx"]', juke); sfx.textContent = settings.sfx ? "ON" : "OFF"; sfx.setAttribute("aria-pressed", settings.sfx);
    const hp = $('[data-j="haptics"]', juke); hp.textContent = settings.haptics ? "ON" : "OFF"; hp.setAttribute("aria-pressed", settings.haptics);
    ["fps", "lowGfx"].forEach((k) => { const b = $(`[data-j="${k}"]`, juke); b.textContent = settings[k] ? "ON" : "OFF"; b.setAttribute("aria-pressed", !!settings[k]); });
  }

  // ---------- Clicks inside the arcade ----------
  root.addEventListener("click", (e) => {
    const t = e.target;
    const card = t.closest("[data-game]"); if (card) return chooseGame(card.dataset.game);
    const ch = t.closest("[data-char]");
    if (ch) { const i = +ch.dataset.char; if (i === charIdx) return startGame(); charIdx = i; SFX.select(); return renderChars(); }
    const a = t.closest("[data-ar]")?.dataset.ar;
    if (a === "exit") return closeArcade();
    if (a === "account") { SFX.select(); return openAcct(); }
    if (a === "aclose") return closeAcct();
    if (a === "board") { SFX.select(); return openBoard(); }
    if (a === "signout") { ACC.signOut(); SFX.select(); acctTab = "in"; return drawAcct("SIGNED OUT", true); }
    if (t === acctEl) return closeAcct();
    if (t === profEl || a === "pclose") return closeProfile();
    const pf = t.closest("[data-prof]")?.dataset.prof;
    if (pf) { SFX.select(); return openProfile(pf); }
    if (a === "pedit") { prof.edit = true; prof.msg = ""; prof.pick = { icon: iconId(prof.data.icon), title: prof.data.title || "", bio: prof.data.bio || "" }; SFX.select(); return drawProfile(); }
    if (a === "pcancel") { prof.edit = false; prof.msg = ""; return drawProfile(); }
    if (a === "psave") return saveProfile();
    if (a === "prate") return rateProfile(+$("[data-rate]", profEl).value);
    if (a === "punrate") return rateProfile(null);
    const pi = t.closest("[data-pick-icon]");
    if (pi) {
      prof.pick.icon = pi.dataset.pickIcon; prof.msg = ""; SFX.select();
      $$("[data-pick-icon]", profEl).forEach((b) => { b.classList.toggle("on", b === pi); b.setAttribute("aria-pressed", b === pi); });
      return;
    }
    const pt = t.closest("[data-pick-title]");
    if (pt) { prof.pick.title = pt.dataset.pickTitle; SFX.select(); return drawProfile(); }
    const at = t.closest("[data-atab]")?.dataset.atab;
    if (at) { acctTab = at; SFX.select(); const n = $("[data-aform]", acctEl)?.elements.name.value; drawAcct(""); return refill($("[data-aform]", acctEl), n); }
    const bv = t.closest("[data-bv]");
    if (bv) { board[bv.parentElement.dataset.bset] = bv.dataset.bv; SFX.select(); return drawBoard(); }
    if (a === "juke") return openJuke();
    if (a === "jclose") return closeJuke();
    if (a === "menu" || a === "tomenu") { stopGame(); SFX.select(); return show("menu"), renderHi(); }
    if (a === "start" || a === "retry") return startGame();
    if (a === "pause") return setPaused(!paused);
    if (a === "resume") return setPaused(false);
    if (a === "endrun") return endRun();
    if (t === juke) return closeJuke();
    const j = t.closest("[data-j]")?.dataset.j;
    if (j === "toggle") { if (!music.audio.paused) { mFade(0, 300, () => music.audio.pause()); } else { if (settings.mode === "off") settings.mode = "auto"; saveSettings(); playTrack(music.idx < 0 ? pickTrack() : music.idx, true); } return; }
    if (j === "next" || j === "prev") {
      if (settings.mode === "off") settings.mode = "auto";
      let i = j === "next" ? pickTrack() : (music.idx - 1 + TRACKS.length) % TRACKS.length;
      if (settings.mode === "loop") { i = (music.idx + (j === "next" ? 1 : -1) + TRACKS.length) % TRACKS.length; settings.loopIdx = i; }
      saveSettings(); return playTrack(i, true);
    }
    if (j === "sfx") { settings.sfx = !settings.sfx; saveSettings(); renderJuke(); return SFX.select(); }
    if (j === "haptics") { settings.haptics = !settings.haptics; saveSettings(); renderJuke(); haptic("pick"); return SFX.select(); }
    if (j === "fps" || j === "lowGfx") { settings[j] = !settings[j]; saveSettings(); renderJuke(); renderLowFx(); return SFX.select(); }
    const df = t.closest("[data-diff]")?.dataset.diff;
    if (df) { settings.diff = df; saveSettings(); SFX.select(); return renderDiff(); }
    const o = t.closest("[data-orient]")?.dataset.orient;
    if (o) { settings.orient = o; saveSettings(); SFX.select(); return renderOrient(); }
    const up = t.closest("[data-upg]");
    if (up && chooseDone) { const f = chooseDone; chooseDone = null; return f(up.dataset.upg); }
    const m = t.closest("[data-jmode]")?.dataset.jmode;
    if (m) {
      settings.mode = m; if (m === "loop") settings.loopIdx = Math.max(0, music.idx); saveSettings(); SFX.select();
      if (m === "off") { mFade(0, 400, () => music.audio.pause()); return renderJuke(); }
      music.audio.loop = m === "loop" || (m === "auto" && music.context === "menu");
      return playTrack(m === "loop" ? settings.loopIdx : pickTrack(), m !== "loop" || music.idx !== settings.loopIdx);
    }
    const tr = t.closest("[data-jtrack]");
    if (tr) { const i = +tr.dataset.jtrack; if (settings.mode === "off") settings.mode = "auto"; if (settings.mode === "loop") settings.loopIdx = i; saveSettings(); return playTrack(i, true); }
    const v = t.closest("[data-jvol]");
    if (v) { settings.vol = +v.dataset.jvol; saveSettings(); clearInterval(music.fade); music.audio.volume = volume(); renderJuke(); return SFX.select(); }
  });

  root.addEventListener("submit", (e) => { if (e.target.matches("[data-aform]")) { e.preventDefault(); submitAcct(e.target); } });

  // Keyboard: ESC steps back, P pauses, arrows/enter on the menus
  addEventListener("keydown", (e) => {
    if (!open) return;
    const k = e.key;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(k) && screen === "game") e.preventDefault();
    if (overState === "choose") {
      const card = $$(".ar-upg", overEl)[+k - 1];
      if (card) { e.preventDefault(); card.click(); }
      if (k === "Escape") { e.stopImmediatePropagation(); e.preventDefault(); }
      return;
    }
    if (k === "Escape") {
      e.stopImmediatePropagation(); e.preventDefault();
      if (!juke.hidden) return closeJuke();
      if (!profEl.hidden) return closeProfile();
      if (!acctEl.hidden) return closeAcct();
      if (screen === "board") return show("menu"), renderHi();
      if (screen === "game") return overState === "over" ? (stopGame(), show("menu"), renderHi()) : setPaused(!paused);
      if (screen === "select") return show("menu");
      return closeArcade();
    }
    if ((k === "p" || k === "P") && screen === "game") return setPaused(!paused);
    if (k === "Enter" && e.target.matches?.("li[data-prof]")) { e.preventDefault(); return e.target.click(); }
    if (screen === "select") {
      if (k === "ArrowLeft" || k === "ArrowRight") { charIdx = (charIdx + (k === "ArrowRight" ? 1 : -1) + FRIENDS.length) % FRIENDS.length; SFX.select(); renderChars(); $$(".ar-char", root)[charIdx].focus(); }
      if (k === "Enter" && !e.target.closest?.("button")) startGame();
    }
  }, true);

  // ---------- Fixed joystick (phones): drag the knob; the game reads stick.x / stick.y (-1..1) ----------
  const stick = { x: 0, y: 0, active: false, id: null };
  function stickMove(e) {
    const base = $(".ar-stick", root); if (!base) return;
    const r = base.getBoundingClientRect(), R = r.width / 2;
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
    const l = Math.hypot(dx, dy), max = R * 0.62;
    if (l > max) { dx *= max / l; dy *= max / l; }
    stick.x = dx / max; stick.y = dy / max;
    $("i", base).style.transform = `translate(${dx}px, ${dy}px)`;
  }
  function stickEnd(e) {
    if (e.pointerId !== stick.id) return;
    stick.active = false; stick.id = null; stick.x = stick.y = 0;
    const base = $(".ar-stick", root); if (base) { $("i", base).style.transform = ""; base.classList.remove("on"); }
  }
  root.addEventListener("pointerdown", (e) => {
    const base = e.target.closest(".ar-stick"); if (!base) return;
    e.preventDefault(); try { base.setPointerCapture(e.pointerId); } catch (err) {}
    stick.active = true; stick.id = e.pointerId; base.classList.add("on"); stickMove(e);
  });
  root.addEventListener("pointermove", (e) => { if (stick.active && e.pointerId === stick.id) stickMove(e); });
  ["pointerup", "pointercancel"].forEach((t) => root.addEventListener(t, stickEnd));

  // On-screen buttons (JUMP / DUCK / BOOST / abilities) are forwarded as key presses
  const tbox = $(".ar-touch", root);
  tbox.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-key]"); if (!b) return;
    e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (err) {} b.classList.add("down");
    dispatchEvent(new KeyboardEvent("keydown", { key: b.dataset.key }));
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((t) => tbox.addEventListener(t, (e) => {
    const b = e.target.closest("[data-key]"); if (!b || !b.classList.contains("down")) return;
    b.classList.remove("down"); dispatchEvent(new KeyboardEvent("keyup", { key: b.dataset.key }));
  }));

  // ARCADE.wave(15) in the browser console jumps the running shooter to that wave (handy for testing bosses)
  // Using a helper turns the current game into a practice game: it is never sent to the leaderboard.
  const practice = () => run && run.taint("console helper used");
  window.ARCADE = { open: openArcade, close: closeArcade, wave: (n) => (practice(), game && game._wave && game._wave(n)), clear: () => (practice(), game && game._clear && game._clear()), boss: (f, who) => (practice(), game && game._boss && game._boss(f, who)), debug: () => game && game._debug && game._debug() };
})();
