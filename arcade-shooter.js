// arcade-shooter.js — FACE INVADERS: a 90s-style space shooter with numbered waves.
// Move with arrows/WASD or drag (mouse/finger); the ship fires by itself. Hold SHIFT (or BOOST) to boost.
// Every 15th wave: a boss (one of us) circled by escort jets. Wave 50: all three bosses at once.
// Every 5th wave cleared: pick one PERMANENT upgrade. Pickups during waves are TEMPORARY.
// Plays in portrait, or in landscape (the whole game turns sideways: you fly to the right).
(function () {
  "use strict";
  window.ARCADE_GAMES = window.ARCADE_GAMES || {};

  // ╔══════════════════════════════════════════════════════════════════╗
  // ║  1) PILOT STATS  — edit these. Each stat goes from 1 (weak) to 10. ║
  // ╚══════════════════════════════════════════════════════════════════╝
  //   attack   = damage of every bullet
  //   health   = how many hits before losing a life
  //   speed    = how fast the ship moves
  //   boost    = size of the boost tank (hold SHIFT / BOOST to fly faster)
  //   accuracy = how straight the bullets fly (10 = laser straight)
  //   ability  = special move (see section 5 below), or null for none yet
  const PILOTS = {
    ganesh:    { attack: 8, health: 5, speed: 5, boost: 5, accuracy: 6, ability: "heavenly" },
    varun:     { attack: 5, health: 8, speed: 4, boost: 8, accuracy: 5, ability: null },
    vinendder: { attack: 5, health: 4, speed: 8, boost: 5, accuracy: 8, ability: "exMachina" }
  };
  // What one point of each stat is worth in the game:
  const STAT = {
    damage:    (v) => 0.5 + v * 0.1,                // bullet damage   (5 → 1.0, 10 → 1.5)
    maxHp:     (v) => 1 + Math.ceil(v / 2),         // hit points      (5 → 4,   10 → 6)
    speed:     (v) => 290 + v * 26,                 // pixels / second (5 → 420, 10 → 550)
    boostTank: (v) => 1.5 + v * 0.45,               // seconds of boost when full (5 → 3.75, 10 → 6)
    spread:    (v) => (10 - v) * 0.9                // random bullet wobble in degrees (10 → 0)
  };
  const BOOST = {
    speed: 1.75,        // boosting multiplies your speed by this
    recharge: 0.45,     // tank seconds refilled per second while not boosting
    delay: 0.6          // seconds after boosting before it starts refilling
  };

  // ╔══════════════════════════════════════════════════════════════════╗
  // ║  2) WAVE DIFFICULTY  — edit these to make waves easier / harder.   ║
  // ╚══════════════════════════════════════════════════════════════════╝
  const WAVES = {
    firstEnemies: 6,        // enemies in wave 1
    extraPerWave: 1.3,      // extra enemies added each wave
    minExtra: 1,            // every wave has at least this many more enemies than the last (also past maxEnemies)
    maxEnemies: 48,         // after this many, waves only grow by minExtra
    hpPerWave: 0.11,        // enemy health grows 11% per wave
    speedPerWave: 0.018,    // enemy speed grows 1.8% per wave
    firePerWave: 0.035,     // enemies shoot 3.5% more often per wave
    spawnGap: 0.6,          // seconds between enemy groups at wave 1 (gets shorter)
    breakTime: 2.8,         // seconds of calm between waves
    clearBonus: 150,        // points for clearing a wave (× wave number)
    upgradeEvery: 5,        // pick a PERMANENT upgrade after every N waves cleared
    bossEvery: 15,          // a boss wave every N waves (15, 30, 45, ...)
    allBossesEvery: 50,     // all three bosses together (50, 100, ...)
    bossHp: 280,            // boss health at wave 15
    bossHpGrowth: 0.5,      // +50% boss health each boss round
    tripleBossHp: 0.75,     // in the all-bosses wave each boss has this share of a normal boss
    escorts: 6,             // escort jets circling each boss
    tripleEscorts: 4,       // escort jets around each boss in the all-bosses wave
    escortRespawn: 7,       // seconds before a lost escort is replaced
    // first wave each enemy type can show up in
    unlock: { drifter: 1, weaver: 2, jet: 3, diver: 4, gunner: 6 }
  };

  // ╔══════════════════════════════════════════════════════════════════╗
  // ║  3) PICKUPS (TEMPORARY)  — weight = how often it drops.           ║
  // ╚══════════════════════════════════════════════════════════════════╝
  const POWER = {
    spread: { label: "G",   color: "#2bd96b", text: "SPREAD SHOT!",   weight: 22 },   // +2 guns for a while
    boost:  { label: "B",   color: "#ff8a1f", text: "BOOST FULL!",    weight: 16 },
    heal:   { label: "+",   color: "#ff4fd8", text: "HEALED!",        weight: 16 },
    dmg:    { label: "2X",  color: "#ffd23f", text: "DOUBLE DAMAGE!", weight: 14 },
    rapid:  { label: "R",   color: "#b18cff", text: "RAPID FIRE!",    weight: 14 },
    shield: { label: "S",   color: "#33e1ff", text: "INVINCIBLE!",    weight: 10 },
    life:   { label: "1UP", color: "#ff3b3b", text: "EXTRA LIFE!",    weight: 6 }
  };
  const TEMP_TIME = { spread: 12, dmg: 10, rapid: 8, shield: 7 };   // seconds each temporary pickup lasts
  const DROP_CHANCE = { normal: 0.08, gunner: 0.35, escort: 0.14 };

  // ╔══════════════════════════════════════════════════════════════════╗
  // ║  4) PERMANENT UPGRADES  — offered 3 at a time every 5 waves.      ║
  // ╚══════════════════════════════════════════════════════════════════╝
  //   max = how many times it can be picked in one game
  const UPGRADES = {
    gun:    { name: "EXTRA GUN",    desc: "+1 permanent gun",          color: "#2bd96b", max: 4 },
    dmg:    { name: "HEAVY ROUNDS", desc: "+20% bullet damage",        color: "#ffd23f", max: 5 },
    rate:   { name: "TRIGGER HAPPY",desc: "+15% fire rate",            color: "#b18cff", max: 5 },
    hp:     { name: "ARMOUR",       desc: "+1 max health (and heal)",  color: "#ff4fd8", max: 4 },
    spd:    { name: "THRUSTERS",    desc: "+10% speed",                color: "#33e1ff", max: 3 },
    tank:   { name: "BIG TANK",     desc: "+30% boost tank",           color: "#ff8a1f", max: 3 },
    magnet: { name: "MAGNET",       desc: "Pickups fly to you",        color: "#ffffff", max: 3 },
    luck:   { name: "LUCKY",        desc: "+30% drop chance",          color: "#2f7bff", max: 3 }
  };
  // ╔══════════════════════════════════════════════════════════════════╗
  // ║  5) ABILITIES  — PC: press 1 (main) / 2 (secondary). Phone: buttons. ║
  // ╚══════════════════════════════════════════════════════════════════╝
  const ABILITIES = {
    exMachina: {
      name: "EX MACHINA",
      sound: "media/arcade/sfx/ex-machina.mp3",   // plays when activated
      duration: 30,          // seconds the gauntlets stay out
      cooldown: 15,          // seconds before it can be used again (counted from when it ends)
      size: 1.7,             // how big the gauntlets are drawn
      reach: 609,            // how far from your ship they go hunting
      shieldRadius: 150,     // enemy bullets this close to your ship are swatted away
      holdTime: 0.35,        // seconds a fist crushes a grabbed enemy before deciding what to do
      throwChance: 0.9,      // chance a grabbed enemy gets THROWN at another (jets / escorts always are); otherwise it's torn apart
      // how often each attack is picked (bigger = more often). Bosses only get punches, slams and claps.
      attacks: {
        grab:  34,           // swing in (from the left / straight / right), grab, wind up, THROW it at another enemy
        bat:   26,           // swing like a bat: the enemy goes flying into the others
        slam:  16,           // rise up and hammer down: shockwave
        sweep: 14,           // big backhand arc that smashes everything along the way
        clap:  10            // both fists smash together on one target from both sides
      },
      smackChance: 0.55,     // when a fist rams an enemy, or one flies too close to you: chance it is knocked flying INTO another enemy (instead of torn apart)
      slamBlast: 95,         // size of the hammer-down shockwave
      clapBlast: 115,        // size of the clap shockwave
      windupTime: 0.22,      // pull-back before a throw
      flingTime: 0.2,        // the whip forward; the enemy is let go at the end
      throwSpeed: 1050,      // speed a thrown enemy leaves the fist
      throwHoming: 3.2,      // how hard a thrown enemy curves toward its target (0 = straight line)
      throwDamage: 14,       // damage where a thrown enemy lands
      throwBlast: 90,        // size of that explosion
      ramSpeed: 340,         // a fist moving faster than this smashes anything it hits
      punchDamage: 9,        // damage per punch when a fist pounds a boss
      physics: {             // how the gauntlets move: spring + thrusters + momentum
        stiffness: 26,       // pull toward where they want to go (higher = snappier, less swing)
        damping: 5.5,        // how quickly the swinging settles (lower = more overshoot)
        maxThrust: 5200,     // strongest thruster push (pixels / second²)
        swingSpeed: 720,     // how fast an attack swing travels
        swingWidth: 190,     // how wide the left / right swings curve
        turnStiffness: 70,   // how fast a gauntlet rotates to face where it's going
        turnDamping: 11      // how quickly its spin settles
      },
      barrage: {             // the secondary ability (only while the gauntlets are out)
        name: "MISSILE BARRAGE",
        missiles: 70,        // missiles in one barrage
        perSecond: 10,       // how fast they launch
        damage: 4,           // damage per missile
        blast: 46,           // missile explosion size
        launchDelay: 2.4     // seconds of launch sequence (the sound) before the first missile fires
      },
      tear: {                // press 3 (or TEAR): both fists rip one aircraft apart and throw the pieces
        name: "TEAR",
        cooldown: 2,         // seconds between tears
        pieces: 6,           // how many pieces it rips into (each one is thrown at a different enemy)
        pullTime: 1,       // seconds of pulling before it rips
        pieceDamage: 10,     // damage each piece does where it lands
        pieceBlast: 60       // explosion size of each piece
      },
      // The gauntlets always guard (defence). Z (phone: ATTACK) sends ONE gauntlet to make one attack, alternating left / right.
      defence: {
        shieldRadius: 215,   // bullets this close to your ship are blocked in defence
        blockRadius: 95,     // bullets this close to a gauntlet are blocked
        interceptRange: 260, // gauntlets fly out to meet incoming bullets / enemies this far away
        swatRange: 170       // enemies that get this close are punched away
      }
    }
  };

  // HEAVENLY DAMNATION (Ganesh). 1 = Heaven's Charm. 2 and 3 only work while the charm is up.
  ABILITIES.heavenly = {
    name: "HEAVENLY DAMNATION",
    charm: {                 // key 1: a holy aura; incoming aircraft may switch sides for good
      name: "HEAVEN'S CHARM",
      duration: 30,          // seconds the aura lasts
      cooldown: 15,          // seconds before it can be used again (counted from when it ends)
      auraRadius: 52,        // size of the aura (about twice the ship)
      convertChance: 0.15,   // chance each incoming aircraft joins you (rolled once per aircraft)
      allyTime: 7,           // seconds allies keep fighting after Heaven's Charm ends, then they fly off
      maxAllies: 6,          // most allies flying with you at once
      allyFireGap: 0.42,     // seconds between an ally's shots
      allyDamage: 0.7        // ally bullet damage, as a share of your own bullet damage
    },
    rods: {                  // key 2: lightning arrows rain down at 45°
      name: "RODS FROM GOD",
      perSecond: 30,         // arrows per second
      time: 4,               // seconds of rain
      cooldown: 10,          // seconds before it can be used again (after the rain stops)
      speed: 1900,           // arrow speed (they fly left → right on screen)
      chainTargets: 2,       // enemies the lightning jumps to from a direct hit
      chainRange: 190,       // how far it can jump
      chainDamage: 0.35,     // share of an enemy's full health a jump takes away
      bossDamage: 5          // damage when an arrow hits a boss directly
    },
    freedom: {               // key 3: the airstrike
      name: "FREEDOM",
      // once per Heaven's Charm (like Ex Machina's missile barrage): no cooldown, it comes back with the next charm
      b2: 18, f22: 27, a10: 15,        // how many of each plane
      b2Bombs: 3, f22Missiles: 3,      // bombs per B-2, missiles per F-22 (the A-10s strafe with their gun)
      bombDamage: 4, bombBlast: 100,   // per bomb (damage grows with the wave)
      missileDamage: 1.75, missileBlast: 55,
      gunDamage: 0.4, gunRate: 32,     // A-10 rounds: damage and rounds per second
      speed: { b2: 656, f22: 1094, a10: 875 },     // pixels per second
      maxOnScreen: 7,        // most strike planes in the air at once (the rest wait their turn)
      hp: { b2: 8, f22: 3, a10: 5 },   // hits from enemy bullets before a plane goes down
      enemyAim: 0.6,         // while planes are up, chance an enemy shot is aimed at a plane instead of you
      flybyEvery: 2          // one flyby sound for every 2 jets (B-2s are silent)
    }
  };

  // ╔══════════════════════════════════════════════════════════════════╗
  // ║  6) CAMERA  — shake and lean. 0 turns a part off; 2 = double.      ║
  // ╚══════════════════════════════════════════════════════════════════╝
  const CAMERA = {
    shake: 1,             // overall shake strength
    shakeMax: 14,         // biggest shake movement (pixels)
    shakeTurn: 0.03,      // biggest shake rotation (radians)
    shakeSpeed: 16,       // how fast the shake wobbles (lower = smoother, higher = buzzier)
    recover: 1.7,         // how fast the shaking calms down
    tilt: 0.04,           // lean when moving sideways (radians)
    pitch: 1,             // forward / backward effect strength
    pitchZoom: 0.03,      // zooms in a little flying forward, out when backing off
    pitchSquash: 0.035,   // flattens the view a touch, like the camera tipping forward
    lookAhead: 22,        // camera slides ahead of where you're flying (pixels)
    boostZoom: -0.035,    // zooms out while boosting (feels faster)
    baseZoom: 1.06,       // normal zoom (keep above 1 so tilting never shows the edges)
    follow: 5,            // how quickly the camera catches up (higher = snappier)
    // shake added by EX MACHINA moments (0-1 each; 1 = maximum violence)
    // FREEDOM: the whole camera shakes this many times harder while the strike is on (on top of the hits below)
    freedomIntensity: 2.2,
    freedomShake: { call: 1, bomb: 0.7, missile: 0.3, strafe: 2.5, planeDown: 0.5 },   // strafe = per second of A-10 gunfire
    abilityShake: { summon: 0.75, grab: 0.45, throw: 0.7, impact: 0.85, ram: 0.3, punch: 0.4, barrage: 0.95, missile: 0.07 }
  };
  // ════════════════════════════════════════════════════════════════════

  const W = 540;                  // the playfield, always measured "upright" (W across)
  let H = 900;                    // ...and H along. On phones in landscape H stretches to fit the screen shape.
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const GUNS = [null, [[0, 0]], [[-9, 0], [9, 0]], [[0, 0], [-7, -9], [7, 9]], [[-9, 0], [9, 0], [-12, -13], [12, 13]], [[0, 0], [-9, -6], [9, 6], [-14, -16], [14, 16]]];
  const ETYPE = {
    drifter: { hp: 2, score: 100, color: "#2f7bff" },
    weaver:  { hp: 3, score: 150, color: "#2bd96b" },
    jet:     { hp: 2, score: 120, color: "#33e1ff" },
    diver:   { hp: 3, score: 200, color: "#ffd23f" },
    gunner:  { hp: 7, score: 300, color: "#ff3b3b" },
    escort:  { hp: 3, score: 150, color: "#ff4fd8" }
  };
  const JET = ["....ddd....", "....dcd....", "d...dcd...d", "dd.ddcdd.dd", "kkkkkckkkkk", ".kkkkckkkk.", "...kkckk...", "....kck....", "....rrr....", ".....r....."];
  const JET_COLS = { k: "#c9cff5", d: "#4b5490", c: "#33e1ff", r: "#ff3b3b" };
  // FREEDOM airstrike planes, seen from above, nose up. Halves are mirrored so they stay symmetric.
  const mirror = (half) => half.map((l) => l + l.slice(0, -1).split("").reverse().join(""));
  const B2_ART = (() => {                    // flying wing: straight leading edges, sawtooth trailing edge
    const half = 16, bottom = [10, 10, 9, 8, 7, 8, 9, 10, 9, 8, 7, 7, 8, 8, 8, 8, 8], rows = [];
    for (let r = 0; r <= 10; r++) {
      let row = "";
      for (let x = 0; x <= half * 2; x++) {
        const d = Math.abs(x - half), top = Math.ceil(d / 2), bot = bottom[d];
        let ch = r >= top && r <= bot ? (r === top || r === bot ? "e" : "g") : ".";
        if (d <= 1 && (r === 2 || r === 3)) ch = "c";
        if ((d === 3 || d === 4) && r >= 3 && r <= 5) ch = "l";
        row += ch;
      }
      rows.push(row);
    }
    return rows;
  })();
  const B2_COLS = { g: "#4a5068", e: "#7c84a3", c: "#9fd8ff", l: "#5f6683" };
  const F22_ART = mirror([".......n", ".......g", "......gg", "......gb", "......gb", ".....ggg", "....lggg", "...lgggg", "..lggggg", ".lgggggg",
    "lggggggg", "dggggggg", ".ddggggg", "...dgggg", "...lgggg", "..lggdgg", ".lgggdgg", ".dd..ggg", "......xx"]);
  const F22_COLS = { n: "#5b6178", g: "#9aa2b8", l: "#c9cff5", d: "#6b7390", b: "#e0b84a", x: "#ffb347" };
  const A10_ART = mirror([".........n", ".........g", "........gg", "........gb", "........gg", "lggggggggg", "gggggggggg", "dddddddggg",
    "........gg", "......eegg", "......eegg", "......eggg", "........gg", "....lgdggg", "....lddggg", "....l....g"]);
  const A10_COLS = { n: "#2a2d3a", g: "#a3abb9", l: "#d6dbe8", d: "#747c90", b: "#9fd8ff", e: "#4b5163" };
  const PLANES = { b2: { art: B2_ART, cols: B2_COLS, size: 4 }, f22: { art: F22_ART, cols: F22_COLS, size: 3 }, a10: { art: A10_ART, cols: A10_COLS, size: 3 } };
  const HOLY_JET = { k: "#fffbe6", d: "#ffd23f", c: "#ffffff", r: "#ffb347" };   // an enemy jet that switched sides

  ARCADE_GAMES.shooter = {
    w: W, h: H, PILOTS, STAT, ABILITIES,
    dims: (o) => (o && o.landscape ? { w: o.length || 900, h: W } : { w: W, h: 900 }),
    touch: [{ key: "Shift", label: "BOOST", side: "right" }],
    joystick: true,          // phones get a fixed joystick to fly
    touchFor: (f) => {
      const ab = ABILITIES[(PILOTS[f.key] || {}).ability];
      const pads = [{ stick: true, side: "left" }, { key: "Shift", label: "BOOST", side: "right", big: true }];
      if (ab) {
        pads.push({ key: "1", label: ab.charm ? "CHARM" : ab.name, side: "right" });
        if (ab.barrage) pads.push({ key: "2", label: "BARRAGE", side: "right" });
        if (ab.tear) pads.push({ key: "3", label: "TEAR", side: "right" });
        if (ab.defence) pads.push({ key: "z", label: "ATTACK", side: "right" });
        if (ab.rods) pads.push({ key: "2", label: "RODS", side: "right" });
        if (ab.freedom) pads.push({ key: "3", label: "FREEDOM", side: "right" });
      }
      return pads;
    },
    create(cv, api) {
      const ctx = cv.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      const { SFX, friend, FRIENDS, pixelFace, drawArt: drawArtSlow, ART, PAL, font, pad } = api;
      // ---------- Speed: ready-made images ----------
      // Pixel art is drawn square by square ONCE into a small image, then that image is reused every frame.
      const artCache = new WeakMap();
      function artImage(map, size, colors) {
        let byCol = artCache.get(map); if (!byCol) artCache.set(map, (byCol = new WeakMap()));
        let bySize = byCol.get(colors); if (!bySize) byCol.set(colors, (bySize = {}));
        if (!bySize[size]) {
          const c = document.createElement("canvas");
          c.width = Math.max(...map.map((r) => r.length)) * size; c.height = map.length * size;
          drawArtSlow(c.getContext("2d"), map, 0, 0, size, colors);
          bySize[size] = c;
        }
        return bySize[size];
      }
      const drawArt = (g, map, x, y, size, colors = PAL) => g.drawImage(artImage(map, size, colors), x, y);
      // a canvas to draw into once (scale = extra sharpness when it gets zoomed)
      function makeImage(w, h, fn) { const c = document.createElement("canvas"); c.width = Math.ceil(w); c.height = Math.ceil(h); fn(c.getContext("2d")); return c; }
      const MAX_PARTS = 260;                     // most particles on screen at once (phones choke on more)
      // particles are reused: a dead one goes back in the spare pile instead of being thrown away
      const spareParts = [];
      function addPart(x, y, vx, vy, life, max, c, s) {
        if (S.parts.length >= MAX_PARTS) return;
        const q = spareParts.pop() || {};
        q.x = x; q.y = y; q.vx = vx; q.vy = vy; q.life = life; q.max = max; q.c = c; q.s = s;
        S.parts.push(q);
      }
      // colour sets used every frame (made once, not per particle)
      const C_THRUST = ["#ff8a1f", "#ffd23f", friend.color], C_BOOST = ["#ffffff", "#33e1ff", friend.color];
      const C_FLAME = ["#ff8a1f", "#ffd23f", "#ff3b3b", "#9fd8ff"], C_THROWN = ["#ffffff", "#ff8a1f", "#ffd23f", "#4b5490"], C_SMOKE = ["#c9cff5", "#8d96c9", "#ff8a1f"];
      const C_SHIELD = ["#33e1ff", "#fff"], C_BLOCK_DEF = ["#ffffff", "#5b7cff"], C_BLOCK_ATK = ["#ffffff", "#ff3b3b"], SMALL = [2, 4], MID = [3, 7], BIG = [3, 8];
      // pick a random thing from a list that passes a test, without building a new list
      function pickWhere(list, ok) { let n = 0, got = null; for (const o of list) if (ok(o) && Math.random() * ++n < 1) got = o; return got; }
      const UPG_KEYS = Object.keys(UPGRADES);
      const TMP_HUD = [["spread", "G", "#2bd96b"], ["dmg", "2X", "#ffd23f"], ["rapid", "R", "#b18cff"], ["shield", "S", "#33e1ff"]];
      // remove dead things from a list without building a new list every frame
      function prune(list, keep) { let j = 0; for (let i = 0; i < list.length; i++) if (keep(list[i])) list[j++] = list[i]; list.length = j; return list; }
      H = api.landscape && api.fieldLength ? api.fieldLength : 900;          // longer playfield on wide phone screens
      const LAND = !!api.landscape;
      let SW = LAND ? H : W, SH = LAND ? W : H;   // screen size (landscape length can change mid-game)
      const haptic = (k) => api.haptic && api.haptic(k);
      const ps = PILOTS[friend.key] || { attack: 5, health: 5, speed: 5, boost: 5, accuracy: 5 };
      const ST = { dmg: STAT.damage(ps.attack), hp: STAT.maxHp(ps.health), spd: STAT.speed(ps.speed), tank: STAT.boostTank(ps.boost ?? ps.fuel ?? 5), spread: STAT.spread(ps.accuracy) };
      // where the ship may fly (keeps it clear of the HUD in each orientation)
      const makeBound = () => (LAND ? { x0: 84, x1: W - 80, y0: Math.max(Math.round(H * 0.37), 340), y1: H - 36 } : { x0: 24, x1: W - 24, y0: 130, y1: H - 76 });
      let BOUND = makeBound();
      // enemies are squeezed into the part of the field the HUD doesn't cover (matters in landscape)
      const LANE = LAND ? { x0: 92, x1: W - 82 } : { x0: 0, x1: W };
      const LK = (LANE.x1 - LANE.x0) / W, X = (v) => LANE.x0 + v * LK;
      const AB = ps.ability === "exMachina" ? ABILITIES.exMachina : null;   // Vinendder's gauntlets
      const HV = ps.ability === "heavenly" ? ABILITIES.heavenly : null;     // Ganesh's Heavenly Damnation
      if (HV && api.loadSounds) api.loadSounds("heavenly");                // his airstrike sounds are only loaded when he flies
      const allFaces = [];
      FRIENDS.forEach((f) => (f.img || []).forEach((img) => allFaces.push({ img, f })));
      const pilot = pixelFace(friend.img[0], 20);
      const shipCols = Object.assign({}, PAL, { b: friend.color });
      const escortCols = Object.assign({}, JET_COLS, { k: "#ffb3f0", c: "#ff4fd8" });

      const layers = [0.25, 0.55, 1].map((sp, i) => Array.from({ length: [70, 40, 22][i] }, () => ({ x: rnd(-60, W + 60), y: rnd(0, H), sp, s: i + 1 })));
      const nebulas = Array.from({ length: 3 }, () => ({ x: rnd(0, W), y: rnd(-H, H), r: rnd(140, 260), c: pick(["255,79,216", "47,123,255", "123,59,255"]) }));
      let S, raf = 0, last = 0, paused = false, running = false;
      const keys = {}, ptr = { on: false, x: 0, y: 0 };

      function reset() {
        S = {
          t: 0, score: 0, wave: 0, state: "break", stateT: 1.6, queue: [], spawnT: 0, lastBoss: null,
          perm: { gun: 1, dmg: 0, rate: 0, hp: 0, spd: 0, tank: 0, magnet: 0, luck: 0 },
          tmp: { spread: 0, dmg: 0, rapid: 0, shield: 0 },
          p: { x: W / 2, y: LAND ? H - 120 : H - 150, vx: 0, vy: 0, hp: ST.hp, lives: 3, inv: 2, fire: 0, shots: 0, dead: 0, boost: ST.tank, boostWait: 0, boosting: false, flash: 0, bank: 0 },
          bullets: [], eb: [], enemies: [], bosses: [], items: [], parts: [], rings: [], texts: [], lines: [],
          cam: { trauma: 0, tilt: 0, pitch: 0, kx: 0, ky: 0, n: { x: 0, y: 0, r: 0, tx: 0, ty: 0, tr: 0, t: 0 } }, flash: 0, flashC: "#fff", slow: 0, hitSnd: 0, combo: 0, comboT: 0, killBuzz: 0,
          banner: null, warnT: 0, over: false,
          ab: { on: 0, cd: 0, open: 0, missiles: 0, fireT: 0, used2: false, finger: 0, padT: 0,
                arms: [newArm(-1), newArm(1)], thrown: [], rockets: [], debris: [], stats: { grabs: 0, throws: 0, hits: 0, tears: 0, rips: 0, strikes: 0 }, stance: "defence", nextArm: 0, tearCd: 0, tearing: null },
          hv: newHv(),
          planet: { x: rnd(80, W - 80), y: -200, r: rnd(60, 110), c: pick(["#7b3bff", "#ff4fd8", "#2f7bff"]) }
        };
      }
      // ---- numbers that combine pilot stats + permanent upgrades + temporary pickups ----
      const maxHp = () => ST.hp + S.perm.hp;
      const tankSize = () => ST.tank * (1 + 0.3 * S.perm.tank);
      const gunLevel = () => Math.min(5, S.perm.gun + (S.tmp.spread > 0 ? 2 : 0));
      const bulletDmg = () => ST.dmg * (1 + 0.2 * S.perm.dmg) * (S.tmp.dmg > 0 ? 2 : 1);
      const fireGap = () => 0.14 / (1 + 0.15 * S.perm.rate) * (S.tmp.rapid > 0 ? 0.55 : 1);
      const topSpeed = () => ST.spd * (1 + 0.1 * S.perm.spd);
      const reach = () => 38 * (1 + 0.6 * S.perm.magnet);

      // ---------- Camera + effects ----------
      const shake = (amt, kx = 0, ky = 0) => { S.cam.trauma = Math.min(1, S.cam.trauma + amt); S.cam.kx += kx; S.cam.ky += ky; };
      function boom(x, y, colors, n = 18, sp = 260, size = MID) {
        for (let i = 0; i < n && S.parts.length < 600; i++) {
          const a = rnd(0, Math.PI * 2), v = rnd(sp * 0.2, sp);
          addPart(x, y, Math.cos(a) * v, Math.sin(a) * v, rnd(0.3, 0.9), 0.9, pick(colors), Math.floor(rnd(size[0], size[1])));
        }
      }
      const ring = (x, y, max, c = "#fff", life = 0.45) => { if (S.rings.length < 24) S.rings.push({ x, y, r: 6, max, c, life, total: life }); };
      const say = (txt, x, y, c = "#ffd23f", size = 12) => { if (S.texts.length < 14) S.texts.push({ txt, x, y, c, size, life: 1.2 }); };
      const banner = (text, sub, c = "#ffd23f", time = 2.4) => (S.banner = { text, sub, c, t: 0, time });

      // ---------- Enemies ----------
      const waveHp = () => 1 + (S.wave - 1) * WAVES.hpPerWave;
      const waveSpd = () => 1 + (S.wave - 1) * WAVES.speedPerWave;
      const waveFire = () => 1 + (S.wave - 1) * WAVES.firePerWave;
      function enemy(type, x, y, extra = {}) {
        const T = ETYPE[type], face = pick(allFaces);
        const e = Object.assign({
          type, x, y, r: type === "jet" || type === "escort" ? 22 : 26, hp: Math.ceil(T.hp * waveHp()), score: T.score, color: T.color,
          sprite: type === "jet" || type === "escort" ? null : pixelFace(face.img, 20), t: 0, hit: 0, fire: rnd(0.8, 1.8), bx: x, phase: 0, ty: rnd(130, 280),
          vy: rnd(110, 160) * waveSpd()
        }, extra);
        e.maxHp = e.hp;
        S.enemies.push(e);
        return e;
      }
      function spawnGroup(g) {
        const sp = waveSpd();
        if (g.type === "drifter") {
          if (g.form === "vee") { const c = X(rnd(150, W - 150)); for (let i = 0; i < g.n; i++) enemy("drifter", c + (i - (g.n - 1) / 2) * 56 * LK, -40 - Math.abs(i - (g.n - 1) / 2) * 55); }
          else for (let i = 0; i < g.n; i++) enemy("drifter", X(70 + i * ((W - 140) / Math.max(1, g.n - 1))), -40 - (i % 2) * 50);
        } else if (g.type === "weaver") for (let i = 0; i < g.n; i++) enemy("weaver", X(rnd(120, W - 120)), -40 - i * 90, { amp: rnd(60, 120) * LK, fq: rnd(1.6, 2.8) });
        else if (g.type === "jet") {
          const side = Math.random() < 0.5 ? -1 : 1, y0 = rnd(80, 260);
          for (let i = 0; i < g.n; i++) enemy("jet", side < 0 ? -40 - i * 60 : W + 40 + i * 60, y0 + i * 18, { vx: -side * rnd(230, 290) * sp, vy: 30 * sp, dip: rnd(30, 70), fired: false });
        } else if (g.type === "diver") for (let i = 0; i < g.n; i++) enemy("diver", X(rnd(60, W - 60)), -40 - i * 70);
        else if (g.type === "gunner") for (let i = 0; i < g.n; i++) enemy("gunner", X(rnd(100, W - 100)), -50 - i * 90);
      }
      function buildWave(w) {
        // grows by extraPerWave each wave (but always at least minExtra more than the wave before);
        // after maxEnemies it keeps growing by minExtra per wave
        const grow = (k) => Math.round(WAVES.firstEnemies + (k - 1) * Math.max(WAVES.minExtra, WAVES.extraPerWave));
        let n = WAVES.firstEnemies;
        for (let k = 2; k <= w; k++) n = Math.max(n + WAVES.minExtra, Math.min(WAVES.maxEnemies, grow(k)));
        const types = Object.keys(WAVES.unlock).filter((k) => w >= WAVES.unlock[k]);
        const weight = { drifter: 4, weaver: 3, jet: 3, diver: 2, gunner: 1 + w / 10 };   // mix of enemy types
        const q = []; let left = n;
        while (left > 0) {
          let r = Math.random() * types.reduce((s, k) => s + weight[k], 0), type = types[0];
          for (const k of types) { r -= weight[k]; if (r <= 0) { type = k; break; } }
          const size = { drifter: [3, 5], weaver: [2, 3], jet: [3, 4], diver: [1, 2], gunner: [1, 1 + (w > 20 ? 1 : 0)] }[type];
          const g = { type, n: Math.min(left, Math.floor(rnd(size[0], size[1] + 1))), form: Math.random() < 0.5 ? "vee" : "line" };
          q.push(g); left -= g.n;
        }
        return q;
      }

      // ---------- Bosses ----------
      function startBossWave(triple) {
        const round = Math.floor(S.wave / WAVES.bossEvery) || 1;
        const baseHp = WAVES.bossHp * (1 + (round - 1) * WAVES.bossHpGrowth) * (1 + Math.floor(S.wave / 50) * 0.5);
        const list = triple ? FRIENDS.slice() : [pick(FRIENDS.filter((f) => f !== S.lastBoss)) || FRIENDS[0]];
        if (!triple) S.lastBoss = list[0];
        list.forEach((f, i) => {
          const hp = Math.round(baseHp * (triple ? WAVES.tripleBossHp : 1));
          const B = { f, x: X(triple ? W * (0.2 + i * 0.3) : W / 2), y: -170 - i * 40, homeX: X(triple ? W * (0.2 + i * 0.3) : W / 2), ty: triple ? 235 + (i % 2) * 60 : 200,
                      r: triple ? 58 : 78, hp, maxHp: hp, sprite: pixelFace(f.img[0], 36), name: "MEGA " + f.name.toUpperCase(), color: f.color,
                      t: i * 1.7, phase: i % 4, phaseT: 0, fire: 1.5 + i * 0.4, spin: 0, hit: 0, dying: 0, amp: (triple ? 45 : 150) * LK, escortT: 0, round,
                      escortMax: triple ? WAVES.tripleEscorts : WAVES.escorts, ring: triple ? 46 : 70 };
          S.bosses.push(B);
          for (let k = 0; k < B.escortMax; k++) addEscort(B, (k / B.escortMax) * Math.PI * 2);
        });
        S.warnT = 2.6; SFX.warn(); haptic("boss");
        banner(triple ? "ALL THREE!" : list[0].name.toUpperCase() + " ATTACKS", triple ? "THE FINAL SHOWDOWN · WAVE " + S.wave : "BOSS WAVE " + S.wave, "#ff3b3b", 3);
      }
      function addEscort(B, ang) {
        enemy("escort", B.x, B.y, { boss: B, ang, rad: B.r + B.ring, hp: Math.ceil(ETYPE.escort.hp * waveHp()), fire: rnd(1.5, 3.5) });
      }

      // ---------- Waves + permanent upgrades ----------
      function nextWave() {
        S.wave++;
        const triple = S.wave % WAVES.allBossesEvery === 0, boss = triple || S.wave % WAVES.bossEvery === 0;
        S.state = "fight";
        if (boss) { S.queue = buildWave(Math.max(1, S.wave - 8)).slice(0, 2); startBossWave(triple); }
        else { S.queue = buildWave(S.wave); banner("WAVE " + S.wave, S.wave === 1 ? "GOOD LUCK, " + friend.name.toUpperCase() : (WAVES.bossEvery - (S.wave % WAVES.bossEvery)) + " TO THE BOSS", "#ffd23f", 2); }
        S.spawnT = 1.2;
      }
      function waveCleared() {
        const bonus = WAVES.clearBonus * S.wave;
        S.score += bonus; S.state = "break"; S.stateT = WAVES.breakTime;
        S.p.boost = tankSize();
        banner("WAVE " + S.wave + " CLEAR", "+" + bonus + " · BOOST REFILLED", "#2bd96b", 2.2);
        SFX.power();
        if (S.wave % WAVES.upgradeEvery === 0) offerUpgrade();
      }
      function offerUpgrade() {
        const open = Object.keys(UPGRADES).filter((k) => (k === "gun" ? S.perm.gun - 1 : S.perm[k]) < UPGRADES[k].max);
        if (!open.length) return;
        const choices = [];
        while (choices.length < Math.min(3, open.length)) { const k = pick(open); if (!choices.includes(k)) choices.push(k); }
        const cards = choices.map((k) => {
          const lv = k === "gun" ? S.perm.gun - 1 : S.perm[k];
          return Object.assign({ id: k, level: lv, max: UPGRADES[k].max }, UPGRADES[k]);
        });
        S.state = "choose"; keys.boost = false; ptr.on = false;
        const done = (id) => { applyUpgrade(id || choices[0]); S.state = "break"; S.stateT = 1.2; last = performance.now(); };
        if (api.choose) api.choose({ title: "UPGRADE!", sub: "WAVE " + S.wave + " CLEAR · PICK ONE · YOU KEEP IT ALL GAME", cards }).then(done);
        else done(pick(choices));
      }
      function applyUpgrade(id) {
        const U = UPGRADES[id];
        if (id === "gun") S.perm.gun++; else S.perm[id]++;
        if (id === "hp") S.p.hp = maxHp();
        if (id === "tank") S.p.boost = tankSize();
        SFX.power(); haptic("pick");
        ring(S.p.x, S.p.y, 120, U.color, 0.7); boom(S.p.x, S.p.y, [U.color, "#fff"], 30, 260);
        say(U.name + "!", clamp(S.p.x - 80, 10, W - 220), S.p.y - 50, U.color, 12);
      }

      function dropItem(x, y, kind) {
        if (!kind) {
          let r = Math.random() * Object.values(POWER).reduce((s, P) => s + P.weight, 0);
          for (const k in POWER) { r -= POWER[k].weight; if (r <= 0) { kind = k; break; } }
          kind = kind || "spread";
        }
        S.items.push({ kind, x, y, t: 0 });
      }

      // ---------- Player ----------
      function hurt(fromX) {
        const p = S.p;
        if (p.inv > 0 || S.tmp.shield > 0 || p.dead) return;
        p.hp--; p.inv = 1.3; p.flash = 0.2; S.flash = 0.22; S.flashC = "#ff3b3b"; SFX.hurt(); haptic("hit");
        shake(0.45, (p.x - (fromX ?? p.x)) * 0.08, 6);
        boom(p.x, p.y, ["#ff3b3b", "#ffd23f", "#fff"], 14, 220);
        S.combo = 0;
        if (p.hp <= 0) {
          p.lives--; SFX.big(); shake(0.9); haptic("boss");
          boom(p.x, p.y, ["#ff3b3b", "#ffd23f", "#fff", friend.color, "#ff8a1f"], 80, 440, [3, 9]); ring(p.x, p.y, 160, "#ffd23f", 0.7);
          if (p.lives <= 0) { p.dead = 0.001; return; }
          // losing a life wipes temporary pickups, but permanent upgrades stay
          for (const k in S.tmp) S.tmp[k] = 0;
          p.hp = maxHp(); p.inv = 2.6; p.boost = tankSize();
          say("LIFE LOST", W / 2 - 60, H / 2, "#ff3b3b", 16);
        }
      }
      function power(kind, x, y) {
        const p = S.p, P = POWER[kind];
        SFX.power(); haptic("pick"); boom(x, y, [P.color, "#fff"], 16, 200); ring(x, y, 60, P.color, 0.4);
        if (TEMP_TIME[kind]) S.tmp[kind] = Math.max(S.tmp[kind], 0) + TEMP_TIME[kind] * (S.tmp[kind] > 0 ? 0.6 : 1);   // stacking extends the timer
        if (kind === "life") p.lives = Math.min(9, p.lives + 1);
        if (kind === "heal") { if (p.hp >= maxHp()) S.score += 250; p.hp = maxHp(); }
        if (kind === "boost") p.boost = tankSize();
        say(P.text, clamp(x - 70, 10, W - 200), y - 10, P.color);
      }
      function kill(e, quiet) {      // quiet = destroyed by the gauntlets (they play their own impact sound)
        S.combo++; S.comboT = 1.8;
        const mult = Math.min(4, 1 + Math.floor(S.combo / 5) * 0.5);
        const pts = Math.round(e.score * mult);
        S.score += pts; if (!quiet && !(api.sound && api.sound("explode"))) SFX.boom(); shake(0.12);
        if (S.killBuzz <= 0) { haptic("kill"); S.killBuzz = 0.08; }
        boom(e.x, e.y, [e.color, "#ffd23f", "#fff", "#ff8a1f"], 22, 280); ring(e.x, e.y, 46, e.color);
        say("+" + pts, e.x - 20, e.y, mult > 1 ? "#ffd23f" : "#fff", 10);
        const chance = (e.type === "gunner" ? DROP_CHANCE.gunner : e.type === "escort" ? DROP_CHANCE.escort : DROP_CHANCE.normal) * (1 + 0.3 * S.perm.luck);
        if (Math.random() < chance) dropItem(e.x, e.y);
      }
      function shoot() {
        const p = S.p, v = 980, dmg = bulletDmg(), big = S.tmp.dmg > 0 || S.perm.dmg >= 3;
        GUNS[gunLevel()].forEach(([dx, deg]) => {
          const a = (deg + rnd(-ST.spread, ST.spread)) * Math.PI / 180;
          S.bullets.push({ x: p.x + dx, y: p.y - 26, vx: Math.sin(a) * v + p.vx * 0.15, vy: -Math.cos(a) * v, dmg, big });
        });
        p.flash = 0.05;
        if (p.shots++ % 2 === 0) SFX.shoot();
      }
      const aimAt = (x, y, sp) => {
        let tx = S.p.x, ty = S.p.y;
        if (HV && S.hv.planes.length && Math.random() < HF.enemyAim) {     // a FREEDOM plane in view? shoot at it (leading it)
          const pl = pickWhere(S.hv.planes, (o) => !o.gone && o.y > 0 && o.y < H);
          if (pl) { const t = Math.hypot(pl.x - x, pl.y - y) / sp; tx = pl.x; ty = pl.y + pl.vy * t; }
        }
        const a = Math.atan2(ty - y, tx - x); return [Math.cos(a) * sp, Math.sin(a) * sp];
      };
      const ebullet = (x, y, vx, vy, c = "#ff4fd8") => S.eb.push({ x, y, vx, vy, c });

      // ---------- Input (in landscape, screen directions are turned to match the sideways playfield) ----------
      const KEYMAP = LAND
        ? { arrowright: "u", d: "u", arrowleft: "d", a: "d", arrowup: "l", w: "l", arrowdown: "r", s: "r" }
        : { arrowup: "u", w: "u", arrowdown: "d", s: "d", arrowleft: "l", a: "l", arrowright: "r", d: "r" };
      const onKey = (e) => {
        const k = e.key.toLowerCase(), on = e.type === "keydown";
        if (KEYMAP[k]) keys[KEYMAP[k]] = on;
        if (k === "shift") keys.boost = on;
        if (HV && on && !e.repeat) { if (k === "1") activateCharm(); if (k === "2") startRods(); if (k === "3") startFreedom(); }
        if (on && !e.repeat && k === "1") activateAbility();
        if (on && !e.repeat && k === "2") startBarrage();
        if (on && !e.repeat && k === "3") startTear();
        if (on && !e.repeat && k === "z") strike();
      };
      const toField = (e) => {
        const r = cv.getBoundingClientRect(), sx = (e.clientX - r.left) * (SW / r.width), sy = (e.clientY - r.top) * (SH / r.height);
        return LAND ? { x: sy, y: H - sx } : { x: sx, y: sy };
      };
      // one finger steers; another finger can hold BOOST at the same time
      const onDown = (e) => { if (!running || paused) return; if (api.stick && e.pointerType !== "mouse") return; e.preventDefault(); cv.setPointerCapture?.(e.pointerId); ptr.on = true; ptr.id = e.pointerId; ptr.touch = e.pointerType !== "mouse"; Object.assign(ptr, toField(e)); };
      const onMove = (e) => { if (ptr.on && e.pointerId === ptr.id) Object.assign(ptr, toField(e)); };
      const onUp = (e) => { if (e.pointerId === ptr.id) ptr.on = false; };

      // ---------- Update ----------
      function update(realDt) {
        if (S.slow > 0) S.slow -= realDt;
        const dt = realDt * (S.slow > 0 ? 0.3 : 1);
        const p = S.p, cam = S.cam;
        // camera shake: smooth random wobble whose size depends on "trauma" (built up by hits and explosions)
        cam.trauma = Math.max(0, cam.trauma - realDt * CAMERA.recover);
        cam.extra = HV && S.hv.frT >= 0 ? CAMERA.freedomIntensity - 1 : Math.max(0, (cam.extra || 0) - realDt * 2);   // FREEDOM: everything shakes harder
        const kd = Math.pow(0.004, realDt); cam.kx *= kd; cam.ky *= kd;
        const N = cam.n; N.t -= realDt;
        if (N.t <= 0) { N.t = 1 / Math.max(1, CAMERA.shakeSpeed); N.tx = rnd(-1, 1); N.ty = rnd(-1, 1); N.tr = rnd(-1, 1); }
        const nf = Math.min(1, realDt * Math.max(1, CAMERA.shakeSpeed) * 2.2);
        N.x += (N.tx - N.x) * nf; N.y += (N.ty - N.y) * nf; N.r += (N.tr - N.r) * nf;
        S.flash = Math.max(0, S.flash - realDt); S.killBuzz -= realDt;
        const scroll = p.boosting ? 1.8 : 1;
        layers.forEach((l) => l.forEach((s) => { s.y += s.sp * 170 * scroll * dt; if (s.y > H) { s.y = -2; s.x = rnd(-60, W + 60); } }));
        nebulas.forEach((n) => { n.y += 18 * scroll * dt; if (n.y - n.r > H) { n.y = -n.r - rnd(0, 400); n.x = rnd(0, W); } });
        S.planet.y += 14 * dt; if (S.planet.y - S.planet.r > H) S.planet = { x: rnd(80, W - 80), y: -S.planet.r - 300, r: rnd(60, 110), c: pick(["#7b3bff", "#ff4fd8", "#2f7bff", "#2bd96b"]) };
        S.parts.forEach((q) => { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.97; q.vy *= 0.97; q.life -= dt; });
        prune(S.parts, (q) => q.life > 0 || (spareParts.push(q), false));
        S.rings.forEach((r) => { r.life -= dt; r.r += (r.max - r.r) * Math.min(1, dt * 10); });
        prune(S.rings, (r) => r.life > 0);
        S.lines.forEach((l) => { l.y += 1400 * dt; l.life -= dt; });
        prune(S.lines, (l) => l.life > 0);
        S.texts.forEach((t) => { t.y -= 36 * dt; t.life -= dt; });
        prune(S.texts, (t) => t.life > 0);
        if (S.banner) { S.banner.t += realDt; if (S.banner.t > S.banner.time) S.banner = null; }
        S.comboT -= dt; if (S.comboT <= 0) S.combo = 0;
        if (S.state === "choose") return;                  // waiting for an upgrade to be picked

        // ---- moving the ship (smooth acceleration, BOOST = faster) ----
        if (!p.dead) {
          let tx = 0, ty = 0;
          const mx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), my = (keys.d ? 1 : 0) - (keys.u ? 1 : 0);
          // phone joystick: screen directions turned to match the playfield
          const stk = api.stick && api.stick.active ? (LAND ? [api.stick.y, -api.stick.x] : [api.stick.x, api.stick.y]) : null;
          const wantsMove = !!(mx || my || ptr.on || (stk && Math.hypot(stk[0], stk[1]) > 0.1));
          const wasBoosting = p.boosting;
          p.boosting = !!keys.boost && wantsMove && p.boost > 0 && S.t > 0;
          if (p.boosting && !wasBoosting) { SFX.jump2(); shake(0.12); }
          const top = topSpeed() * (p.boosting ? BOOST.speed : 1);
          if (mx || my) { const l = Math.hypot(mx, my); tx = (mx / l) * top; ty = (my / l) * top; }
          if (stk && Math.hypot(stk[0], stk[1]) > 0.1) { const l = Math.min(1, Math.hypot(stk[0], stk[1])), n = Math.hypot(stk[0], stk[1]); tx = (stk[0] / n) * top * l; ty = (stk[1] / n) * top * l; }
          if (ptr.on) {
            const gx = ptr.x - p.x, gy = ptr.y - (ptr.touch ? 80 : 0) - p.y, l = Math.hypot(gx, gy), want = Math.min(top, l * 9);
            if (l > 0.5) { tx = (gx / l) * want; ty = (gy / l) * want; }
          }
          const acc = Math.min(1, dt * (p.boosting ? 14 : 11));
          p.vx += (tx - p.vx) * acc; p.vy += (ty - p.vy) * acc;
          p.x = clamp(p.x + p.vx * dt, BOUND.x0, BOUND.x1); p.y = clamp(p.y + p.vy * dt, BOUND.y0, BOUND.y1);
          p.bank += (clamp(p.vx / topSpeed(), -1, 1) - p.bank) * Math.min(1, dt * 9);
          // boost tank
          if (p.boosting) { p.boost = Math.max(0, p.boost - dt); p.boostWait = BOOST.delay; if (Math.random() < 0.7) S.lines.push({ x: rnd(0, W), y: rnd(-100, H * 0.6), len: rnd(40, 110), life: 0.35 }); }
          else { p.boostWait -= dt; if (p.boostWait <= 0) p.boost = Math.min(tankSize(), p.boost + BOOST.recharge * dt); }
          // engine trail (hotter and longer while boosting)
          const n = p.boosting ? 3 : 1;
          for (let i = 0; i < n; i++) if (Math.random() < 0.8) addPart(p.x + rnd(-10, 10), p.y + 26, rnd(-20, 20), rnd(160, 260) * (p.boosting ? 1.6 : 1), p.boosting ? 0.4 : 0.25, 0.4, pick(p.boosting ? C_BOOST : C_THRUST), 3);
        }
        // the view leans into sideways turns and pitches with forward / backward motion
        const cf = Math.min(1, realDt * CAMERA.follow);
        cam.tilt += (-p.bank * CAMERA.tilt - cam.tilt) * cf;
        cam.pitch += (clamp(-p.vy / topSpeed(), -1, 1) * CAMERA.pitch - cam.pitch) * cf;

        if (S.t === 0) { S.stateT -= dt; if (S.stateT <= 0) { S.t = 0.001; nextWave(); } return; }
        S.t += dt;
        p.inv = Math.max(0, p.inv - dt); p.flash = Math.max(0, p.flash - dt);
        for (const k in S.tmp) S.tmp[k] = Math.max(0, S.tmp[k] - dt);

        if (!p.dead) { p.fire -= dt; if (p.fire <= 0) { shoot(); p.fire = fireGap(); } }
        else { p.dead += dt; if (p.dead > 1.8 && !S.over) { S.over = true; running = false; api.gameOver(S.score, "REACHED WAVE " + S.wave); } }

        // waves
        if (S.state === "break") { S.stateT -= dt; if (S.stateT <= 0) nextWave(); }
        else {
          S.spawnT -= dt;
          if (S.spawnT <= 0 && S.queue.length) { const g = S.queue.shift(); spawnGroup(g); S.spawnT = Math.max(0.35, WAVES.spawnGap * (1 - Math.min(0.5, S.wave * 0.012))) * g.n; }
          if (!S.queue.length && !S.enemies.length && !S.bosses.length) waveCleared();
        }
        S.warnT = Math.max(0, S.warnT - dt);

        // bullets
        S.bullets.forEach((b) => { b.x += b.vx * dt; b.y += b.vy * dt; });
        prune(S.bullets, (b) => b.y > -30 && b.x > -20 && b.x < W + 20 && !b.gone);
        S.eb.forEach((b) => { b.x += b.vx * dt; b.y += b.vy * dt; });
        prune(S.eb, (b) => b.y < H + 20 && b.y > -60 && b.x > -30 && b.x < W + 30 && !b.gone);
        S.hitSnd -= dt;

        // enemies
        const fireMul = waveFire();
        for (const e of S.enemies) {
          e.t += dt; e.hit = Math.max(0, e.hit - dt);
          if (e.grabbed) continue;                          // held by a robotic hand
          if (e.type === "drifter") e.y += e.vy * dt;
          else if (e.type === "weaver") { e.y += 105 * waveSpd() * dt; e.x = e.bx + Math.sin(e.t * e.fq) * e.amp; }
          else if (e.type === "jet") {
            e.x += e.vx * dt; e.y += e.vy * dt + Math.cos(e.t * 2) * e.dip * dt;
            if (!e.fired && Math.abs(e.x - S.p.x) < 30) { e.fired = true; ebullet(e.x, e.y + 16, 0, 330 * waveSpd(), "#33e1ff"); }
          } else if (e.type === "diver") {
            if (e.phase === 0) { e.y += 220 * dt; if (e.y >= e.ty) { e.phase = 1; e.t = 0; } }
            else if (e.phase === 1) { e.x += Math.sin(e.t * 40) * 1.5; if (e.t > 0.55) { e.phase = 2; [e.vx, e.dvy] = aimAt(e.x, e.y, (440 + S.wave * 6) * waveSpd()); } }
            else { e.x += e.vx * dt; e.y += e.dvy * dt; }
          } else if (e.type === "gunner") {
            if (e.phase === 0) { e.y += 170 * dt; if (e.y >= e.ty) { e.phase = 1; e.t = 0; } }
            else if (e.phase === 1) {
              e.x = clamp(e.bx + Math.sin(e.t * 1.2) * 110 * LK, X(40), X(W - 40));
              e.fire -= dt * fireMul;
              if (e.fire <= 0) {
                const sp = 250 + S.wave * 4, [vx, vy] = aimAt(e.x, e.y, sp);
                ebullet(e.x, e.y + 20, vx, vy, "#ff3b3b");
                if (S.wave >= 10) { ebullet(e.x, e.y + 20, vx * 0.9 - 50, vy, "#ff3b3b"); ebullet(e.x, e.y + 20, vx * 0.9 + 50, vy, "#ff3b3b"); }
                e.fire = 1.6;
              }
              if (e.t > 12) e.phase = 2;
            } else e.y += 150 * dt;
          } else if (e.type === "escort") {
            const B = e.boss;
            if (B && !B.dying && S.bosses.includes(B)) {
              e.ang += 1.1 * dt;
              e.x = B.x + Math.cos(e.ang) * e.rad; e.y = B.y + Math.sin(e.ang) * e.rad * 0.65;
              e.fire -= dt * fireMul;
              if (e.fire <= 0 && B.y > 80) { const [vx, vy] = aimAt(e.x, e.y, 230 + S.wave * 3); ebullet(e.x, e.y, vx, vy, "#ff4fd8"); e.fire = rnd(2.2, 3.6); }
            } else { if (!e.vx) [e.vx, e.dvy] = aimAt(e.x, e.y, 380); e.x += e.vx * dt; e.y += e.dvy * dt; }   // boss gone: they dive at you
          }
          if (e.y > H + 70 || e.x < -120 || e.x > W + 120) e.gone = true;
        }

        // bosses
        for (const B of S.bosses) {
          B.t += dt; B.hit = Math.max(0, B.hit - dt);
          if (B.dying) {
            B.dying += realDt; B.y += 30 * dt;
            if (Math.random() < 0.5) { boom(B.x + rnd(-70, 70), B.y + rnd(-60, 60), [B.color, "#ffd23f", "#fff", "#ff8a1f"], 12, 260); if (Math.random() < 0.25) SFX.boom(); shake(0.08); }
            if (B.dying > 2) {
              boom(B.x, B.y, [B.color, "#ffd23f", "#fff", "#ff8a1f", "#ff3b3b"], 130, 540, [4, 10]); ring(B.x, B.y, 260, "#fff", 0.8); ring(B.x, B.y, 180, B.color, 0.6);
              api.sound && api.sound("bossExplode");
              SFX.big(); shake(1); haptic("boss"); S.flash = 0.45; S.flashC = "#fff";
              const pts = 5000 * B.round * (S.bosses.length > 1 || S.wave % WAVES.allBossesEvery === 0 ? 2 : 1);
              S.score += pts; say(B.name + " DOWN +" + pts, clamp(B.x - 130, 10, W - 280), B.y, "#ffd23f", 12);
              dropItem(B.x - 40, B.y, "spread"); dropItem(B.x + 40, B.y); dropItem(B.x, B.y + 30, "boost");
              B.gone = true;
            }
            continue;
          }
          if (B.y < B.ty) { B.y += 110 * dt; continue; }
          B.x = B.homeX + Math.sin(B.t * 0.7) * B.amp;
          B.phaseT += dt; if (B.phaseT > 4.5) { B.phaseT = 0; B.phase = (B.phase + 1) % 4; }
          let mine = 0; for (const e of S.enemies) if (e.boss === B) mine++;
          if (mine < B.escortMax) { B.escortT += dt; if (B.escortT > WAVES.escortRespawn) { B.escortT = 0; addEscort(B, rnd(0, Math.PI * 2)); } }
          B.fire -= dt * (0.9 + fireMul * 0.1);
          const sp = 220 + B.round * 25;
          if (B.fire <= 0) {
            if (B.phase === 0) { for (let i = -6; i <= 6; i++) { const a = Math.PI / 2 + i * 0.13; ebullet(B.x, B.y + B.r * 0.8, Math.cos(a) * sp, Math.sin(a) * sp); } B.fire = 1.2; }
            else if (B.phase === 1) { for (let k = 0; k < 3; k++) { const [vx, vy] = aimAt(B.x, B.y + B.r * 0.8, sp + 60 + k * 40); ebullet(B.x, B.y + B.r * 0.8, vx, vy, "#ffd23f"); } B.fire = 0.7; }
            else if (B.phase === 2) { B.spin += 0.38; for (let k = 0; k < 2; k++) { const a = B.spin + k * Math.PI; ebullet(B.x, B.y, Math.cos(a) * sp * 0.8, Math.sin(a) * sp * 0.8, "#33e1ff"); } B.fire = 0.1; }
            else { [-B.r * 0.9, B.r * 0.9].forEach((ox) => ebullet(B.x + ox, B.y + 40, rnd(-40, 40), sp * 1.2, "#2bd96b")); B.fire = 0.24; }
            if (S.bosses.length > 1) B.fire *= 1.5;
          }
        }
        if (S.bosses.some((B) => B.gone)) {
          prune(S.bosses, (B) => !B.gone);
          if (!S.bosses.length) { S.slow = 1; banner(S.wave % WAVES.allBossesEvery === 0 ? "LEGENDARY!" : "BOSS DEFEATED", "WAVE " + S.wave, "#2bd96b", 2.4); }
        }

        updateAbility(dt);
        if (HV) updateHeaven(dt);

        // ---- collisions: your bullets ----
        for (const b of S.bullets) {
          for (const e of S.enemies) {
            if (e.gone || d2(b, e) > (e.r + 6) ** 2) continue;
            b.gone = true; e.hp -= b.dmg; e.hit = 0.08;
            if (S.hitSnd <= 0) { SFX.hit(); S.hitSnd = 0.05; }
            boom(b.x, b.y, ["#fff", "#ffd23f"], 3, 120, [2, 4]);
            if (e.hp <= 0) { e.gone = true; kill(e); }
            break;
          }
          if (b.gone) continue;
          for (const B of S.bosses) {
            if (B.dying || B.y < 60 || d2(b, B) > (B.r + 4) ** 2) continue;
            b.gone = true; B.hp -= b.dmg; B.hit = 0.06; boom(b.x, b.y, ["#fff", "#ffd23f"], 2, 120, [2, 4]);
            if (S.hitSnd <= 0) { SFX.hit(); S.hitSnd = 0.06; }
            if (B.hp <= 0) { B.dying = 0.001; SFX.big(); shake(0.6); if (S.bosses.filter((x) => !x.dying).length === 0) S.eb = []; }
            break;
          }
        }
        prune(S.enemies, (e) => !e.gone);

        // ---- collisions: you ----
        if (!p.dead) {
          const shieldR = S.tmp.shield > 0 ? 42 : 0;
          for (const b of S.eb) {
            const dd = d2(b, p);
            if (shieldR && dd < shieldR * shieldR) { b.gone = true; boom(b.x, b.y, C_SHIELD, 3, 100, SMALL); }
            else if (dd < 10 * 10) { b.gone = true; hurt(b.x); }
          }
          for (const e of S.enemies) {
            if (e.grabbed) continue;
            if (d2(e, p) < (e.r + 14) ** 2) {
              if (S.tmp.shield > 0) { e.gone = true; kill(e); }
              else if (p.inv <= 0) { hurt(e.x); e.hp -= 3; if (e.hp <= 0) { e.gone = true; kill(e); } }
            }
          }
          for (const B of S.bosses) if (!B.dying && d2(B, p) < (B.r + 14) ** 2) hurt(B.x);
          const R = reach();
          S.items.forEach((it) => {
            const dd = d2(it, p);
            if (S.perm.magnet && dd < (R * 3) ** 2) { const l = Math.sqrt(dd) || 1; it.x += ((p.x - it.x) / l) * 380 * dt; it.y += ((p.y - it.y) / l) * 380 * dt; }
            if (dd < R * R) { it.gone = true; power(it.kind, it.x, it.y); }
          });
        }
        S.items.forEach((it) => { it.t += dt; it.y += 85 * dt; it.x += Math.sin(it.t * 3) * 40 * dt; if (it.y > H + 30) it.gone = true; });
        prune(S.items, (it) => !it.gone);
      }

      // ---------- Ability: EX MACHINA ----------
      // Two floating robot gauntlets with thrusters. Each is a physics body: thrust pushes it toward a goal,
      // momentum carries it past, and it rotates (with spin) to face where it's flying.
      const PHY = AB ? AB.physics : null, SHK = CAMERA.abilityShake;
      function newArm(side) { return { side, x: 0, y: 0, vx: 0, vy: 0, ang: -Math.PI / 2, av: 0, mode: "hidden", t: 0, u: 0, tgt: null, held: null, grip: 0, thrust: 0, swingIdx: side < 0 ? -1 : 1, recoil: 0 }; }
      const portalPos = () => ({ x: S.p.x, y: S.p.y + 66 });
      const angDiff = (a, b) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const alive = (t) => !!t && (S.enemies.includes(t) ? !t.gone && !t.grabbed : S.bosses.includes(t) && !t.dying);
      const isBoss = (t) => S.bosses.includes(t);
      const fistPos = (a, ahead = 46) => ({ x: a.x + Math.cos(a.ang) * ahead * AB.size, y: a.y + Math.sin(a.ang) * ahead * AB.size });
      const kick = (amt, dx = 0, dy = 0) => shake(amt, dx, dy);

      function drive(a, gx, gy, dt, k = PHY.stiffness, c = PHY.damping, max = PHY.maxThrust) {
        let ax = (gx - a.x) * k - a.vx * c, ay = (gy - a.y) * k - a.vy * c;
        const m = Math.hypot(ax, ay);
        if (m > max) { ax *= max / m; ay *= max / m; }
        a.vx += ax * dt; a.vy += ay * dt; a.x += a.vx * dt; a.y += a.vy * dt;
        a.thrust = Math.min(1, m / max);
      }
      function turn(a, want, dt, stiff = PHY.turnStiffness) {
        a.av += (angDiff(a.ang, want) * stiff - a.av * PHY.turnDamping) * dt;
        a.ang += a.av * dt;
      }
      const heading = (a, fallback) => (Math.hypot(a.vx, a.vy) > 140 ? Math.atan2(a.vy, a.vx) : fallback);

      function activateAbility() {
        const A = S.ab, p = S.p;
        if (!AB || A.on > 0 || A.cd > 0 || p.dead || S.state === "choose" || S.t === 0 || paused) return;
        A.on = AB.duration; A.used2 = false; A.missiles = 0;
        const pp = portalPos();
        A.arms.forEach((a) => Object.assign(a, newArm(a.side), { x: pp.x + a.side * 20, y: pp.y, vx: a.side * 620, vy: 260, ang: Math.PI / 2, mode: "idle" }));
        if (api.voice && AB.sound) api.voice(AB.sound);
        banner(AB.name, "THE MACHINE ANSWERS", "#b18cff", 2.2);
        kick(SHK.summon); S.flash = 0.3; S.flashC = "#7b3bff"; haptic("boss");
        ring(pp.x, pp.y, 220, "#b18cff", 0.8); ring(pp.x, pp.y, 140, "#ffffff", 0.6);
      }
      function startBarrage() {
        const A = S.ab;
        if (!AB || !AB.barrage || A.on <= 0 || A.used2 || paused) return;
        A.used2 = true; A.missiles = AB.barrage.missiles; A.fireT = 0; A.launchT = AB.barrage.launchDelay;
        A.arms.forEach((a) => { if (a.held) release(a, true); a.tgt = null; a.mode = "barrage"; });
        say("LAUNCH SEQUENCE...", clamp(S.p.x - 120, 10, W - 280), S.p.y - 120, "#ff3b3b", 11);
        if (!(api.sound && api.sound("launch"))) SFX.warn();
        haptic("hit"); kick(SHK.grab);
      }
      function endAbility() {
        const A = S.ab;
        if (A.launchT > 0 && api.stopSound) api.stopSound("launch");
        if (A.tearing && A.tearing.tgt) { A.tearing.tgt.grabbed = false; A.tearing.tgt.stretch = 0; }
        A.tearing = null;
        A.on = 0; A.cd = AB.cooldown; A.missiles = 0; A.launchT = 0;
        A.arms.forEach((a) => { if (a.held) release(a, true); a.tgt = null; a.mode = "return"; });
        SFX.pause();
      }

      // ---- ATTACK (Z / phone ATTACK): one gauntlet leaves the guard, makes one attack, then comes back ----
      const armFree = (o) => (o.mode === "idle" || o.mode === "recover") && !o.held;
      function strike() {
        const A = S.ab;
        if (!AB || A.on <= 0 || A.missiles > 0 || A.tearing || paused) return;
        let a = A.arms[A.nextArm % 2];
        if (!armFree(a)) a = A.arms.find(armFree);
        if (!a) return;                                   // both fists busy
        const t = findTarget(a);
        if (!t) { say("NO TARGET", clamp(S.p.x - 50, 10, W - 140), S.p.y - 90, "#8d96c9", 8); return; }
        A.nextArm = A.arms.indexOf(a) + 1;
        a.striking = true; A.stats.strikes++;
        startAttack(a, t, true);
        ring(a.x, a.y, 70, "#ff3b3b", 0.3); SFX.select(); haptic("pick");
      }

      // ---- TEAR: both fists grab one aircraft, pull it apart, throw the pieces ----
      function startTear() {
        const A = S.ab, T = AB && AB.tear;
        if (!T || A.on <= 0 || A.tearCd > 0 || A.tearing || A.missiles > 0 || paused) return;
        const p = S.p;
        let best = Infinity, tgt = null;
        for (const e of S.enemies) {                   // prefer aircraft (jets / escorts), then anything
          if (e.gone || e.grabbed || e.y < 0) continue;
          const dd = d2(e, p) * (e.type === "jet" || e.type === "escort" ? 0.35 : 1);
          if (dd < best) { best = dd; tgt = e; }
        }
        if (!tgt) { say("NO TARGET", clamp(p.x - 50, 10, W - 140), p.y - 90, "#8d96c9", 9); return; }
        A.tearing = { tgt, phase: "reach", t: 0 };
        A.arms.forEach((a) => { if (a.held) release(a, true); a.tgt = tgt; a.mode = "tearReach"; a.t = 0; });
        say(T.name + "!", clamp(tgt.x - 40, 10, W - 120), tgt.y - 50, "#ff3b3b", 11);
        SFX.warn(); haptic("hit");
      }
      function ripApart(e) {
        const A = S.ab, T = AB.tear, n = T.pieces;
        const targets = [];
        S.enemies.forEach((o) => { if (o !== e && !o.gone && !o.grabbed) targets.push(o); });
        S.bosses.forEach((B) => { if (!B.dying && B.y > 40) targets.push(B); });
        targets.sort((a, b) => d2(a, e) - d2(b, e));
        for (let i = 0; i < n; i++) {
          const tgt = targets.length ? targets[i % targets.length] : null;
          const out = (i / n) * Math.PI * 2;
          const dir = tgt ? Math.atan2(tgt.y - e.y, tgt.x - e.x) : out;
          const sp = AB.throwSpeed * rnd(0.85, 1.05);
          A.thrown.push({ x: e.x + Math.cos(out) * 10, y: e.y + Math.sin(out) * 10, vx: Math.cos(dir) * sp + Math.cos(out) * 160, vy: Math.sin(dir) * sp + Math.sin(out) * 160,
            ang: out, spin: rnd(10, 22) * (i % 2 ? 1 : -1), tgt, type: e.type, sprite: e.sprite, color: e.color, r: 14, life: 2.4, piece: { i, n } });
        }
        e.gone = true; e.grabbed = false; e.stretch = 0;
        boom(e.x, e.y, [e.color, "#ffffff", "#ff8a1f", "#ffd23f", "#4b5490"], 40, 380, [3, 9]);
        ring(e.x, e.y, 90, "#ffffff", 0.4); ring(e.x, e.y, 150, "#ff3b3b", 0.5);
        say("TORN APART!", clamp(e.x - 70, 10, W - 200), e.y - 40, "#ffd23f", 11);
        armHit(1.2); haptic("boss"); kick(SHK.impact);
        kill(e, true); A.stats.rips++;
      }

      // ---- choosing what to hit ----
      function findTarget(a) {
        const p = S.p, other = S.ab.arms.find((o) => o !== a);
        let best = AB.reach * AB.reach, tgt = null;
        for (const e of S.enemies) {
          if (e.gone || e.grabbed || e.y < 10 || e.y > p.y + 60 || (other && (other.tgt === e || other.held === e))) continue;
          const dd = d2(e, p); if (dd < best) { best = dd; tgt = e; }
        }
        if (!tgt) tgt = S.bosses.find((B) => !B.dying && B.y > 60 && d2(B, p) < (AB.reach + B.r) ** 2) || null;
        return tgt;
      }
      function nearestOther(x, y, not) {
        let best = Infinity, t = null;
        for (const o of S.enemies) { if (o === not || o.gone || o.grabbed) continue; const dd = (o.x - x) ** 2 + (o.y - y) ** 2; if (dd < best) { best = dd; t = o; } }
        for (const B of S.bosses) { if (B.dying || B.y < 40) continue; const dd = (B.x - x) ** 2 + (B.y - y) ** 2; if (dd < best) { best = dd; t = B; } }
        return t;
      }
      const aimPoint = (t) => (isBoss(t) ? { x: t.x, y: t.y + t.r * 0.55 } : { x: t.x, y: t.y });
      const armHit = (vol = 1) => { if (!(api.sound && api.sound("armHit", vol))) SFX.hit(); };
      const fistNear = (a, t, extra) => { const f = fistPos(a), T = aimPoint(t), r = (t.r || 26) + extra; return (f.x - T.x) ** 2 + (f.y - T.y) ** 2 < r * r || d2(a, T) < (r + 12) ** 2; };

      // pick one of the attack moves (weights in ABILITIES.exMachina.attacks)
      function startAttack(a, tgt, solo) {   // solo = a single ATTACK press: the other fist keeps guarding (no claps)
        const W8 = AB.attacks, boss = isBoss(tgt), partner = S.ab.arms.find((o) => o !== a);
        const partnerFree = !solo && partner && (partner.mode === "idle" || partner.mode === "recover") && !partner.held;
        const opts = boss ? { grab: W8.grab, slam: W8.slam, clap: partnerFree ? W8.clap * 2 : 0 }
                          : { grab: W8.grab, bat: W8.bat, slam: W8.slam, sweep: W8.sweep, clap: partnerFree && (tgt.maxHp || 0) > 4 ? W8.clap * 2 : partnerFree ? W8.clap * 0.5 : 0 };
        let r = Math.random() * Object.values(opts).reduce((x, y) => x + y, 0), move = "grab";
        for (const k in opts) { r -= opts[k]; if (r <= 0) { move = k; break; } }
        a.tgt = tgt; a.move = move; a.u = 0; a.sx = a.x; a.sy = a.y;
        S.ab.moveLog = S.ab.moveLog || {}; S.ab.moveLog[move] = (S.ab.moveLog[move] || 0) + 1;
        if (move === "grab") {
          a.mode = "swing";
          a.swingIdx = a.swingIdx >= 1 ? -1 : a.swingIdx + 1;          // from the left, straight, from the right...
          a.dur = clamp(Math.hypot(tgt.x - a.x, tgt.y - a.y) / PHY.swingSpeed, 0.22, 0.7);
        } else if (move === "bat") {
          const to = nearestOther(tgt.x, tgt.y, tgt), dir = to ? Math.atan2(to.y - tgt.y, to.x - tgt.x) : -Math.PI / 2;
          a.dir = dir; a.throwTgt = to; a.mode = "batSet"; a.t = 0.5;
        } else if (move === "slam") { a.mode = "slamRise"; a.t = 0.38; }
        else if (move === "sweep") {
          a.p0 = { x: tgt.x + a.side * 210, y: tgt.y + 50 }; a.p2 = { x: tgt.x - a.side * 230, y: tgt.y - 40 };
          a.mode = "sweepSet"; a.t = 0.4;
        } else if (move === "clap") {
          [a, partner].forEach((o) => { o.tgt = tgt; o.move = "clap"; o.mode = "clapSet"; o.t = 0.38; o.clapped = false; });
          tgt.clapping = true;
        }
      }

      // ---- grabbing, tearing, throwing ----
      function grab(a, e) {
        a.held = e; a.tgt = null; e.grabbed = true; a.mode = "hold"; a.t = AB.holdTime; S.ab.stats.grabs++;
        a.vx *= 0.3; a.vy *= 0.3; a.av += a.side * 6; a.holdAng = a.ang;
        armHit(0.8); haptic("kill"); kick(SHK.grab, a.vx * 0.01, a.vy * 0.01);
        boom(e.x, e.y, ["#ffffff", "#b18cff", "#ff8a1f"], 12, 220, [3, 6]);
      }
      function release(a, tear) {
        const e = a.held; a.held = null;
        if (!e) return;
        e.gone = true;
        if (tear) tearApart(e);
        kill(e, true);
      }
      function tearApart(e) {
        const A = S.ab; A.stats.tears++;
        boom(e.x, e.y, [e.color, "#ffffff", "#4b5490", "#ff8a1f"], 28, 340, [3, 9]);
        ring(e.x, e.y, 64, "#ffffff", 0.35);
        if (e.sprite) [-1, 1].forEach((half) => A.debris.push({ sprite: e.sprite, x: e.x, y: e.y, vx: half * rnd(170, 260), vy: rnd(-140, 40), rot: 0, vr: half * rnd(3, 8), half, life: 0.9 }));
        else for (let i = 0; i < 5; i++) A.debris.push({ chunk: e.type === "escort" ? "#ff4fd8" : "#c9cff5", x: e.x, y: e.y, vx: rnd(-280, 280), vy: rnd(-280, 140), rot: 0, vr: rnd(-9, 9), life: 0.8 });
        haptic("kill"); kick(SHK.grab * 0.8);
      }
      // turn an enemy into a flying projectile (keeps momentum, tumbles, curves toward its target)
      function launchEnemy(e, vx, vy, spin, tgt, label) {
        e.gone = true; e.grabbed = false;
        S.ab.thrown.push({ x: e.x, y: e.y, vx, vy, ang: 0, spin, tgt: tgt || nearestOther(e.x, e.y, e), type: e.type, sprite: e.sprite, color: e.color, r: e.r, life: 2.8 });
        S.score += e.score; S.combo++; S.comboT = 1.8; S.ab.stats.throws++;
        say(label, clamp(e.x - 50, 10, W - 140), e.y - 24, "#ffffff", 9);
      }
      function fling(a) {                       // let go at full speed: the enemy keeps the fist's momentum
        const e = a.held; if (!e) return;
        a.held = null;
        const tgt = alive(a.throwTgt) ? a.throwTgt : nearestOther(e.x, e.y, e);
        const dir = tgt ? Math.atan2(tgt.y - e.y, tgt.x - e.x) : a.ang;
        launchEnemy(e, a.vx * 0.55 + Math.cos(dir) * AB.throwSpeed, a.vy * 0.55 + Math.sin(dir) * AB.throwSpeed, a.av * 0.6 + rnd(-9, 9), tgt, "THROWN!");
        SFX.jump2(); haptic("hit"); kick(SHK.throw, Math.cos(dir) * 8, Math.sin(dir) * 8);
        a.mode = "recover"; a.t = 0.5;
      }
      function bat(a, e) {                      // home run: the enemy is knocked flying into the others
        const tgt = alive(a.throwTgt) ? a.throwTgt : nearestOther(e.x, e.y, e);
        const dir = tgt ? Math.atan2(tgt.y - e.y, tgt.x - e.x) : a.dir;
        armHit(); boom(e.x, e.y, ["#ffffff", "#ffd23f", "#b18cff"], 16, 300, [3, 7]); ring(e.x, e.y, 50, "#ffffff", 0.3);
        launchEnemy(e, Math.cos(dir) * AB.throwSpeed * 1.15 + a.vx * 0.35, Math.sin(dir) * AB.throwSpeed * 1.15 + a.vy * 0.35, rnd(14, 22) * (Math.random() < 0.5 ? -1 : 1), tgt, "HOME RUN!");
        haptic("hit"); kick(SHK.throw, Math.cos(dir) * 10, Math.sin(dir) * 10);
        a.vx *= 0.45; a.vy *= 0.45; a.av += a.side * 12;      // follow-through
        a.mode = "recover"; a.t = 0.45;
      }
      function punch(a, B) {
        B.hp -= AB.punchDamage * (1 + S.wave * 0.03); B.hit = 0.08;
        const f = fistPos(a);
        boom(f.x, f.y, ["#ffffff", "#b18cff", "#ffd23f"], 14, 300, [3, 7]); ring(f.x, f.y, 56, "#ffffff", 0.25);
        armHit(); haptic("kill"); kick(SHK.punch, a.vx * 0.012, a.vy * 0.012);
        a.vx = -a.vx * 0.55 + rnd(-120, 120); a.vy = -a.vy * 0.55; a.av += rnd(-10, 10);   // bounces off with real recoil
        a.mode = "recover"; a.t = 0.4;
        if (B.hp <= 0 && !B.dying) { B.dying = 0.001; SFX.big(); shake(0.6); }
      }
      function shockwave(x, y, radius, dmg, label) {
        blast(x, y, radius, dmg, ["#ffffff", "#b18cff", "#ff8a1f", "#ffd23f"]);
        ring(x, y, radius * 1.4, "#b18cff", 0.5); ring(x, y, radius * 0.8, "#ffffff", 0.35);
        armHit(1.2); haptic("boss"); kick(SHK.impact);
        say(label, clamp(x - 40, 10, W - 120), y - 30, "#ffd23f", 11);
      }
      function blast(x, y, radius, dmg, colors) {
        for (const o of S.enemies) {
          if (o.gone || o.grabbed || d2(o, { x, y }) > (radius + o.r) ** 2) continue;
          o.hp -= dmg; o.hit = 0.1;
          if (o.hp <= 0) { o.gone = true; kill(o, true); }
        }
        for (const B of S.bosses) {
          if (B.dying || B.y < 40 || d2(B, { x, y }) > (radius + B.r) ** 2) continue;
          B.hp -= dmg; B.hit = 0.08;
          if (B.hp <= 0) { B.dying = 0.001; SFX.big(); shake(0.6); }
        }
        boom(x, y, colors, 18, 280, BIG); ring(x, y, radius, colors[0], 0.35);
      }
      function fireMissile() {
        const A = S.ab, n = A.finger++, a = A.arms[n % 2], k = Math.floor(n / 2) % 4;
        const f = fistPos(a, 52), px = -Math.sin(a.ang), py = Math.cos(a.ang);
        const x = f.x + px * (k - 1.5) * 9 * AB.size, y = f.y + py * (k - 1.5) * 9 * AB.size;
        const nE = S.enemies.reduce((n, e) => n + (!e.gone && !e.grabbed && e.y > -30 ? 1 : 0), 0), nB = S.bosses.reduce((n, B) => n + (!B.dying && B.y > 40 ? 1 : 0), 0);
        const tgt = Math.random() * (nE + nB) < nE ? pickWhere(S.enemies, (e) => !e.gone && !e.grabbed && e.y > -30) : pickWhere(S.bosses, (B) => !B.dying && B.y > 40);
        A.rockets.push({ x, y, vx: Math.cos(a.ang) * 320 + rnd(-110, 110), vy: Math.sin(a.ang) * 320 + rnd(-60, 60), sp: 320, tgt, life: 3.5 });
        A.missiles--;
        a.vx -= Math.cos(a.ang) * 70; a.vy -= Math.sin(a.ang) * 70; a.av += rnd(-2, 2);   // recoil
        a.recoil = 0.08;
        kick(SHK.missile, -Math.cos(a.ang) * 2, -Math.sin(a.ang) * 2);
        if (!(api.sound && api.sound("missileFire")) && n % 2 === 0) SFX.shoot();
        boom(x, y, ["#ffd23f", "#ff3b3b"], 3, 120, [2, 4]);
      }

      // ---- one gauntlet's brain + physics ----
      function updateArm(a, dt) {
        const p = S.p, A = S.ab;
        a.recoil = Math.max(0, a.recoil - dt);
        a.grip += ((a.held || a.mode === "windup" || a.mode === "fling" || a.mode === "slamDrop" || a.mode === "clapGo" ? 1 : 0) - a.grip) * Math.min(1, dt * 12);
        const guard = { x: p.x + a.side * 118, y: p.y - 34 + Math.sin(S.t * 2.2 + a.side) * 12 };
        if (a.mode === "hidden") return;
        const lost = () => { a.mode = "idle"; a.tgt = null; };
        const fast = (gx, gy, k = 2.2, c = 0.6, m = 1.9) => drive(a, gx, gy, dt, PHY.stiffness * k, PHY.damping * c, PHY.maxThrust * m);

        if (a.mode === "idle") a.striking = false;          // back on guard
        if (a.mode === "idle" && A.stance === "defence") {
          // DEFENCE: stay beside the ship; fly out to meet bullets / enemies heading your way
          const D = AB.defence, home = { x: p.x + a.side * 88, y: p.y - 22 };
          let threat = null, best = D.interceptRange ** 2;
          for (const b of S.eb) {
            if ((b.x - p.x) * a.side < -20) continue;          // each fist covers its own side
            const dd = d2(b, p); if (dd < best && b.vy > -50) { best = dd; threat = b; }
          }
          for (const e of S.enemies) {
            if (e.gone || e.grabbed || (e.x - p.x) * a.side < -30) continue;
            const dd = d2(e, p); if (dd < D.swatRange ** 2 && dd < best) { best = dd; threat = e; }
          }
          if (threat) {
            const ix = p.x + (threat.x - p.x) * 0.55, iy = p.y + (threat.y - p.y) * 0.55;   // meet it half way
            drive(a, ix, iy, dt, PHY.stiffness * 2, PHY.damping, PHY.maxThrust * 1.6);
            turn(a, Math.atan2(threat.y - a.y, threat.x - a.x), dt, PHY.turnStiffness * 1.3);
            if (threat.r && fistNear(a, threat, 22)) {            // an enemy got close: punch it away into others
              const o = nearestOther(threat.x, threat.y, threat), dir = o ? Math.atan2(o.y - threat.y, o.x - threat.x) : -Math.PI / 2;
              armHit(); kick(SHK.punch);
              launchEnemy(threat, Math.cos(dir) * AB.throwSpeed, Math.sin(dir) * AB.throwSpeed, rnd(-16, 16), o, "BLOCKED!");
              a.vx = -a.vx * 0.4; a.vy = -a.vy * 0.4;
            }
          } else {
            drive(a, home.x, home.y, dt, PHY.stiffness * 1.1, PHY.damping * 1.1);
            turn(a, -Math.PI / 2 + a.side * 0.25, dt);
          }
        } else if (a.mode === "idle") {
          const t = findTarget(a);
          if (t) startAttack(a, t);
          drive(a, guard.x, guard.y, dt, PHY.stiffness * 0.55);
          turn(a, heading(a, -Math.PI / 2), dt);
        } else if (a.mode === "tearReach") {          // TEAR: both fists close in from either side...
          const tr = S.ab.tearing, t = tr && tr.tgt;
          if (!t || t.gone) { a.mode = "recover"; a.t = 0.3; if (tr) S.ab.tearing = null; return; }
          const gx = t.x + a.side * 62, gy = t.y;
          fast(gx, gy, 2.4, 0.9, 2);
          turn(a, Math.atan2(t.y - a.y, t.x - a.x), dt, PHY.turnStiffness * 1.5);
          a.t += dt;
          const both = S.ab.arms.every((o) => o.mode !== "tearReach" || (o.x - (t.x + o.side * 62)) ** 2 + (o.y - t.y) ** 2 < 46 * 46);
          if ((both || a.t > 0.9) && tr.phase === "reach") {
            tr.phase = "pull"; tr.t = 0; tr.cx = t.x; tr.cy = t.y; t.grabbed = true;
            S.ab.arms.forEach((o) => { o.mode = "tearPull"; });
            armHit(); kick(SHK.grab); haptic("hit");
          }
        } else if (a.mode === "tearPull") {           // ...grip, and pull it apart
          const tr = S.ab.tearing, t = tr && tr.tgt;
          if (!t || t.gone) { a.mode = "recover"; a.t = 0.3; S.ab.tearing = null; return; }
          const k = Math.min(1, tr.t / AB.tear.pullTime), ease = k * k;
          const gx = tr.cx + a.side * (62 + 120 * ease) + rnd(-3, 3), gy = tr.cy + rnd(-3, 3);
          drive(a, gx, gy, dt, PHY.stiffness * 3, PHY.damping * 1.4, PHY.maxThrust * 2);
          turn(a, a.side > 0 ? Math.PI : 0, dt, PHY.turnStiffness * 1.5);
          if (a.side > 0) {                         // one arm runs the shared timer
            tr.t += dt; t.stretch = k; t.x = tr.cx; t.y = tr.cy;
            if (Math.random() < 0.8) boom(tr.cx + rnd(-20, 20), tr.cy + rnd(-12, 12), ["#ffffff", "#ff8a1f", "#ffd23f"], 2, 200, [2, 5]);
            kick(0.04);
            if (k >= 1) {
              ripApart(t); S.ab.tearing = null; S.ab.tearCd = AB.tear.cooldown;
              S.ab.arms.forEach((o) => { o.vx = o.side * 620; o.vy = rnd(-120, 120); o.av += o.side * 14; o.mode = "recover"; o.t = 0.5; o.tgt = null; });
            }
          }
        } else if (a.mode === "swing") {              // curved swing in, then grab (or punch a boss)
          if (!alive(a.tgt)) return lost();
          a.u += dt / a.dur;
          const T = aimPoint(a.tgt), e = Math.min(1, a.u), ee = e * e * (3 - 2 * e);
          const mx = (a.sx + T.x) / 2, my = (a.sy + T.y) / 2, dx = T.x - a.sx, dy = T.y - a.sy, dl = Math.hypot(dx, dy) || 1;
          const bend = a.swingIdx * PHY.swingWidth * Math.min(1, dl / 260);
          const cx = mx - (dy / dl) * bend, cy = my + (dx / dl) * bend;
          const gx = (1 - ee) * (1 - ee) * a.sx + 2 * (1 - ee) * ee * cx + ee * ee * T.x;
          const gy = (1 - ee) * (1 - ee) * a.sy + 2 * (1 - ee) * ee * cy + ee * ee * T.y;
          drive(a, a.u >= 1 ? T.x : gx, a.u >= 1 ? T.y : gy, dt, PHY.stiffness * 1.6, PHY.damping * 0.8, PHY.maxThrust * 1.3);
          turn(a, heading(a, Math.atan2(T.y - a.y, T.x - a.x)), dt);
          if (fistNear(a, a.tgt, isBoss(a.tgt) ? 14 : 26)) { if (isBoss(a.tgt)) punch(a, a.tgt); else grab(a, a.tgt); }
          else if (a.u > 2.4) lost();
        } else if (a.mode === "hold") {
          const e = a.held, f = fistPos(a, 58);
          e.x = f.x + rnd(-3, 3); e.y = f.y + rnd(-3, 3);
          drive(a, a.x + a.vx * 0.05, a.y + a.vy * 0.05 - 8, dt, PHY.stiffness * 0.4, PHY.damping * 1.6);
          turn(a, a.holdAng + a.side * 0.35, dt, PHY.turnStiffness * 0.3);
          if (Math.random() < 0.6) boom(e.x + rnd(-14, 14), e.y + rnd(-14, 14), ["#ffffff", "#ff8a1f", "#4b5490"], 2, 160, [2, 4]);
          a.t -= dt;
          if (a.t <= 0) {
            const tgt = (e.type === "jet" || e.type === "escort" || Math.random() < AB.throwChance) ? nearestOther(e.x, e.y, e) : null;
            if (tgt) {
              a.throwTgt = tgt; a.mode = "windup"; a.t = AB.windupTime;
              const dir = Math.atan2(tgt.y - a.y, tgt.x - a.x);
              a.wx = a.x - Math.cos(dir) * 95 - Math.sin(dir) * a.side * 70;
              a.wy = a.y - Math.sin(dir) * 95 + Math.cos(dir) * a.side * 70;
            } else { armHit(0.9); release(a, true); a.mode = "recover"; a.t = 0.35; }
          }
        } else if (a.mode === "windup") {
          const e = a.held, f = fistPos(a, 58);
          if (e) { e.x = f.x; e.y = f.y; }
          drive(a, a.wx, a.wy, dt, PHY.stiffness * 1.8, PHY.damping, PHY.maxThrust * 1.4);
          const T = alive(a.throwTgt) ? a.throwTgt : null;
          if (T) turn(a, Math.atan2(T.y - a.y, T.x - a.x), dt, PHY.turnStiffness * 1.4);
          a.t -= dt;
          if (a.t <= 0) { a.mode = "fling"; a.t = AB.flingTime; }
        } else if (a.mode === "fling") {
          const e = a.held, f = fistPos(a, 58);
          if (e) { e.x = f.x; e.y = f.y; }
          const T = alive(a.throwTgt) ? a.throwTgt : nearestOther(a.x, a.y, e);
          fast(T ? T.x : a.x + Math.cos(a.ang) * 300, T ? T.y : a.y + Math.sin(a.ang) * 300, 2.4, 0.5, 2.2);
          turn(a, heading(a, a.ang), dt, PHY.turnStiffness * 1.4);
          a.t -= dt;
          if (a.t <= 0) fling(a);

        } else if (a.mode === "batSet") {             // line up behind the enemy...
          if (!alive(a.tgt)) return lost();
          const t = a.tgt, sx = t.x - Math.cos(a.dir) * 120 + Math.sin(a.dir) * a.side * 40, sy = t.y - Math.sin(a.dir) * 120 - Math.cos(a.dir) * a.side * 40;
          fast(sx, sy, 1.8, 0.9, 1.6);
          turn(a, a.dir, dt, PHY.turnStiffness * 1.2);
          a.t -= dt;
          if (a.t <= 0 || (a.x - sx) ** 2 + (a.y - sy) ** 2 < 45 * 45) { a.mode = "batSwing"; a.t = 0.4; }
        } else if (a.mode === "batSwing") {           // ...and swing straight through it
          if (!alive(a.tgt)) return lost();
          const t = a.tgt;
          fast(t.x + Math.cos(a.dir) * 220, t.y + Math.sin(a.dir) * 220, 2.6, 0.4, 2.4);
          turn(a, heading(a, a.dir), dt, PHY.turnStiffness * 1.5);
          if (fistNear(a, t, 32)) bat(a, t);
          else { a.t -= dt; if (a.t <= 0) { a.mode = "recover"; a.t = 0.3; } }

        } else if (a.mode === "slamRise") {           // rise up above the target...
          if (!alive(a.tgt)) return lost();
          const T = aimPoint(a.tgt);
          fast(T.x + a.side * 30, T.y - 175, 1.9, 1, 1.6);
          turn(a, Math.PI / 2, dt, PHY.turnStiffness * 1.3);     // fist points down at it
          a.t -= dt;
          if (a.t <= 0) { a.mode = "slamDrop"; a.t = 0.35; }
        } else if (a.mode === "slamDrop") {           // ...and hammer down
          if (!alive(a.tgt)) return lost();
          const T = aimPoint(a.tgt);
          fast(T.x, T.y + 90, 3, 0.35, 2.6);
          turn(a, heading(a, Math.PI / 2), dt, PHY.turnStiffness * 1.5);
          if (fistNear(a, a.tgt, 20)) {
            const t = a.tgt;
            shockwave(T.x, T.y, AB.slamBlast, AB.throwDamage * (1 + S.wave * 0.04), "SLAM!");
            if (!isBoss(t) && !t.gone) { t.gone = true; tearApart(t); kill(t, true); }
            a.vy = -Math.abs(a.vy) * 0.5; a.av += rnd(-8, 8); a.mode = "recover"; a.t = 0.45;
          } else { a.t -= dt; if (a.t <= 0) { a.mode = "recover"; a.t = 0.3; } }

        } else if (a.mode === "sweepSet") {           // wind out wide to one side...
          if (!alive(a.tgt)) return lost();
          fast(a.p0.x, a.p0.y, 1.8, 0.9, 1.6);
          turn(a, Math.atan2(a.tgt.y - a.y, a.tgt.x - a.x), dt);
          a.t -= dt;
          if (a.t <= 0 || d2(a, a.p0) < 50 * 50) {
            const T = alive(a.tgt) ? a.tgt : { x: (a.p0.x + a.p2.x) / 2, y: (a.p0.y + a.p2.y) / 2 };
            a.sx = a.x; a.sy = a.y; a.cx = 2 * T.x - (a.x + a.p2.x) / 2; a.cy = 2 * T.y - (a.y + a.p2.y) / 2;
            a.mode = "sweep"; a.u = 0;
          }
        } else if (a.mode === "sweep") {              // ...then a huge backhand arc through everything
          a.u += dt / 0.5;
          const e = Math.min(1, a.u);
          const gx = (1 - e) * (1 - e) * a.sx + 2 * (1 - e) * e * a.cx + e * e * a.p2.x;
          const gy = (1 - e) * (1 - e) * a.sy + 2 * (1 - e) * e * a.cy + e * e * a.p2.y;
          fast(gx, gy, 2.8, 0.5, 2.6);
          turn(a, heading(a, a.ang), dt, PHY.turnStiffness * 1.4);
          if (a.u >= 1.15) { a.mode = "recover"; a.t = 0.5; a.tgt = null; }

        } else if (a.mode === "clapSet") {            // both fists line up on either side...
          if (!alive(a.tgt)) return lost();
          const T = aimPoint(a.tgt);
          fast(T.x + a.side * 170, T.y + 10, 1.9, 1, 1.7);
          turn(a, a.side > 0 ? Math.PI : 0, dt, PHY.turnStiffness * 1.3);
          a.t -= dt;
          if (a.t <= 0) { a.mode = "clapGo"; a.t = 0.4; }
        } else if (a.mode === "clapGo") {             // ...and smash together
          if (!alive(a.tgt)) return lost();
          const T = aimPoint(a.tgt);
          fast(T.x - a.side * 40, T.y, 3, 0.35, 2.6);
          turn(a, heading(a, a.side > 0 ? Math.PI : 0), dt, PHY.turnStiffness * 1.5);
          if (!a.tgt.clapDone && fistNear(a, a.tgt, 26)) {
            const t = a.tgt; t.clapDone = true;
            shockwave(T.x, T.y, AB.clapBlast, AB.throwDamage * 2 * (1 + S.wave * 0.04), "CLAP!");
            if (!isBoss(t) && !t.gone) { t.gone = true; tearApart(t); kill(t, true); }
            S.ab.arms.forEach((o) => { if (o.tgt === t) { o.vx = -o.vx * 0.6; o.vy = -o.vy * 0.6 + rnd(-80, 80); o.av += rnd(-10, 10); o.mode = "recover"; o.t = 0.5; o.tgt = null; } });
            setTimeout(() => { t.clapDone = false; t.clapping = false; }, 600);
          } else { a.t -= dt; if (a.t <= 0) { a.mode = "recover"; a.t = 0.3; } }

        } else if (a.mode === "recover") {            // momentum carries it on, then it drifts back to guard
          drive(a, guard.x, guard.y, dt, PHY.stiffness * 0.3, PHY.damping * 0.6);
          turn(a, heading(a, -Math.PI / 2), dt);
          a.t -= dt; if (a.t <= 0) a.mode = "idle";
        } else if (a.mode === "barrage") {            // dock beside the ship, face forward, fire
          drive(a, p.x + a.side * 82, p.y - 8, dt, PHY.stiffness * 1.5, PHY.damping * 1.3);
          turn(a, -Math.PI / 2, dt, PHY.turnStiffness * 1.2);
          if (A.missiles <= 0) a.mode = "idle";
        } else if (a.mode === "return") {
          const pp = portalPos();
          drive(a, pp.x, pp.y, dt, PHY.stiffness * 1.2, PHY.damping);
          turn(a, Math.PI / 2, dt);
          if (d2(a, pp) < 40 * 40) a.mode = "hidden";
        }

        // a fast-moving fist smashes anything in its way (a backhand sweep hits twice as hard)
        const speed = Math.hypot(a.vx, a.vy);
        if (speed > AB.ramSpeed && a.mode !== "barrage" && a.mode !== "hidden") {
          const f = fistPos(a), mult = a.mode === "sweep" ? 2.2 : 1;
          for (const e of S.enemies) {
            if (e.gone || e.grabbed || e === a.tgt || (f.x - e.x) ** 2 + (f.y - e.y) ** 2 > (e.r + 26) ** 2) continue;
            e.hp -= (speed / 110) * mult; e.hit = 0.1;
            kick(SHK.ram, a.vx * 0.008, a.vy * 0.008); armHit(0.7);
            if (e.hp <= 0) {
              // a sweep knocks survivors' wreckage flying into others; otherwise it rips apart
              if (Math.random() < (a.mode === "sweep" ? 0.7 : AB.smackChance)) { const o = nearestOther(e.x, e.y, e), dir = o ? Math.atan2(o.y - e.y, o.x - e.x) : Math.atan2(a.vy, a.vx); launchEnemy(e, Math.cos(dir) * AB.throwSpeed + a.vx * 0.3, Math.sin(dir) * AB.throwSpeed + a.vy * 0.3, rnd(-18, 18), o, "SMACKED!"); }
              else { e.gone = true; tearApart(e); kill(e, true); }
            }
          }
        }
        // thruster fire
        const s2 = AB.size, bx = a.x - Math.cos(a.ang) * 62 * s2, by = a.y - Math.sin(a.ang) * 62 * s2, px = -Math.sin(a.ang), py = Math.cos(a.ang);
        for (const side of [-1, 1]) {
          if (Math.random() < 0.35 + a.thrust * 0.6 && S.parts.length < 600)
            addPart(bx + px * side * 11 * s2, by + py * side * 11 * s2, -Math.cos(a.ang) * rnd(160, 300) + a.vx * 0.3 + rnd(-30, 30), -Math.sin(a.ang) * rnd(160, 300) + a.vy * 0.3 + rnd(-30, 30), rnd(0.15, 0.32), 0.32, pick(C_FLAME), Math.random() < 0.3 ? 5 : 3);
        }
      }

      function updateAbility(dt) {
        const A = S.ab, p = S.p;
        if (!AB) return;
        if (A.on <= 0 && A.cd > 0) A.cd = Math.max(0, A.cd - dt);
        if (A.tearCd > 0) A.tearCd = Math.max(0, A.tearCd - dt);
        A.open += ((A.on > 0 || A.arms.some((a) => a.mode === "return") ? 1 : 0) - A.open) * Math.min(1, dt * 5);
        A.padT -= dt;
        if (A.padT <= 0 && api.button) {
          A.padT = 0.2;
          api.button("1", A.on > 0 ? { text: Math.ceil(A.on) + "s", cls: "active" } : A.cd > 0 ? { text: Math.ceil(A.cd) + "s", cls: "cooldown" } : { text: "READY", cls: "ready" });
          if (AB.tear) api.button("3", A.on <= 0 ? { text: "", cls: "cooldown" } : A.tearing ? { text: "RIP!", cls: "active" } : A.tearCd > 0 ? { text: Math.ceil(A.tearCd) + "s", cls: "cooldown" } : { text: "READY", cls: "glow" });
          if (AB.defence) api.button("z", A.on <= 0 ? { text: "", cls: "cooldown" } : A.arms.some(armFree) ? { text: "PUNCH", cls: "glow" } : { text: "BUSY", cls: "active" });
          api.button("2", A.on > 0 && !A.used2 ? { text: "FIRE!", cls: "glow" } : A.launchT > 0 ? { text: "LAUNCH", cls: "glow" } : A.missiles > 0 ? { text: A.missiles, cls: "active" } : { text: "", cls: "cooldown" });
        }
        // thrown enemies: real momentum, tumbling spin, a gentle curve toward their target
        A.thrown.forEach((t) => {
          t.life -= dt;
          if (!alive(t.tgt)) t.tgt = nearestOther(t.x, t.y, null);
          if (t.tgt && AB.throwHoming > 0) {
            const sp = Math.hypot(t.vx, t.vy), cur = Math.atan2(t.vy, t.vx), want = Math.atan2(t.tgt.y - t.y, t.tgt.x - t.x);
            const na = cur + clamp(angDiff(cur, want), -AB.throwHoming * dt, AB.throwHoming * dt);
            t.vx = Math.cos(na) * sp; t.vy = Math.sin(na) * sp;
          }
          const drag = Math.pow(0.82, dt); t.vx *= drag; t.vy *= drag;
          t.x += t.vx * dt; t.y += t.vy * dt; t.ang += t.spin * dt; t.spin *= Math.pow(0.85, dt);
          if (Math.random() < 0.9) addPart(t.x + rnd(-8, 8), t.y + rnd(-8, 8), -t.vx * 0.15 + rnd(-40, 40), -t.vy * 0.15 + rnd(-40, 40), 0.35, 0.35, pick(C_THROWN), 4);
          const hit = S.enemies.find((o) => !o.gone && !o.grabbed && d2(o, t) < (o.r + (t.r || 22) + 4) ** 2) || S.bosses.find((B) => !B.dying && d2(B, t) < (B.r + 14) ** 2);
          if (hit || t.x < -80 || t.x > W + 80 || t.y < -120 || t.y > H + 80 || t.life <= 0) {
            t.gone = true;
            if (hit) {
              if (t.piece) blast(t.x, t.y, AB.tear.pieceBlast, AB.tear.pieceDamage * (1 + S.wave * 0.04), ["#ffffff", "#ff3b3b", "#ffd23f"]);
              else blast(t.x, t.y, AB.throwBlast, AB.throwDamage * (1 + S.wave * 0.04), ["#ffffff", "#ff8a1f", "#ffd23f"]);
              say("CRUSHED!", clamp(t.x - 50, 10, W - 150), t.y - 30, "#ffd23f", 10); A.stats.hits++;
              armHit(); haptic("boss"); kick(SHK.impact, t.vx * 0.01, t.vy * 0.01);
            }
          }
        });
        prune(A.thrown, (t) => !t.gone);
        // homing missiles
        A.rockets.forEach((r) => {
          r.life -= dt; r.sp = Math.min(940, r.sp + 1500 * dt);
          if (!alive(r.tgt)) r.tgt = nearestOther(r.x, r.y, null);
          const want = r.tgt ? Math.atan2(r.tgt.y - r.y, r.tgt.x - r.x) : -Math.PI / 2;
          let ang = Math.atan2(r.vy, r.vx);
          ang += clamp(angDiff(ang, want), -9 * dt, 9 * dt);
          r.vx = Math.cos(ang) * r.sp; r.vy = Math.sin(ang) * r.sp; r.x += r.vx * dt; r.y += r.vy * dt;
          if (Math.random() < 0.9) addPart(r.x, r.y, rnd(-20, 20), rnd(-20, 20), 0.35, 0.35, pick(C_SMOKE), 3);
          const t = r.tgt;
          if (t && d2(t, r) < ((t.r || 26) + 8) ** 2) { r.gone = true; blast(r.x, r.y, AB.barrage.blast, AB.barrage.damage * (1 + S.wave * 0.03), ["#ff3b3b", "#ffd23f", "#ffffff"]); if (!(api.sound && api.sound("missileHit")) && Math.random() < 0.35) SFX.boom(); }
          if (r.life <= 0 || r.x < -80 || r.x > W + 80 || r.y < -120 || r.y > H + 80) r.gone = true;
        });
        prune(A.rockets, (r) => !r.gone);
        A.debris.forEach((d) => { d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 300 * dt; d.rot += d.vr * dt; d.life -= dt; });
        prune(A.debris, (d) => d.life > 0);

        if (A.on > 0) {
          A.on -= dt;
          if (A.on <= 0) endAbility();
          else {
            // shield: bullets near you or near a gauntlet get swatted
            for (const b of S.eb) {
              const def = A.stance === "defence", sr = def ? AB.defence.shieldRadius : AB.shieldRadius, br = def ? AB.defence.blockRadius : 70;
              if (d2(b, p) < sr * sr || A.arms.some((a) => a.mode !== "hidden" && d2(b, a) < br * br)) { b.gone = true; boom(b.x, b.y, def ? C_BLOCK_DEF : C_BLOCK_ATK, 3, 110, SMALL); }
            }
            for (const e of S.enemies) if (!e.gone && !e.grabbed && d2(e, p) < 105 * 105) {   // too close to you: swatted away into another enemy, or ripped apart
              const o = Math.random() < AB.smackChance ? nearestOther(e.x, e.y, e) : null;
              if (o) { const dir = Math.atan2(o.y - e.y, o.x - e.x); launchEnemy(e, Math.cos(dir) * AB.throwSpeed, Math.sin(dir) * AB.throwSpeed, rnd(-18, 18), o, "SWATTED!"); armHit(0.8); kick(SHK.throw * 0.7); }
              else { e.gone = true; tearApart(e); kill(e, true); }
            }
            if (A.missiles > 0) {
              if (A.launchT > 0) {                 // gauntlets dock while the launch sequence plays
                A.launchT -= dt;
                if (A.launchT <= 0) { say(AB.barrage.name + "!", clamp(p.x - 110, 10, W - 260), p.y - 140, "#ff3b3b", 12); kick(SHK.barrage, 0, 10); haptic("boss"); }
              } else { A.fireT -= dt; while (A.fireT <= 0 && A.missiles > 0) { fireMissile(); A.fireT += 1 / AB.barrage.perSecond; } }
            }
          }
        }
        A.arms.forEach((a) => updateArm(a, dt));
      }

      // ---------- Drawing the ability ----------
      let portalImg = null;
      function drawPortal() {
        const A = S.ab, k = A.open;
        if (!AB || k < 0.02) return;
        const { x, y } = portalPos(), t = performance.now() / 1000;
        ctx.save();
        ctx.globalAlpha = Math.min(1, k * 1.4);
        if (!portalImg) portalImg = makeImage(228, 80, (g2) => {
          const g = g2.createRadialGradient(114, 40, 4, 114, 40, 110);
          g.addColorStop(0, "#0a0015"); g.addColorStop(0.55, "#3a0f6e"); g.addColorStop(0.85, "#b18cff"); g.addColorStop(1, "rgba(177,140,255,0)");
          g2.fillStyle = g; g2.beginPath(); g2.ellipse(114, 40, 112, 38, 0, 0, Math.PI * 2); g2.fill();
        });
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(portalImg, x - 114 * k, y - 40 * k, 228 * k, 80 * k);
        ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = ["#ff4fd8", "#b18cff", "#ffffff"][i];
          ctx.beginPath(); ctx.ellipse(x, y, (98 - i * 14) * k, (32 - i * 5) * k, 0, t * (1.5 + i) + i, t * (1.5 + i) + i + Math.PI * 1.2); ctx.stroke();
        }
        for (let i = 0; i < 10; i++) {
          const a = t * 2.4 + i * 0.63;
          ctx.fillStyle = i % 2 ? "#ffffff" : "#ff4fd8";
          ctx.fillRect(x + Math.cos(a) * 104 * k - 2, y + Math.sin(a) * 34 * k - 2, 4, 4);
        }
        ctx.restore();
      }
      // Gauntlet colours per stance (edit freely). ATTACK = red / scarlet / black with gold; DEFENCE = blue / purple.
      const GAUNTLET_COLORS = {
        attack:  { aura: "255,40,40", body: "#160607", plate: "#4a0c12", plateEdge: "rgba(255,90,90,.9)", spike: "#8a1018", core: "255,59,59", ring: "#ffb347", ringInner: "#ff2a2a",
                   palm: "#2a0a0d", knuckle: "#5c0d14", nozzle: "#ff3b3b", trim: "#f5e6e6" },
        defence: { aura: "90,120,255", body: "#141a33", plate: "#26306e", plateEdge: "rgba(150,175,255,.9)", spike: "#3c4aa0", core: "150,140,255", ring: "#e6e9ff", ringInner: "#7b3bff",
                   palm: "#1b2142", knuckle: "#2b3570", nozzle: "#7b3bff", trim: "#f5f7ff" }
      };
      // the parts of a gauntlet that never change, drawn once per stance (at 2x so they stay sharp when zoomed)
      const GB = { x: -66, y: -36, w: 112, h: 72 }, gauntletCache = {};
      function gauntletImages(stance) {
        if (gauntletCache[stance]) return gauntletCache[stance];
        const C = GAUNTLET_COLORS[stance] || GAUNTLET_COLORS.defence;
        const aura = makeImage(160, 160, (g) => {
          const r = g.createRadialGradient(80, 80, 10, 80, 80, 80);
          r.addColorStop(0, `rgba(${C.aura},.5)`); r.addColorStop(1, `rgba(${C.aura},0)`);
          g.fillStyle = r; g.fillRect(0, 0, 160, 160);
        });
        const body = makeImage(GB.w * 2, GB.h * 2, (g) => {
          g.scale(2, 2); g.translate(-GB.x, -GB.y);
          // nozzles
          for (const ny of [-11, 11]) {
            g.fillStyle = "#0d0a14"; g.fillRect(-62, ny - 8, 14, 16);
            g.strokeStyle = C.nozzle; g.lineWidth = 2; g.strokeRect(-62, ny - 8, 14, 16);
            g.fillStyle = "#9fd8ff"; g.fillRect(-63, ny - 4, 3, 8);
          }
          // spikes along the top and bottom of the forearm
          g.fillStyle = C.spike;
          for (const sx of [-40, -22, -4]) {
            g.beginPath(); g.moveTo(sx - 6, -20); g.lineTo(sx, -33); g.lineTo(sx + 6, -20); g.fill();
            g.beginPath(); g.moveTo(sx - 6, 20); g.lineTo(sx, 33); g.lineTo(sx + 6, 20); g.fill();
          }
          // forearm armour (tapered), white trim
          g.beginPath(); g.moveTo(-50, -20); g.lineTo(6, -23); g.lineTo(14, -19); g.lineTo(14, 19); g.lineTo(6, 23); g.lineTo(-50, 20); g.closePath();
          g.fillStyle = C.body; g.fill();
          g.strokeStyle = C.trim; g.lineWidth = 2; g.stroke();
          // plates
          g.fillStyle = C.plate; g.fillRect(-44, -16, 22, 12); g.fillRect(-44, 4, 22, 12); g.fillRect(-18, -18, 26, 13); g.fillRect(-18, 5, 26, 13);
          g.strokeStyle = C.plateEdge; g.lineWidth = 1;
          g.strokeRect(-44, -16, 22, 12); g.strokeRect(-44, 4, 22, 12); g.strokeRect(-18, -18, 26, 13); g.strokeRect(-18, 5, 26, 13);
          // rivets
          g.fillStyle = "#f5f7ff";
          for (const [rx, ry] of [[-47, -12], [-47, 12], [-25, -15], [-25, 15], [4, -15], [4, 15]]) g.fillRect(rx - 1, ry - 1, 3, 3);
          // wrist ring
          g.fillStyle = C.ring; g.fillRect(13, -21, 7, 42);
          g.fillStyle = C.ringInner; g.fillRect(15, -18, 3, 36);
          // fist: palm block + four knuckles + claws + thumb
          g.fillStyle = C.palm; g.fillRect(20, -19, 22, 38);
          g.strokeStyle = C.trim; g.lineWidth = 2; g.strokeRect(20, -19, 22, 38);
          g.fillStyle = C.knuckle; g.fillRect(24, -26, 12, 8);   // thumb
          g.strokeRect(24, -26, 12, 8);
        });
        return (gauntletCache[stance] = { aura, body });
      }
      // a detailed mechanical gauntlet: thrusters at the back, armoured forearm, clawed fist at the front
      function drawGauntlet(a) {
        const firing = S.ab.missiles > 0 && a.mode === "barrage", now = performance.now();
        const st = a.striking ? "attack" : "defence", C = GAUNTLET_COLORS[st];   // red while attacking, blue on guard
        ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ang); ctx.scale(AB.size, AB.size);
        ctx.imageSmoothingEnabled = true;                // smooth scaling for the ready-made gauntlet image
        const G = gauntletImages(st);
        ctx.drawImage(G.aura, -80, -80, 160, 160);
        // thruster flames
        const fl = (0.55 + a.thrust * 0.9) * (0.8 + Math.random() * 0.4);
        for (const ny of [-11, 11]) {
          const tip = -60 - 40 * fl;
          ctx.fillStyle = "rgba(255,90,30,.85)"; ctx.beginPath(); ctx.moveTo(-58, ny - 8); ctx.lineTo(tip, ny); ctx.lineTo(-58, ny + 8); ctx.fill();
          ctx.fillStyle = "#ffd23f"; ctx.beginPath(); ctx.moveTo(-58, ny - 5); ctx.lineTo(-60 - 26 * fl, ny); ctx.lineTo(-58, ny + 5); ctx.fill();
          ctx.fillStyle = "#bfe6ff"; ctx.beginPath(); ctx.moveTo(-58, ny - 3); ctx.lineTo(-60 - 12 * fl, ny); ctx.lineTo(-58, ny + 3); ctx.fill();
        }
        ctx.drawImage(G.body, GB.x, GB.y, GB.w, GB.h);   // armour, plates, rivets, wrist ring, palm
        // glowing core line
        const pulse = 0.6 + Math.sin(now / 120) * 0.4;
        ctx.fillStyle = `rgba(${C.core},${0.5 + pulse * 0.5})`; ctx.fillRect(-46, -2, 54, 4);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(-46, -1, 54 * pulse, 2);
        const curl = a.grip;
        for (let i = 0; i < 4; i++) {
          const ky = -16 + i * 8.5;
          ctx.fillStyle = C.knuckle; ctx.fillRect(42, ky, 8, 7);
          ctx.fillStyle = "#f5f7ff"; ctx.fillRect(42, ky, 8, 2);
          const len = 14 * (1 - curl * 0.65), bend = curl * (ky + 3) * -0.35;
          ctx.strokeStyle = "#f5f7ff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(50, ky + 3.5); ctx.lineTo(50 + len, ky + 3.5 + bend); ctx.stroke();
          if (firing || a.recoil > 0) { ctx.fillStyle = Math.floor(now / 50) % 2 ? "#ff3b3b" : "#ffd23f"; ctx.fillRect(48 + len, ky + 1 + bend, 6, 5); }
        }
        ctx.restore();
      }
      function drawArms() {
        if (!AB) return;
        S.ab.arms.forEach((a) => { if (a.mode !== "hidden") drawGauntlet(a); });
      }
      function drawAbilityFx() {
        const A = S.ab;
        A.thrown.forEach((t) => {
          ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.ang);
          if (t.piece) {                                   // one torn-off wedge of the enemy
            const a0 = (t.piece.i / t.piece.n) * Math.PI * 2, a1 = ((t.piece.i + 1) / t.piece.n) * Math.PI * 2;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 30, a0, a1); ctx.closePath(); ctx.save(); ctx.clip();
            if (t.sprite) { ctx.fillStyle = "#0b1033"; ctx.fillRect(-30, -30, 60, 60); ctx.drawImage(t.sprite, -26, -26, 52, 52); }
            else drawArt(ctx, JET, -22, -20, 4, t.type === "escort" ? escortCols : JET_COLS);
            ctx.restore();
            ctx.strokeStyle = "#ff8a1f"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 30, a0, a1); ctx.closePath(); ctx.stroke();
          } else if (t.sprite) {
            ctx.fillStyle = "#0b1033"; ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
            ctx.drawImage(t.sprite, -26, -26, 52, 52);
            ctx.strokeStyle = t.color; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.stroke();
          } else drawArt(ctx, JET, -22, -20, 4, t.type === "escort" ? escortCols : JET_COLS);
          ctx.restore();
        });
        A.rockets.forEach((r) => {
          ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(Math.atan2(r.vy, r.vx));
          ctx.fillStyle = "#c9cff5"; ctx.fillRect(-9, -3, 16, 6); ctx.fillStyle = "#ff3b3b"; ctx.fillRect(5, -3, 5, 6);
          ctx.fillStyle = Math.random() < 0.5 ? "#ffd23f" : "#ff8a1f"; ctx.fillRect(-15, -2, 6, 4);
          ctx.restore();
        });
        A.debris.forEach((d) => {
          ctx.save(); ctx.globalAlpha = Math.min(1, d.life * 2); ctx.translate(d.x, d.y); ctx.rotate(d.rot);
          if (d.sprite) { ctx.beginPath(); ctx.rect(d.half < 0 ? -26 : 0, -26, 26, 52); ctx.clip(); if (LAND) ctx.rotate(-Math.PI / 2); ctx.drawImage(d.sprite, -26, -26, 52, 52); }
          else { ctx.fillStyle = d.chunk; ctx.fillRect(-8, -5, 16, 10); }
          ctx.restore();
        });
      }
      function drawAbilityHud(by) {
        if (api.isTouch) return;                // phones show all of this on the buttons instead
        const A = S.ab;
        if (!AB) return;
        const x = SW - 236, y = by - 62;
        ctx.fillStyle = "#060920"; ctx.fillRect(x, y, 226, 56);
        ctx.strokeStyle = A.on > 0 ? "#5b7cff" : A.cd > 0 ? "#4b5490" : "#ffffff"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, 224, 54);
        if (AB.defence) txt("Z ATTACK", x + 8, y + 48, A.on > 0 && A.arms.some(armFree) ? "#ff3b3b" : "#4b5490", 7);
        if (AB.tear) txt((api.isTouch ? "" : "3 ") + "TEAR " + (A.tearing ? "!" : A.tearCd > 0 ? Math.ceil(A.tearCd) + "s" : A.on > 0 ? "READY" : ""), x + 136, y + 48, A.on > 0 && A.tearCd <= 0 ? "#ffd23f" : "#4b5490", 7);
        const ready = A.on <= 0 && A.cd <= 0;
        txt((api.isTouch ? "" : "1 ") + AB.name, x + 8, y + 15, ready ? (Math.floor(performance.now() / 400) % 2 ? "#ffffff" : "#b18cff") : A.on > 0 ? "#b18cff" : "#8d96c9", 8);
        const frac = A.on > 0 ? A.on / AB.duration : A.cd > 0 ? 1 - A.cd / AB.cooldown : 1;
        ctx.fillStyle = "#262d66"; ctx.fillRect(x + 8, y + 22, 120, 8);
        ctx.fillStyle = A.on > 0 ? "#b18cff" : ready ? "#ffffff" : "#4b5490"; ctx.fillRect(x + 8, y + 22, 120 * frac, 8);
        if (AB.barrage) {
          const can = A.on > 0 && !A.used2;
          txt((api.isTouch ? "" : "2 ") + "BARRAGE", x + 136, y + 15, can ? (Math.floor(performance.now() / 200) % 2 ? "#ff3b3b" : "#ffd23f") : A.missiles > 0 ? "#ff3b3b" : "#4b5490", 7);
          if (A.missiles > 0) txt(String(A.missiles), x + 136, y + 33, "#ffd23f", 8);
        }
      }

      // ╔═══════════════════ HEAVENLY DAMNATION (Ganesh) ═══════════════════╗
      const HC = HV && HV.charm, HR = HV && HV.rods, HF = HV && HV.freedom, FS = CAMERA.freedomShake;
      const C_HOLY = ["#ffffff", "#fff3b0", "#ffd23f"], C_ZAP = ["#ffffff", "#ffe866", "#ffd23f"];
      const C_BOMB = ["#ffffff", "#ffd23f", "#ff8a1f", "#ff3b3b", "#4b5490"], C_MSL = ["#ffffff", "#ff8a1f", "#ffd23f"];
      const ALLY_SLOTS = [[-78, -40], [78, -40], [-140, 10], [140, 10], [-44, -115], [44, -115], [-125, -95], [125, -95]];
      function newHv() {
        return { on: 0, cd: 0, padT: 0, allies: [], beams: [],
          rodsT: 0, rodsCd: 0, rodAcc: 0, arrows: [], bolts: [],
          frT: -1, usedFr: false, frQueue: [], planes: [], bombs: [], fmissiles: [], noisy: 0,
          stats: { converted: 0, arrows: 0, direct: 0, chains: 0, bombs: 0, missiles: 0, planesHit: 0, planesDown: 0 } };
      }
      const ok = (o) => !!o && !o.gone && !o.dying;
      const hvReady = () => HV && !S.p.dead && S.state !== "choose" && S.t !== 0 && !paused;
      function hitBoss(B, dmg) {
        B.hp -= dmg; B.hit = 0.08;
        if (B.hp <= 0 && !B.dying) { B.dying = 0.001; SFX.big(); shake(0.6); }
      }

      // ---- 1) HEAVEN'S CHARM ----
      function activateCharm() {
        const V = S.hv;
        if (!hvReady() || V.on > 0 || V.cd > 0) return;
        V.on = HC.duration; V.usedFr = false;
        banner(HC.name, "HEAVENLY DAMNATION", "#fff3b0", 2.2);
        SFX.power(); haptic("boss"); shake(0.3); S.flash = 0.35; S.flashC = "#fffbe6";
        ring(S.p.x, S.p.y, 170, "#ffffff", 0.7); ring(S.p.x, S.p.y, 110, "#ffd23f", 0.5);
        boom(S.p.x, S.p.y, C_HOLY, 30, 320, MID);
      }
      function convert(e) {                     // an enemy aircraft switches sides, for good
        const V = S.hv;
        e.gone = true;
        const a = { x: e.x, y: e.y, vx: 0, vy: 0, type: e.type, sprite: e.sprite, color: e.color, r: e.r, fire: rnd(0.2, 0.6), t: rnd(0, 6), glow: 1, life: HC.allyTime, leaving: false };
        V.allies.push(a);
        V.beams.push({ a, life: 0.45 });
        ring(e.x, e.y, 70, "#ffffff", 0.5); boom(e.x, e.y, C_HOLY, 16, 200, SMALL);
        say("BLESSED!", e.x - 40, e.y - 24, "#fff3b0", 10);
        SFX.coin(); haptic("pick"); V.stats.converted++;
      }
      function updateAllies(dt) {
        const V = S.hv, p = S.p, fighting = S.enemies.length || S.bosses.length;
        let slot = 0;
        for (const a of V.allies) {
          a.t += dt; a.glow = Math.max(0, a.glow - dt);
          if (S.hv.on <= 0) a.life -= dt;                 // the 7 s countdown only runs once Heaven's Charm has ended
          if (a.life <= 0 && !a.leaving) { a.leaving = true; ring(a.x, a.y, 50, "#fff3b0", 0.4); say("FAREWELL", a.x - 34, a.y - 26, "#fff3b0", 8); }
          if (a.leaving) {                                  // its time is up: climbs away off the top of the field
            a.vy -= 1400 * dt; a.vx *= Math.pow(0.2, dt); a.x += a.vx * dt; a.y += a.vy * dt;
            if (a.y < -80) a.gone = true;
            continue;
          }
          const i = slot++;
          const sl = ALLY_SLOTS[i % ALLY_SLOTS.length];
          const tx = clamp(p.x + sl[0] + Math.sin(a.t * 1.3) * 14, X(30), X(W - 30));
          const ty = clamp(p.y + sl[1] + Math.cos(a.t * 1.7) * 10, BOUND.y0 - 170, BOUND.y1);
          a.vx += ((tx - a.x) * 9 - a.vx * 5) * dt; a.vy += ((ty - a.y) * 9 - a.vy * 5) * dt;
          a.x += a.vx * dt; a.y += a.vy * dt;
          a.fire -= dt;
          if (a.fire <= 0 && fighting && !p.dead) {
            a.fire = HC.allyFireGap * rnd(0.85, 1.15);
            let best = null, bd = 1e12;                    // lean the shot toward the nearest enemy ahead
            for (const e of S.enemies) { if (e.gone || e.y > a.y) continue; const dd = (e.x - a.x) ** 2 + (e.y - a.y) ** 2; if (dd < bd) { bd = dd; best = e; } }
            const vx = best ? clamp(((best.x - a.x) / Math.max(60, a.y - best.y)) * 820, -260, 260) : 0;
            S.bullets.push({ x: a.x, y: a.y - 22, vx, vy: -820, dmg: bulletDmg() * HC.allyDamage, holy: true });
          }
        }
        prune(V.allies, (a) => !a.gone);
        V.beams.forEach((b) => { b.life -= dt; });
        prune(V.beams, (b) => b.life > 0);
      }

      // ---- 2) RODS FROM GOD ----
      function startRods() {
        const V = S.hv;
        if (!hvReady() || V.on <= 0 || V.rodsT > 0 || V.rodsCd > 0) return;
        V.rodsT = HR.time; V.rodAcc = 0;
        say(HR.name + "!", clamp(S.p.x - 110, 10, W - 250), S.p.y - 110, "#ffe866", 11);
        SFX.warn(); haptic("hit"); shake(0.2); S.flash = 0.15; S.flashC = "#ffe866";
      }
      // arrows fly down and to the RIGHT on screen; in landscape the field is turned, so that is a different field direction
      const ROD_DX = 1, ROD_DY = LAND ? -1 : 1;
      // aim at a spot in the field, then start the arrow back along its 45° line, just outside the field
      function spawnArrow() {
        const tx = X(rnd(0, W)), ty = rnd(20, H * 0.8);
        const back = Math.min(ROD_DX > 0 ? tx + 60 : W + 60 - tx, ROD_DY > 0 ? ty + 60 : H + 60 - ty);
        S.hv.arrows.push({ x: tx - back * ROD_DX, y: ty - back * ROD_DY, v: Math.random() < 0.5 ? 0 : 1 });
        S.hv.stats.arrows++;
        api.sound && api.sound("rodWhistle");
      }
      const jag = (x1, y1, x2, y2) => {
        const pts = [x1, y1];
        for (let i = 1; i < 7; i++) { const t = i / 7; pts.push(x1 + (x2 - x1) * t + rnd(-12, 12), y1 + (y2 - y1) * t + rnd(-12, 12)); }
        pts.push(x2, y2); return pts;
      };
      function chainFrom(src) {                 // lightning jumps from a direct hit to the nearest others
        const V = S.hv, got = [];
        for (let k = 0; k < HR.chainTargets; k++) {
          let best = null, bd = HR.chainRange ** 2;
          for (const o of S.enemies) { if (o.gone || o === src || got.includes(o)) continue; const dd = d2(o, src); if (dd < bd) { bd = dd; best = o; } }
          if (!best) break;
          got.push(best);
        }
        for (const o of got) {
          V.bolts.push({ pts: jag(src.x, src.y, o.x, o.y), life: 0.22 });
          o.hp -= o.maxHp * HR.chainDamage; o.hit = 0.12;
          boom(o.x, o.y, C_ZAP, 6, 160, SMALL);
          if (o.hp <= 0) { o.gone = true; kill(o, true); }
          V.stats.chains++;
        }
      }
      function updateRods(dt) {
        const V = S.hv, sp = HR.speed / Math.SQRT2;
        if (V.rodsT > 0) {
          V.rodsT -= dt; V.rodAcc += dt * HR.perSecond;
          while (V.rodAcc >= 1) { V.rodAcc--; spawnArrow(); }
          if (V.rodsT <= 0) { V.rodsT = 0; V.rodsCd = HR.cooldown; }
        }
        const steps = Math.max(1, Math.ceil((HR.speed * dt) / 16));   // fast arrows: check hits in small steps so none pass through
        for (const r of V.arrows) {
          if (Math.random() < 0.12) addPart(r.x, r.y, rnd(-30, 30), rnd(-30, 30), 0.2, 0.2, pick(C_ZAP), 2);
          for (let k = 0; k < steps && !r.gone; k++) {
          r.x += (sp * ROD_DX * dt) / steps; r.y += (sp * ROD_DY * dt) / steps;
          const tx = r.x + 28 * ROD_DX, ty = r.y + 28 * ROD_DY;   // the arrow's tip
          for (const e of S.enemies) {
            if (e.gone || (e.x - tx) ** 2 + (e.y - ty) ** 2 > (e.r + 10) ** 2) continue;
            r.gone = true; e.gone = true; V.stats.direct++;
            V.bolts.push({ pts: jag(tx - 30 * ROD_DX, ty - 30 * ROD_DY, e.x, e.y), life: 0.15 });
            kill(e); chainFrom(e);
            if (S.hitSnd <= 0) { SFX.hit(); S.hitSnd = 0.05; }
            break;
          }
          if (!r.gone) for (const B of S.bosses) {
            if (B.dying || B.y < 40 || (B.x - tx) ** 2 + (B.y - ty) ** 2 > (B.r + 8) ** 2) continue;
            r.gone = true; hitBoss(B, HR.bossDamage); boom(tx, ty, C_ZAP, 8, 180, SMALL); break;
          }
          }
          if (r.y > H + 100 || r.y < -100 || r.x > W + 100 || r.x < -100) r.gone = true;
        }
        prune(V.arrows, (r) => !r.gone);
        V.bolts.forEach((b) => { b.life -= dt; });
        prune(V.bolts, (b) => b.life > 0);
      }

      // ---- 3) FREEDOM ----
      function startFreedom() {
        const V = S.hv;
        if (!hvReady() || V.on <= 0 || V.frT >= 0 || V.usedFr) return;
        V.usedFr = true;
        V.frT = 0; V.noisy = 0;
        const q = [], lanes = b2Lanes(HF.b2);       // B-2s first, then the Raptors, then the Warthogs
        for (let i = 0; i < HF.b2; i++) q.push({ at: i * 0.08, kind: "b2", x: lanes[i] });
        for (let i = 0; i < HF.f22; i++) q.push({ at: 0.6 + i * 0.06, kind: "f22", x: X(rnd(50, W - 50)) });
        for (let i = 0; i < HF.a10; i++) q.push({ at: 1.6 + i * 0.09, kind: "a10", x: X(W * (0.12 + (0.76 * ((i * 7) % HF.a10)) / Math.max(1, HF.a10 - 1))) });
        q.sort((a, b) => a.at - b.at);
        V.frQueue = q;
        if (!(api.sound && api.sound("freedom"))) SFX.start();
        banner(HF.name, "BOMBS AWAY", "#ff3b3b", 2);
        haptic("boss"); shake(FS.call, rnd(-30, 30), 40); S.flash = 0.25; S.flashC = "#ffffff";
      }
      function b2Lanes(n) {                      // fly the bombers over the busiest parts of the field
        const cand = [];
        for (let k = 0; k <= 8; k++) {
          const x = X(60 + (k * (W - 120)) / 8); let c = Math.random() * 0.5;
          for (const e of S.enemies) if (!e.gone && e.y > 0 && Math.abs(e.x - x) < 70) c++;
          for (const B of S.bosses) if (!B.dying && Math.abs(B.x - x) < B.r) c += 3;
          cand.push({ x, c });
        }
        cand.sort((a, b) => b.c - a.c);
        const best = [];
        for (const c of cand) { if (best.every((x) => Math.abs(x - c.x) > 110)) best.push(c.x); if (best.length >= 4) break; }
        const out = [];                           // many bombers: cycle over the best lanes, a little apart each time
        for (let i = 0; i < n; i++) out.push(clamp(best[i % best.length] + (i < best.length ? 0 : rnd(-45, 45)), X(50), X(W - 50)));
        return out;
      }
      function dropPlan(x) {                     // where along its path a B-2 lets go of its bombs
        const ys = [];
        for (const e of S.enemies) if (!e.gone && Math.abs(e.x - x) < 90 && e.y > 40 && e.y < H * 0.8) ys.push(e.y);
        for (const B of S.bosses) if (!B.dying && Math.abs(B.x - x) < B.r + 40 && B.y > 40) ys.push(B.y);
        ys.sort((a, b) => b - a);
        const out = [];
        for (const y of ys.concat([H * 0.62, H * 0.42, H * 0.22])) { if (out.length >= HF.b2Bombs) break; if (out.every((o) => Math.abs(o - y) > 70)) out.push(y); }
        return out.sort((a, b) => b - a);
      }
      function spawnPlane(q) {
        const V = S.hv, P = PLANES[q.kind], w = P.art[0].length * P.size, h = P.art.length * P.size;
        const pl = { kind: q.kind, hp: HF.hp[q.kind], hit: 0, x: q.x, y: H + h, w, h, vy: -HF.speed[q.kind] * rnd(0.95, 1.05), snd: null, gun: null, drops: q.kind === "b2" ? dropPlan(q.x) : [], fired: 0, gunT: 0, shooting: false };
        if (q.kind !== "b2" && (V.noisy++ % HF.flybyEvery === 0)) {   // B-2s are silent; one flyby per N jets
          const s = api.sound && api.sound("flyby");
          if (s && s.stop) pl.snd = s;
        }
        V.planes.push(pl);
      }
      function planeDown(pl) {
        pl.gone = true; pl.drops = []; S.hv.stats.planesDown++;
        if (pl.snd) pl.snd.stop(); if (pl.gun) pl.gun.stop(0.08);
        boom(pl.x, pl.y, ["#ffffff", "#ffd23f", "#ff8a1f", "#4b5490", "#9aa2b8"], 26, 300, MID); ring(pl.x, pl.y, pl.w * 0.7, "#ff8a1f", 0.5);
        say(pl.kind === "b2" ? "B-2 DOWN" : pl.kind === "f22" ? "F-22 DOWN" : "A-10 DOWN", pl.x - 40, pl.y, "#ff3b3b", 9);
        shake(FS.planeDown, rnd(-10, 10), rnd(-10, 10));
        if (!(api.sound && api.sound("explode"))) SFX.boom();
      }
      function fireJetMissile(pl) {
        const tgt = pickWhere(S.enemies, (e) => !e.gone && e.y > 0) || pickWhere(S.bosses, (B) => !B.dying && B.y > 40);
        S.hv.fmissiles.push({ x: pl.x + (pl.fired % 2 ? 12 : -12), y: pl.y, vx: rnd(-160, 160), vy: pl.vy * 0.35, tgt, life: 2.6 });
        S.hv.stats.missiles++;
      }
      function updateFreedom(dt) {
        const V = S.hv;
        if (V.frT >= 0) {
          V.frT += dt;
          while (V.frQueue.length && V.frQueue[0].at <= V.frT && V.planes.length < HF.maxOnScreen) spawnPlane(V.frQueue.shift());
          if (!V.frQueue.length && !V.planes.length && !V.bombs.length && !V.fmissiles.length) V.frT = -1;
        }
        for (const pl of V.planes) {
          pl.y += pl.vy * dt;
          if (pl.kind === "b2") {
            while (pl.drops.length && pl.y <= pl.drops[0]) {
              V.bombs.push({ x: pl.x + rnd(-16, 16), y: pl.drops.shift(), t: 0 });
              api.sound && api.sound("bombDrop");
            }
          } else if (pl.kind === "f22") {
            if (pl.fired < HF.f22Missiles && pl.y < H * 0.8 - pl.fired * 45) { fireJetMissile(pl); pl.fired++; }
            if (Math.random() < 0.3) addPart(pl.x + rnd(-4, 4), pl.y + pl.h / 2, rnd(-20, 20), 260, 0.15, 0.15, pick(C_THRUST), 3);
          } else {                                    // A-10: strafes with its gun while over the field
            const over = pl.y < H * 0.92 && pl.y > H * 0.1;
            if (over) {
              if (!pl.shooting) { pl.shooting = true; const s = api.sound && api.sound("gatling"); if (s && s.stop) pl.gun = s; }
              pl.gunT -= dt; shake(FS.strafe * dt, rnd(-2, 2), rnd(-2, 2));
              while (pl.gunT <= 0) { pl.gunT += 1 / HF.gunRate; S.bullets.push({ x: pl.x + rnd(-3, 3), y: pl.y - pl.h / 2, vx: rnd(-35, 35), vy: -2400, dmg: HF.gunDamage * waveHp(), gun: true }); }
            } else if (pl.shooting && pl.gun) { pl.gun.stop(0.08); pl.gun = null; }
          }
          if (pl.y < -pl.h) { pl.gone = true; if (pl.snd) pl.snd.stop(); if (pl.gun) pl.gun.stop(0.08); }
        }
        // enemy bullets can bring planes down
        if (V.planes.length) for (const b of S.eb) {
          if (b.gone) continue;
          for (const pl of V.planes) {
            if (pl.gone || Math.abs(b.x - pl.x) > pl.w * 0.42 || Math.abs(b.y - pl.y) > pl.h * 0.42) continue;
            b.gone = true; pl.hp--; pl.hit = 0.08; V.stats.planesHit++; boom(b.x, b.y, C_SHIELD, 3, 100, SMALL);
            if (pl.hp <= 0) planeDown(pl);
            break;
          }
        }
        prune(V.planes, (pl) => !pl.gone);
        for (const b of V.bombs) {
          b.t += dt;
          if (b.t >= 0.5) {
            b.gone = true; V.stats.bombs++;
            blast(b.x, b.y, HF.bombBlast, HF.bombDamage * waveHp(), C_BOMB);
            boom(b.x, b.y, C_BOMB, 8, 380, MID);
            shake(FS.bomb, rnd(-14, 14), rnd(-14, 14)); haptic("hit");
            if (!(api.sound && api.sound("bombHit"))) SFX.boom();
          }
        }
        prune(V.bombs, (b) => !b.gone);
        for (const m of V.fmissiles) {
          m.life -= dt;
          if (!ok(m.tgt)) m.tgt = pickWhere(S.enemies, (e) => !e.gone && e.y > 0);
          const sp = Math.min(1100, Math.hypot(m.vx, m.vy) + 1800 * dt);
          let ang = Math.atan2(m.vy, m.vx);
          if (m.tgt) { const want = Math.atan2(m.tgt.y - m.y, m.tgt.x - m.x); ang += clamp(angDiff(ang, want), -8 * dt, 8 * dt); }
          m.vx = Math.cos(ang) * sp; m.vy = Math.sin(ang) * sp; m.x += m.vx * dt; m.y += m.vy * dt;
          if (Math.random() < 0.35) addPart(m.x, m.y, rnd(-20, 20), rnd(-20, 20), 0.3, 0.3, pick(C_SMOKE), 3);
          if (m.tgt && d2(m, m.tgt) < ((m.tgt.r || 26) + 10) ** 2) {
            m.gone = true; blast(m.x, m.y, HF.missileBlast, HF.missileDamage * waveHp(), C_MSL); shake(FS.missile, rnd(-6, 6), rnd(-6, 6));
            if (!(api.sound && api.sound("missileHit")) && Math.random() < 0.3) SFX.boom();
          }
          if (m.life <= 0 || m.y < -80 || m.y > H + 80 || m.x < -80 || m.x > W + 80) m.gone = true;
        }
        prune(V.fmissiles, (m) => !m.gone);
      }

      function updateHeaven(dt) {
        const V = S.hv;
        if (V.on > 0) {
          V.on -= dt;
          if (V.on <= 0) { V.on = 0; V.cd = HC.cooldown; SFX.pause(); }
          else {
            for (const e of S.enemies) {             // every incoming aircraft gets one roll
              if (e.gone || e.charmRoll || e.y < 10) continue;
              e.charmRoll = true;
              if (V.allies.reduce((n, a) => n + (a.leaving ? 0 : 1), 0) < HC.maxAllies && Math.random() < HC.convertChance) convert(e);
            }
            if (Math.random() < 0.5) { const a = rnd(0, Math.PI * 2); addPart(S.p.x + Math.cos(a) * HC.auraRadius, S.p.y + Math.sin(a) * HC.auraRadius, 0, -40, 0.5, 0.5, pick(C_HOLY), 2); }
          }
        } else if (V.cd > 0) V.cd = Math.max(0, V.cd - dt);
        if (V.rodsCd > 0) V.rodsCd = Math.max(0, V.rodsCd - dt);
        updateAllies(dt); updateRods(dt); updateFreedom(dt);
        V.padT -= dt;
        if (V.padT <= 0 && api.button) {
          V.padT = 0.2;
          api.button("1", V.on > 0 ? { text: Math.ceil(V.on) + "s", cls: "active" } : V.cd > 0 ? { text: Math.ceil(V.cd) + "s", cls: "cooldown" } : { text: "READY", cls: "ready" });
          api.button("2", V.rodsT > 0 ? { text: "RAIN!", cls: "active" } : V.rodsCd > 0 ? { text: Math.ceil(V.rodsCd) + "s", cls: "cooldown" } : V.on > 0 ? { text: "READY", cls: "glow" } : { text: "", cls: "cooldown" });
          api.button("3", V.frT >= 0 ? { text: "STRIKE", cls: "active" } : V.on > 0 && !V.usedFr ? { text: "FIRE!", cls: "glow" } : { text: "", cls: "cooldown" });
        }
      }

      // ---- drawing ----
      let auraImg = null, allyGlow = null, arrowImgs = null, missileImgs = null, allyBody = null;
      const shadowImgs = {};
      function arrowImages() {                   // a lightning arrow, made once (2 flickers), already turned 45°
        if (arrowImgs) return arrowImgs;
        arrowImgs = [0, 1].map(() => makeImage(84, 84, (g) => {
          g.translate(42, 42); g.rotate(Math.atan2(ROD_DY, ROD_DX)); g.translate(-40, 0);
          const pts = [[0, 0]]; for (let i = 1; i < 6; i++) pts.push([i * 9, rnd(-5, 5)]); pts.push([56, 0]);
          const line = (w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
          line(9, "rgba(255,210,63,.25)"); line(4, "#ffe866"); line(1.5, "#ffffff");
          g.fillStyle = "rgba(255,210,63,.35)"; g.beginPath(); g.moveTo(80, 0); g.lineTo(50, -15); g.lineTo(50, 15); g.fill();
          g.fillStyle = "#ffe866"; g.beginPath(); g.moveTo(78, 0); g.lineTo(54, -10); g.lineTo(59, 0); g.lineTo(54, 10); g.closePath(); g.fill();
          g.strokeStyle = "#ffffff"; g.lineWidth = 1.5; g.stroke();
        }));
        return arrowImgs;
      }
      function glowImage(r, inner, outer) {
        return makeImage(r * 2, r * 2, (g) => {
          const gr = g.createRadialGradient(r, r, 0, r, r, r);
          gr.addColorStop(0, inner); gr.addColorStop(0.55, outer); gr.addColorStop(1, "rgba(255,243,176,0)");
          g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2);
        });
      }
      const polyline = (pts) => { ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.stroke(); };
      function drawAlly(a) {
        ctx.drawImage(allyGlow, a.x - 40, a.y - 40, 80, 80);
        if (a.type === "jet" || a.type === "escort") {
          ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.PI); drawArt(ctx, JET, -22, -20, 4, HOLY_JET); ctx.restore();
        } else {
          if (!allyBody) allyBody = makeImage(92, 92, (g) => {   // wings, dark disc, gold ring and halo (the face goes on top)
            const x = 46, y = 54;
            g.fillStyle = "#fff3b0";
            g.fillRect(x - 38, y - 4, 12, 8); g.fillRect(x - 44, y - 12, 8, 20); g.fillRect(x + 26, y - 4, 12, 8); g.fillRect(x + 36, y - 12, 8, 20);
            g.fillStyle = "#0b1033"; g.beginPath(); g.arc(x, y, 27, 0, Math.PI * 2); g.fill();
            g.strokeStyle = "#ffd23f"; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.stroke();
            g.strokeStyle = "#ffe866"; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y - 30, 14, 4, 0, 0, Math.PI * 2); g.stroke();
          });
          ctx.drawImage(allyBody, a.x - 46, a.y - 54);
          upright(a.x, a.y, () => ctx.drawImage(a.sprite, -22, -22, 44, 44));
        }
        if (a.type === "jet" || a.type === "escort") { ctx.strokeStyle = "#ffe866"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(a.x, a.y - 30, 14, 4, 0, 0, Math.PI * 2); ctx.stroke(); }   // halo
        if (a.glow > 0) { ctx.globalAlpha = a.glow; ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(a.x, a.y, 30, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
      }
      // under the bullets and your ship: the aura, allies, falling bombs
      function drawHeavenLow() {
        const V = S.hv, p = S.p, now = performance.now() / 1000;
        if (!auraImg) { auraImg = glowImage(Math.round(HC.auraRadius * 1.35), "rgba(255,255,255,.55)", "rgba(255,243,176,.28)"); allyGlow = glowImage(40, "rgba(255,243,176,.35)", "rgba(255,210,63,.12)"); }
        ctx.save(); ctx.imageSmoothingEnabled = true;
        V.allies.forEach(drawAlly);
        if (V.on > 0 && !p.dead) {
          const k = Math.min(1, V.on * 2, (HC.duration - V.on) * 4) * (1 + Math.sin(now * 5) * 0.06), R = auraImg.width / 2 * k;
          ctx.drawImage(auraImg, p.x - R, p.y - R, R * 2, R * 2);
          ctx.globalAlpha = 0.7; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, HC.auraRadius * k, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 1; ctx.fillStyle = "#fff3b0"; ctx.beginPath();
          for (let i = 0; i < 8; i++) { const a = now * 1.6 + (i * Math.PI) / 4; ctx.rect(p.x + Math.cos(a) * HC.auraRadius * k - 2, p.y + Math.sin(a) * HC.auraRadius * 0.8 * k - 2, 4, 4); }
          ctx.fill();
        }
        ctx.restore();
        for (const b of V.bombs) {                // shrinks as it falls away from the camera
          const s = 1 - (b.t / 0.5) * 0.6;
          ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.beginPath(); ctx.arc(b.x + 10 * s, b.y + 14 * s, 6 * s, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#23263a"; ctx.fillRect(b.x - 4 * s, b.y - 9 * s, 8 * s, 18 * s);
          ctx.fillStyle = "#ff3b3b"; ctx.fillRect(b.x - 6 * s, b.y + 6 * s, 12 * s, 3 * s);
        }
      }
      // above everything in the field: lightning, missiles, beams, and the planes themselves
      function drawHeavenHigh() {
        const V = S.hv;
        const imgs = V.arrows.length ? arrowImages() : null, flick = Math.floor(performance.now() / 70) % 2;
        for (const r of V.arrows) ctx.drawImage(imgs[(r.v + flick) % 2], r.x - 42, r.y - 42);
        for (const b of V.bolts) {
          ctx.globalAlpha = Math.min(1, b.life / 0.12);
          ctx.strokeStyle = "rgba(255,232,102,.45)"; ctx.lineWidth = 6; polyline(b.pts);
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; polyline(b.pts);
        }
        ctx.globalAlpha = 1;
        for (const b of V.beams) {
          ctx.globalAlpha = b.life / 0.45;
          ctx.strokeStyle = "rgba(255,243,176,.5)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(S.p.x, S.p.y); ctx.lineTo(b.a.x, b.a.y); ctx.stroke();
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.stroke();
        }
        ctx.globalAlpha = 1;
        if (V.fmissiles.length && !missileImgs) missileImgs = ["#ffd23f", "#ff8a1f"].map((fc) => makeImage(24, 4, (g) => {
          g.fillStyle = "#e6e9ff"; g.fillRect(6, 0, 14, 4); g.fillStyle = "#ff3b3b"; g.fillRect(19, 0, 4, 4); g.fillStyle = fc; g.fillRect(0, 0, 6, 4);
        }));
        for (const m of V.fmissiles) {
          ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(Math.atan2(m.vy, m.vx));
          ctx.drawImage(missileImgs[Math.random() < 0.5 ? 0 : 1], -14, -2);
          ctx.restore();
        }
        for (const pl of V.planes) {
          const P = PLANES[pl.kind];
          const sh = shadowImgs[pl.kind] || (shadowImgs[pl.kind] = makeImage(pl.w * 0.84 + 2, pl.h * 0.6 + 2, (g) => {
            g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(pl.w * 0.42 + 1, pl.h * 0.3 + 1, pl.w * 0.42, pl.h * 0.3, 0, 0, Math.PI * 2); g.fill();
          }));
          ctx.drawImage(sh, pl.x + 22 - sh.width / 2, pl.y + 34 - sh.height / 2);
          if (pl.kind !== "b2") {                  // afterburners
            ctx.fillStyle = Math.random() < 0.5 ? "#ffd23f" : "#ff8a1f";
            const fl = rnd(10, 22);
            if (pl.kind === "f22") ctx.fillRect(pl.x - 4, pl.y + pl.h / 2, 8, fl);
            else { ctx.fillRect(pl.x - 9, pl.y + 8, 4, fl * 0.6); ctx.fillRect(pl.x + 5, pl.y + 8, 4, fl * 0.6); }
          }
          drawArt(ctx, P.art, Math.round(pl.x - pl.w / 2), Math.round(pl.y - pl.h / 2), P.size, P.cols);
          if (pl.hit > 0) { pl.hit -= 1 / 60; ctx.globalAlpha = 0.55; ctx.fillStyle = "#ffffff"; ctx.fillRect(pl.x - pl.w * 0.3, pl.y - pl.h * 0.3, pl.w * 0.6, pl.h * 0.6); ctx.globalAlpha = 1; }
          if (pl.shooting && pl.y > H * 0.1 && Math.random() < 0.7) { ctx.fillStyle = "#fff3b0"; ctx.fillRect(pl.x - 3, pl.y - pl.h / 2 - 8, 6, 8); }
        }
      }
      function drawHeavenHud(by) {
        if (api.isTouch || !HV) return;                  // phones show this on the buttons
        const V = S.hv, x = SW - 236, y = by - 62, blink = Math.floor(performance.now() / 300) % 2;
        ctx.fillStyle = "#060920"; ctx.fillRect(x, y, 226, 56);
        ctx.strokeStyle = V.on > 0 ? "#fff3b0" : V.cd > 0 ? "#4b5490" : "#ffffff"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, 224, 54);
        const ready = V.on <= 0 && V.cd <= 0;
        txt("1 " + HC.name, x + 8, y + 15, ready ? (blink ? "#ffffff" : "#ffd23f") : V.on > 0 ? "#fff3b0" : "#8d96c9", 7);
        const frac = V.on > 0 ? V.on / HC.duration : V.cd > 0 ? 1 - V.cd / HC.cooldown : 1;
        ctx.fillStyle = "#262d66"; ctx.fillRect(x + 8, y + 22, 120, 8);
        ctx.fillStyle = V.on > 0 ? "#fff3b0" : ready ? "#ffffff" : "#4b5490"; ctx.fillRect(x + 8, y + 22, 120 * frac, 8);
        txt("ALLIES " + V.allies.length + "/" + HC.maxAllies, x + 8, y + 48, V.allies.length ? "#ffe866" : "#4b5490", 7);
        const st = (busy, cd) => (busy ? "!" : cd > 0 ? " " + Math.ceil(cd) : "");
        const col = (busy, cd) => (busy ? "#ffe866" : V.on > 0 && cd <= 0 ? (blink ? "#ffffff" : "#ffd23f") : "#4b5490");
        txt("2 RODS" + st(V.rodsT > 0, V.rodsCd), x + 140, y + 30, col(V.rodsT > 0, V.rodsCd), 7);
        txt("3 FREEDOM" + (V.frT >= 0 ? "!" : V.usedFr && V.on > 0 ? " USED" : ""), x + 140 - 14, y + 48, col(V.frT >= 0, V.usedFr ? 1 : 0), 7);
      }

      // ---------- Drawing ----------
      // In landscape the playfield is turned a quarter turn, so "up" points right.
      const fieldTransform = () => (LAND ? ctx.setTransform(0, 1, -1, 0, H, 0) : ctx.setTransform(1, 0, 0, 1, 0, 0));
      // draw something (a face, a number) so it stays upright on screen whatever the orientation
      const upright = (x, y, fn) => { ctx.save(); ctx.translate(x, y); if (LAND) ctx.rotate(-Math.PI / 2); fn(); ctx.restore(); };
      // Text (with its shadow) is drawn once into a small image and reused until the words change,
      // e.g. the score is only redrawn when the number goes up.
      const textCache = new Map(), fontReady = {};
      function textImage(t, c, size) {
        const key = size + "|" + c + "|" + t;
        let im = textCache.get(key);
        if (im) return im;
        const f = font(size);
        if (!fontReady[size]) {                            // don't keep images made with the fallback font
          if (document.fonts && !document.fonts.check(f)) return null;
          fontReady[size] = true;
        }
        if (textCache.size > 400) textCache.clear();       // old scores etc. pile up: start fresh now and then
        ctx.font = f;
        const m = ctx.measureText(t), asc = Math.ceil(m.actualBoundingBoxAscent || size) + 1, desc = Math.ceil(m.actualBoundingBoxDescent || 0) + 1;
        const w = Math.ceil(m.width) + 4, h = asc + desc + 2;
        im = document.createElement("canvas"); im.width = Math.max(1, w); im.height = Math.max(1, h);
        const g = im.getContext("2d");
        g.font = f; g.textBaseline = "alphabetic";
        g.fillStyle = "#000"; g.fillText(t, 2, asc + 2); g.fillStyle = c; g.fillText(t, 0, asc);
        im.asc = asc; im.tw = m.width;
        textCache.set(key, im);
        return im;
      }
      const txt = (t, x, y, c = "#fff", size = 14, align = "left") => {
        const im = textImage(String(t), c, size);
        if (!im) { ctx.font = font(size); ctx.textAlign = align; ctx.fillStyle = "#000"; ctx.fillText(t, x + 2, y + 2); ctx.fillStyle = c; ctx.fillText(t, x, y); return; }
        const ox = align === "center" ? im.tw / 2 : align === "right" ? im.tw : 0;
        ctx.drawImage(im, Math.round(x - ox), Math.round(y - im.asc));
      };
      // particles: grouped by colour and 4 fade levels, each group drawn in a single fill
      const partGroups = new Map();
      function drawParts() {
        partGroups.forEach((g) => { g.length = 0; });
        for (const q of S.parts) {
          const lv = Math.max(1, Math.ceil(Math.min(1, (q.life / (q.max || 0.9)) * 2) * 3)), k = q.c + lv;
          let g = partGroups.get(k);
          if (!g) { g = []; g.c = q.c; g.a = lv / 3; partGroups.set(k, g); }
          g.push(q);
        }
        partGroups.forEach((g) => {
          if (!g.length) return;
          ctx.globalAlpha = g.a; ctx.fillStyle = g.c; ctx.beginPath();
          for (const q of g) ctx.rect(q.x, q.y, q.s, q.s);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
      }
      let bgGrad = null, lowGrad = null;
      const nebulaImg = {};
      function drawBg() {
        if (!bgGrad || bgGrad.h !== H) {
          bgGrad = ctx.createLinearGradient(0, 0, 0, H); bgGrad.h = H;
          bgGrad.addColorStop(0, "#02030f"); bgGrad.addColorStop(1, "#0b1033");
        }
        ctx.fillStyle = bgGrad; ctx.fillRect(-80, -80, W + 160, H + 160);
        const par = (S.p.x - W / 2);
        ctx.imageSmoothingEnabled = true;                // soft glows: smooth when stretched
        nebulas.forEach((n) => {
          const img = nebulaImg[n.c] || (nebulaImg[n.c] = makeImage(128, 128, (g) => {
            const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
            r.addColorStop(0, `rgba(${n.c},.16)`); r.addColorStop(1, `rgba(${n.c},0)`);
            g.fillStyle = r; g.fillRect(0, 0, 128, 128);
          }));
          ctx.drawImage(img, n.x - n.r - par * 0.03, n.y - n.r, n.r * 2, n.r * 2);
        });
        ctx.imageSmoothingEnabled = false;
        const P = S.planet, px = P.x - par * 0.05;
        ctx.globalAlpha = 0.45; ctx.fillStyle = P.c; ctx.beginPath(); ctx.arc(px, P.y, P.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.25; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(px + P.r * 0.3, P.y - P.r * 0.2, P.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.5; ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(px, P.y, P.r * 1.6, P.r * 0.35, -0.3, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        layers.forEach((l, i) => {
          ctx.fillStyle = ["#4b5490", "#a9b0e0", "#ffffff"][i];
          const off = par * [0.04, 0.09, 0.16][i], stretch = S.p.boosting ? 4 : 1;
          ctx.beginPath();                               // all stars of one layer in a single fill
          l.forEach((s) => ctx.rect(Math.floor(s.x - off), Math.floor(s.y), s.s, s.s * (i === 2 ? 3 : 1) * stretch));
          ctx.fill();
        });
        // boost speed lines
        ctx.fillStyle = "rgba(255,255,255,.35)";
        S.lines.forEach((l) => ctx.fillRect(l.x, l.y, 2, l.len));
      }
      function drawShip() {
        const p = S.p;
        if (p.dead) return;
        if (p.inv > 0 && Math.floor(p.inv * 14) % 2) return;
        ctx.save(); ctx.translate(p.x, p.y);
        ctx.rotate(p.bank * 0.18);
        ctx.scale(1 - Math.abs(p.bank) * 0.22, 1);           // squashes sideways = looks like it's banking
        const x = -22, y = -24;
        const fl = (p.boosting ? 18 : 6) + Math.random() * 12;
        ctx.fillStyle = p.boosting ? "#33e1ff" : "#ff8a1f"; ctx.fillRect(x + 8, y + 44, 6, fl); ctx.fillRect(x + 30, y + 44, 6, fl);
        ctx.fillStyle = p.boosting ? "#ffffff" : "#ffd23f"; ctx.fillRect(x + 9, y + 44, 4, fl * 0.6); ctx.fillRect(x + 31, y + 44, 4, fl * 0.6);
        drawArt(ctx, ART.ship, x, y, 4, shipCols);
        if (p.flash > 0) { ctx.fillStyle = "#fff"; ctx.fillRect(-4, y - 10, 8, 10); ctx.fillStyle = "#ffd23f"; ctx.fillRect(-7, y - 6, 14, 4); }
        if (S.tmp.dmg > 0) { ctx.fillStyle = "rgba(255,210,63,.4)"; ctx.fillRect(x - 4, y - 4, 52, 4); }
        ctx.restore();
        if (S.tmp.shield > 0) {
          const pulse = 42 + Math.sin(performance.now() / 90) * 3;
          ctx.globalAlpha = S.tmp.shield < 2 && Math.floor(S.tmp.shield * 8) % 2 ? 0.2 : 0.55;
          ctx.strokeStyle = "#33e1ff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = "rgba(51,225,255,.12)"; ctx.fill(); ctx.globalAlpha = 1;
        }
      }
      function drawEnemy(e) {
        if (e.stretch) {               // being pulled apart by both fists
          ctx.save(); ctx.translate(e.x + rnd(-3, 3), e.y + rnd(-2, 2)); ctx.scale(1 + e.stretch * 0.7, 1 - e.stretch * 0.25); ctx.translate(-e.x, -e.y);
          const st = e.stretch; e.stretch = 0; drawEnemy(e); e.stretch = st; ctx.restore(); return;
        }
        const x = Math.floor(e.x), y = Math.floor(e.y);
        if (e.type === "jet" || e.type === "escort") {
          ctx.save(); ctx.translate(x, y);
          if (e.type === "jet") ctx.rotate(-Math.sign(e.vx || 1) * 0.35);
          else if (e.vx) ctx.rotate(Math.atan2(e.dvy, e.vx) - Math.PI / 2);
          drawArt(ctx, JET, -22, -20, 4, e.type === "escort" ? escortCols : JET_COLS);
          if (e.hit > 0) { ctx.globalAlpha = 0.6; ctx.fillStyle = "#fff"; ctx.fillRect(-22, -20, 44, 40); ctx.globalAlpha = 1; }
          ctx.restore();
          return;
        }
        ctx.fillStyle = e.color;
        ctx.fillRect(x - 38, y - 4, 12, 8); ctx.fillRect(x - 44, y - 12, 8, 20); ctx.fillRect(x + 26, y - 4, 12, 8); ctx.fillRect(x + 36, y - 12, 8, 20);
        ctx.fillStyle = "#0b1033"; ctx.beginPath(); ctx.arc(x, y, 29, 0, Math.PI * 2); ctx.fill();
        upright(x, y, () => ctx.drawImage(e.sprite, -26, -26, 52, 52));
        ctx.strokeStyle = e.hit > 0 ? "#fff" : e.color; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 28, 0, Math.PI * 2); ctx.stroke();
        if (e.hit > 0) { ctx.globalAlpha = 0.6; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
        if (e.maxHp > 3 && e.hp < e.maxHp) { ctx.fillStyle = "#262d66"; ctx.fillRect(x - 24, y - 40, 48, 5); ctx.fillStyle = e.color; ctx.fillRect(x - 24, y - 40, 48 * (e.hp / e.maxHp), 5); }
        if (e.type === "diver" && e.phase === 1) upright(x, y - 40, () => { ctx.fillStyle = "#ffd23f"; ctx.font = font(12); ctx.textAlign = "center"; ctx.fillText("!", 0, 4); });
        if (e.type === "gunner") { ctx.fillStyle = "#ff3b3b"; ctx.fillRect(x - 4, y + 26, 8, 10); }
      }
      function drawBoss(B) {
        const x = Math.floor(B.x), y = Math.floor(B.y), k = B.r / 78;
        ctx.fillStyle = B.color;
        ctx.fillRect(x - 130 * k, y - 10 * k, 50 * k, 20 * k); ctx.fillRect(x + 80 * k, y - 10 * k, 50 * k, 20 * k);
        ctx.fillRect(x - 146 * k, y - 30 * k, 18 * k, 60 * k); ctx.fillRect(x + 128 * k, y - 30 * k, 18 * k, 60 * k);
        ctx.fillStyle = "#4b5490"; ctx.fillRect(x - 78 * k, y + 30 * k, 16 * k, 26 * k); ctx.fillRect(x + 62 * k, y + 30 * k, 16 * k, 26 * k);
        ctx.fillStyle = "#0b1033"; ctx.beginPath(); ctx.arc(x, y, B.r + 6, 0, Math.PI * 2); ctx.fill();
        upright(x, y, () => ctx.drawImage(B.sprite, -B.r, -B.r, B.r * 2, B.r * 2));
        ctx.strokeStyle = B.hit > 0 ? "#fff" : "#ffd23f"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, B.r + 2, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = "#ffd23f";
        for (let i = -2; i <= 2; i++) ctx.fillRect(x + i * 22 * k - 6 * k, y - B.r - (22 + (i % 2 ? 0 : 10)) * k, 12 * k, (22 + (i % 2 ? 0 : 10)) * k);
        if (B.hit > 0) { ctx.globalAlpha = 0.5; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, B.r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
      }
      function drawItem(it) {
        const P = POWER[it.kind], x = Math.floor(it.x), y = Math.floor(it.y);
        upright(x, y, () => {
          const w = it.kind === "life" ? 50 : 38, h = 26;
          ctx.globalAlpha = 0.5 + Math.sin(it.t * 8) * 0.3; ctx.fillStyle = P.color; ctx.fillRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8); ctx.globalAlpha = 1;
          ctx.fillStyle = "#0b1033"; ctx.fillRect(-w / 2, -h / 2, w, h);
          ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
          ctx.font = font(11); ctx.textAlign = "center"; ctx.fillStyle = P.color; ctx.fillText(P.label, 0, 6);
        });
      }
      // HUD: always drawn flat on the screen (SW × SH)
      function drawHud() {
        const p = S.p;
        txt("SCORE " + pad(S.score), 16, 34);
        txt("HI " + pad(Math.max(api.hi(), S.score)), SW - 62, 34, "#ffd23f", 14, "right");
        if (S.wave) txt("WAVE " + S.wave, SW / 2, 58, "#c9cff5", 9, "center");
        if (S.combo >= 5) txt("x" + Math.min(4, 1 + Math.floor(S.combo / 5) * 0.5).toFixed(1) + " COMBO", 16, 58, "#ffd23f", 10);
        // bottom panel
        const by = SH - 64;
        ctx.fillStyle = "#060920"; ctx.fillRect(0, by, SW, 64);
        ctx.fillStyle = friend.color; ctx.fillRect(0, by - 2, SW, 2);
        ctx.drawImage(pilot, 10, by + 10, 44, 44);
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(32, by + 32, 22, 0, Math.PI * 2); ctx.stroke();
        txt("x" + p.lives, 62, by + 26, "#fff", 11);
        const mh = maxHp();
        for (let i = 0; i < mh; i++) { ctx.fillStyle = i < p.hp ? (p.hp === 1 ? "#ff3b3b" : "#2bd96b") : "#262d66"; ctx.fillRect(62 + i * 13, by + 38, 10, 12); }
        const tank = tankSize(), low = p.boost < tank * 0.2;
        txt("BOOST", 116, by + 18, p.boosting ? "#ffffff" : "#33e1ff", 8);
        ctx.fillStyle = "#262d66"; ctx.fillRect(116, by + 24, 104, 9);
        ctx.fillStyle = low ? "#ff3b3b" : p.boosting ? "#ffffff" : "#33e1ff"; ctx.fillRect(116, by + 24, 104 * (p.boost / tank), 9);
        txt("GUN", 196 + 36, by + 18, "#2bd96b", 8);
        for (let i = 0; i < 5; i++) { ctx.fillStyle = i < S.perm.gun ? "#2bd96b" : i < gunLevel() ? "#ffd23f" : "#262d66"; ctx.fillRect(232 + i * 11, by + 24, 8, 9); }
        drawAbilityHud(by); drawHeavenHud(by);
        // permanent upgrades owned (small dots)
        let ux = 116;
        UPG_KEYS.forEach((k) => {
          const n = k === "gun" ? 0 : S.perm[k];
          for (let i = 0; i < n; i++) { ctx.fillStyle = UPGRADES[k].color; ctx.fillRect(ux, by + 42, 6, 6); ux += 8; }
        });
        // temporary pickups with timers
        let i = 0;
        for (const [k, l, c] of TMP_HUD) {
          if (!(S.tmp[k] > 0)) continue;
          const x = SW - 210 + (i % 2) * 104, y = by + 16 + Math.floor(i / 2) * 24;
          txt(l, x, y + 9, c, 9);
          ctx.fillStyle = "#262d66"; ctx.fillRect(x + 30, y, 64, 9);
          ctx.fillStyle = c; ctx.fillRect(x + 30, y, 64 * Math.min(1, S.tmp[k] / TEMP_TIME[k]), 9);
          i++;
        }
        // boss health bars
        let nLive = 0; for (const B of S.bosses) if (!B.dying) nLive++;
        const multi = nLive > 1;
        i = 0;
        for (const B of S.bosses) {
          if (B.dying) continue;
          const y = multi ? 74 + i * 22 : 84, x0 = multi ? 150 : 60, w = SW - x0 - 60;
          if (multi) txt(B.name.replace("MEGA ", ""), 60, y + 14, B.color, 8);
          else txt(B.name, SW / 2, y, "#ff4fd8", 9, "center");
          const yb = multi ? y + 5 : y + 6;
          ctx.fillStyle = "#262d66"; ctx.fillRect(x0, yb, w, 10);
          ctx.fillStyle = B.hp / B.maxHp < 0.3 ? "#ff3b3b" : B.color; ctx.fillRect(x0, yb, w * Math.max(0, B.hp / B.maxHp), 10);
          ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(x0 - 1, yb - 1, w + 2, 12);
          i++;
        }
        if (S.warnT > 0 && Math.floor(S.warnT * 4) % 2) {
          ctx.fillStyle = "rgba(255,59,59,.22)"; ctx.fillRect(0, SH / 2 - 150, SW, 40);
          txt("!! WARNING !!", SW / 2, SH / 2 - 122, "#ff3b3b", 16, "center");
        }
        if (S.banner) {
          const b = S.banner, inT = Math.min(1, b.t / 0.35), outT = Math.max(0, (b.t - (b.time - 0.35)) / 0.35);
          const off = (1 - inT) * -SW + outT * SW, a = Math.min(inT, 1 - outT);
          ctx.globalAlpha = a * 0.75; ctx.fillStyle = "#060920"; ctx.fillRect(0, SH / 2 - 70, SW, 100);
          ctx.fillStyle = b.c; ctx.fillRect(0, SH / 2 - 70, SW, 3); ctx.fillRect(0, SH / 2 + 27, SW, 3);
          ctx.globalAlpha = a;
          txt(b.text, SW / 2 + off, SH / 2 - 18, b.c, b.text.length > 14 ? 18 : 26, "center");
          if (b.sub) txt(b.sub, SW / 2 - off, SH / 2 + 12, "#c9cff5", b.sub.length > 34 ? 8 : 10, "center");
          ctx.globalAlpha = 1;
        }
        if (S.wave === 0) {
          txt("GET READY", SW / 2, SH / 2 - 20, "#ffd23f", 26, "center");
          txt(api.isTouch ? "DRAG TO FLY · HOLD BOOST · AUTO-FIRE" : "ARROWS / WASD OR DRAG · SHIFT = BOOST", SW / 2, SH / 2 + 30, "#c9cff5", 9, "center");
          txt("PICKUPS ARE TEMPORARY · EVERY 5 WAVES PICK", SW / 2, SH / 2 + 56, "#c9cff5", 8, "center");
          txt("A PERMANENT UPGRADE", SW / 2, SH / 2 + 74, "#c9cff5", 8, "center");
        }
        ctx.textAlign = "left";
      }
      function draw() {
        const cam = S.cam, N = cam.n, tr = cam.trauma * cam.trauma * CAMERA.shake * (1 + (cam.extra || 0));
        const sx = N.x * CAMERA.shakeMax * tr + cam.kx;
        const sy = N.y * CAMERA.shakeMax * tr + cam.ky + cam.pitch * CAMERA.lookAhead;
        const rot = cam.tilt + N.r * CAMERA.shakeTurn * tr;
        const zoom = CAMERA.baseZoom + cam.pitch * CAMERA.pitchZoom + (S.p.boosting ? CAMERA.boostZoom : 0);
        cam.zoom = (cam.zoom || zoom) + (zoom - (cam.zoom || zoom)) * 0.12;
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#02030f"; ctx.fillRect(0, 0, SW, SH);
        fieldTransform();
        ctx.save();
        ctx.translate(W / 2 + sx, H / 2 + sy); ctx.rotate(rot);
        ctx.scale(cam.zoom, cam.zoom * (1 - cam.pitch * CAMERA.pitchSquash)); ctx.translate(-W / 2, -H / 2);   // the camera
        drawBg();
        S.items.forEach(drawItem);
        S.enemies.forEach(drawEnemy);
        S.bosses.forEach(drawBoss);
        drawPortal();
        drawArms();
        drawAbilityFx();
        if (HV) drawHeavenLow();
        S.bullets.forEach((b) => {
          if (b.gun) { ctx.fillStyle = "rgba(255,232,102,.35)"; ctx.fillRect(b.x - 3, b.y - 6, 6, 34); ctx.fillStyle = "#fff3b0"; ctx.fillRect(b.x - 1, b.y - 14, 3, 26); }
          else if (b.holy) { ctx.fillStyle = "rgba(255,243,176,.35)"; ctx.fillRect(b.x - 4, b.y - 8, 8, 20); ctx.fillStyle = "#ffd23f"; ctx.fillRect(b.x - 2, b.y - 8, 4, 16); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 1, b.y - 6, 2, 8); }
          else if (b.big) { ctx.fillStyle = "rgba(255,138,31,.35)"; ctx.fillRect(b.x - 5, b.y - 4, 10, 26); ctx.fillStyle = "#ff8a1f"; ctx.fillRect(b.x - 4, b.y - 10, 8, 20); ctx.fillStyle = "#ffd23f"; ctx.fillRect(b.x - 2, b.y - 8, 4, 16); }
          else { ctx.fillStyle = "rgba(51,225,255,.3)"; ctx.fillRect(b.x - 2, b.y + 6, 4, 14); ctx.fillStyle = "#33e1ff"; ctx.fillRect(b.x - 2, b.y - 9, 4, 18); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 1, b.y - 7, 2, 10); }
        });
        S.eb.forEach((b) => { ctx.fillStyle = b.c; ctx.fillRect(b.x - 6, b.y - 6, 12, 12); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 3, b.y - 3, 6, 6); });
        drawShip();
        S.rings.forEach((r) => { ctx.globalAlpha = Math.max(0, r.life / r.total); ctx.strokeStyle = r.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke(); });
        drawParts();
        if (HV) drawHeavenHigh();
        S.texts.forEach((t) => { ctx.globalAlpha = Math.min(1, t.life); upright(t.x, t.y, () => txt(t.txt, 0, 0, t.c, t.size)); });
        ctx.globalAlpha = 1;
        ctx.restore();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (S.flash > 0) { ctx.globalAlpha = Math.min(1, S.flash * 1.2); ctx.fillStyle = S.flashC; ctx.fillRect(0, 0, SW, SH); ctx.globalAlpha = 1; }
        if (S.p.hp === 1 && !S.p.dead) {          // low health: red pulse at the edges
          const a = 0.25 + Math.sin(performance.now() / 160) * 0.15;
          if (!lowGrad || lowGrad.k !== SW + "x" + SH) {
            lowGrad = ctx.createRadialGradient(SW / 2, SH / 2, Math.min(SW, SH) * 0.3, SW / 2, SH / 2, Math.max(SW, SH) * 0.75); lowGrad.k = SW + "x" + SH;
            lowGrad.addColorStop(0, "rgba(255,59,59,0)"); lowGrad.addColorStop(1, "rgba(255,59,59,1)");
          }
          ctx.globalAlpha = a; ctx.fillStyle = lowGrad; ctx.fillRect(0, 0, SW, SH); ctx.globalAlpha = 1;
        }
        drawHud();
      }

      function frame(now) {
        const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;   // never a negative step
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
        pause(p) { paused = p; ptr.on = false; for (const k in keys) keys[k] = false; if (!p) last = performance.now(); },
        // phone rotated / browser bars changed: stretch the playfield to the new screen shape
        setLength(L) {
          if (!LAND || !L || L === H) return;
          const shift = L - H;
          H = L; SW = H; BOUND = makeBound(); ctx.imageSmoothingEnabled = false;   // a resized canvas forgets this
          if (S) {                                   // keep everything the same distance from your end of the field
            [S.p, ...S.enemies, ...S.bosses, ...S.items, ...S.bullets, ...S.eb, ...S.parts, ...S.ab.thrown, ...S.ab.rockets, ...S.ab.arms, ...S.hv.allies, ...S.hv.arrows, ...S.hv.planes, ...S.hv.bombs, ...S.hv.fmissiles].forEach((o) => { if (o && typeof o.y === "number") o.y += shift; });
            S.bosses.forEach((B) => { if (typeof B.ty === "number") B.ty += Math.max(0, shift * 0.3); });
            S.p.x = clamp(S.p.x, BOUND.x0, BOUND.x1); S.p.y = clamp(S.p.y, BOUND.y0, BOUND.y1);
          }
        },
        // testing helper: jump straight to a wave (ARCADE.wave(n) in the browser console)
        _wave(n) { S.wave = n - 1; S.enemies = []; S.queue = []; S.bosses = []; S.state = "break"; S.stateT = 0.01; S.t = S.t || 0.001; },
        _clear() { S.queue = []; S.enemies = []; S.bosses = []; S.state = "fight"; S.t = S.t || 0.001; },
        _debug() { return { paused, running, state: S.state, wave: S.wave, t: S.t, ab: { on: S.ab.on, cd: S.ab.cd, missiles: S.ab.missiles, stats: S.ab.stats, modes: S.ab.arms.map((a) => a.mode), moves: S.ab.moveLog, stance: S.ab.stance, tearCd: S.ab.tearCd },
          hv: HV ? { on: S.hv.on, cd: S.hv.cd, allies: S.hv.allies.length, rodsT: S.hv.rodsT, rodsCd: S.hv.rodsCd, arrows: S.hv.arrows.length, frT: S.hv.frT, usedFr: S.hv.usedFr, planes: S.hv.planes.length, bombs: S.hv.bombs.length, stats: S.hv.stats } : null, dead: S.p.dead, hp: S.p.hp, lives: S.p.lives }; }
      };
    }
  };
})();
