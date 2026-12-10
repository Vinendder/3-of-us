// arcade-runner.js — FRIENDSHIP RUNNER: an endless neon-city runner.
// Jump (Space / ↑ / W / tap), double-jump in the air, duck (↓ / S / hold DUCK). Collect coins, hearts and friends.
(function () {
  "use strict";
  window.ARCADE_GAMES = window.ARCADE_GAMES || {};
  const W = 960, H = 540, GROUND = 452, PX = 160;
  const GRAV = 2700, JUMP = 930, JUMP2 = 800;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  const HEART = [".rr.rr.", "rrrrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."];

  ARCADE_GAMES.runner = {
    w: W, h: H,
    create(cv, api) {
      const ctx = cv.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      const { SFX, friend, FRIENDS, pixelFace, drawArt, PAL, font, pad } = api;
      const head = pixelFace(friend.img[0], 18);
      const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
      const others = FRIENDS.filter((f) => f !== friend && f.img && f.img.length);

      // ---- Scenery made once ----
      const stars = Array.from({ length: 90 }, () => ({ x: rnd(0, W), y: rnd(0, GROUND - 120), s: Math.random() < 0.2 ? 2 : 1, p: rnd(0, 6) }));
      const city = (n, minH, maxH, tile) => {
        const b = []; let x = 0;
        while (x < tile) { const w = rnd(40, 90), h = rnd(minH, maxH); b.push({ x, w, h, win: Array.from({ length: 14 }, () => Math.random() < 0.35) }); x += w + rnd(4, 14); }
        return { b, tile };
      };
      const cityFar = city(0, 60, 150, 1400), cityNear = city(0, 90, 210, 1600);
      const mountains = Array.from({ length: 12 }, (_, i) => ({ x: i * 160, h: rnd(40, 120) }));

      let S, raf = 0, last = 0, paused = false, running = false;
      const keys = { down: false };

      function reset() {
        S = {
          t: 0, speed: 380, dist: 0, scroll: 0, coins: 0, bonus: 0, lives: 3, inv: 0, shake: 0,
          y: GROUND, vy: 0, onGround: true, jumps: 0, duck: false, legT: 0, jumpQ: false,
          obs: [], items: [], parts: [], texts: [], nextObs: 700, nextItem: 400, countdown: 1.6, dead: 0, nextLvl: 15, over: false
        };
      }

      // ---- Spawning ----
      const TYPES = {
        books: { w: 42, h: 48 }, cone: { w: 36, h: 46 }, clock: { w: 40, h: 40 }, tower: { w: 46, h: 82 }, bubble: { w: 82, h: 36, air: 46 }
      };
      function spawnObstacle() {
        const pool = ["books", "cone", "clock"];
        if (S.t > 8) pool.push("bubble", "bubble");
        if (S.t > 20) pool.push("tower");
        const type = pick(pool), T = TYPES[type];
        S.obs.push({ type, x: W + 40, w: T.w, h: T.h, yb: GROUND - (T.air || 0) });
        if (S.t > 30 && type !== "bubble" && type !== "tower" && Math.random() < 0.3) {       // a pair, close together
          const t2 = pick(["books", "cone", "clock"]);
          S.obs.push({ type: t2, x: W + 40 + T.w + 8, w: TYPES[t2].w, h: TYPES[t2].h, yb: GROUND });
        }
        return S.speed * rnd(0.8, 1.45) + 190;
      }
      function spawnItems() {
        const r = Math.random();
        if (r < 0.12 && S.lives < 3) S.items.push({ kind: "heart", x: W + 30, y: GROUND - rnd(110, 170), t: 0 });
        else if (r < 0.22 && others.length) S.items.push({ kind: "friend", f: pick(others), x: W + 30, y: GROUND - rnd(150, 200), t: 0 });
        else {
          const n = 4 + Math.floor(Math.random() * 4), base = GROUND - rnd(40, 150), arc = Math.random() < 0.5;
          for (let i = 0; i < n; i++) S.items.push({ kind: "coin", x: W + 30 + i * 34, y: base - (arc ? Math.sin((i / (n - 1)) * Math.PI) * 60 : 0), t: i * 0.2 });
        }
        return rnd(380, 700);
      }

      // ---- Effects ----
      function burst(x, y, colors, n = 10, sp = 220) {
        if (api.low && api.low()) n = Math.ceil(n * 0.35);              // LOW GFX: fewer bits
        for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = rnd(sp * 0.3, sp); S.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: rnd(0.35, 0.8), c: pick(colors), s: Math.random() < 0.4 ? 6 : 4 }); }
      }
      const say = (txt, x, y, c = "#ffd23f") => S.texts.push({ txt, x, y, c, life: 1 });

      // ---- Input ----
      const onKey = (e) => {
        if (!running || paused) return;
        const k = e.key;
        if (e.type === "keydown") {
          if ((k === "ArrowUp" || k === " " || k === "w" || k === "W") && !e.repeat) S.jumpQ = true;
          if (k === "ArrowDown" || k === "s" || k === "S") keys.down = true;
        } else if (k === "ArrowDown" || k === "s" || k === "S") keys.down = false;
      };
      const onPointer = (e) => { if (running && !paused) { e.preventDefault(); S.jumpQ = true; } };

      // ---- Update ----
      function hurt() {
        if (S.inv > 0 || S.dead) return;
        S.lives--; S.inv = 1.6; S.shake = 0.35; SFX.hurt(); api.haptic && api.haptic(S.lives <= 1 ? "boss" : "hit");
        burst(PX, S.y - 30, ["#ff3b3b", "#ffd23f", "#fff"], 16, 300);
        if (S.lives <= 0) { S.dead = 0.001; S.vy = -700; S.onGround = false; }
      }
      // removes dead things in place (no new array every frame)
      function prune(list, keep) { let j = 0; for (let i = 0; i < list.length; i++) if (keep(list[i])) list[j++] = list[i]; list.length = j; }
      function update(dt) {
        S.parts.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.life -= dt; });
        prune(S.parts, (p) => p.life > 0);
        S.texts.forEach((t) => { t.y -= 40 * dt; t.life -= dt * 0.8; });
        prune(S.texts, (t) => t.life > 0);
        S.shake = Math.max(0, S.shake - dt);

        if (S.countdown > 0) { S.countdown -= dt; S.scroll += 60 * dt; S.legT += dt * 4; if (S.countdown <= 0) SFX.select(); return; }
        if (S.dead) {                                    // knocked out: fly up, fall off the screen, then GAME OVER
          S.dead += dt; S.vy += GRAV * dt; S.y += S.vy * dt;
          if (S.dead > 1.3 && !S.over) { S.over = true; running = false; api.gameOver(score()); }
          return;
        }
        S.t += dt;
        S.speed = Math.min(940, 380 + S.t * 9);
        if (S.t > S.nextLvl) { S.nextLvl += 15; say("SPEED UP!", W / 2 - 70, 150, "#33e1ff"); SFX.power(); }
        const dx = S.speed * dt;
        S.dist += dx; S.scroll += dx; S.legT += dt * (S.speed / 55);

        // jumping / ducking
        if (S.jumpQ) {
          if (S.onGround) { S.vy = -JUMP; S.onGround = false; S.jumps = 1; SFX.jump(); burst(PX, GROUND, ["#c9cff5", "#8d96c9"], 6, 120); }
          else if (S.jumps < 2) { S.vy = -JUMP2; S.jumps = 2; SFX.jump2(); burst(PX, S.y - 20, ["#33e1ff", "#ff4fd8", "#fff"], 10, 180); }
          S.jumpQ = false;
        }
        S.duck = keys.down && S.onGround;
        if (!S.onGround) {
          if (keys.down) S.vy += 2600 * dt;              // hold DOWN in the air to drop faster
          S.vy += GRAV * dt; S.y += S.vy * dt;
          if (S.y >= GROUND) { if (S.vy > 900) burst(PX, GROUND, ["#c9cff5"], 6, 100); S.y = GROUND; S.vy = 0; S.onGround = true; S.jumps = 0; }
        }
        S.inv = Math.max(0, S.inv - dt);

        // world
        S.nextObs -= dx; if (S.nextObs <= 0) S.nextObs = spawnObstacle();
        S.nextItem -= dx; if (S.nextItem <= 0) S.nextItem = spawnItems();
        S.obs.forEach((o) => (o.x -= dx));
        S.items.forEach((it) => { it.x -= dx; it.t += dt; });
        S.obs = S.obs.filter((o) => o.x + o.w > -60);
        S.items = S.items.filter((it) => it.x > -60 && !it.got);

        // collisions
        const pw = S.duck ? 50 : 30, ph = S.duck ? 32 : 58;
        const box = { x: PX - pw / 2, y: S.y - ph, w: pw, h: ph };
        const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        for (const o of S.obs) if (overlap(box, { x: o.x + 5, y: o.yb - o.h + 5, w: o.w - 10, h: o.h - 8 })) { hurt(); break; }
        for (const it of S.items) {
          const r = it.kind === "friend" ? 24 : 14;
          if (overlap(box, { x: it.x - r, y: it.y - r, w: r * 2, h: r * 2 })) {
            it.got = true;
            if (it.kind === "coin") { S.coins++; SFX.coin(); burst(it.x, it.y, ["#ffd23f", "#fff"], 5, 120); }
            if (it.kind === "heart") { S.lives = Math.min(3, S.lives + 1); SFX.power(); say("+1 LIFE", it.x - 40, it.y - 20, "#ff3b3b"); burst(it.x, it.y, ["#ff3b3b", "#fff"], 12); }
            if (it.kind === "friend") { S.bonus += 200; SFX.power(); say("FRIENDSHIP +200", it.x - 110, it.y - 30, "#2bd96b"); burst(it.x, it.y, ["#2bd96b", "#ffd23f", "#ff4fd8", "#33e1ff"], 18, 260); }
          }
        }
      }
      const score = () => Math.floor(S.dist / 10) + S.coins * 25 + S.bonus;

      // ---- Drawing ----
      // the sky gradient and the striped sun never change: drawn once into images, then just copied each frame
      let skyImg = null, sunImg = null;
      const SUN_R = 120;
      function bakeSky() {
        skyImg = document.createElement("canvas"); skyImg.width = W; skyImg.height = GROUND;
        let x = skyImg.getContext("2d"), g = x.createLinearGradient(0, 0, 0, GROUND);
        g.addColorStop(0, "#050822"); g.addColorStop(0.55, "#1b1550"); g.addColorStop(0.85, "#5a1a6e"); g.addColorStop(1, "#ff3b7a");
        x.fillStyle = g; x.fillRect(0, 0, W, GROUND);
        // striped retro sun (cut off at the horizon: only the top 160 px of it show)
        const r = SUN_R, sh = r + 40;
        sunImg = document.createElement("canvas"); sunImg.width = r * 2; sunImg.height = sh;
        x = sunImg.getContext("2d"); g = x.createLinearGradient(0, 0, 0, r * 2);
        g.addColorStop(0, "#ffd23f"); g.addColorStop(0.6, "#ff4fd8"); g.addColorStop(1, "#ff3b3b");
        x.fillStyle = g; x.beginPath(); x.arc(r, r, r, 0, Math.PI * 2); x.fill();
        x.fillStyle = "#5a1a6e";
        for (let i = 0; i < 7; i++) { const y = r + 4 + i * 16, h = 2 + i * 1.6; x.fillRect(0, y, r * 2, h); }
      }
      function drawSky() {
        if (!skyImg) bakeSky();
        ctx.drawImage(skyImg, 0, 0);
        const tw = performance.now() / 1000;
        ctx.fillStyle = "#fff";
        stars.forEach((s) => { ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(tw * 1.3 + s.p)); ctx.fillRect(Math.floor(((s.x - S.scroll * 0.02) % W + W) % W), s.y, s.s, s.s); });
        ctx.globalAlpha = 1;
        ctx.drawImage(sunImg, W * 0.7 - SUN_R, GROUND - 40 - SUN_R);
        // mountains
        ctx.fillStyle = "#2a1560";
        const off = (S.scroll * 0.08) % 160;
        ctx.beginPath(); ctx.moveTo(0, GROUND);
        mountains.forEach((m, i) => { const x = i * 160 - off; ctx.lineTo(x, GROUND - 30); ctx.lineTo(x + 80, GROUND - 30 - m.h); });
        ctx.lineTo(W + 200, GROUND - 30); ctx.lineTo(W, GROUND); ctx.fill();
        // two layers of city
        drawCity(cityFar, 0.22, "#170f3d", "rgba(255,210,63,.55)", 0);
        drawCity(cityNear, 0.45, "#0b0a26", "rgba(51,225,255,.7)", 6);
      }
      function drawCity(c, par, col, win, drop) {
        const off = (S.scroll * par) % c.tile, low = api.low && api.low();   // LOW GFX: no lit windows
        for (let rep = 0; rep < 2; rep++) c.b.forEach((b) => {
          const x = Math.floor(b.x - off + rep * c.tile);
          if (x > W || x + b.w < 0) return;
          const top = GROUND - b.h + drop;
          ctx.fillStyle = col; ctx.fillRect(x, top, b.w, b.h);
          if (low) return;
          ctx.fillStyle = win;
          let k = 0;
          for (let wy = top + 10; wy < GROUND - 14; wy += 16) for (let wx = x + 8; wx < x + b.w - 8; wx += 14) { if (b.win[k++ % 14]) ctx.fillRect(wx, wy, 5, 6); }
        });
      }
      function drawGround() {
        ctx.fillStyle = "#06061a"; ctx.fillRect(0, GROUND, W, H - GROUND);
        ctx.strokeStyle = "rgba(255,79,216,.55)"; ctx.lineWidth = 2;
        const N = 8, ph = (S.scroll / 120) % 1;
        for (let i = 0; i < N; i++) { const k = (i + 1 - ph) / N, y = Math.floor(GROUND + (H - GROUND) * k * k); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
        const sp = 90, o = S.scroll % sp;
        for (let j = -14; j <= 14; j++) { const x0 = W / 2 + (j * sp - o) * 0.6, x1 = W / 2 + (j * sp - o) * 3.2; ctx.beginPath(); ctx.moveTo(x0, GROUND); ctx.lineTo(x1, H); ctx.stroke(); }
        ctx.fillStyle = "#33e1ff"; ctx.fillRect(0, GROUND, W, 3);
        ctx.fillStyle = "rgba(51,225,255,.25)"; ctx.fillRect(0, GROUND + 3, W, 4);
      }
      function drawObstacle(o) {
        const x = Math.floor(o.x), b = o.yb;
        if (o.type === "books") {
          [["#ff3b3b", 42, 14], ["#2f7bff", 36, 16], ["#2bd96b", 40, 18]].forEach(([c, w, h], i) => {
            const y = b - 14 - i * 16 - (i ? 2 : 0) - (i === 2 ? 2 : 0);
            ctx.fillStyle = c; ctx.fillRect(x + (42 - w) / 2, y, w, 14);
            ctx.fillStyle = "#f5f7ff"; ctx.fillRect(x + (42 - w) / 2 + w - 6, y + 2, 4, 10);
          });
          ctx.fillStyle = "#ffd23f"; ctx.fillRect(x + 10, b - 44, 18, 4);
        } else if (o.type === "cone") {
          for (let i = 0; i < 5; i++) { const w = 10 + i * 6; ctx.fillStyle = i % 2 ? "#f5f7ff" : "#ff8a1f"; ctx.fillRect(x + 18 - w / 2, b - 46 + i * 8, w, 8); }
          ctx.fillStyle = "#222"; ctx.fillRect(x, b - 6, 36, 6);
        } else if (o.type === "clock") {
          ctx.fillStyle = "#ffd23f"; ctx.fillRect(x + 2, b - 40, 12, 8); ctx.fillRect(x + 26, b - 40, 12, 8);
          ctx.fillStyle = "#ff3b3b"; ctx.fillRect(x + 4, b - 34, 32, 28);
          ctx.fillStyle = "#f5f7ff"; ctx.fillRect(x + 9, b - 29, 22, 18);
          ctx.fillStyle = "#0b1033"; ctx.fillRect(x + 19, b - 27, 2, 9); ctx.fillRect(x + 19, b - 20, 8, 2);
          ctx.fillStyle = "#222"; ctx.fillRect(x + 6, b - 6, 6, 6); ctx.fillRect(x + 28, b - 6, 6, 6);
        } else if (o.type === "tower") {
          for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? "#e6e9ff" : "#f5f7ff"; ctx.fillRect(x + (i % 3) * 2, b - 9 - i * 8.6, 42, 8); }
          ctx.fillStyle = "#ff3b3b"; ctx.font = font(8); ctx.fillText("EXAM", x + 6, b - 40);
          ctx.fillText("F", x + 18, b - 24);
        } else if (o.type === "bubble") {
          const y = b - o.h;
          ctx.fillStyle = "#f5f7ff"; ctx.fillRect(x, y + 4, o.w, o.h - 8); ctx.fillRect(x + 4, y, o.w - 8, o.h);
          ctx.fillRect(x + 10, y + o.h, 10, 6); ctx.fillRect(x + 6, y + o.h + 6, 6, 4);
          ctx.fillStyle = "#2f7bff"; ctx.font = font(10); ctx.fillText("SEEN", x + 10, y + 23);
          ctx.fillStyle = "#33e1ff"; ctx.fillRect(x + o.w - 20, y + 15, 4, 4); ctx.fillRect(x + o.w - 13, y + 15, 4, 4);
        }
      }
      function drawItem(it) {
        const bob = Math.sin(it.t * 5) * 4, x = Math.floor(it.x), y = Math.floor(it.y + bob);
        if (it.kind === "coin") {
          const w = Math.max(3, Math.abs(Math.cos(it.t * 5)) * 22);
          ctx.fillStyle = "#b8860b"; ctx.fillRect(x - w / 2, y - 11, w, 22);
          ctx.fillStyle = "#ffd23f"; ctx.fillRect(x - w / 2 + 2, y - 9, Math.max(1, w - 4), 18);
          ctx.fillStyle = "#fff6c2"; if (w > 10) ctx.fillRect(x - w / 2 + 4, y - 7, 3, 8);
        } else if (it.kind === "heart") drawArt(ctx, HEART, x - 14, y - 12, 4, PAL);
        else {
          ctx.fillStyle = "rgba(43,217,107,.35)"; ctx.beginPath(); ctx.arc(x, y, 30 + Math.sin(it.t * 6) * 3, 0, Math.PI * 2); ctx.fill();
          ctx.drawImage(pixelFace(it.f.img[1] || it.f.img[0], 14), x - 24, y - 24, 48, 48);
          ctx.strokeStyle = "#2bd96b"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2); ctx.stroke();
        }
      }
      function drawPlayer() {
        if (S.inv > 0 && !S.dead && Math.floor(S.inv * 12) % 2) return;
        const y = Math.floor(S.y), c = friend.color, dark = shade(c, 0.6);
        // shadow
        const lift = Math.min(1, (GROUND - S.y) / 200);
        ctx.fillStyle = `rgba(0,0,0,${0.45 - lift * 0.3})`; ctx.fillRect(PX - 18 + lift * 6, GROUND + 2, 36 - lift * 12, 5);
        if (S.duck) {
          ctx.fillStyle = dark; ctx.fillRect(PX - 30, y - 10, 22, 10);
          ctx.fillStyle = c; ctx.fillRect(PX - 22, y - 24, 40, 16);
          ctx.fillStyle = "#f5f7ff"; ctx.fillRect(PX - 18, y - 20, 30, 3);
          ctx.drawImage(head, PX + 6, y - 38, 34, 34);
          ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(PX + 23, y - 21, 17, 0, Math.PI * 2); ctx.stroke();
          return;
        }
        const air = !S.onGround, s = Math.sin(S.legT);
        // legs
        ctx.fillStyle = "#1a1a2e";
        if (air) { ctx.fillRect(PX - 12, y - 18, 9, 12); ctx.fillRect(PX + 3, y - 20, 9, 12); }
        else { ctx.fillRect(PX - 11 + s * 6, y - 18, 9, 18); ctx.fillRect(PX + 2 - s * 6, y - 18, 9, 18); }
        ctx.fillStyle = "#ffd23f";
        if (air) { ctx.fillRect(PX - 14, y - 8, 12, 5); ctx.fillRect(PX + 2, y - 10, 12, 5); }
        else { ctx.fillRect(PX - 13 + s * 6, y - 4, 12, 4); ctx.fillRect(PX + 1 - s * 6, y - 4, 12, 4); }
        // body + arms
        ctx.fillStyle = c; ctx.fillRect(PX - 14, y - 44, 28, 28);
        ctx.fillStyle = dark; ctx.fillRect(PX - 14, y - 20, 28, 4);
        ctx.fillStyle = "#f5f7ff"; ctx.fillRect(PX - 4, y - 40, 8, 3);
        ctx.fillStyle = shade(c, 0.8);
        ctx.fillRect(PX - 20, y - 42 + (air ? -8 : s * 5), 7, 16); ctx.fillRect(PX + 13, y - 42 + (air ? -8 : -s * 5), 7, 16);
        // the friend's face as the head
        ctx.drawImage(head, PX - 21, y - 84, 42, 42);
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(PX, y - 63, 21, 0, Math.PI * 2); ctx.stroke();
      }
      function drawHud() {
        ctx.font = font(16); ctx.textBaseline = "alphabetic";
        const txt = (t, x, y, c = "#fff", align = "left") => { ctx.textAlign = align; ctx.fillStyle = "#000"; ctx.fillText(t, x + 3, y + 3); ctx.fillStyle = c; ctx.fillText(t, x, y); };
        txt("SCORE " + pad(score()), 22, 38);
        txt("HI " + pad(Math.max(api.hi(), score())), W - 70, 38, "#ffd23f", "right");
        for (let i = 0; i < 3; i++) { ctx.globalAlpha = i < S.lives ? 1 : 0.25; drawArt(ctx, HEART, 22 + i * 34, 52, 4, PAL); }
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#ffd23f"; ctx.fillRect(130, 54, 16, 18); ctx.fillStyle = "#fff6c2"; ctx.fillRect(133, 57, 3, 8);
        ctx.font = font(12); txt("x" + S.coins, 152, 71, "#ffd23f");
        api.fps && api.fps(ctx, 22, 96);
        ctx.textAlign = "left";
        S.texts.forEach((t) => { ctx.globalAlpha = Math.max(0, t.life); ctx.font = font(14); txt(t.txt, t.x, t.y, t.c); });
        ctx.globalAlpha = 1;
        if (S.countdown > 0) {
          const t = S.countdown > 0.6 ? "READY?" : "GO!";
          ctx.font = font(42); txt(t, W / 2, H / 2 - 40, t === "GO!" ? "#2bd96b" : "#ffd23f", "center");
          ctx.font = font(11); txt(api.isTouch ? "JUMP: tap · DUCK: hold DUCK" : "JUMP: SPACE / ↑ (twice = double jump)   DUCK: ↓", W / 2, H / 2 + 10, "#c9cff5", "center");
          ctx.textAlign = "left";
        }
      }
      function draw() {
        ctx.save();
        if (S.shake > 0) ctx.translate(rnd(-6, 6) * S.shake * 3, rnd(-6, 6) * S.shake * 3);
        drawSky(); drawGround();
        S.items.forEach(drawItem);
        S.obs.forEach(drawObstacle);
        drawPlayer();
        S.parts.forEach((p) => { ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.s, p.s); });
        ctx.globalAlpha = 1;
        ctx.restore();
        drawHud();
      }

      function frame(now) {
        const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;   // never a negative step
        if (!paused && running) update(dt);
        draw();
        if (running || (S.dead && !S.over)) raf = requestAnimationFrame(frame);
      }

      return {
        start() {
          reset(); running = true; paused = false;
          addEventListener("keydown", onKey); addEventListener("keyup", onKey);
          cv.addEventListener("pointerdown", onPointer);
          last = performance.now(); raf = requestAnimationFrame(frame);
        },
        stop() {
          running = false; cancelAnimationFrame(raf);
          removeEventListener("keydown", onKey); removeEventListener("keyup", onKey);
          cv.removeEventListener("pointerdown", onPointer);
        },
        pause(p) { paused = p; keys.down = false; if (!p) last = performance.now(); },
        progress: () => ({ score: score(), wave: null })     // live score, checked by the server every 10 s (accounts.js)
      };
    }
  };
})();
