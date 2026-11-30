// arcade-shooter.js — FACE INVADERS: an endless 90s-style vertical space shooter.
// The enemies are our faces. Move with arrows/WASD or drag (mouse/finger); the ship fires by itself.
// Power-ups: G = more guns, 1UP = extra life, S = invincible shield, 2X = double damage, + = heal.
(function () {
  "use strict";
  window.ARCADE_GAMES = window.ARCADE_GAMES || {};
  const W = 540, H = 900;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

  const POWER = {
    gun:    { label: "G",   color: "#2bd96b", text: "MORE GUNS!",     w: 30 },
    life:   { label: "1UP", color: "#ff3b3b", text: "EXTRA LIFE!",    w: 10 },
    shield: { label: "S",   color: "#33e1ff", text: "INVINCIBLE!",    w: 16 },
    dmg:    { label: "2X",  color: "#ffd23f", text: "DOUBLE DAMAGE!", w: 18 },
    heal:   { label: "+",   color: "#ff4fd8", text: "HEALED!",        w: 22 }
  };
  const GUNS = [null,
    [[0, 0]],
    [[-9, 0], [9, 0]],
    [[0, 0], [-7, -9], [7, 9]],
    [[-9, 0], [9, 0], [-12, -13], [12, 13]],
    [[0, 0], [-9, -6], [9, 6], [-14, -16], [14, 16]]
  ];
  const ETYPE = {
    drifter: { hp: 2, score: 100, color: "#2f7bff" },
    weaver:  { hp: 3, score: 150, color: "#2bd96b" },
    diver:   { hp: 3, score: 200, color: "#ffd23f" },
    gunner:  { hp: 7, score: 300, color: "#ff3b3b" }
  };

  ARCADE_GAMES.shooter = {
    w: W, h: H,
    create(cv, api) {
      const ctx = cv.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      const { SFX, friend, FRIENDS, pixelFace, drawArt, ART, PAL, font, pad } = api;
      const allFaces = [];
      FRIENDS.forEach((f) => (f.img || []).forEach((img) => allFaces.push({ img, f })));
      const pilot = pixelFace(friend.img[0], 20);
      const shipCols = Object.assign({}, PAL, { b: friend.color });

      const layers = [0.25, 0.55, 1].map((sp, i) => Array.from({ length: [60, 40, 22][i] }, () => ({ x: rnd(0, W), y: rnd(0, H), sp, s: i + 1 })));
      let S, raf = 0, last = 0, paused = false, running = false;
      const keys = {}, ptr = { on: false, x: 0, y: 0 };

      function reset() {
        S = {
          t: 0, score: 0, d: 1, countdown: 1.8, shake: 0, flash: 0, flashC: "#fff",
          p: { x: W / 2, y: H - 140, hp: 3, maxHp: 3, lives: 3, gun: 1, inv: 2, shield: 0, dmg2: 0, fire: 0, shots: 0, dead: 0 },
          bullets: [], eb: [], enemies: [], items: [], parts: [], texts: [],
          waveT: 1, bossAt: 55, bossN: 0, boss: null, warn: 0, over: false, hitSnd: 0,
          planet: { x: rnd(80, W - 80), y: -200, r: rnd(60, 110), c: pick(["#7b3bff", "#ff4fd8", "#2f7bff"]) }
        };
      }

      // ---------- Effects ----------
      function boom(x, y, colors, n = 18, sp = 260, size = [3, 7]) {
        for (let i = 0; i < n && S.parts.length < 500; i++) {
          const a = rnd(0, Math.PI * 2), v = rnd(sp * 0.2, sp);
          S.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.3, 0.9), c: pick(colors), s: Math.floor(rnd(size[0], size[1])) });
        }
      }
      const say = (txt, x, y, c = "#ffd23f", size = 12) => S.texts.push({ txt, x, y, c, size, life: 1.2 });

      // ---------- Spawning ----------
      function enemy(type, x, y, extra = {}) {
        const T = ETYPE[type], face = pick(allFaces);
        S.enemies.push(Object.assign({
          type, x, y, r: 26, hp: T.hp + Math.floor((S.d - 1) * (type === "gunner" ? 2 : 0.7)), score: T.score, color: T.color,
          sprite: pixelFace(face.img, 20), t: 0, hit: 0, fire: rnd(0.8, 1.6), bx: x, vy: rnd(110, 160) + S.d * 12, phase: 0,
          ty: rnd(130, 260)
        }, extra));
      }
      const WAVES = [
        { min: 0, w: 3, run() { const n = 5, y = -40; for (let i = 0; i < n; i++) enemy("drifter", 70 + i * ((W - 140) / (n - 1)), y - (i % 2) * 50); } },
        { min: 0, w: 3, run() { const c = rnd(150, W - 150); [0, 1, 2, 3, 4].forEach((i) => enemy("drifter", c + (i - 2) * 56, -40 - Math.abs(i - 2) * 55)); } },
        { min: 0, w: 3, run() { const n = 3 + (S.d > 2 ? 1 : 0); for (let i = 0; i < n; i++) enemy("weaver", rnd(120, W - 120), -40 - i * 90, { amp: rnd(60, 120), fq: rnd(1.6, 2.8) }); } },
        { min: 14, w: 2, run() { const n = 2 + (S.d > 2.5 ? 1 : 0); for (let i = 0; i < n; i++) enemy("diver", rnd(60, W - 60), -40 - i * 70); } },
        { min: 28, w: 2, run() { enemy("gunner", rnd(100, W - 100), -50); if (S.d > 2.2) enemy("gunner", rnd(100, W - 100), -140); enemy("drifter", rnd(60, W - 60), -60); enemy("drifter", rnd(60, W - 60), -120); } },
        { min: 40, w: 2, run() { for (let i = 0; i < 6; i++) enemy(i % 2 ? "weaver" : "drifter", 60 + i * 84, -40 - i * 40, { amp: 70, fq: 2 }); } }
      ];
      function nextWave() {
        const pool = WAVES.filter((w) => S.t >= w.min);
        let r = Math.random() * pool.reduce((s, w) => s + w.w, 0);
        for (const w of pool) { r -= w.w; if (r <= 0) return w.run(); }
        pool[0].run();
      }
      function spawnBoss() {
        S.bossN++;
        const face = pick(allFaces);
        const hp = 140 + S.bossN * 110;
        S.boss = { x: W / 2, y: -150, r: 78, hp, maxHp: hp, sprite: pixelFace(face.img, 36), name: "MEGA " + face.f.name.toUpperCase(), color: face.f.color,
                   t: 0, phase: 0, phaseT: 0, fire: 1, spin: 0, hit: 0, dying: 0 };
      }
      function dropItem(x, y, kind) {
        if (!kind) { let r = Math.random() * 96; for (const k in POWER) { r -= POWER[k].w; if (r <= 0) { kind = k; break; } } kind = kind || "gun"; }
        S.items.push({ kind, x, y, t: 0 });
      }

      // ---------- Player ----------
      function hurt() {
        const p = S.p;
        if (p.inv > 0 || p.shield > 0 || p.dead) return;
        p.hp--; p.inv = 1.3; S.shake = 0.3; S.flash = 0.25; S.flashC = "#ff3b3b"; SFX.hurt();
        boom(p.x, p.y, ["#ff3b3b", "#ffd23f", "#fff"], 14, 220);
        if (p.hp <= 0) {
          p.lives--; SFX.big(); S.shake = 0.7;
          boom(p.x, p.y, ["#ff3b3b", "#ffd23f", "#fff", friend.color, "#ff8a1f"], 70, 420, [3, 9]);
          if (p.lives <= 0) { p.dead = 0.001; return; }
          p.hp = p.maxHp; p.gun = Math.max(1, p.gun - 1); p.inv = 2.6; p.dmg2 = 0;
          say("LIFE LOST", W / 2 - 60, H / 2, "#ff3b3b", 16);
        }
      }
      function power(kind, x, y) {
        const p = S.p, P = POWER[kind];
        SFX.power(); boom(x, y, [P.color, "#fff"], 16, 200);
        if (kind === "gun") { if (p.gun < 5) p.gun++; else { S.score += 500; return say("MAX GUNS +500", x - 70, y, P.color); } }
        if (kind === "life") p.lives = Math.min(9, p.lives + 1);
        if (kind === "shield") p.shield = 7;
        if (kind === "dmg") p.dmg2 = 10;
        if (kind === "heal") { if (p.hp >= p.maxHp) S.score += 250; p.hp = p.maxHp; }
        say(P.text, Math.max(10, Math.min(W - 200, x - 70)), y - 10, P.color);
      }
      function kill(e) {
        S.score += e.score; SFX.boom();
        boom(e.x, e.y, [e.color, "#ffd23f", "#fff", "#ff8a1f"], 22, 280);
        say("+" + e.score, e.x - 20, e.y, "#fff", 10);
        if (Math.random() < (e.type === "gunner" ? 0.4 : 0.09)) dropItem(e.x, e.y);
      }
      function shoot() {
        const p = S.p, v = 960, dmg = p.dmg2 > 0 ? 2 : 1;
        GUNS[p.gun].forEach(([dx, deg]) => { const a = deg * Math.PI / 180; S.bullets.push({ x: p.x + dx, y: p.y - 26, vx: Math.sin(a) * v, vy: -Math.cos(a) * v, dmg }); });
        if (S.p.shots++ % 2 === 0) SFX.shoot();
      }
      const aimAt = (x, y, sp) => { const a = Math.atan2(S.p.y - y, S.p.x - x); return [Math.cos(a) * sp, Math.sin(a) * sp]; };
      const ebullet = (x, y, vx, vy, c = "#ff4fd8") => S.eb.push({ x, y, vx, vy, c });

      // ---------- Input ----------
      const onKey = (e) => {
        const k = e.key.toLowerCase(), on = e.type === "keydown";
        if (["arrowleft", "a"].includes(k)) keys.l = on;
        if (["arrowright", "d"].includes(k)) keys.r = on;
        if (["arrowup", "w"].includes(k)) keys.u = on;
        if (["arrowdown", "s"].includes(k)) keys.d = on;
      };
      const toLogical = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; };
      const onDown = (e) => { if (!running || paused) return; e.preventDefault(); cv.setPointerCapture?.(e.pointerId); ptr.on = true; ptr.touch = e.pointerType !== "mouse"; Object.assign(ptr, toLogical(e)); };
      const onMove = (e) => { if (ptr.on) Object.assign(ptr, toLogical(e)); };
      const onUp = () => (ptr.on = false);

      // ---------- Update ----------
      function update(dt) {
        S.shake = Math.max(0, S.shake - dt); S.flash = Math.max(0, S.flash - dt);
        layers.forEach((l) => l.forEach((s) => { s.y += s.sp * 160 * dt; if (s.y > H) { s.y = -2; s.x = rnd(0, W); } }));
        S.planet.y += 14 * dt; if (S.planet.y - S.planet.r > H) S.planet = { x: rnd(80, W - 80), y: -S.planet.r - 300, r: rnd(60, 110), c: pick(["#7b3bff", "#ff4fd8", "#2f7bff", "#2bd96b"]) };
        S.parts.forEach((q) => { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.97; q.vy *= 0.97; q.life -= dt; });
        S.parts = S.parts.filter((q) => q.life > 0);
        S.texts.forEach((t) => { t.y -= 36 * dt; t.life -= dt; });
        S.texts = S.texts.filter((t) => t.life > 0);
        const p = S.p;

        // moving the ship
        if (!p.dead) {
          let mx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), my = (keys.d ? 1 : 0) - (keys.u ? 1 : 0);
          if (mx || my) { const l = Math.hypot(mx, my); p.x += (mx / l) * 430 * dt; p.y += (my / l) * 430 * dt; }
          if (ptr.on) {
            const tx = ptr.x, ty = ptr.y - (ptr.touch ? 80 : 0);
            const dx = tx - p.x, dy = ty - p.y, l = Math.hypot(dx, dy), step = Math.min(l, 900 * dt);
            if (l > 0.5) { p.x += (dx / l) * step; p.y += (dy / l) * step; }
          }
          p.x = Math.max(24, Math.min(W - 24, p.x)); p.y = Math.max(130, Math.min(H - 60, p.y));
        }
        if (S.countdown > 0) { S.countdown -= dt; return; }

        S.t += dt; S.d = 1 + S.t / 40;
        p.inv = Math.max(0, p.inv - dt); p.shield = Math.max(0, p.shield - dt); p.dmg2 = Math.max(0, p.dmg2 - dt);
        if (!p.dead) { p.fire -= dt; if (p.fire <= 0) { shoot(); p.fire = 0.14; } }
        else { p.dead += dt; if (p.dead > 1.8 && !S.over) { S.over = true; running = false; api.gameOver(S.score); } }

        // waves and bosses
        if (!S.boss && !S.warn && S.t >= S.bossAt) { S.warn = 2.4; SFX.warn(); }
        if (S.warn) { S.warn -= dt; if (S.warn <= 0) { S.warn = 0; spawnBoss(); } }
        if (!S.boss && !S.warn) { S.waveT -= dt; if (S.waveT <= 0) { nextWave(); S.waveT = Math.max(1.3, 3.3 - S.d * 0.35); } }

        // bullets
        S.bullets.forEach((b) => { b.x += b.vx * dt; b.y += b.vy * dt; });
        S.bullets = S.bullets.filter((b) => b.y > -30 && b.x > -20 && b.x < W + 20 && !b.gone);
        S.eb.forEach((b) => { b.x += b.vx * dt; b.y += b.vy * dt; });
        S.eb = S.eb.filter((b) => b.y < H + 20 && b.y > -40 && b.x > -20 && b.x < W + 20 && !b.gone);
        S.hitSnd -= dt;

        // enemies
        for (const e of S.enemies) {
          e.t += dt; e.hit = Math.max(0, e.hit - dt);
          if (e.type === "drifter") e.y += e.vy * dt;
          else if (e.type === "weaver") { e.y += 105 * dt; e.x = e.bx + Math.sin(e.t * e.fq) * e.amp; }
          else if (e.type === "diver") {
            if (e.phase === 0) { e.y += 220 * dt; if (e.y >= e.ty) { e.phase = 1; e.t = 0; } }
            else if (e.phase === 1) { e.x += Math.sin(e.t * 40) * 1.5; if (e.t > 0.55) { e.phase = 2; [e.vx, e.dvy] = aimAt(e.x, e.y, 440 + S.d * 20); } }
            else { e.x += e.vx * dt; e.y += e.dvy * dt; }
          } else if (e.type === "gunner") {
            if (e.phase === 0) { e.y += 170 * dt; if (e.y >= e.ty) { e.phase = 1; e.t = 0; } }
            else if (e.phase === 1) {
              e.x = Math.max(40, Math.min(W - 40, e.bx + Math.sin(e.t * 1.2) * 110));
              e.fire -= dt;
              if (e.fire <= 0) { const sp = 250 + S.d * 18, [vx, vy] = aimAt(e.x, e.y, sp); ebullet(e.x, e.y + 20, vx, vy, "#ff3b3b"); if (S.d > 2) { ebullet(e.x, e.y + 20, vx * 0.9 - 50, vy, "#ff3b3b"); ebullet(e.x, e.y + 20, vx * 0.9 + 50, vy, "#ff3b3b"); } e.fire = Math.max(0.75, 1.7 - S.d * 0.12); }
              if (e.t > 11) e.phase = 2;
            } else e.y += 150 * dt;
          }
          if (e.y > H + 60 || e.x < -80 || e.x > W + 80) e.gone = true;
        }

        // boss
        const B = S.boss;
        if (B) {
          B.t += dt; B.hit = Math.max(0, B.hit - dt);
          if (B.dying) {
            B.dying += dt; B.y += 30 * dt;
            if (Math.random() < 0.5) { boom(B.x + rnd(-70, 70), B.y + rnd(-60, 60), [B.color, "#ffd23f", "#fff", "#ff8a1f"], 12, 260); if (Math.random() < 0.3) SFX.boom(); }
            if (B.dying > 2) {
              boom(B.x, B.y, [B.color, "#ffd23f", "#fff", "#ff8a1f", "#ff3b3b"], 120, 520, [4, 10]); SFX.big(); S.shake = 0.8; S.flash = 0.4; S.flashC = "#fff";
              const pts = 5000 * S.bossN; S.score += pts; say("BOSS DOWN +" + pts, W / 2 - 110, B.y, "#ffd23f", 14);
              dropItem(B.x - 40, B.y, "gun"); dropItem(B.x + 40, B.y); dropItem(B.x, B.y + 30);
              S.boss = null; S.bossAt = S.t + 70; S.waveT = 2.5;
            }
          } else {
            if (B.y < 190) B.y += 110 * dt;
            else {
              B.x = W / 2 + Math.sin(B.t * 0.7) * 150;
              B.phaseT += dt; if (B.phaseT > 4.5) { B.phaseT = 0; B.phase = (B.phase + 1) % 4; }
              B.fire -= dt;
              const sp = 220 + S.bossN * 25;
              if (B.fire <= 0) {
                if (B.phase === 0) { for (let i = -6; i <= 6; i++) { const a = Math.PI / 2 + i * 0.13; ebullet(B.x, B.y + 60, Math.cos(a) * sp, Math.sin(a) * sp); } B.fire = 1.1; }
                else if (B.phase === 1) { for (let k = 0; k < 3; k++) { const [vx, vy] = aimAt(B.x, B.y + 60, sp + 60 + k * 40); ebullet(B.x, B.y + 60, vx, vy, "#ffd23f"); } B.fire = 0.6; }
                else if (B.phase === 2) { B.spin += 0.38; for (let k = 0; k < 2; k++) { const a = B.spin + k * Math.PI; ebullet(B.x, B.y, Math.cos(a) * sp * 0.8, Math.sin(a) * sp * 0.8, "#33e1ff"); } B.fire = 0.09; }
                else { [-70, 70].forEach((ox) => ebullet(B.x + ox, B.y + 40, rnd(-40, 40), sp * 1.2, "#2bd96b")); B.fire = 0.22; }
              }
            }
          }
        }

        // collisions: player bullets
        for (const b of S.bullets) {
          for (const e of S.enemies) {
            if (e.gone || dist2(b, e) > (e.r + 6) ** 2) continue;
            b.gone = true; e.hp -= b.dmg; e.hit = 0.08;
            if (S.hitSnd <= 0) { SFX.hit(); S.hitSnd = 0.05; }
            boom(b.x, b.y, ["#fff", "#ffd23f"], 3, 120, [2, 4]);
            if (e.hp <= 0) { e.gone = true; kill(e); }
            break;
          }
          if (!b.gone && B && !B.dying && B.y > 60 && dist2(b, B) < (B.r + 4) ** 2) {
            b.gone = true; B.hp -= b.dmg; B.hit = 0.06; boom(b.x, b.y, ["#fff", "#ffd23f"], 2, 120, [2, 4]);
            if (S.hitSnd <= 0) { SFX.hit(); S.hitSnd = 0.06; }
            if (B.hp <= 0) { B.dying = 0.001; S.eb = []; SFX.big(); }
          }
        }
        S.enemies = S.enemies.filter((e) => !e.gone);

        // collisions: the player
        if (!p.dead) {
          const shieldR = p.shield > 0 ? 40 : 0;
          for (const b of S.eb) {
            const d = dist2(b, p);
            if (shieldR && d < shieldR * shieldR) { b.gone = true; boom(b.x, b.y, ["#33e1ff", "#fff"], 3, 100, [2, 4]); }
            else if (d < 10 * 10) { b.gone = true; hurt(); }
          }
          for (const e of S.enemies) {
            if (dist2(e, p) < (e.r + 14) ** 2) {
              if (p.shield > 0) { e.gone = true; kill(e); }
              else if (p.inv <= 0) { hurt(); e.hp -= 3; if (e.hp <= 0) { e.gone = true; kill(e); } }
            }
          }
          if (B && !B.dying && dist2(B, p) < (B.r + 14) ** 2) hurt();
          S.items.forEach((it) => { if (dist2(it, p) < 36 * 36) { it.gone = true; power(it.kind, it.x, it.y); } });
        }
        S.items.forEach((it) => { it.t += dt; it.y += 85 * dt; it.x += Math.sin(it.t * 3) * 40 * dt; if (it.y > H + 30) it.gone = true; });
        S.items = S.items.filter((it) => !it.gone);
      }

      // ---------- Drawing ----------
      const txt = (t, x, y, c = "#fff", size = 14, align = "left") => {
        ctx.font = font(size); ctx.textAlign = align; ctx.fillStyle = "#000"; ctx.fillText(t, x + 2, y + 2); ctx.fillStyle = c; ctx.fillText(t, x, y);
      };
      function drawBg() {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "#02030f"); g.addColorStop(1, "#0b1033");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        const P = S.planet;
        ctx.globalAlpha = 0.45; ctx.fillStyle = P.c; ctx.beginPath(); ctx.arc(P.x, P.y, P.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.25; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(P.x + P.r * 0.3, P.y - P.r * 0.2, P.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.5; ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(P.x, P.y, P.r * 1.6, P.r * 0.35, -0.3, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        layers.forEach((l, i) => { ctx.fillStyle = ["#4b5490", "#a9b0e0", "#ffffff"][i]; l.forEach((s) => ctx.fillRect(Math.floor(s.x), Math.floor(s.y), s.s, s.s * (i === 2 ? 3 : 1))); });
      }
      function drawShip() {
        const p = S.p;
        if (p.dead) return;
        if (p.inv > 0 && Math.floor(p.inv * 14) % 2) return;
        const x = Math.floor(p.x - 22), y = Math.floor(p.y - 24);
        // engine flame
        const fl = 6 + Math.random() * 10;
        ctx.fillStyle = "#ff8a1f"; ctx.fillRect(x + 8, y + 44, 6, fl); ctx.fillRect(x + 30, y + 44, 6, fl);
        ctx.fillStyle = "#ffd23f"; ctx.fillRect(x + 9, y + 44, 4, fl * 0.6); ctx.fillRect(x + 31, y + 44, 4, fl * 0.6);
        drawArt(ctx, ART.ship, x, y, 4, shipCols);
        if (p.dmg2 > 0) { ctx.fillStyle = "rgba(255,210,63,.35)"; ctx.fillRect(x - 4, y - 4, 52, 4); }
        if (p.shield > 0) {
          const pulse = 40 + Math.sin(performance.now() / 90) * 3;
          ctx.globalAlpha = p.shield < 2 && Math.floor(p.shield * 8) % 2 ? 0.2 : 0.55;
          ctx.strokeStyle = "#33e1ff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = "rgba(51,225,255,.12)"; ctx.fill(); ctx.globalAlpha = 1;
        }
      }
      function drawEnemy(e) {
        const x = Math.floor(e.x), y = Math.floor(e.y);
        // little wings in the enemy's colour
        ctx.fillStyle = e.color;
        ctx.fillRect(x - 38, y - 4, 12, 8); ctx.fillRect(x - 44, y - 12, 8, 20); ctx.fillRect(x + 26, y - 4, 12, 8); ctx.fillRect(x + 36, y - 12, 8, 20);
        ctx.fillStyle = "#0b1033"; ctx.beginPath(); ctx.arc(x, y, 29, 0, Math.PI * 2); ctx.fill();
        ctx.drawImage(e.sprite, x - 26, y - 26, 52, 52);
        ctx.strokeStyle = e.hit > 0 ? "#fff" : e.color; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 28, 0, Math.PI * 2); ctx.stroke();
        if (e.hit > 0) { ctx.globalAlpha = 0.6; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
        if (e.type === "diver" && e.phase === 1) { ctx.fillStyle = "#ffd23f"; ctx.font = font(12); ctx.textAlign = "center"; ctx.fillText("!", x, y - 36); }
        if (e.type === "gunner") { ctx.fillStyle = "#ff3b3b"; ctx.fillRect(x - 4, y + 26, 8, 10); }
      }
      function drawBoss(B) {
        const x = Math.floor(B.x), y = Math.floor(B.y);
        ctx.fillStyle = B.color;
        ctx.fillRect(x - 130, y - 10, 50, 20); ctx.fillRect(x + 80, y - 10, 50, 20);
        ctx.fillRect(x - 146, y - 30, 18, 60); ctx.fillRect(x + 128, y - 30, 18, 60);
        ctx.fillStyle = "#4b5490"; ctx.fillRect(x - 78, y + 30, 16, 26); ctx.fillRect(x + 62, y + 30, 16, 26);
        ctx.fillStyle = "#0b1033"; ctx.beginPath(); ctx.arc(x, y, B.r + 6, 0, Math.PI * 2); ctx.fill();
        ctx.drawImage(B.sprite, x - B.r, y - B.r, B.r * 2, B.r * 2);
        ctx.strokeStyle = B.hit > 0 ? "#fff" : "#ffd23f"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, B.r + 2, 0, Math.PI * 2); ctx.stroke();
        // crown
        ctx.fillStyle = "#ffd23f";
        for (let i = -2; i <= 2; i++) ctx.fillRect(x + i * 22 - 6, y - B.r - 22 - (i % 2 ? 0 : 10), 12, 22 + (i % 2 ? 0 : 10));
        if (B.hit > 0) { ctx.globalAlpha = 0.5; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, B.r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
      }
      function drawItem(it) {
        const P = POWER[it.kind], x = Math.floor(it.x), y = Math.floor(it.y), w = it.kind === "life" ? 50 : 38, h = 26;
        const glow = 0.5 + Math.sin(it.t * 8) * 0.3;
        ctx.globalAlpha = glow; ctx.fillStyle = P.color; ctx.fillRect(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8); ctx.globalAlpha = 1;
        ctx.fillStyle = "#0b1033"; ctx.fillRect(x - w / 2, y - h / 2, w, h);
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(x - w / 2 + 1, y - h / 2 + 1, w - 2, h - 2);
        ctx.font = font(11); ctx.textAlign = "center"; ctx.fillStyle = P.color; ctx.fillText(P.label, x, y + 6);
      }
      function drawHud() {
        const p = S.p;
        txt("SCORE " + pad(S.score), 16, 34);
        txt("HI " + pad(Math.max(api.hi(), S.score)), W - 62, 34, "#ffd23f", 14, "right");
        // bottom panel
        ctx.fillStyle = "rgba(6,9,32,.75)"; ctx.fillRect(0, H - 50, W, 50);
        ctx.fillStyle = friend.color; ctx.fillRect(0, H - 52, W, 2);
        ctx.drawImage(pilot, 10, H - 46, 40, 40);
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(30, H - 26, 20, 0, Math.PI * 2); ctx.stroke();
        txt("x" + p.lives, 58, H - 18, "#fff", 12);
        for (let i = 0; i < p.maxHp; i++) { ctx.fillStyle = i < p.hp ? (p.hp === 1 ? "#ff3b3b" : "#2bd96b") : "#262d66"; ctx.fillRect(108 + i * 22, H - 34, 18, 16); }
        txt("GUN", 186, H - 18, "#2bd96b", 10);
        for (let i = 0; i < 5; i++) { ctx.fillStyle = i < p.gun ? "#2bd96b" : "#262d66"; ctx.fillRect(222 + i * 12, H - 32, 9, 14); }
        let bx = W - 16;
        [["dmg2", "2X", "#ffd23f", 10], ["shield", "S", "#33e1ff", 7]].forEach(([k, l, c, max]) => {
          if (p[k] <= 0) return;
          bx -= 92; txt(l, bx, H - 18, c, 10);
          ctx.fillStyle = "#262d66"; ctx.fillRect(bx + 30, H - 30, 56, 10);
          ctx.fillStyle = c; ctx.fillRect(bx + 30, H - 30, 56 * (p[k] / max), 10);
        });
        // boss bar
        const B = S.boss;
        if (B && !B.dying) {
          txt(B.name, W / 2, 64, "#ff4fd8", 11, "center");
          ctx.fillStyle = "#262d66"; ctx.fillRect(60, 74, W - 120, 12);
          ctx.fillStyle = B.hp / B.maxHp < 0.3 ? "#ff3b3b" : "#ff4fd8"; ctx.fillRect(60, 74, (W - 120) * Math.max(0, B.hp / B.maxHp), 12);
          ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(59, 73, W - 118, 14);
        }
        if (S.warn > 0 && Math.floor(S.warn * 4) % 2) {
          ctx.fillStyle = "rgba(255,59,59,.25)"; ctx.fillRect(0, H / 2 - 70, W, 110);
          txt("WARNING!", W / 2, H / 2 - 10, "#ff3b3b", 30, "center");
          txt("BOSS APPROACHING", W / 2, H / 2 + 24, "#fff", 12, "center");
        }
        S.texts.forEach((t) => { ctx.globalAlpha = Math.min(1, t.life); txt(t.txt, t.x, t.y, t.c, t.size); });
        ctx.globalAlpha = 1;
        if (S.countdown > 0) {
          txt(S.countdown > 0.7 ? "GET READY" : "GO!", W / 2, H / 2 - 40, S.countdown > 0.7 ? "#ffd23f" : "#2bd96b", 28, "center");
          txt(api.isTouch ? "DRAG TO FLY · AUTO-FIRE" : "ARROWS / WASD OR DRAG · AUTO-FIRE", W / 2, H / 2, "#c9cff5", 10, "center");
          txt("G GUNS  1UP LIFE  S SHIELD", W / 2, H / 2 + 34, "#c9cff5", 9, "center");
          txt("2X DAMAGE  + HEAL", W / 2, H / 2 + 54, "#c9cff5", 9, "center");
        }
        ctx.textAlign = "left";
      }
      function draw() {
        ctx.save();
        if (S.shake > 0) ctx.translate(rnd(-1, 1) * S.shake * 18, rnd(-1, 1) * S.shake * 18);
        drawBg();
        S.items.forEach(drawItem);
        S.enemies.forEach(drawEnemy);
        if (S.boss) drawBoss(S.boss);
        S.bullets.forEach((b) => {
          if (b.dmg > 1) { ctx.fillStyle = "#ff8a1f"; ctx.fillRect(b.x - 4, b.y - 10, 8, 20); ctx.fillStyle = "#ffd23f"; ctx.fillRect(b.x - 2, b.y - 8, 4, 16); }
          else { ctx.fillStyle = "#33e1ff"; ctx.fillRect(b.x - 2, b.y - 9, 4, 18); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 1, b.y - 7, 2, 10); }
        });
        S.eb.forEach((b) => { ctx.fillStyle = b.c; ctx.fillRect(b.x - 6, b.y - 6, 12, 12); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 3, b.y - 3, 6, 6); });
        drawShip();
        S.parts.forEach((q) => { ctx.globalAlpha = Math.min(1, q.life * 2); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, q.s, q.s); });
        ctx.globalAlpha = 1;
        ctx.restore();
        if (S.flash > 0) { ctx.globalAlpha = S.flash * 1.2; ctx.fillStyle = S.flashC; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
        drawHud();
      }

      function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (!paused && running) update(dt);
        draw();
        if (running) raf = requestAnimationFrame(frame);
      }

      return {
        start() {
          reset(); running = true; paused = false;
          addEventListener("keydown", onKey); addEventListener("keyup", onKey);
          cv.addEventListener("pointerdown", onDown); addEventListener("pointermove", onMove); addEventListener("pointerup", onUp); addEventListener("pointercancel", onUp);
          last = performance.now(); raf = requestAnimationFrame(frame);
        },
        stop() {
          running = false; cancelAnimationFrame(raf);
          removeEventListener("keydown", onKey); removeEventListener("keyup", onKey);
          cv.removeEventListener("pointerdown", onDown); removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
        },
        pause(p) { paused = p; ptr.on = false; for (const k in keys) keys[k] = false; if (!p) last = performance.now(); }
      };
    }
  };
})();
