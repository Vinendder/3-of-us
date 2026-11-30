// music.js — background music: the spinning CD in the top bar, its little menu, and the music panel.
// The songs themselves are listed in content.js (MUSIC). Nothing here normally needs editing.
(function () {
  if (typeof MUSIC === "undefined" || !MUSIC.length) return;

  const KEY = "friends-bgm";
  const FADE_MS = 700;
  const el = (id) => document.getElementById(id);
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const label = (t) => (t.artist ? `${t.title} · ${t.artist}` : t.title);
  const fmt = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

  // ---- Saved choices (mode, looped song, volume) ----
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  const state = {
    mode: ["loop", "shuffle", "order", "off"].includes(saved.mode) ? saved.mode : "order",
    loopIdx: MUSIC[saved.loopIdx] ? saved.loopIdx : 0,
    vol: typeof saved.vol === "number" ? saved.vol : 0.6,
    idx: 0,
    history: [],         // recently played, so shuffle never repeats a song until 2 others have played
    ducked: false,       // paused because a video is playing
    wantPlay: false      // should music be playing (ignoring video pauses)?
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ mode: state.mode, loopIdx: state.loopIdx, vol: state.vol })); } catch (e) {} };

  const audio = new Audio();
  audio.preload = "auto";
  audio.volume = state.vol;

  // ---- Volume fades (iPhones ignore volume, so there it simply starts/stops) ----
  let fadeTimer;
  function fadeTo(target, done) {
    clearInterval(fadeTimer);
    const from = audio.volume, steps = 20; let i = 0;
    fadeTimer = setInterval(() => {
      i++; audio.volume = Math.min(1, Math.max(0, from + (target - from) * (i / steps)));
      if (i >= steps) { clearInterval(fadeTimer); done && done(); }
    }, FADE_MS / steps);
  }

  // ---- Choosing the next song ----
  function nextIndex(dir = 1) {
    const n = MUSIC.length;
    if (state.mode === "loop") return state.loopIdx;
    if (state.mode === "shuffle" && dir > 0 && n > 1) {
      const block = state.history.slice(-Math.min(2, n - 1));     // the last 2 songs can't come up again yet
      const pool = MUSIC.map((_, i) => i).filter((i) => !block.includes(i));
      return pool[Math.floor(Math.random() * pool.length)];
    }
    return (state.idx + dir + n) % n;
  }

  function load(i) {
    state.idx = i;
    if (state.history[state.history.length - 1] !== i) state.history.push(i);
    state.history = state.history.slice(-6);
    audio.src = MUSIC[i].src;
    audio.loop = state.mode === "loop";
    render();
  }

  function play(i) {
    if (i != null && (i !== state.idx || !audio.src)) load(i);
    state.wantPlay = true;
    if (state.mode === "off") { state.mode = "order"; save(); }
    if (state.ducked) return render();
    audio.volume = 0;
    audio.play().then(() => fadeTo(state.vol)).catch(waitForTap);
    render();
  }

  function pause(fade = true) {
    state.wantPlay = false;
    if (fade && !audio.paused) fadeTo(0, () => audio.pause()); else audio.pause();
    render();
  }

  // Browsers block sound until the visitor touches the page: start on the first tap/click/key.
  function waitForTap() {
    const go = (e) => {
      if (e.target.closest?.("[data-bgm], [data-track], [data-mode]")) return;   // those buttons start music themselves
      ["pointerdown", "keydown", "touchstart"].forEach((t) => removeEventListener(t, go, true));
      if (state.wantPlay && !state.ducked && audio.paused) audio.play().then(() => fadeTo(state.vol)).catch(() => {});
    };
    ["pointerdown", "keydown", "touchstart"].forEach((t) => addEventListener(t, go, true));
  }

  audio.addEventListener("ended", () => { if (state.mode !== "loop") play(nextIndex(1)); });
  ["play", "pause", "playing"].forEach((t) => audio.addEventListener(t, render));
  audio.addEventListener("timeupdate", renderTime);
  audio.addEventListener("loadedmetadata", renderTime);

  function setMode(m) {
    state.mode = m; save();
    if (m === "off") { pause(); return render(); }
    if (m === "loop") state.loopIdx = state.idx;
    audio.loop = m === "loop";
    if (!state.wantPlay) play(state.idx); else render();
  }

  // ---- Public: app.js calls BGM.duck(true) when a video opens and BGM.duck(false) when it closes ----
  window.BGM = {
    duck(on, reason = "video") {     // several things can ask for quiet at once (a video, the arcade)
      state.quiet = state.quiet || new Set();
      on ? state.quiet.add(reason) : state.quiet.delete(reason);
      on = state.quiet.size > 0;
      if (on === state.ducked) return;
      state.ducked = on;
      if (on) { if (!audio.paused) fadeTo(0, () => audio.pause()); }
      else if (state.wantPlay) { audio.volume = 0; audio.play().then(() => fadeTo(state.vol)).catch(waitForTap); }
      render();
    }
  };

  // ---- Top bar: CD + gliding song name + small menu ----
  const box = el("bgm");
  box.className = "bgm";
  box.innerHTML = `
    <button class="cd" id="cdBtn" aria-label="Music" aria-haspopup="true" aria-expanded="false"><span class="disc"></span></button>
    <div class="np" aria-hidden="true"><span class="np-txt"></span></div>
    <div class="bgm-pop" id="bgmPop" hidden>
      <small>Now playing</small><b class="pop-title"></b>
      <div class="ctl">
        <button data-bgm="prev" aria-label="Previous song">⏮</button>
        <button data-bgm="toggle" class="pp" aria-label="Play or pause">▶</button>
        <button data-bgm="next" aria-label="Next song">⏭</button>
      </div>
      <button class="choose" data-bgm="panel">Choose music / BGM</button>
    </div>`;

  // ---- The music panel ----
  const MODES = [
    ["loop", "Loop", "Repeat one song"],
    ["shuffle", "Shuffle", "Random, no quick repeats"],
    ["order", "Play in order", "One after another"],
    ["off", "Turn off music", "Silence"]
  ];
  const panel = document.createElement("div");
  panel.id = "bgmPanel"; panel.hidden = true;
  panel.innerHTML = `
    <div class="bp" role="dialog" aria-modal="true" aria-labelledby="bpTitle">
      <button class="bp-x" data-bgm="close" aria-label="Close">✕</button>
      <h2 class="bp-h" id="bpTitle">Music</h2>
      <div class="bp-now">
        <span class="disc big"></span>
        <div class="bp-meta"><small>Now playing</small><b class="bp-title"></b>
          <div class="bp-time"><span class="t-cur">0:00</span><input type="range" class="seek" min="0" max="1000" value="0" aria-label="Seek"><span class="t-dur">0:00</span></div>
        </div>
        <div class="ctl">
          <button data-bgm="prev" aria-label="Previous song">⏮</button>
          <button data-bgm="toggle" class="pp" aria-label="Play or pause">▶</button>
          <button data-bgm="next" aria-label="Next song">⏭</button>
        </div>
      </div>
      <p class="bp-label">Playback</p>
      <div class="bp-modes" role="radiogroup">${MODES.map(([m, t, s]) =>
        `<button role="radio" data-mode="${m}"><b>${t}</b><small>${s}</small></button>`).join("")}</div>
      <p class="bp-label">Songs</p>
      <ol class="bp-list">${MUSIC.map((t, i) =>
        `<li><button data-track="${i}"><span class="n">${String(i + 1).padStart(2, "0")}</span>
          <span class="tt"><b>${h(t.title)}</b>${t.artist ? `<small>${h(t.artist)}</small>` : ""}</span>
          <span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="lp">Looping</span></button></li>`).join("")}</ol>
      <label class="bp-vol"><span>Volume</span><input type="range" class="vol" min="0" max="100" aria-label="Volume"></label>
    </div>`;
  document.body.appendChild(panel);
  panel.querySelector(".vol").value = Math.round(state.vol * 100);

  const pop = el("bgmPop"), cdBtn = el("cdBtn");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let popTimer;
  const openPop = (open) => {
    clearTimeout(popTimer); pop.classList.remove("closing");
    cdBtn.setAttribute("aria-expanded", open);
    if (open) { pop.hidden = false; return; }
    if (pop.hidden) return;
    if (reduce) { pop.hidden = true; return; }
    pop.classList.add("closing");                                   // slides shut, then hides
    popTimer = setTimeout(() => { pop.hidden = true; pop.classList.remove("closing"); }, 340);
  };
  let lastFocus, panelTimer;
  function openPanel(open) {
    clearTimeout(panelTimer);
    if (open) { lastFocus = document.activeElement; openPop(false); panel.classList.remove("closing"); panel.hidden = false; panel.querySelector(".bp-x").focus(); }
    else if (!panel.hidden && !panel.classList.contains("closing")) {
      if (reduce) { panel.hidden = true; return; }
      panel.classList.add("closing");                               // the box folds shut and the backdrop fades
      panelTimer = setTimeout(() => { panel.hidden = true; panel.classList.remove("closing"); lastFocus?.focus?.(); }, 470);
    }
  }

  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#cdBtn")) return openPop(pop.hidden || pop.classList.contains("closing"));
    const b = t.closest("[data-bgm]");
    if (b) {
      const a = b.dataset.bgm;
      if (a === "panel") return openPanel(true);
      if (a === "close") return openPanel(false);
      if (a === "toggle") return state.wantPlay && !audio.paused ? pause() : play(state.idx);
      if (a === "next" || a === "prev") {
        const i = state.mode === "loop" ? (state.idx + (a === "next" ? 1 : -1) + MUSIC.length) % MUSIC.length : nextIndex(a === "next" ? 1 : -1);
        if (state.mode === "loop") { state.loopIdx = i; save(); }
        return play(i);
      }
    }
    const m = t.closest("[data-mode]"); if (m) return setMode(m.dataset.mode);
    const tr = t.closest("[data-track]");
    if (tr) { const i = +tr.dataset.track; if (state.mode === "loop") { state.loopIdx = i; save(); } return play(i); }
    if (t === panel) return openPanel(false);                       // click on the dark backdrop
    if (!pop.hidden && !t.closest("#bgm")) openPop(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!panel.hidden) openPanel(false); else openPop(false);
  });
  panel.querySelector(".vol").addEventListener("input", (e) => {
    state.vol = e.target.value / 100; clearInterval(fadeTimer); audio.volume = state.vol; save();
  });
  const seek = panel.querySelector(".seek");
  seek.addEventListener("input", () => { if (isFinite(audio.duration)) audio.currentTime = (seek.value / 1000) * audio.duration; });

  // ---- Drawing ----
  let lastLabel = "";
  function render() {
    const t = MUSIC[state.idx], playing = !audio.paused && !state.ducked;
    document.documentElement.classList.toggle("bgm-on", playing);
    box.classList.toggle("is-playing", playing);
    document.querySelectorAll(".pp").forEach((b) => (b.textContent = state.wantPlay && !audio.paused ? "⏸" : "▶"));
    box.querySelector(".pop-title").textContent = state.mode === "off" ? "Music is off" : label(t);
    panel.querySelector(".bp-title").textContent = state.mode === "off" ? "Music is off" : label(t);
    panel.querySelectorAll("[data-mode]").forEach((b) => {
      b.setAttribute("aria-checked", b.dataset.mode === state.mode);
      if (b.dataset.mode === "loop") b.querySelector("small").textContent = `Repeat “${MUSIC[state.loopIdx].title}”`;
    });
    panel.querySelectorAll("[data-track]").forEach((b) => {
      const i = +b.dataset.track;
      b.classList.toggle("on", i === state.idx && state.mode !== "off");
      b.classList.toggle("looping", state.mode === "loop" && i === state.loopIdx);
    });
    panel.classList.toggle("is-playing", playing);
    if (label(t) !== lastLabel) { lastLabel = label(t); glide(); }
  }
  function renderTime() {
    const d = audio.duration, c = audio.currentTime;
    panel.querySelector(".t-cur").textContent = fmt(c);
    panel.querySelector(".t-dur").textContent = fmt(d);
    if (isFinite(d) && document.activeElement !== seek) seek.value = Math.round((c / d) * 1000);
  }
  // The song name glides in from the right and slides out on the left (like a car stereo / Spotify)
  function glide() {
    const np = box.querySelector(".np"), txt = box.querySelector(".np-txt");
    txt.textContent = lastLabel;
    txt.style.animation = "none";
    requestAnimationFrame(() => {
      const from = np.clientWidth, to = txt.scrollWidth;
      txt.style.setProperty("--from", from + "px");
      txt.style.setProperty("--to", -to + "px");
      txt.style.animation = `npGlide ${Math.max(7, (from + to) / 22)}s linear infinite`;
    });
  }
  addEventListener("resize", () => { clearTimeout(glide.t); glide.t = setTimeout(glide, 200); });

  // ---- Start: the first song (Chubina) always opens, unless "Loop" or "off" was picked last time ----
  load(state.mode === "loop" ? state.loopIdx : 0);
  (window.LOADER ? LOADER.done : Promise.resolve()).then(() => { if (state.mode !== "off") play(); });
  render();
})();
