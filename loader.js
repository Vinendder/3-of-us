// loader.js — the opening loading screen.
// Phrases fade in and out (each in a different font) while the photos and fonts load,
// then "Loaded Our Friendship" is written in calligraphy and the screen fades away.
// app.js and music.js wait for LOADER.done before showing the first page / starting music.
(function () {
  const L = document.getElementById("loader");
  let finish;
  window.LOADER = { done: new Promise((r) => (finish = r)) };
  if (!L) return finish();

  // ---- Words (edit freely) ----
  const PHRASES = [
    ["Loading Thoughts", "serif"],    // the heading serif
    ["Loading Memories", "body"],     // the body font
    ["Loading Moments", "script"]     // calligraphy
  ];
  const FINAL = "Loaded Our Friendship";
  const MAX_WAIT = 12000;              // never keep people waiting longer than this

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const line = L.querySelector(".ld-line"), pctEl = L.querySelector(".ld-pct");
  const EASE = "cubic-bezier(.77, 0, .18, 1)", OUT = "cubic-bezier(.16, 1, .3, 1)";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = reduce ? { inn: 1, hold: 500, out: 1 } : { inn: 600, hold: 520, out: 420 };
  document.documentElement.classList.add("is-loading");

  // ---- Real loading: fonts + the friends' photos + the page itself ----
  let total = 0, loaded = 0;
  const track = (p) => { total++; Promise.resolve(p).catch(() => {}).then(() => loaded++); return p; };
  track(new Promise((r) => (document.readyState === "complete" ? r() : addEventListener("load", r, { once: true }))));
  const fonts = document.fonts ? Promise.all([
    track(document.fonts.load('1em "Pinyon Script"')),
    track(document.fonts.load('400 1em "Playfair Display"')),
    track(document.fonts.load('300 1em Poppins'))
  ]).catch(() => {}) : Promise.resolve();
  addEventListener("DOMContentLoaded", () => {
    if (typeof PEOPLE === "undefined") return;
    PEOPLE.forEach((p) => p.photo && track(new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = p.photo; })));
  });
  const realReady = Promise.race([new Promise((r) => {
    const check = () => (document.readyState === "complete" && loaded >= total ? r() : setTimeout(check, 120));
    check();
  }), sleep(MAX_WAIT)]);
  let isReady = false; realReady.then(() => (isReady = true));

  // ---- Progress bar: follows whichever is slower, the phrases or the real loading ----
  let phase = 0, shown = 0, stop = false;
  (function tick() {
    const real = total ? (loaded / total) * 100 : 0;
    const target = Math.min(phase, isReady ? 100 : Math.max(real, 8) * 0.96);
    shown += (target - shown) * 0.08;
    if (Math.abs(target - shown) < 0.2) shown = target;
    L.style.setProperty("--p", (shown / 100).toFixed(4));
    pctEl.textContent = Math.round(shown) + "%";
    if (!stop) requestAnimationFrame(tick);
  })();

  // ---- One phrase: fades/blurs in, holds, drifts out ----
  async function say(text, font, from, to) {
    line.textContent = text;
    line.className = "ld-line f-" + font;
    const start = performance.now(), dur = T.inn + T.hold + T.out;
    const grow = () => { const k = Math.min(1, (performance.now() - start) / dur); phase = from + (to - from) * k; if (k < 1) requestAnimationFrame(grow); };
    grow();
    await line.animate(
      [{ opacity: 0, filter: "blur(10px)", transform: "translateY(12px)", letterSpacing: font === "body" ? ".42em" : ".12em" },
       { opacity: 1, filter: "blur(0)", transform: "none", letterSpacing: font === "body" ? ".22em" : "0em" }],
      { duration: T.inn, easing: OUT, fill: "both" }).finished;
    await sleep(T.hold);
    await line.animate(
      [{ opacity: 1, filter: "blur(0)", transform: "none" }, { opacity: 0, filter: "blur(8px)", transform: "translateY(-10px)" }],
      { duration: T.out, easing: EASE, fill: "both" }).finished;
  }

  async function run() {
    await Promise.race([fonts, sleep(1500)]);         // text never flashes in the wrong font
    L.classList.add("ready");
    for (let i = 0; ; i++) {
      const step = 90 / PHRASES.length;                 // the three phrases carry the bar to 90%
      const from = Math.min(90, i * step), to = Math.min(90, (i + 1) * step);
      await say(PHRASES[i % PHRASES.length][0], PHRASES[i % PHRASES.length][1], from, to);
      if (i >= PHRASES.length - 1 && isReady) break;    // slow connection? keep cycling until it's ready
    }
    phase = 100; isReady = true;
    await sleep(reduce ? 0 : 450);                      // bar fills to 100%

    // ---- The finale ----
    L.classList.add("finale");
    line.textContent = FINAL;
    line.className = "ld-line f-final";
    await line.animate(
      [{ opacity: 0, clipPath: "inset(-40% 100% -40% -10%)", filter: "blur(6px)", transform: "scale(.97)" },
       { opacity: 1, clipPath: "inset(-40% -10% -40% -10%)", filter: "blur(0)", transform: "none" }],
      { duration: reduce ? 1 : 1600, easing: EASE, fill: "both" }).finished;
    await sleep(reduce ? 600 : 1100);
    line.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(8px)" }], { duration: 700, easing: EASE, fill: "both" });
    await sleep(reduce ? 0 : 450);
    close();
  }

  function close() {
    if (L.classList.contains("out")) return;
    finish();                                           // first page builds in + music starts as the screen fades away
    document.documentElement.classList.remove("is-loading");
    L.classList.add("out");
    setTimeout(() => { stop = true; L.remove(); }, 1100);
  }

  run().catch(close);
  setTimeout(close, MAX_WAIT + 9000);                   // absolute safety net
})();
