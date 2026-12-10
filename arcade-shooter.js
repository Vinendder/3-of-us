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
    varun:     { attack: 5, health: 8, speed: 4, boost: 8, accuracy: 5, ability: "spaceRapture" },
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
        perSecond: 20,       // how fast they launch (each explosion shakes the screen)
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
      // ATTACK is a 4-hit combo: presses 1-3 send one fist each (left / right), press 4 = BOTH fists slam the last target
      // together and a shockwave goes off. Then the combo rests for a moment.
      // Presses come in order: SWEEP (left backhand arc) → BAT (right) → SLAM (left, rise and hammer) → CLAP (both fists smash
      // it from both sides + a big shockwave). On a boss: GRAB-POUND, GRAB-POUND, SLAM, CLAP. A press while that fist is busy
      // waits and fires the moment it's free.
      combo: {
        window: 2.4,         // seconds after a hit to press again before the combo starts over
        rest: 1.5,           // seconds ATTACK is unavailable after the finisher
        blast: 1.9,          // the finisher clap's shockwave size, times a normal clap
        damage: 2.5          // the finisher's damage, times a normal clap
      },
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

  // SPACE RAPTURE (Varun). 1 = switch the rapture ON: time stops, space cracks, a black hole opens around your ship.
  // It stays on until you press 1 again; then the black hole collapses, time restarts and the cooldown begins.
  // The opening timings follow the sounds (bones-crack.mp3 ×3, then cero.mp3), so change them together.
  ABILITIES.spaceRapture = {
    name: "SPACE RAPTURE",
    rapture: {
      name: "SPACE RAPTURE",
      short: "RAPTURE",      // phone button label
      cooldown: 20,          // seconds before it can be used again, counted from when you switch it off
      holeArea: 2,           // black hole size: this many times the AREA of Heaven's Charm...
      holeSize: 2,           // ...and then this many times bigger again
      crackCover: 0.75,      // share of the playfield the cracks spread over
      bones: [0.25, 1.25, 2.25],   // seconds after pressing 1 when each bone crack plays (the cracks snap in with it)
      ceroAt: 3.55,          // when the cero sound starts
      burstAt: 4.0,          // the black hole bursts out of your ship (the cero's first hit)
      swells: [5.05, 6.2],   // the black hole swells (the cero's later hits)
      humAt: 9.5,            // after the cero fades, space-hum.mp3 loops for as long as the rapture stays on
      minOn: 4.8,            // earliest it can end (just after the burst); pressing 1 sooner ends it then
      collapseTime: 0.5,     // seconds the black hole takes to collapse when you switch it off
      fadeTime: 2,           // seconds the broken glass takes to fly away after time restarts
      endKillSpeed: 1400,    // when it ends EVERY enemy (and boss) dies, in a wave spreading out this fast (pixels / second)
      freezeTime: 0.35,      // seconds time takes to grind to a halt at the start (and to speed up again at the end)
      drift: 16,             // how fast things float while time is stopped (pixels / second)
      spin: 0.5,             // how fast they turn while floating (radians / second)
      shipDrift: 7,          // your ship floats too, a little slower
      breakEnemies: true,    // enemies inside the cracks shatter, a batch on each heartbeat
      breakFrom: 4.4,        // when the shattering starts
      breakShare: 0.34,      // share of the cracked enemies that shatter on each heartbeat
      bossDrain: 0.03,       // a cracked boss loses this share of its full health on every heartbeat (double on the burst and swells)...
      bossFloor: 0.5,        // ...but never below this share while the rapture is on. Ending the rapture kills every boss.
      glints: 30,            // twinkling sparkles on the cracks (fewer = lighter on phones)
      heartbeat: { slow: 0.86, fast: 0.6, zoom: 0.075, dark: 0.55 }   // seconds per beat before / after the burst, zoom punch, edge darkening
    },
    // key 2 (phone: SHIFT): only while the rapture is on, and never with a boss on screen.
    // Your ship dives into the black hole, skips waves (full score for each, as if you'd killed everything on a max combo),
    // then the black hole closes (cero backwards), the cracks heal, and you come back. Enemies still there are left at 25% health.
    // This ENDS the rapture (no kill-everything ending), and the rapture cooldown starts.
    shift: {
      name: "SPATIAL SHIFT",
      waves: 3,              // waves skipped (stops early so you never skip a boss wave)
      diveTime: 1.0,         // seconds your ship takes to be pulled into the black hole
      tickGap: 0.8,          // seconds between each skipped wave inside
      closeTime: 3.05,       // seconds the black hole takes to close (matches cero-reverse.m4a, which sucks in at 3.05 s)
      leftHealth: 0.25       // enemies still around when you come back are left with this share of their health
    },
    // key 3 (phone: CHAIN): works with or without the rapture. Your ship becomes a crack in space that jumps enemy to enemy.
    // After every 2 hits a timing bar appears (time slows): press 3 / CHAIN while the pin is in the glowing zone to keep going.
    // Miss (or wait too long) and the shockwave goes off early. After the last hit: shockwave, then your ship comes back.
    chain: {
      name: "CHAIN RAPTURE",
      cooldown: 7,           // seconds before it can be used again (after it ends)
      hits: 8,               // enemies it jumps through
      checkEvery: 2,         // a timing bar after every this many hits
      hopTime: 0.13,         // seconds one jump takes
      pauseTime: 0.09,       // seconds it rests on an enemy before the next jump
      range: 640,            // how far it can jump to the next enemy
      hitDamage: 0.75,       // share of an enemy's full health each hit takes
      bossHit: 12,           // damage when it jumps through a boss
      qteTime: 3,            // seconds to press in time (the bar disappears after this: a miss)
      qteSpeed: 0.85,        // starting pin speed (bar widths per second)
      qteSpeedUp: 1.35,      // the pin gets this much faster every time it touches an edge
      qteZone: 0.22,         // width of the glowing zone (share of the bar)
      slowMo: 0.15,          // how fast time runs while the bar is up (1 = normal)
      shockRadius: 330,      // enemies this close to the shockwave are pushed back and hurt
      shockPush: 760,        // how hard they're pushed (pixels / second at the centre; they slide to a stop)
      shockFriction: 0.04,   // how quickly the push dies away (lower = stops sooner)
      shockDamage: 0.25,     // share of their full health they lose
      bossShockDamage: 0.05  // share of a boss's full health it loses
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
    // SPACE RAPTURE ending: the camera shakes this many times harder than normal (FREEDOM is 2.2), for this many seconds
    raptureEndIntensity: 4, raptureEndTime: 1.8,
    chainHitShake: 0.5,      // CHAIN RAPTURE: shake on every hit (0-1), kicked in the direction the ship was flying
    chainHitKick: 22,        // ...how far that kick throws the camera (pixels)
    chainBlastIntensity: 3,  // CHAIN RAPTURE explosion: how violent (FREEDOM is 2.2, the SPACE RAPTURE ending is 4)
    chainBlastTime: 1.1,     // ...and how many seconds it lasts
    gauntletHit: 0.16,       // EX MACHINA: shake every time a gauntlet hits something (× how hard it hit)
    shatterIntensity: 2.6, shatterTime: 1.5,   // the gauntlets SHATTERING: how violent, and for how long
    abilityShake: { summon: 0.75, grab: 0.45, throw: 0.7, impact: 0.85, ram: 0.3, punch: 0.4, barrage: 0.95, missile: 0.07 }
  };

  // ╔══════════════════════════════════════════════════════════════════╗
  // ║  7) HARD MODE — its own enemies, packs and rules.                 ║
  // ║  hits = how many plain shots of an average pilot (attack 5) kill it║
  // ║  IF YOU CHANGE POINTS / COUNTS HERE, UPDATE the hard limits in    ║
  // ║  tools/supabase-setup.sql (_shooter_cap / _shooter_enemies).      ║
  // ╚══════════════════════════════════════════════════════════════════╝
  const HARD_MODE = {
    speed: 1.5,             // enemies move (and shoot) 1.5x faster
    damage: 2,              // every enemy hit takes 2 health (cannon balls 4)
    points: 1.5,            // each enemy is worth 1.5x
    firstEnemies: 8,        // enemies in wave 1 ...
    perWave: 2,             // ... and 2 more every wave
    maxLives: 3,            // most lives you can HOLD at once: a 1UP restores one (2 → 3) but never goes above (at 3 it's +500 points)
    maxArmour: 3,           // ARMOUR (+max health) upgrade can be picked at most 3 times
    testBossWave1: false,   // TESTING: true = a random boss in wave 1 (for trying the boss powers)
    // abilities on HARD: everything is a copy of box 5 with these changes (hardAbilities below)
    abilities: {
      cooldown: 1.5,        // every ability cooldown is 50% longer
      damage: 0.5,          // abilities deal half damage (moves that would wipe an enemy out take half its health instead)
      shiftWaves: 1,        // SPATIAL SHIFT skips 1 wave (not 3) ...
      shiftOnce: true,      // ... and only once per game
      rodChain: 1,          // RODS FROM GOD lightning jumps to only 1 nearby enemy
      // EQUIPMENT HEALTH: Vinendder's gauntlets and Ganesh's FREEDOM fleet
      gauntletHp: 300,      // hits the gauntlets can take (blocked bullets: ½ each, cannon balls 2; enemies swatted: 2; boss fists: 8)
      planeLost: 0.5,       // each FREEDOM plane shot down adds this many seconds to Heaven's Charm cooldown
      destroyed: 10,        // destroyed equipment ends the ability and adds this many seconds to its cooldown
      comeBack: 0.75,       // used but not destroyed: it comes back with at most 75% health ...
      regen: 0.025,         // ... and repairs 2.5% a second while the ability is off (once its cooldown is over)
      minToUse: 0.1         // can't be used below 10% health
    },
    // BOSSES on HARD use their own powers. special = their one-time move at 10% health or lower
    bosses: {
      special: 0.10,
      vinendder: { every: 4.2, warn: 1.0, fistSpeed: 1500, fistDamage: 3,          // gauntlet charges: red path shown for 1 s, then the fist flies
                   barrageWarn: 1.5, barrageTime: 10, barrageWidth: 210, follow: 85, crushTime: 1.4,   // FINAL BARRAGE: caught once = ship destroyed
                   blockShake: 2.8 },   // camera violence while your gauntlets hold the barrage off (FREEDOM is 2.2)
      ganesh:    { every: 3.6, bombs: 9, warn: 1.2, radius: 62, damage: 2, shake: 0.45,              // 9 bomb zones shown in red first
                   oppEvery: 1.1, oppBombs: 18 },                                                   // OPPRESSION: twice that, and they never stop                                                    // OPPRESSION: your powers are sealed, bombs never stop
      varun:     { back: 5 }                                                                        // at 10%: sends you back 5 waves (and the score you had then)
    },
    hpStep: 0.10,           // +10% enemy health ...
    hpEvery: 5,             // ... every 5 waves (no message: players are never told)
    aim: { from: 0.10, to: 0.75, atWave: 100 },   // how well enemies predict where you're going (10% at wave 1 → 75% at wave 100)
    types: {
      rusher:     { hits: 6, score: 150, color: "#2bd96b", lock: [1.5, 2], charge: 2 },        // locks on, then charges in a straight line (~2 s to reach you)
      gunner:     { hits: 8, score: 250, color: "#ff3b3b", lock: 1, burst: 3, rate: 7 },        // locks on 1 s, then fires a 3 s burst (7 shots a second)
      cannoneer:  { hits: 7, score: 300, color: "#9b0f24", lock: 4, travel: 3, dmgMul: 2 },     // 4 s lock, then a huge slow cannon ball (3 s to reach you, 2x damage)
      shield:     { hits: 8, score: 200, color: "#2f7bff" },                                    // MEATSHIELD: stands in front of a gunner / cannoneer / shotgunner, never shoots
      death:      { hits: 7, score: 180, color: "#14141c", blast: 90 },                         // dives at you and explodes when it dies (blast radius)
      flyby:      { hits: 7, score: 160, color: "#f5f7ff", volley: 4, volleys: 3 },             // crosses the screen firing volleys, never stays
      shotgunner: { hits: 8, score: 260, color: "#ffd23f", pellets: 9, spread: 0.75 }           // a wide cluster of pellets (spreads more the further it flies)
    },
    // packs (enemies come in groups, not one by one). from = first wave it can appear, weight = how often
    packs: {
      fireteam:  { from: 1, weight: 4, make: (w) => { const g = w > 12 && Math.random() < 0.5 ? 2 : 1, l = []; for (let i = 0; i < g; i++) l.push("gunner", "shield"); if (w >= 4) l.push("rusher"); return l; } },
      rushers:   { from: 1, weight: 3, make: (w) => Array(3 + (w > 8 ? 1 : 0)).fill("rusher") },
      shotguns:  { from: 3, weight: 3, make: () => ["shotgunner", "shotgunner", "shield"] },
      swarm:     { from: 4, weight: 2, make: (w) => Array(3 + Math.min(2, Math.floor(w / 10))).fill("death") },
      squadron:  { from: 5, weight: 2, make: () => ["flyby", "flyby", "flyby"] },
      artillery: { from: 6, weight: 2, make: () => ["cannoneer", "shield", "shield", "rusher"] }
    }
  };
  // HARD copies of the ability settings (box 5) with longer cooldowns and half damage
  function hardAbilities() {
    const A = JSON.parse(JSON.stringify(ABILITIES)), H = HARD_MODE.abilities, cd = H.cooldown, dm = H.damage;
    const X = A.exMachina; X.cooldown *= cd; X.tear.cooldown *= cd; X.throwDamage *= dm; X.punchDamage *= dm; X.barrage.damage *= dm; X.tear.pieceDamage *= dm;
    const V = A.heavenly; V.charm.cooldown *= cd; V.charm.allyDamage *= dm; V.rods.cooldown *= cd; V.rods.chainTargets = H.rodChain;
    V.rods.chainDamage *= dm; V.rods.bossDamage *= dm; V.freedom.bombDamage *= dm; V.freedom.missileDamage *= dm; V.freedom.gunDamage *= dm;
    const R = A.spaceRapture; R.rapture.cooldown *= cd; R.rapture.bossDrain *= dm; R.shift.waves = H.shiftWaves;
    R.chain.cooldown *= cd; R.chain.hitDamage *= dm; R.chain.bossHit *= dm; R.chain.shockDamage *= dm; R.chain.bossShockDamage *= dm;
    return A;
  }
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
        pads.push({ key: "1", label: ab.charm ? "CHARM" : ab.rapture ? ab.rapture.short : ab.name, side: "right" });
        if (ab.barrage) pads.push({ key: "2", label: "BARRAGE", side: "right" });
        if (ab.tear) pads.push({ key: "3", label: "TEAR", side: "right" });
        if (ab.defence) pads.push({ key: "z", label: "ATTACK", side: "right" });
        if (ab.rods) pads.push({ key: "2", label: "RODS", side: "right" });
        if (ab.freedom) pads.push({ key: "3", label: "FREEDOM", side: "right" });
        if (ab.shift) pads.push({ key: "2", label: "SHIFT", side: "right" });
        if (ab.chain) pads.push({ key: "3", label: "CHAIN", side: "right" });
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
      let LOW = false;                           // LOW GFX (jukebox → DISPLAY), read once per frame
      function addPart(x, y, vx, vy, life, max, c, s) {
        if (S.parts.length >= (LOW ? 90 : MAX_PARTS)) return;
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
      const HARD = api.mode === "hard" ? HARD_MODE : null;                  // HARD MODE (box 7)
      const ABS = HARD ? hardAbilities() : ABILITIES;                       // HARD: tuned copies of the abilities
      const AB = ps.ability === "exMachina" ? ABS.exMachina : null;   // Vinendder's gauntlets
      const HV = ps.ability === "heavenly" ? ABS.heavenly : null;     // Ganesh's Heavenly Damnation
      if ((HV || HARD) && api.loadSounds) api.loadSounds("heavenly");      // (HARD: Mega Ganesh's bombs use them too)                // his airstrike sounds are only loaded when he flies
      const RP = ps.ability === "spaceRapture" ? ABS.spaceRapture.rapture : null;   // Varun's Space Rapture
      if ((RP || HARD) && api.loadSounds) api.loadSounds("rapture");     // (HARD: the TIME RIP uses cero-reverse)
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
          st: { kills: 0, bosses: 0, powerups: 0, livesLost: 0, hits: 0 },   // this game's stats → titles (checked by the server)
          perm: { gun: 1, dmg: 0, rate: 0, hp: 0, spd: 0, tank: 0, magnet: 0, luck: 0 },
          tmp: { spread: 0, dmg: 0, rapid: 0, shield: 0 },
          p: { x: W / 2, y: LAND ? H - 120 : H - 150, vx: 0, vy: 0, hp: ST.hp, lives: 3, inv: 2, fire: 0, shots: 0, dead: 0, boost: ST.tank, boostWait: 0, boosting: false, flash: 0, bank: 0 },
          bullets: [], eb: [], enemies: [], bosses: [], items: [], parts: [], rings: [], texts: [], lines: [],
          cam: { trauma: 0, tilt: 0, pitch: 0, kx: 0, ky: 0, n: { x: 0, y: 0, r: 0, tx: 0, ty: 0, tr: 0, t: 0 } }, flash: 0, flashC: "#fff", slow: 0, hitSnd: 0, combo: 0, comboT: 0, killBuzz: 0,
          banner: null, warnT: 0, over: false, upgOwed: 0,
          ch: { on: false, cd: 0, padT: 0, segs: [], nodes: [], ghosts: [], quake: 0 },
          ab: { on: 0, cd: 0, open: 0, missiles: 0, fireT: 0, used2: false, finger: 0, padT: 0,
                arms: [newArm(-1), newArm(1)], thrown: [], rockets: [], debris: [], stats: { grabs: 0, throws: 0, hits: 0, tears: 0, rips: 0, strikes: 0 }, stance: "defence", nextArm: 0, tearCd: 0, tearing: null },
          hv: newHv(),
          rp: { on: false, cd: 0, padT: 0, t: 0 },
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
        if (LOW) n = Math.ceil(n * 0.35);
        for (let i = 0; i < n && S.parts.length < 600; i++) {
          const a = rnd(0, Math.PI * 2), v = rnd(sp * 0.2, sp);
          addPart(x, y, Math.cos(a) * v, Math.sin(a) * v, rnd(0.3, 0.9), 0.9, pick(colors), Math.floor(rnd(size[0], size[1])));
        }
      }
      const ring = (x, y, max, c = "#fff", life = 0.45) => { if (S.rings.length < (LOW ? 8 : 24)) S.rings.push({ x, y, r: 6, max, c, life, total: life }); };
      const say = (txt, x, y, c = "#ffd23f", size = 12) => { if (S.texts.length < 14) S.texts.push({ txt, x, y, c, size, life: 1.2 }); };
      const banner = (text, sub, c = "#ffd23f", time = 2.4) => (S.banner = { text, sub, c, t: 0, time });

      // ---------- Enemies ----------
      const waveHp = () => 1 + (S.wave - 1) * WAVES.hpPerWave;
      const waveSpd = () => 1 + (S.wave - 1) * WAVES.speedPerWave;
      const waveFire = () => 1 + (S.wave - 1) * WAVES.firePerWave;
      function enemy(type, x, y, extra = {}) {
        const T = ETYPE[type] || { hp: 1, score: 0, color: "#fff" }, face = pick(allFaces);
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
        if (g.members) return spawnPack(g);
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

      // ---------- HARD MODE enemies (settings box 7) ----------
      const HT = HARD ? HARD.types : null;
      const REF_DMG = STAT.damage(5);                      // "base hits" are counted with an average pilot's plain shot
      const hardHp = () => Math.pow(1 + HARD.hpStep, Math.floor((S.wave - 1) / HARD.hpEvery));
      const hardSpd = () => HARD.speed * waveSpd();
      const aimSkill = () => HARD.aim.from + (HARD.aim.to - HARD.aim.from) * clamp((S.wave - 1) / (HARD.aim.atWave - 1), 0, 1);
      // where an enemy aims: the ship, plus part of where it is heading (the part grows with the waves)
      function predict(x, y, sp) {
        const p = S.p, t = Math.hypot(p.x - x, p.y - y) / Math.max(1, sp), k = aimSkill();
        return { x: clamp(p.x + (p.vx || 0) * t * k, X(16), X(W - 16)), y: clamp(p.y + (p.vy || 0) * t * k, 40, H - 30) };
      }
      function aimPred(x, y, sp, turn = 0) { const q = predict(x, y, sp), a = Math.atan2(q.y - y, q.x - x) + turn; return [Math.cos(a) * sp, Math.sin(a) * sp]; }
      const hardShot = (x, y, vx, vy, c, mul = 1, r = 0) => S.eb.push({ x, y, vx, vy, c, dmg: HARD.damage * mul, r });
      function hardEnemy(type, x, y, extra = {}) {
        const T = HT[type];
        const base = { hard: true, hp: Math.max(1, Math.ceil(T.hits * REF_DMG * hardHp())), score: Math.round(T.score * HARD.points),
          color: T.color, r: type === "flyby" ? 22 : 26, st: "enter", stT: 0, hx: x, hy: 160, wait: rnd(0.4, 1.4) };
        if (type === "flyby") base.sprite = null;           // drawn as a white jet, no face
        return enemy(type, x, y, Object.assign(base, extra));
      }
      function buildHardWave(w) {
        const n = HARD.firstEnemies + HARD.perWave * (w - 1), q = [];
        const names = Object.keys(HARD.packs).filter((k) => w >= HARD.packs[k].from);
        let left = n;
        while (left > 0) {
          let r = Math.random() * names.reduce((a, k) => a + HARD.packs[k].weight, 0), name = names[0];
          for (const k of names) { r -= HARD.packs[k].weight; if (r <= 0) { name = k; break; } }
          const members = HARD.packs[name].make(w).slice(0, left);
          q.push({ type: "pack", pack: name, members, n: members.length }); left -= members.length;
        }
        return q;
      }
      const makeWave = (w) => (HARD ? buildHardWave(w) : buildWave(w));
      // a pack arrives together: shooters at the back, meatshields in front of them, rushers and shotgunners closer in
      function spawnPack(g) {
        const cx = X(rnd(120, W - 120)), shooters = [], shields = [], k = H / 900;
        const rows = { cannoneer: [80, 130], gunner: [100, 180], shield: [170, 250], rusher: [170, 280], shotgunner: [230, 320], death: [60, 60] };
        g.members.forEach((type, i) => {
          if (type === "flyby") {
            const side = Math.random() < 0.5 ? -1 : 1;
            hardEnemy("flyby", side < 0 ? -50 - i * 80 : W + 50 + i * 80, rnd(90, 230) * k + i * 16, { dir: -side, st: "fly", vols: 0, volT: rnd(0.3, 0.7), sprite: null });
            return;
          }
          const hx = clamp(cx + (i - (g.members.length - 1) / 2) * 64 * LK, X(36), X(W - 36)), row = rows[type];
          const e = hardEnemy(type, hx, -40 - i * 34, { hx, hy: rnd(row[0], row[1]) * k });
          if (type === "shield") shields.push(e); else if (type === "gunner" || type === "cannoneer" || type === "shotgunner") shooters.push(e);
        });
        shields.forEach((e, i) => (e.ward = shooters[i % Math.max(1, shooters.length)] || null));
      }
      function steer(e, tx, ty, sp, dt) {
        const dx = tx - e.x, dy = ty - e.y, l = Math.hypot(dx, dy) || 1, m = Math.min(sp * dt, l);
        e.x += (dx / l) * m; e.y += (dy / l) * m; return l;
      }
      // Hard enemies never just fly past and leave: if you get level with or past them, they back off to stay in front of you
      function stayInFront(e, dt) {
        const p = S.p;
        if (e.y > p.y - 90) e.y -= 190 * hardSpd() * dt;
        e.y = Math.max(34, e.y); e.x = clamp(e.x, X(22), X(W - 22));
      }
      function hardMove(e, dt) {
        const T = HT[e.type], p = S.p, sp = hardSpd();
        e.stT += dt;
        if (e.type === "flyby") {
          e.x += e.dir * 300 * sp * dt; e.y += Math.cos(e.t * 2.2) * 30 * dt;
          if (e.x > X(10) && e.x < X(W - 10)) e.entered = true;
          e.volT -= dt;
          if (e.entered && e.vols < T.volleys && e.volT <= 0) {
            e.vols++; e.volT = 0.75;
            for (let i = 0; i < T.volley; i++) { const [vx, vy] = aimPred(e.x, e.y, 330 * sp, (i - (T.volley - 1) / 2) * 0.09); hardShot(e.x, e.y + 14, vx, vy, "#f5f7ff"); }
          }
          if (e.entered && (e.x < -60 || e.x > W + 60)) e.gone = true;          // the only Hard enemy that leaves (no points)
          return;
        }
        if (e.st === "enter") {                                                  // fly in to its place
          if (e.type === "death") { e.y += 220 * sp * dt; if (e.y > 50) { e.st = "dive"; e.stT = 0; const [vx, vy] = aimPred(e.x, e.y, 240 * sp); e.vx = vx; e.vy = vy; } return; }
          if (steer(e, e.hx, e.hy, 240 * sp, dt) < 4) { e.st = "idle"; e.stT = 0; }
          return;
        }
        switch (e.type) {
          case "death": {                                                        // keeps turning toward where you'll be
            const v = 240 * sp, [tx, ty] = aimPred(e.x, e.y, v), cur = Math.atan2(e.vy, e.vx), want = Math.atan2(ty, tx);
            let d = ((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI; d = clamp(d, -2.4 * dt, 2.4 * dt);
            e.vx = Math.cos(cur + d) * v; e.vy = Math.sin(cur + d) * v;
            e.x += e.vx * dt; e.y += e.vy * dt;
            if (e.y > H - 20 || e.y < 20) e.vy *= -1; if (e.x < X(16) || e.x > X(W - 16)) e.vx *= -1;
            e.x = clamp(e.x, X(16), X(W - 16)); e.y = clamp(e.y, 20, H - 20);
            return;
          }
          case "rusher":
            if (e.st === "idle") { e.x += Math.sin(e.t * 2.4) * 18 * dt; stayInFront(e, dt); if (e.stT > e.wait) { e.st = "lock"; e.stT = 0; e.lockT = rnd(T.lock[0], T.lock[1]); } }
            else if (e.st === "lock") {
              const q = predict(e.x, e.y, Math.hypot(p.x - e.x, p.y - e.y) / T.charge); e.aimX = q.x; e.aimY = q.y;
              if (e.stT >= e.lockT) {                                            // locked: charge straight at that spot, no turning
                const l = Math.hypot(e.aimX - e.x, e.aimY - e.y) || 1, v = Math.max(260, l / T.charge);
                e.cvx = ((e.aimX - e.x) / l) * v; e.cvy = ((e.aimY - e.y) / l) * v; e.st = "charge"; e.stT = 0; SFX.jump && SFX.jump();
              }
            } else if (e.st === "charge") {
              e.x += e.cvx * dt; e.y += e.cvy * dt;
              if (e.stT > T.charge * 1.6 || e.y > H - 24 || e.y < 24 || e.x < X(14) || e.x > X(W - 14)) { e.st = "back"; e.stT = 0; e.hy = rnd(150, 280) * (H / 900); }
            } else if (e.st === "back") { if (steer(e, e.hx, e.hy, 230 * sp, dt) < 6) { e.st = "idle"; e.stT = 0; e.wait = rnd(0.8, 1.8); } }
            return;
          case "gunner": case "cannoneer": case "shotgunner": {
            const bs = e.type === "shotgunner" ? 340 * sp : 300 * sp;
            e.x = clamp(e.x + Math.sin(e.t * 0.9) * 28 * dt, X(24), X(W - 24));
            if (e.type === "shotgunner" && e.st !== "fire") e.y += clamp(p.y - 300 - e.y, -40, 40) * dt;   // closes in a little
            stayInFront(e, dt);
            if (e.st === "idle" && e.stT > e.wait) { e.st = "lock"; e.stT = 0; }
            else if (e.st === "lock") {
              const lockT = e.type === "gunner" ? T.lock : e.type === "cannoneer" ? T.lock : 0.6;
              const q = predict(e.x, e.y, e.type === "cannoneer" ? Math.hypot(p.x - e.x, p.y - e.y) / T.travel : bs); e.aimX = q.x; e.aimY = q.y;
              if (e.stT >= lockT) {
                if (e.type === "cannoneer") {                                     // one huge slow ball
                  const l = Math.hypot(e.aimX - e.x, e.aimY - e.y) || 1, v = l / T.travel;
                  hardShot(e.x, e.y + 26, ((e.aimX - e.x) / l) * v, ((e.aimY - e.y) / l) * v, "#9b0f24", T.dmgMul, 15);
                  shake(0.15); SFX.boom(); e.st = "idle"; e.stT = 0; e.wait = rnd(1.5, 2.5);
                } else if (e.type === "shotgunner") {                             // a wide cluster
                  const a0 = Math.atan2(e.aimY - e.y, e.aimX - e.x);
                  for (let i = 0; i < T.pellets; i++) { const a = a0 + (i / (T.pellets - 1) - 0.5) * T.spread + rnd(-0.03, 0.03), v = bs * rnd(0.85, 1.1); hardShot(e.x, e.y + 20, Math.cos(a) * v, Math.sin(a) * v, "#ffd23f"); }
                  e.st = "idle"; e.stT = 0; e.wait = rnd(1.6, 2.4);
                } else { e.st = "fire"; e.stT = 0; e.shot = 0; }
              }
            } else if (e.st === "fire") {                                         // gunner burst
              e.shot -= dt;
              if (e.shot <= 0) { e.shot = 1 / (T.rate * Math.min(1.4, sp / HARD.speed)); const [vx, vy] = aimPred(e.x, e.y, bs, rnd(-0.06, 0.06)); hardShot(e.x, e.y + 22, vx, vy, "#ff3b3b"); }
              if (e.stT >= T.burst) { e.st = "idle"; e.stT = 0; e.wait = rnd(1.2, 2.2); }
            }
            return;
          }
          case "shield": {                                                       // stands between its shooter and you
            const w = e.ward && S.enemies.includes(e.ward) && !e.ward.gone ? e.ward : (e.ward = pickWhere(S.enemies, (o) => o.hard && (o.type === "gunner" || o.type === "cannoneer" || o.type === "shotgunner")));
            if (w) { const dx = p.x - w.x, dy = p.y - w.y, l = Math.hypot(dx, dy) || 1; steer(e, w.x + (dx / l) * 66, w.y + (dy / l) * 66, 260 * sp, dt); }
            else { steer(e, e.hx, e.hy, 120 * sp, dt); }
            stayInFront(e, dt);
            return;
          }
        }
      }
      // DEATH explodes when it dies (or reaches you): close enough and it hurts
      function deathBlast(e) {
        const R = HT.death.blast;
        boom(e.x, e.y, ["#14141c", "#ff3b3b", "#ff8a1f", "#fff"], 40, 360, [3, 8]); ring(e.x, e.y, R, "#ff3b3b", 0.45); ring(e.x, e.y, R * 0.6, "#fff", 0.3);
        shake(0.35); SFX.boom();
        if (Math.hypot(S.p.x - e.x, S.p.y - e.y) < R + 12) hurt(e.x, HARD.damage);
      }

      // ╔═══════ HARD BOSS POWERS (settings: HARD_MODE.bosses) ═══════╗
      // Mega Vinendder: gauntlet attacks (red warning first) · at 10%: the FINAL BARRAGE (caught once = ship destroyed;
      //   Vinendder's own gauntlets can block it for the whole 10 s, then they break)
      // Mega Ganesh: bombs on red zones · at 10%: OPPRESSION (your powers are sealed, twice the bombs, they never stop)
      // Mega Varun: at 10% (not on wave 50): sends you back 5 waves, with the score you had then
      // Wave 50 (all three): Ganesh's special first, Vinendder's only once Ganesh is gone; Varun's is never used.
      const HBX = HARD ? HARD.bosses : null;
      // Mega Vinendder's gauntlet: black armour, red plates and glowing seams, knuckle spikes. Drawn once, pointing DOWN.
      let fistImg = null, fistGlow = null;
      function getFist() {
        return fistImg || (fistImg = makeImage(80, 112, (g) => {
          g.fillStyle = "#08080c"; g.fillRect(24, 0, 32, 44);                       // forearm
          g.fillStyle = "#1a1a24"; g.fillRect(27, 2, 26, 40);
          g.fillStyle = "#3a0a10"; g.fillRect(24, 13, 32, 3); g.fillRect(24, 27, 32, 3);
          g.fillStyle = "#ff2a2a"; g.fillRect(39, 3, 2, 36);                        // glowing seam
          g.fillStyle = "#ff3b3b"; g.fillRect(19, 42, 42, 7);                       // wrist ring
          g.fillStyle = "#ffb3b3"; g.fillRect(19, 42, 42, 2);
          g.fillStyle = "#050508"; g.fillRect(9, 49, 62, 46);                       // the fist
          g.fillStyle = "#15151e"; g.fillRect(12, 52, 56, 38);
          g.fillStyle = "#a8101c"; g.fillRect(12, 52, 56, 7);                        // red plate
          g.fillStyle = "#ff3b3b"; g.fillRect(15, 62, 50, 2); g.fillRect(15, 76, 50, 2);
          g.fillStyle = "#08080c"; g.fillRect(2, 60, 11, 24); g.fillStyle = "#a8101c"; g.fillRect(4, 62, 7, 4);   // thumb
          g.fillStyle = "#ff2a2a"; g.fillRect(34, 65, 12, 10); g.fillStyle = "#ffffff"; g.fillRect(37, 68, 6, 4);   // core
          for (let i = 0; i < 4; i++) {                                              // knuckles + spikes
            const x = 12 + i * 14;
            g.fillStyle = "#1a1a24"; g.fillRect(x, 88, 13, 13);
            g.fillStyle = "#ff3b3b"; g.fillRect(x, 98, 13, 3);
            g.fillStyle = "#e9e9f2"; g.beginPath(); g.moveTo(x + 2, 101); g.lineTo(x + 6.5, 111); g.lineTo(x + 11, 101); g.fill();
          }
        }));
      }
      function getGlow() {
        return fistGlow || (fistGlow = makeImage(96, 96, (g) => {
          const r = g.createRadialGradient(48, 48, 0, 48, 48, 48);
          r.addColorStop(0, "rgba(255,40,40,.75)"); r.addColorStop(0.45, "rgba(200,10,20,.35)"); r.addColorStop(1, "rgba(120,0,0,0)");
          g.fillStyle = r; g.fillRect(0, 0, 96, 96);
        }));
      }
      // one fist at (x, y) pointing along angle a (radians), with its red glow
      function drawFist(x, y, a, sc = 1, alpha = 1) {
        ctx.globalAlpha = alpha * 0.85; ctx.drawImage(getGlow(), x - 62 * sc, y - 62 * sc, 124 * sc, 124 * sc);
        ctx.globalAlpha = alpha; ctx.save(); ctx.translate(x, y); ctx.rotate(a - Math.PI / 2); ctx.scale(sc, sc);
        ctx.drawImage(getFist(), -40, -56); ctx.restore(); ctx.globalAlpha = 1;
      }
      const fistFlame = (x, y, a, sc) => {                                      // thruster flame behind a flying fist
        const bx = x - Math.cos(a) * 52 * sc, by = y - Math.sin(a) * 52 * sc, L = (40 + Math.random() * 24) * sc;
        ctx.save(); ctx.translate(bx, by); ctx.rotate(a);
        ctx.fillStyle = "rgba(255,60,30,.85)"; ctx.beginPath(); ctx.moveTo(0, -9 * sc); ctx.lineTo(-L, 0); ctx.lineTo(0, 9 * sc); ctx.fill();
        ctx.fillStyle = "#ffd23f"; ctx.beginPath(); ctx.moveTo(0, -5 * sc); ctx.lineTo(-L * 0.6, 0); ctx.lineTo(0, 5 * sc); ctx.fill();
        ctx.restore();
      };
      function sparks(x, y, n, sp = 260, cols = ["#ffffff", "#ffd23f", "#ff8a1f", "#ff3b3b"]) {
        for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = rnd(sp * 0.3, sp); addPart(x, y, Math.cos(a) * v, Math.sin(a) * v - 40, rnd(0.15, 0.45), 0.45, pick(cols), rnd(2, 4)); }
      }
      function bossPower(B, dt) {
        const k = B.f.key, low = B.hp / B.maxHp <= HBX.special;
        B.powT = (B.powT ?? rnd(1.5, 2.5)) - dt;
        if (B.powT <= 0 && B.y >= B.ty - 2) {
          if (k === "vinendder" && !(S.bar && S.bar.B === B)) { vinAttack(B); B.powT = HBX.vinendder.every * (S.bosses.length > 1 ? 1.5 : 1); }
          else if (k === "ganesh") { const opp = S.opp === B; bombRaid(B, opp ? HBX.ganesh.oppBombs : HBX.ganesh.bombs); B.powT = opp ? HBX.ganesh.oppEvery : HBX.ganesh.every * (S.bosses.length > 1 ? 1.5 : 1); }
          else B.powT = 9;
        }
        if (low && !B.specialDone && specialAllowed(B)) { B.specialDone = true; startSpecial(B); }
      }
      function specialAllowed(B) {
        const triple = S.bosses.length > 1 || S.wave % WAVES.allBossesEvery === 0, k = B.f.key;
        if (S.bar) return false;                                   // one special at a time
        if (k === "varun") return !triple;
        if (k === "vinendder" && triple) return !S.bosses.some((o) => o.f.key === "ganesh" && !o.dying);   // Ganesh's goes first
        return true;
      }
      function startSpecial(B) {
        const k = B.f.key;
        if (k === "ganesh") {
          S.opp = B;
          banner("OPPRESSION", "YOUR POWERS ARE SEALED", "#ff3b3b", 3);
          if (AB && S.ab.on > 0) endAbility();
          if (HV && S.hv.on > 0) S.hv.on = 0.001;
          if (RP && S.rp.on && !S.rp.shift) toggleRapture();
          S.flash = 0.4; S.flashC = "#ff3b3b"; shake(0.9); SFX.warn(); haptic("boss");
        } else if (k === "vinendder") {
          S.bar = { B, phase: "warn", t: 0, hitT: 0, thud: 0, caught: null, block: null, hp: B.hp };
          S.bfists = [];                                            // his other attacks stop for the barrage
          banner("FINAL BARRAGE", "STAY OUT OF THE RED", "#ff3b3b", 2.4);
          SFX.warn(); haptic("boss"); shake(0.4);
        } else if (k === "varun") sendBack(B);
      }
      function liftOppression() { S.opp = null; banner("POWERS RESTORED", "", "#2bd96b", 1.8); SFX.power(); }
      // Mega Varun bends time: back 5 waves, and the score you had back then.
      // TIME RIP: everything freezes → the screen cracks → a REVERSE warp (waves and score roll backwards) → it slams shut
      // (timed to cero-reverse.m4a, which sucks in at 3.05 s)
      const RIP = { freeze: 0.55, close: 3.05, end: 3.7 };
      function sendBack(B) {
        const target = Math.max(1, S.wave - HBX.varun.back);
        S.rip = { t: 0, from: S.wave, to: target, s0: S.score, s1: Math.min(S.score, (S.scoreAt && S.scoreAt[target]) ?? 0), shown: S.wave, shake: 0,
          cracks: Array.from({ length: 11 }, (_, i) => { const a0 = (i / 11) * Math.PI * 2 + rnd(-0.2, 0.2); let x = 0, y = 0, a = a0; const pts = [[0, 0]];
            for (let k = 0; k < 9; k++) { a += rnd(-0.5, 0.5); const l = rnd(40, 90); x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); } return pts; }) };
        boom(B.x, B.y, C_RAPT || ["#b18cff", "#fff"], 60, 420, BIG); ring(B.x, B.y, B.r * 2.2, "#b18cff", 0.6);
        S.enemies.length = 0; S.queue.length = 0; S.eb.length = 0; S.items.length = 0; S.bosses = S.bosses.filter((o) => o !== B);
        S.hbombs = []; S.bfists = [];
        S.p.inv = 99; S.flash = 0.5; S.flashC = "#b18cff";
        banner("TIME RIP", "SENT BACK " + HBX.varun.back + " WAVES", "#b18cff", 3.4);
        if (!(api.sound && api.sound("ceroReverse"))) SFX.warn();
        haptic("boss");
      }
      function updateRip(dt) {
        const R = S.rip, p = S.p;
        R.t += dt;
        if (R.t < RIP.freeze) { R.shake = R.t / RIP.freeze; return; }          // frozen, cracking
        if (R.t < RIP.close) {                                                // the reverse warp
          const k = (R.t - RIP.freeze) / (RIP.close - RIP.freeze), shown = Math.round(R.from - (R.from - R.to) * Math.min(1, k * 1.15));
          if (shown !== R.shown) { R.shown = shown; S.wave = shown; SFX.select(); haptic("hit"); shake(0.35); }
          S.score = Math.round(R.s0 + (R.s1 - R.s0) * Math.min(1, k * 1.1));
          R.shake = 0.6 + 0.4 * k;
          return;
        }
        if (!R.closed) { R.closed = true; S.flash = 0.9; S.flashC = "#ffffff"; SFX.big(); shake(1); haptic("boss"); ring(p.x, p.y, 420, "#ffffff", 0.6); ring(p.x, p.y, 260, "#b18cff", 0.5); }
        R.shake = Math.max(0, 1 - (R.t - RIP.close) / (RIP.end - RIP.close));
        if (R.t >= RIP.end) {
          S.score = R.s1; S.wave = R.to - 1; S.state = "break"; S.stateT = 1.6; p.inv = 2; S.rip = null;
          banner("WAVE " + R.to + " AGAIN", "TIME IS NOT ON YOUR SIDE", "#b18cff", 2.2);
        }
      }
      function drawRip() {
        const R = S.rip, p = S.p, now = performance.now() / 1000, cx = p.x, cy = p.y;
        const k = R.t < RIP.freeze ? 0 : Math.min(1, (R.t - RIP.freeze) / (RIP.close - RIP.freeze));
        const closing = R.t >= RIP.close, ck = closing ? Math.min(1, (R.t - RIP.close) / (RIP.end - RIP.close)) : 0;
        ctx.globalAlpha = Math.min(0.82, R.t / RIP.freeze * 0.5 + k * 0.35) * (1 - ck); ctx.fillStyle = "#07031a"; ctx.fillRect(-60, -60, W + 120, H + 120);
        // the cracks in time, spreading from your ship
        const grow = Math.min(1, R.t / RIP.freeze);
        ctx.globalAlpha = (closing ? 1 - ck : 1) * 0.9; ctx.lineWidth = 2.5;
        for (const c of R.cracks) {
          const n = Math.max(1, Math.floor(c.length * grow));
          ctx.strokeStyle = "#d9c2ff"; ctx.beginPath(); ctx.moveTo(cx, cy);
          for (let i = 1; i < n; i++) ctx.lineTo(cx + c[i][0] * (1 + k * 0.6), cy + c[i][1] * (1 + k * 0.6));
          ctx.stroke();
        }
        if (k > 0 && !closing) {
          // rings pouring INTO the ship (a rewind)
          const maxR = Math.hypot(W, H);
          for (let i = 0; i < 16; i++) {
            const u = 1 - ((now * 1.35 + i / 16) % 1), r = u * u * maxR;
            ctx.globalAlpha = (0.15 + 0.6 * (1 - u)) * Math.min(1, k * 3); ctx.strokeStyle = i % 3 === 0 ? "#ffe7a3" : i % 3 === 1 ? "#b18cff" : "#ffffff";
            ctx.lineWidth = 2 + 10 * u; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
          }
          // star streaks rushing inward
          ctx.fillStyle = "#ffffff";
          for (let i = 0; i < (LOW ? 18 : 40); i++) {
            const a = i * 2.39996, u = 1 - ((now * 1.8 + i * 0.137) % 1), d = 40 + u * maxR * 0.7;
            ctx.globalAlpha = 0.25 + 0.6 * (1 - u); const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
            ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillRect(-30 * (1 - u) - 4, -1, 30 * (1 - u) + 8, 2); ctx.restore();
          }
          // the rewind counter
          ctx.globalAlpha = 1;
          upright(cx, cy - 150, () => {
            const glitch = Math.floor(now * 20) % 7 === 0 ? rnd(-4, 4) : 0;
            txt("<<  REWIND", glitch, -34, "#b18cff", 12, "center");
            txt("WAVE " + R.shown, -glitch, 0, "#ffffff", 22, "center");
          });
        }
        if (closing) {                                                         // it slams shut
          ctx.globalAlpha = 1 - ck; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 8 * (1 - ck);
          ctx.beginPath(); ctx.arc(cx, cy, 30 + 400 * ck, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      // ---- Mega Vinendder's gauntlet attacks (each shows its warning first) ----
      //   line  : one fist flies straight at where you're going
      //   twin  : both fists at once, crossing paths (an X)
      //   volley: three quick fists in a fan
      //   slam  : a fist drops from above onto a red circle
      //   sweep : a fist sweeps sideways across a red band at your height
      function vinAttack(B) {
        S.bfists = S.bfists || [];
        const V = HBX.vinendder, opts = { line: 3, twin: 2, volley: 2, slam: 2, sweep: 2 };
        let r = Math.random() * 11, kind = "line"; for (const k in opts) { r -= opts[k]; if (r <= 0) { kind = k; break; } }
        const hand = (side) => ({ x: B.x + side * B.r * 1.15, y: B.y + B.r * 0.35 });
        const line = (from, to, delay = 0) => { const a = Math.atan2(to.y - from.y, to.x - from.x); S.bfists.push({ kind: "line", B, x: from.x, y: from.y, sx: from.x, sy: from.y, a, dx: Math.cos(a), dy: Math.sin(a), phase: "warn", t: V.warn + delay, warn: V.warn + delay }); };
        if (kind === "line") { const side = (B.fistSide = -(B.fistSide || 1)), h = hand(side); line(h, predict(h.x, h.y, V.fistSpeed)); }
        else if (kind === "twin") { const q = predict(B.x, B.y, V.fistSpeed); line(hand(-1), { x: q.x + 70, y: q.y }); line(hand(1), { x: q.x - 70, y: q.y }); }
        else if (kind === "volley") { const side = (B.fistSide = -(B.fistSide || 1)), h = hand(side), q = predict(h.x, h.y, V.fistSpeed); for (let i = -1; i <= 1; i++) { const a = Math.atan2(q.y - h.y, q.x - h.x) + i * 0.22; line(h, { x: h.x + Math.cos(a) * 500, y: h.y + Math.sin(a) * 500 }, (i + 1) * 0.18); } }
        else if (kind === "slam") { const q = predict(S.p.x, -40, V.fistSpeed * 0.8); S.bfists.push({ kind: "slam", B, x: q.x, y: -80, tx: q.x, ty: clamp(S.p.y, 120, H - 40), r: 78, phase: "warn", t: V.warn * 1.15, warn: V.warn * 1.15 }); }
        else { const dir = S.p.x < W / 2 ? 1 : -1, y = clamp(S.p.y + (S.p.vy || 0) * 0.4 * aimSkill(), 140, H - 40); S.bfists.push({ kind: "sweep", B, x: dir > 0 ? -70 : W + 70, y, dir, phase: "warn", t: V.warn, warn: V.warn }); }
        SFX.select();
      }
      // Mega Ganesh calls bombs: red circles first, then they land
      function bombRaid(B, n) {
        S.hbombs = S.hbombs || [];
        const G = HBX.ganesh, spots = [];
        for (let i = 0; i < n; i++) {
          let q = null;
          for (let tries = 0; tries < 6; tries++) {                          // spread out (not all on one spot)
            q = i === 0 ? predict(B.x, B.y, 420) : i < n * 0.6 ? { x: S.p.x + rnd(-260, 260), y: S.p.y + rnd(-300, 140) } : { x: rnd(40, W - 40), y: rnd(120, H - 40) };
            q = { x: clamp(q.x, X(30), X(W - 30)), y: clamp(q.y, 90, H - 40) };
            if (spots.every((o) => Math.hypot(o.x - q.x, o.y - q.y) > G.radius * 1.1)) break;
          }
          spots.push(q);
          S.hbombs.push({ x: q.x, y: q.y, t: G.warn + i * 0.05, warn: G.warn + i * 0.05, r: G.radius });
        }
      }
      // can Vinendder's own gauntlets (the player's) stop this? (they're out and close to the ship)
      const gauntletsUp = () => AB && S.ab.on > 0 && S.ab.arms.some((a) => a.mode !== "hidden" && a.mode !== "return");
      function blockFist(f) {
        f.gone = true;
        const A = S.ab, arm = A.arms.reduce((b, a) => (a.mode !== "hidden" && (!b || d2(a, f) < d2(b, f)) ? a : b), null);
        if (arm && arm.mode !== "punch" && arm.mode !== "block") { arm.vx += (f.x - arm.x) * 9; arm.vy += (f.y - arm.y) * 9; arm.av += rnd(-12, 12); arm.recoil = 0.25; }
        sparks(f.x, f.y, 26, 340); ring(f.x, f.y, 60, "#ffffff", 0.3); ring(f.x, f.y, 90, "#ff3b3b", 0.35);
        say("BLOCKED!", clamp(f.x - 40, 10, W - 120), f.y - 30, "#5b7cff", 9);
        armHit(1); shake(0.45, rnd(-10, 10), rnd(-10, 10)); haptic("hit");
        armDamage(8);
      }
      function updateBossFx(dt) {
        const p = S.p;
        if (S.opp && (!S.bosses.includes(S.opp) || S.opp.dying)) liftOppression();
        // bombs
        if (S.hbombs) {
          for (const b of S.hbombs) {
            b.t -= dt;
            if (b.t <= 0 && !b.gone) {
              b.gone = true;
              boom(b.x, b.y, ["#ff3b3b", "#ff8a1f", "#ffd23f", "#ffffff"], LOW ? 14 : 30, 360, BIG); ring(b.x, b.y, b.r * 1.3, "#ff8a1f", 0.45);
              shake(HBX.ganesh.shake, rnd(-12, 12), rnd(-12, 12));
              if (!(api.sound && api.sound("bombHit"))) SFX.boom();
              if (Math.hypot(p.x - b.x, p.y - b.y) < b.r + 10) hurt(b.x, HBX.ganesh.damage);
            }
          }
          prune(S.hbombs, (b) => !b.gone);
        }
        // gauntlet attacks
        if (S.bfists) {
          const V = HBX.vinendder;
          for (const f of S.bfists) {
            if (f.phase === "warn") { f.t -= dt; if (f.t <= 0) { f.phase = "go"; SFX.jump2(); } continue; }
            if (f.kind === "line") { f.x += f.dx * V.fistSpeed * dt; f.y += f.dy * V.fistSpeed * dt; }
            else if (f.kind === "sweep") f.x += f.dir * V.fistSpeed * 0.85 * dt;
            else if (f.kind === "slam") {
              f.y += V.fistSpeed * 1.1 * dt;
              if (f.y >= f.ty) {                                       // it lands: shockwave
                f.gone = true; boom(f.tx, f.ty, ["#ff3b3b", "#ffffff", "#14141c", "#ff8a1f"], LOW ? 14 : 30, 340, BIG); ring(f.tx, f.ty, f.r * 1.4, "#ff3b3b", 0.5); ring(f.tx, f.ty, f.r, "#ffffff", 0.3);
                shake(0.6); SFX.boom(); armHit(1.2);
                if (Math.hypot(p.x - f.tx, p.y - f.ty) < f.r + 10) { if (gauntletsUp()) { sparks(p.x, p.y - 40, 24, 300); armDamage(8); } else hurt(f.tx, V.fistDamage); }
                continue;
              }
            }
            if (Math.random() < 0.7) addPart(f.x + rnd(-6, 6), f.y + rnd(-6, 6), rnd(-50, 50), rnd(-50, 50), 0.3, 0.3, pick(["#ff3b3b", "#ffb347", "#ffffff", "#14141c"]), 3);
            const dd = Math.hypot(p.x - f.x, p.y - f.y);
            if (!f.hit && gauntletsUp() && dd < 130 && f.kind !== "slam") { blockFist(f); continue; }   // your gauntlets catch it
            if (!f.hit && dd < 36 && f.kind !== "slam") { f.hit = true; hurt(f.x, V.fistDamage); shake(0.5, (f.dx || f.dir || 0) * 20, (f.dy || 0) * 20); sparks(f.x, f.y, 14); }
            if (f.x < -100 || f.x > W + 100 || f.y < -120 || f.y > H + 100) f.gone = true;
          }
          prune(S.bfists, (f) => !f.gone);
        }
        // the FINAL BARRAGE: it hangs straight down from Mega Vinendder, who slides after you
        const R = S.bar;
        if (R) {
          const V = HBX.vinendder, B = R.B;
          R.t += dt;
          if (!S.bosses.includes(B) || B.dying) { if (R.block) endBlock(R, true); S.bar = null; return; }
          R.x = B.x;
          if (R.phase === "warn") { if (R.t >= V.barrageWarn) { R.phase = "on"; R.t = 0; SFX.big(); shake(0.7); } return; }
          if (R.phase === "on") {
            R.thud -= dt;
            if (R.thud <= 0) { R.thud = R.block ? 0.04 : 0.06; if (S.hitSnd <= 0) { SFX.hit(); S.hitSnd = 0.035; } if (Math.random() < (R.block ? 0.3 : 0.15)) { if (!(api.sound && api.sound("armHit"))) SFX.boom(); } }
            shake(0.05);
            const inZone = Math.abs(p.x - R.x) < V.barrageWidth / 2 + 8 && p.y > B.y;
            if (!R.caught && !R.block && inZone && !p.dead && p.inv <= 0) {
              if (gauntletsUp()) startBlock(R);                         // Vinendder's gauntlets take the whole barrage
              else { R.caught = { t: 0, x: p.x, y: p.y }; SFX.hurt(); haptic("boss"); say("CAUGHT!", clamp(p.x - 50, 10, W - 140), p.y - 60, "#ff3b3b", 14); }
            }
            if (R.block) updateBlock(R, dt);
            if (R.caught) {                                                  // no escape
              R.caught.t += dt; p.x = R.caught.x + rnd(-4, 4); p.y = R.caught.y + rnd(-4, 4); p.vx = p.vy = 0;
              p.inv = 99;                                                  // only the crush itself counts (one life)
              shake(0.25); if (Math.random() < 0.5) boom(p.x + rnd(-20, 20), p.y + rnd(-20, 20), ["#fff", "#ff3b3b", "#ffd23f"], 4, 160, SMALL);
              if (R.caught.t >= V.crushTime) { R.caught = null; p.inv = 0; S.tmp.shield = 0; hurt(p.x, 999); S.flash = 0.5; S.flashC = "#ff3b3b"; }
            }
            if (R.t >= V.barrageTime) { R.phase = "end"; R.t = 0; if (R.caught) p.inv = 1; R.caught = null; if (R.block) endBlock(R, false); }
            return;
          }
          if (R.phase === "end" && R.t > 0.6) S.bar = null;
        }
      }
      // ---- the BLOCK: both gauntlets cross in front of the ship and hold the barrage off until it ends, then shatter ----
      function startBlock(R) {
        const A = S.ab, p = S.p;
        R.block = { t: 0, t0: R.t, eq0: A.eq ?? 1, x: p.x, y: p.y };
        A.arms.forEach((a) => { if (a.held) release(a, true); a.tgt = null; a.mode = "block"; a.striking = true; });
        banner("HOLD THE LINE", "THE GAUNTLETS TAKE THE BARRAGE", "#5b7cff", 2.2);
        SFX.big(); haptic("boss");
      }
      function updateBlock(R, dt) {
        const A = S.ab, p = S.p, Bk = R.block;
        Bk.t += dt;
        p.x = Bk.x + rnd(-2, 2); p.y = Bk.y + rnd(-2, 2) + Math.min(14, Bk.t * 3); p.vx = p.vy = 0; p.inv = 99;
        A.on = Math.max(A.on, 1);                                         // stays out until the barrage ends
        const total = HBX.vinendder.barrageTime - Bk.t0;                  // the armour drains to nothing as it holds
        A.eq = Math.max(0.001, Bk.eq0 * (1 - Bk.t / Math.max(0.5, total)));
        const gy = p.y - 86;
        A.arms.forEach((a, i) => {                                        // crossed guard, shuddering under the blows
          const side = a.side, jit = Math.sin(S.t * 60 + i * 2) * 3;
          a.x = p.x + side * 30 + jit; a.y = gy + 10 + Math.abs(jit); a.vx = 0; a.vy = 0; a.thrust = 1;
          a.ang = -Math.PI / 2 - side * 0.42 + Math.sin(S.t * 47 + i) * 0.05; a.recoil = 0.1;
        });
        if (Math.random() < 0.9) sparks(p.x + rnd(-60, 60), gy - rnd(0, 20), LOW ? 3 : 7, 380);
        if (Math.random() < 0.15) { ring(p.x + rnd(-40, 40), gy, 50, "#ffffff", 0.2); S.flash = Math.max(S.flash, 0.06); S.flashC = "#ff3b3b"; }
        S.cam.extra = Math.max(S.cam.extra || 0, HBX.vinendder.blockShake); S.cam.trauma = Math.max(S.cam.trauma, 0.85);
        haptic("hit");
      }
      function endBlock(R, early) {
        const A = S.ab, p = S.p;
        R.block = null; p.inv = 1.6;
        A.arms.forEach((a) => { a.mode = "idle"; a.striking = false; });
        if (!early) { boom(p.x, p.y - 80, ["#14141c", "#ff3b3b", "#ffffff", "#ffd23f"], 60, 420, BIG); gauntletsDestroyed(); banner("THE GAUNTLETS HELD", "…AND SHATTERED", "#5b7cff", 2.4); }
      }
      function drawBossFx() {
        const now = performance.now() / 1000;
        if (S.hbombs) for (const b of S.hbombs) {                        // red bomb zones, filling up as the bomb arrives
          const k = 1 - b.t / b.warn;
          ctx.globalAlpha = 0.14 + 0.12 * Math.abs(Math.sin(now * 10)); ctx.fillStyle = "#ff3b3b";
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 0.85; ctx.strokeStyle = "#ff3b3b"; ctx.lineWidth = 3; ctx.stroke();
          ctx.globalAlpha = 0.35; ctx.fillStyle = "#ff8a1f"; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * k, 0, Math.PI * 2); ctx.fill();
          if (b.t < 0.3) { ctx.globalAlpha = 1; ctx.fillStyle = "#14141c"; ctx.beginPath(); ctx.arc(b.x, b.y - b.t * 400, 9, 0, Math.PI * 2); ctx.fill(); }
          ctx.globalAlpha = 1;
        }
        if (S.bfists) for (const f of S.bfists) drawVinAttack(f, now);
        const R = S.bar;
        if (R) drawBarrage(R, now);
      }
      function drawVinAttack(f, now) {
        const V = HBX.vinendder, k = f.phase === "warn" ? 1 - f.t / f.warn : 1, blink = Math.floor(now * 10) % 2;
        if (f.phase === "warn") {
          ctx.save();
          if (f.kind === "line") {                                        // a glowing lane with arrows running along it
            ctx.translate(f.sx, f.sy); ctx.rotate(f.a); const L = 1500;
            ctx.globalAlpha = 0.1 + 0.25 * k; ctx.fillStyle = "#ff3b3b"; ctx.fillRect(0, -22, L, 44);
            ctx.globalAlpha = 0.55 + 0.45 * k; ctx.fillRect(0, -22, L, 2); ctx.fillRect(0, 20, L, 2);
            ctx.globalAlpha = 0.9; ctx.fillStyle = "#ffffff"; ctx.fillRect(0, -1, L * k, 2);
            ctx.fillStyle = "#14141c"; ctx.globalAlpha = 0.6;
            for (let d = ((now * 500) % 70); d < L; d += 70) { ctx.beginPath(); ctx.moveTo(d, -12); ctx.lineTo(d + 14, 0); ctx.lineTo(d, 12); ctx.lineTo(d + 5, 0); ctx.fill(); }
          } else if (f.kind === "slam") {                                 // the landing circle, closing in
            ctx.globalAlpha = 0.16 + 0.2 * k; ctx.fillStyle = "#ff3b3b"; ctx.beginPath(); ctx.arc(f.tx, f.ty, f.r, 0, Math.PI * 2); ctx.fill();
            ctx.globalAlpha = 0.9; ctx.strokeStyle = blink ? "#ff3b3b" : "#14141c"; ctx.lineWidth = 4; ctx.stroke();
            ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(f.tx, f.ty, f.r * (1.6 - 0.6 * k), 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(f.tx - 14, f.ty); ctx.lineTo(f.tx + 14, f.ty); ctx.moveTo(f.tx, f.ty - 14); ctx.lineTo(f.tx, f.ty + 14); ctx.stroke();
          } else {                                                        // the sweep band
            ctx.globalAlpha = 0.12 + 0.22 * k; ctx.fillStyle = "#ff3b3b"; ctx.fillRect(0, f.y - 34, W, 68);
            ctx.globalAlpha = 0.6 + 0.4 * k; ctx.fillRect(0, f.y - 34, W, 3); ctx.fillRect(0, f.y + 31, W, 3);
            ctx.fillStyle = "#14141c"; ctx.globalAlpha = 0.55;
            for (let d = ((now * 500) % 80); d < W; d += 80) { const x = f.dir > 0 ? d : W - d; ctx.beginPath(); ctx.moveTo(x, f.y - 14); ctx.lineTo(x + f.dir * 16, f.y); ctx.lineTo(x, f.y + 14); ctx.fill(); }
          }
          ctx.restore(); ctx.globalAlpha = 1;
          return;
        }
        const a = f.kind === "slam" ? Math.PI / 2 : f.kind === "sweep" ? (f.dir > 0 ? 0 : Math.PI) : f.a, sc = 0.82;
        const dx = Math.cos(a), dy = Math.sin(a);
        for (let i = 3; i >= 1; i--) drawFist(f.x - dx * i * 30, f.y - dy * i * 30, a, sc, 0.16 * (4 - i));   // after-images
        fistFlame(f.x, f.y, a, sc);
        drawFist(f.x, f.y, a, sc, 1);
      }
      function drawBarrage(R, now) {
        const V = HBX.vinendder, B = R.B, w = V.barrageWidth, top = B.y + B.r * 0.6, x0 = R.x - w / 2;
        const guardY = R.block ? S.p.y - 96 : H, h = guardY - top;
        if (R.phase === "warn") {                                          // the lane, flashing, hanging from the boss
          const k = R.t / V.barrageWarn, on = Math.floor(now * 8) % 2;
          ctx.globalAlpha = 0.12 + 0.22 * k; ctx.fillStyle = "#ff3b3b"; ctx.fillRect(x0, top, w, H - top);
          ctx.globalAlpha = on ? 0.95 : 0.5; ctx.fillRect(x0, top, 4, H - top); ctx.fillRect(x0 + w - 4, top, 4, H - top);
          ctx.globalAlpha = 0.65; ctx.fillStyle = "#14141c";
          for (let y = top + ((now * 300) % 70); y < H; y += 70) { ctx.beginPath(); ctx.moveTo(R.x - 22, y); ctx.lineTo(R.x, y + 18); ctx.lineTo(R.x + 22, y); ctx.lineTo(R.x + 22, y + 7); ctx.lineTo(R.x, y + 25); ctx.lineTo(R.x - 22, y + 7); ctx.fill(); }
          ctx.globalAlpha = 1;
          drawFist(R.x - 46, top + 10 - k * 18, Math.PI / 2, 1.1, 0.6 + 0.4 * k); drawFist(R.x + 46, top + 10 - k * 18, Math.PI / 2, 1.1, 0.6 + 0.4 * k);   // winding up
          return;
        }
        const fade = R.phase === "end" ? Math.max(0, 1 - R.t / 0.6) : 1;
        ctx.globalAlpha = 0.18 * fade; ctx.fillStyle = "#ff3b3b"; ctx.fillRect(x0, top, w, H - top);
        ctx.globalAlpha = 0.25 * fade; ctx.fillStyle = "#14141c"; ctx.fillRect(x0 + w * 0.3, top, w * 0.4, H - top);
        ctx.globalAlpha = 0.55 * fade; ctx.fillStyle = "#ffffff";                                   // speed lines
        for (let i = 0; i < (LOW ? 8 : 20); i++) { const lx = x0 + ((i * 37.7 + now * 900) % w), ly = top + ((i * 211 + now * 2600) % (H - top)); ctx.fillRect(lx, ly, 2, 70); }
        // a flurry of big fists punching down the lane (they stop at the guard while the gauntlets block)
        const n = LOW ? 6 : 11, F = 1;
        for (let i = 0; i < n; i++) {
          const ph = (now * 6.5 + i / n) % 1, seed = Math.floor(now * 6.5 + i / n) * 13 + i * 7;
          const fx = x0 + 36 + ((seed * 37) % (w - 72)), reach = h * (R.block ? 0.92 : 0.4 + ((seed * 17) % 55) / 100);
          const fy = top + reach * Math.min(1, ph * 2.4), sc = 0.78 + ((seed * 7) % 4) * 0.07, al = fade * (ph < 0.8 ? 1 : (1 - ph) / 0.2);
          drawFist(fx, fy - 26, Math.PI / 2, sc, al * 0.22); drawFist(fx, fy - 13, Math.PI / 2, sc, al * 0.4);
          drawFist(fx, fy, Math.PI / 2, sc, al * F);
          if (ph > 0.4 && ph < 0.48) {                                     // impact star
            ctx.globalAlpha = fade; ctx.fillStyle = "#ffffff"; ctx.fillRect(fx - 18, fy + 46, 36, 4); ctx.fillRect(fx - 2, fy + 30, 4, 36);
            ctx.fillStyle = "#ff3b3b"; ctx.fillRect(fx - 10, fy + 40, 20, 3);
          }
        }
        drawFist(R.x - 50, top + 6 + Math.sin(now * 40) * 10, Math.PI / 2, 1.15, fade); drawFist(R.x + 50, top + 6 + Math.cos(now * 40) * 10, Math.PI / 2, 1.15, fade);   // his own two at the top
        ctx.globalAlpha = 1;
        if (R.block) {                                                      // the clash line where the barrage meets the guard
          ctx.globalAlpha = 0.5 + 0.5 * Math.random(); ctx.fillStyle = "#ffffff"; ctx.fillRect(x0 + 20, guardY + 38, w - 40, 3);
          ctx.fillStyle = "#5b7cff"; ctx.fillRect(x0 + 30, guardY + 42, w - 60, 2); ctx.globalAlpha = 1;
        }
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
        if (HARD) (S.scoreAt = S.scoreAt || {})[S.wave] = S.score;   // for Mega Varun's TIME RIP
        const triple = S.wave % WAVES.allBossesEvery === 0, boss = triple || S.wave % WAVES.bossEvery === 0 || (HARD && HARD.testBossWave1 && S.wave === 1);
        S.state = "fight";
        if (boss) { S.queue = makeWave(Math.max(1, S.wave - 8)).slice(0, 2); startBossWave(triple); }
        else { S.queue = makeWave(S.wave); banner((HARD ? "HARD · " : "") + "WAVE " + S.wave, S.wave === 1 ? (HARD ? "KILL THEM ALL, " : "GOOD LUCK, ") + friend.name.toUpperCase() : (WAVES.bossEvery - (S.wave % WAVES.bossEvery)) + " TO THE BOSS", HARD ? "#ff3b3b" : "#ffd23f", 2); }
        S.spawnT = 1.2;
      }
      function waveCleared() {
        const bonus = WAVES.clearBonus * S.wave;
        S.score += bonus; S.state = "break"; S.stateT = WAVES.breakTime;
        S.p.boost = tankSize();
        banner("WAVE " + S.wave + " CLEAR", "+" + bonus + " · BOOST REFILLED", "#2bd96b", 2.2);
        SFX.power();
        if (S.wave % WAVES.upgradeEvery === 0) S.upgOwed = (S.upgOwed || 0) + 1;
        if (S.upgOwed) offerUpgrade();             // (SPATIAL SHIFT can owe more than one)
      }
      function offerUpgrade() {
        const upMax = (k) => (HARD && k === "hp" ? HARD.maxArmour : UPGRADES[k].max);
        const open = Object.keys(UPGRADES).filter((k) => (k === "gun" ? S.perm.gun - 1 : S.perm[k]) < upMax(k));
        if (!open.length) { S.upgOwed = 0; return; }
        const choices = [];
        while (choices.length < Math.min(3, open.length)) { const k = pick(open); if (!choices.includes(k)) choices.push(k); }
        const cards = choices.map((k) => {
          const lv = k === "gun" ? S.perm.gun - 1 : S.perm[k];
          return Object.assign({}, UPGRADES[k], { id: k, level: lv, max: upMax(k) });
        });
        S.state = "choose"; keys.boost = false; ptr.on = false;
        const done = (id) => {
          applyUpgrade(id || choices[0]); S.upgOwed = Math.max(0, (S.upgOwed || 1) - 1); last = performance.now();
          if (S.upgOwed > 0) { offerUpgrade(); return; }   // another one owed: pick again
          S.state = "break"; S.stateT = 1.2;
        };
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
      function hurt(fromX, dmg = 1) {
        const p = S.p;
        if (p.inv > 0 || S.tmp.shield > 0 || p.dead || (RP && S.rp.on && S.rp.t < S.rp.resumeAt + RP.freezeTime) || (CHN && S.ch.on)) return;
        p.hp -= dmg; S.st.hits++; p.inv = 1.3; p.flash = 0.2; S.flash = 0.22; S.flashC = "#ff3b3b"; SFX.hurt(); haptic("hit");
        shake(0.45, (p.x - (fromX ?? p.x)) * 0.08, 6);
        boom(p.x, p.y, ["#ff3b3b", "#ffd23f", "#fff"], 14, 220);
        S.combo = 0;
        if (p.hp <= 0) {
          p.lives--; S.st.livesLost++; SFX.big(); shake(0.9); haptic("boss");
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
        S.st.powerups++;
        SFX.power(); haptic("pick"); boom(x, y, [P.color, "#fff"], 16, 200); ring(x, y, 60, P.color, 0.4);
        if (TEMP_TIME[kind]) S.tmp[kind] = Math.max(S.tmp[kind], 0) + TEMP_TIME[kind] * (S.tmp[kind] > 0 ? 0.6 : 1);   // stacking extends the timer
        if (kind === "life") { const cap = HARD ? HARD.maxLives : 9; if (HARD && p.lives >= cap) S.score += 500; p.lives = Math.min(cap, p.lives + 1); }
        if (kind === "heal") { if (p.hp >= maxHp()) S.score += 250; p.hp = maxHp(); }
        if (kind === "boost") p.boost = tankSize();
        say(P.text, clamp(x - 70, 10, W - 200), y - 10, P.color);
      }
      // HARD: abilities deal half damage, so a move that would wipe an enemy out takes half its health instead.
      // true = it survived (it stays in the fight)
      function spared(e) {
        if (!HARD || !e || S.bosses.includes(e)) return false;
        if (e.spareT && S.t - e.spareT < 0.5) { e.gone = false; e.grabbed = false; e.stretch = 0; return true; }   // just hit: no double wipe
        e.hp -= e.maxHp * HARD.abilities.damage; e.hit = 0.2;
        if (e.hp > 0.01) { e.spareT = S.t; e.gone = false; e.grabbed = false; e.stretch = 0; return true; }
        return false;
      }
      function kill(e, quiet) {      // quiet = destroyed by the gauntlets (they play their own impact sound)
        S.st.kills++;
        if (HARD && e.type === "death") deathBlast(e);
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
        if (S && S.opp && (k === "1" || k === "2" || k === "3" || k === "z")) { if (on && !e.repeat) sealed(); return; }   // OPPRESSION
        if (KEYMAP[k]) keys[KEYMAP[k]] = on;
        if (k === "shift") keys.boost = on;
        if (HV && on && !e.repeat) { if (k === "1") activateCharm(); if (k === "2") startRods(); if (k === "3") startFreedom(); }
        if (RP && on && !e.repeat) { if (k === "1") toggleRapture(); if (k === "2") startShift(); if (k === "3") chainPress(); }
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
        const RS = RP && S.rp.on ? raptureClock() : 1;     // SPACE RAPTURE: 1 = normal time, 0 = time stopped
        const dt = realDt * (S.slow > 0 ? 0.3 : 1) * RS * (CHN && S.ch.on ? S.ch.slow : 1);   // (CHAIN RAPTURE's timing bar slows time)
        const pdt = RS < 1 ? realDt * 0.6 : dt;            // sparks and rings keep moving (slowly) while time is stopped
        const p = S.p, cam = S.cam;
        // camera shake: smooth random wobble whose size depends on "trauma" (built up by hits and explosions)
        cam.trauma = Math.max(0, cam.trauma - realDt * CAMERA.recover);
        cam.extra = HV && S.hv.frT >= 0 ? CAMERA.freedomIntensity - 1 : Math.max(0, (cam.extra || 0) - realDt * 2);   // FREEDOM: everything shakes harder
        if (S.gq > 0) {                                      // the gauntlets shattering
          S.gq = Math.max(0, S.gq - realDt / CAMERA.shatterTime);
          cam.extra = Math.max(cam.extra, (CAMERA.shatterIntensity - 1) * Math.min(1, S.gq * 1.5)); cam.trauma = Math.max(cam.trauma, Math.sqrt(S.gq));
        }
        if (S.rip) { cam.extra = Math.max(cam.extra, 1.2 * (S.rip.shake || 0)); cam.trauma = Math.max(cam.trauma, 0.5 * (S.rip.shake || 0)); }
        if (CHN && S.ch.quake > 0) {                         // CHAIN RAPTURE explosion
          S.ch.quake = Math.max(0, S.ch.quake - realDt / CAMERA.chainBlastTime);
          cam.extra = Math.max(cam.extra, (CAMERA.chainBlastIntensity - 1) * Math.min(1, S.ch.quake * 1.6));
          cam.trauma = Math.max(cam.trauma, Math.sqrt(S.ch.quake));
        }
        if (RP && S.rp.quake > 0) {                         // SPACE RAPTURE ending: the most violent shake in the game
          S.rp.quake = Math.max(0, S.rp.quake - realDt / CAMERA.raptureEndTime);
          cam.extra = Math.max(cam.extra, (CAMERA.raptureEndIntensity - 1) * Math.min(1, S.rp.quake * 1.6));
          cam.trauma = Math.max(cam.trauma, Math.sqrt(S.rp.quake));
        }
        const kd = Math.pow(0.004, realDt); cam.kx *= kd; cam.ky *= kd;
        const N = cam.n; N.t -= realDt;
        if (N.t <= 0) { N.t = 1 / Math.max(1, CAMERA.shakeSpeed); N.tx = rnd(-1, 1); N.ty = rnd(-1, 1); N.tr = rnd(-1, 1); }
        const nf = Math.min(1, realDt * Math.max(1, CAMERA.shakeSpeed) * 2.2);
        N.x += (N.tx - N.x) * nf; N.y += (N.ty - N.y) * nf; N.r += (N.tr - N.r) * nf;
        S.flash = Math.max(0, S.flash - realDt); S.killBuzz -= realDt;
        const scroll = p.boosting ? 1.8 : 1;
        layers.forEach((l) => l.forEach((s) => {
          s.y += s.sp * 170 * scroll * dt;
          if (RS < 1 && s.fx !== undefined) {   // stars float when time stops (wrapping round the edges)
            s.x += s.fx * (1 - RS) * realDt; s.y += s.fy * (1 - RS) * realDt;
            if (s.y < -4) s.y = H; if (s.x < -60) s.x = W + 60; else if (s.x > W + 60) s.x = -60;
          }
          if (s.y > H) { s.y = -2; s.x = rnd(-60, W + 60); }
        }));
        nebulas.forEach((n) => { n.y += 18 * scroll * dt; if (n.y - n.r > H) { n.y = -n.r - rnd(0, 400); n.x = rnd(0, W); } });
        S.planet.y += 14 * dt; if (S.planet.y - S.planet.r > H) S.planet = { x: rnd(80, W - 80), y: -S.planet.r - 300, r: rnd(60, 110), c: pick(["#7b3bff", "#ff4fd8", "#2f7bff", "#2bd96b"]) };
        S.parts.forEach((q) => { q.x += q.vx * pdt; q.y += q.vy * pdt; q.vx *= 0.97; q.vy *= 0.97; q.life -= pdt; });
        prune(S.parts, (q) => q.life > 0 || (spareParts.push(q), false));
        S.rings.forEach((r) => { r.life -= pdt; r.r += (r.max - r.r) * Math.min(1, pdt * 10); });
        prune(S.rings, (r) => r.life > 0);
        S.lines.forEach((l) => { l.y += 1400 * dt; l.life -= dt; });
        prune(S.lines, (l) => l.life > 0);
        S.texts.forEach((t) => { t.y -= 36 * pdt; t.life -= pdt; });
        prune(S.texts, (t) => t.life > 0);
        if (S.banner) { S.banner.t += realDt; if (S.banner.t > S.banner.time) S.banner = null; }
        S.comboT -= dt; if (S.comboT <= 0) S.combo = 0;
        if (S.state === "choose") return;                  // waiting for an upgrade to be picked
        if (CHN) updateChain(realDt);
        if (RP && S.rp.on) { updateRapture(realDt); if (RS === 0) return; }   // time stopped: only the rapture moves

        // ---- moving the ship (smooth acceleration, BOOST = faster) ----
        const asCrack = CHN && S.ch.on;                    // CHAIN RAPTURE: the ship is a crack in space, not flying
        if (!p.dead && !asCrack && !(S.bar && S.bar.caught)) {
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
          if (p.boosting) { p.boost = Math.max(0, p.boost - dt); p.boostWait = BOOST.delay; if (!LOW && Math.random() < 0.7) S.lines.push({ x: rnd(0, W), y: rnd(-100, H * 0.6), len: rnd(40, 110), life: 0.35 }); }
          else { p.boostWait -= dt; if (p.boostWait <= 0) p.boost = Math.min(tankSize(), p.boost + BOOST.recharge * dt); }
          // engine trail (hotter and longer while boosting)
          const n = p.boosting ? 3 : 1;
          for (let i = 0; i < n; i++) if (Math.random() < 0.8) addPart(p.x + rnd(-10, 10), p.y + 26, rnd(-20, 20), rnd(160, 260) * (p.boosting ? 1.6 : 1), p.boosting ? 0.4 : 0.25, 0.4, pick(p.boosting ? C_BOOST : C_THRUST), 3);
        }
        // the view leans into sideways turns and pitches with forward / backward motion
        const cf = Math.min(1, realDt * CAMERA.follow);
        cam.tilt += (-p.bank * CAMERA.tilt - cam.tilt) * cf;
        cam.pitch += (clamp(-p.vy / topSpeed(), -1, 1) * CAMERA.pitch - cam.pitch) * cf;

        if (S.rip) { updateRip(realDt); return; }            // TIME RIP: the game is frozen until it's over
        if (S.t === 0) { S.stateT -= dt; if (S.stateT <= 0) { S.t = 0.001; nextWave(); } return; }
        S.t += dt;
        p.inv = Math.max(0, p.inv - dt); p.flash = Math.max(0, p.flash - dt);
        for (const k in S.tmp) S.tmp[k] = Math.max(0, S.tmp[k] - dt);

        if (!p.dead) { if (!asCrack) { p.fire -= dt; if (p.fire <= 0) { shoot(); p.fire = fireGap(); } } }
        else { p.dead += dt; if (p.dead > 1.8 && !S.over) { S.over = true; running = false; api.gameOver(S.score, "REACHED WAVE " + S.wave, { wave: S.wave, stats: Object.assign({}, S.st) }); } }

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
          if (e.hard) { hardMove(e, dt); if (CHN && (e.kvx || e.kvy || e.rotV)) knock(e, dt); continue; }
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
              if (e.rad !== B.r + B.ring) e.rad += (B.r + B.ring - e.rad) * Math.min(1, dt * 1.5);   // drifted off (Space Rapture): ease back into orbit
              e.x = B.x + Math.cos(e.ang) * e.rad; e.y = B.y + Math.sin(e.ang) * e.rad * 0.65;
              e.fire -= dt * fireMul;
              if (e.fire <= 0 && B.y > 80) { const [vx, vy] = aimAt(e.x, e.y, 230 + S.wave * 3); ebullet(e.x, e.y, vx, vy, "#ff4fd8"); e.fire = rnd(2.2, 3.6); }
            } else { if (!e.vx) [e.vx, e.dvy] = aimAt(e.x, e.y, 380); e.x += e.vx * dt; e.y += e.dvy * dt; }   // boss gone: they dive at you
          }
          if (CHN && (e.kvx || e.kvy || e.rotV)) knock(e, dt);   // thrown back by CHAIN RAPTURE's shockwave
          if (e.y > H + 70 || e.x < -120 || e.x > W + 120) e.gone = true;
        }

        // bosses
        for (const B of S.bosses) {
          B.t += dt; B.hit = Math.max(0, B.hit - dt);
          // FINAL BARRAGE: Mega Vinendder can't be hurt until it's over (so it always runs its full time)
          B.immune = !!(S.bar && S.bar.B === B && S.bar.phase !== "end");
          if (B.immune) { if (B.dying) B.dying = 0; B.hp = Math.max(B.hp, S.bar.hp || 1); }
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
              B.gone = true; S.st.bosses++;
            }
            continue;
          }
          if (B.y < B.ty) { B.y += 110 * dt; continue; }
          if (S.bar && S.bar.B === B) {                     // FINAL BARRAGE: he slides after you, the lane hanging from him
            B.x = clamp(B.x + clamp(S.p.x - B.x, -HBX.vinendder.follow * dt, HBX.vinendder.follow * dt), X(70), X(W - 70));
            B.homeX = B.x - Math.sin(B.t * 0.7) * B.amp;
          } else B.x = B.homeX + Math.sin(B.t * 0.7) * B.amp;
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
          if (HARD) bossPower(B, dt);
        }
        if (HARD) updateBossFx(dt);
        if (S.bosses.some((B) => B.gone)) {
          prune(S.bosses, (B) => !B.gone);
          if (!S.bosses.length) { S.slow = 1; banner(S.wave % WAVES.allBossesEvery === 0 ? "LEGENDARY!" : "BOSS DEFEATED", "WAVE " + S.wave, "#2bd96b", 2.4); }
        }

        updateAbility(dt);
        if (HV) updateHeaven(dt);
        if (RP) raptureIdle(dt);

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
            if (B.immune) { b.gone = true; boom(b.x, b.y, ["#ff3b3b", "#14141c", "#fff"], 2, 140, [2, 4]); break; }   // bounces off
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
            else if (dd < (10 + (b.r || 0)) ** 2) { b.gone = true; hurt(b.x, b.dmg || (HARD ? HARD.damage : 1)); }
          }
          for (const e of S.enemies) {
            if (e.grabbed || (CHN && S.ch.on)) continue;   // CHAIN RAPTURE: the ship passes through (the chain does the damage)
            if (d2(e, p) < (e.r + 14) ** 2) {
              if (S.tmp.shield > 0) { e.gone = true; kill(e); }
              else if (HARD && e.type === "death") { e.gone = true; deathBlast(e); }      // it reached you: boom (no points)
              else if (p.inv <= 0) { hurt(e.x, HARD ? HARD.damage : 1); e.hp -= 3; if (e.hp <= 0) { e.gone = true; kill(e); } }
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

      // HARD: the gauntlets have health (S.ab.eq: 1 = full). Destroyed = the ability ends + extra cooldown.
      const EQ = HARD ? HARD.abilities : null;
      function armDamage(n) {
        const A = S.ab;
        if (!EQ || !AB || A.on <= 0) return;
        A.eq = Math.max(0, (A.eq ?? 1) - n / EQ.gauntletHp);
        if (A.eq <= 0) gauntletsDestroyed();
      }
      function gauntletsDestroyed() {
        const A = S.ab;
        A.eq = 0;
        A.arms.forEach((a) => { if (a.mode !== "hidden") shatterArm(a); });
        banner("GAUNTLETS DESTROYED", "+" + EQ.destroyed + "s COOLDOWN", "#ff3b3b", 2.2);
        SFX.big(); setTimeout(() => SFX.boom(), 90); haptic("boss");
        S.gq = 1; S.slow = Math.max(S.slow, 0.45); S.flash = 0.35; S.flashC = "#ffffff";   // the quake + a beat of slow motion
        endAbility(); A.cd += EQ.destroyed; A.cdMax = A.cd;
        A.arms.forEach((a) => { a.mode = "hidden"; a.held = null; a.tgt = null; });     // gone — they don't fly home
      }
      // a gauntlet breaks into real pieces of its armour: each shard is cut from the gauntlet's own picture
      function shatterArm(a) {
        const A = S.ab, G = gauntletImages(a.striking ? "attack" : "defence"), sz = AB.size, cols = 4, rows = 3;
        const cw = GB.w / cols, ch = GB.h / rows, pt = [];
        for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++)
          pt.push({ x: GB.x + c * cw + (c > 0 && c < cols ? rnd(-cw * 0.3, cw * 0.3) : 0), y: GB.y + r * ch + (r > 0 && r < rows ? rnd(-ch * 0.3, ch * 0.3) : 0) });
        const P = (r, c) => pt[r * (cols + 1) + c], ca = Math.cos(a.ang), sa = Math.sin(a.ang);
        A.shards = A.shards || [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const tris = Math.random() < 0.5 ? [[P(r, c), P(r, c + 1), P(r + 1, c + 1)], [P(r, c), P(r + 1, c + 1), P(r + 1, c)]] : [[P(r, c), P(r, c + 1), P(r + 1, c)], [P(r, c + 1), P(r + 1, c + 1), P(r + 1, c)]];
          for (const poly of tris) {
            const cx = (poly[0].x + poly[1].x + poly[2].x) / 3, cy = (poly[0].y + poly[1].y + poly[2].y) / 3;
            const wx = a.x + (cx * ca - cy * sa) * sz, wy = a.y + (cx * sa + cy * ca) * sz;
            const out = Math.atan2(wy - a.y, wx - a.x) + rnd(-0.4, 0.4), v = rnd(220, 560);
            A.shards.push({ x: wx, y: wy, vx: Math.cos(out) * v + a.vx * 0.3, vy: Math.sin(out) * v + a.vy * 0.3, rot: a.ang, vr: rnd(-11, 11), poly, cx, cy, img: G.body, life: rnd(1.1, 1.8), hot: rnd(0.5, 1) });
          }
        }
        sparks(a.x, a.y, LOW ? 20 : 46, 520); boom(a.x, a.y, ["#ffffff", "#ff8a1f", "#ff3b3b", "#4b5490", "#1b2142"], LOW ? 16 : 34, 420, BIG);
        ring(a.x, a.y, 130, "#ffffff", 0.35); ring(a.x, a.y, 200, "#ff3b3b", 0.55);
      }
      function updateShards(dt) {
        const L = S.ab.shards; if (!L || !L.length) return;
        for (const q of L) {
          q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.pow(0.3, dt); q.vy *= Math.pow(0.3, dt); q.vy += 80 * dt; q.rot += q.vr * dt; q.vr *= Math.pow(0.6, dt);
          q.life -= dt; q.hot = Math.max(0, q.hot - dt * 0.9);
          if (!LOW && Math.random() < 0.25) addPart(q.x, q.y, rnd(-20, 20), rnd(-30, 10), 0.4, 0.4, pick(["#8d96c9", "#4b5490", "#ff8a1f"]), 2);   // smoking
        }
        prune(L, (q) => q.life > 0);
      }
      function drawShards() {
        const L = S.ab.shards; if (!L || !L.length) return;
        const sz = AB.size;
        ctx.imageSmoothingEnabled = true;
        for (const q of L) {
          ctx.globalAlpha = Math.min(1, q.life / 0.45);
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.scale(sz, sz); ctx.translate(-q.cx, -q.cy);
          ctx.beginPath(); ctx.moveTo(q.poly[0].x, q.poly[0].y); ctx.lineTo(q.poly[1].x, q.poly[1].y); ctx.lineTo(q.poly[2].x, q.poly[2].y); ctx.closePath();
          ctx.save(); ctx.clip(); ctx.drawImage(q.img, GB.x, GB.y, GB.w, GB.h); ctx.restore();
          ctx.strokeStyle = `rgba(255,${Math.round(110 + 120 * q.hot)},40,${0.35 + 0.6 * q.hot})`; ctx.lineWidth = 1.6 / sz; ctx.stroke();   // red-hot edges
          ctx.restore();
        }
        ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false;
      }
      let sealedT = 0;
      function sealed() {                                  // OPPRESSION (Mega Ganesh, HARD): your powers don't answer
        if (performance.now() - sealedT < 700) return; sealedT = performance.now();
        say("POWERS SEALED", clamp(S.p.x - 80, 10, W - 220), S.p.y - 90, "#ff3b3b", 10); SFX.hurt();
      }
      function activateAbility() {
        const A = S.ab, p = S.p;
        if (!AB || A.on > 0 || A.cd > 0 || p.dead || S.state === "choose" || S.t === 0 || paused) return;
        if (S.opp) return sealed();
        if (EQ && (A.eq ?? 1) < EQ.minToUse) { say("REPAIRING " + Math.round((A.eq ?? 0) * 100) + "%", clamp(p.x - 70, 10, W - 200), p.y - 90, "#ff8a1f", 9); return; }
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
        A.on = 0; A.cd = AB.cooldown; A.cdMax = A.cd; A.missiles = 0; A.launchT = 0;
        if (EQ && (A.eq ?? 1) > 0) A.eq = Math.min(A.eq ?? 1, EQ.comeBack);   // used, not destroyed: back at 75% at most
        A.arms.forEach((a) => { if (a.held) release(a, true); a.tgt = null; a.mode = "return"; });
        SFX.pause();
      }

      // ---- ATTACK (Z / phone ATTACK): one gauntlet leaves the guard, makes one attack, then comes back ----
      const armFree = (o) => (o.mode === "idle" || o.mode === "recover") && !o.held;
      // ATTACK combo: the physics moves (momentum, swings, glides), always in this order. A press while the fist it needs
      // is still busy waits and goes the moment that fist is free.
      const COMBO_MOVES = ["sweep", "bat", "slam", "clap"], COMBO_BOSS = ["grab", "grab", "slam", "clap"];
      const COMBO_ARM = [0, 1, 0, -1];                                 // left, right, left, both
      function strike() {
        const A = S.ab;
        if (!AB || A.on <= 0 || A.missiles > 0 || A.tearing || paused) return;
        if (A.comboCd > 0) return;                                    // resting after the clap
        if (!comboHit()) A.buffer = S.t;                              // its fist is busy: go as soon as it's free
      }
      function comboHit() {
        const A = S.ab, CB = AB.combo, p = S.p;
        if (S.t - (A.comboAt ?? -99) > CB.window) A.combo = 0;      // too slow: start over
        const n = (A.combo || 0) + 1, which = COMBO_ARM[n - 1];
        const arms = which < 0 ? A.arms : [A.arms[which]];
        if (!arms.every((a) => armFree(a) || (which < 0 && a.mode !== "hidden" && !a.held))) return false;
        const keep = alive(A.lastTgt) && d2(A.lastTgt, p) < (AB.reach + 80) ** 2 ? A.lastTgt : null;
        const tgt = keep || findTarget(arms[0]);
        if (!tgt) { A.combo = 0; A.buffer = null; say("NO TARGET", clamp(p.x - 50, 10, W - 140), p.y - 90, "#8d96c9", 8); return true; }
        const move = (isBoss(tgt) ? COMBO_BOSS : COMBO_MOVES)[n - 1];
        arms.forEach((a) => { if (a.held) release(a, true); a.striking = true; });
        if (which < 0) { A.finisherTgt = tgt; startAttack(A.arms[0], tgt, false, "clap"); }
        else startAttack(arms[0], tgt, true, move);
        A.combo = n === 4 ? 0 : n; A.comboAt = S.t; A.lastTgt = tgt; A.stats.strikes++; A.buffer = null;
        if (n === 4) { A.comboCd = CB.rest; say("FINISHER!", clamp(tgt.x - 50, 10, W - 140), tgt.y - 60, "#ff3b3b", 12); SFX.warn(); }
        else { say(move.toUpperCase() + "!", clamp(tgt.x - 30, 10, W - 120), tgt.y - 50, n === 3 ? "#ffd23f" : "#ff8a8a", 8); SFX.select(); }
        ring(arms[0].x, arms[0].y, 70, "#ff3b3b", 0.3); haptic("pick");
        return true;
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
        if (spared(e)) { boom(e.x, e.y, [e.color, "#ffffff", "#ff8a1f"], 18, 260, MID); armHit(1); kick(SHK.impact * 0.6); return; }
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
      const armHit = (vol = 1) => { shake(CAMERA.gauntletHit * vol, rnd(-5, 5) * vol, rnd(-5, 5) * vol); if (!(api.sound && api.sound("armHit", vol))) SFX.hit(); };
      const fistNear = (a, t, extra) => { const f = fistPos(a), T = aimPoint(t), r = (t.r || 26) + extra; return (f.x - T.x) ** 2 + (f.y - T.y) ** 2 < r * r || d2(a, T) < (r + 12) ** 2; };

      // pick one of the attack moves (weights in ABILITIES.exMachina.attacks)
      function startAttack(a, tgt, solo, force) {   // solo = a single ATTACK press (no claps); force = this exact move (the combo)
        const W8 = AB.attacks, boss = isBoss(tgt), partner = S.ab.arms.find((o) => o !== a);
        const partnerFree = !solo && partner && (partner.mode === "idle" || partner.mode === "recover") && !partner.held;
        const opts = boss ? { grab: W8.grab, slam: W8.slam, clap: partnerFree ? W8.clap * 2 : 0 }
                          : { grab: W8.grab, bat: W8.bat, slam: W8.slam, sweep: W8.sweep, clap: partnerFree && (tgt.maxHp || 0) > 4 ? W8.clap * 2 : partnerFree ? W8.clap * 0.5 : 0 };
        let r = Math.random() * Object.values(opts).reduce((x, y) => x + y, 0), move = "grab";
        for (const k in opts) { r -= opts[k]; if (r <= 0) { move = k; break; } }
        if (force) move = force;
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
        if (spared(e)) { boom(e.x, e.y, ["#ffffff", "#b18cff"], 10, 200, SMALL); return; }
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
        S.score += e.score; S.st.kills++; S.combo++; S.comboT = 1.8; S.ab.stats.throws++;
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
        if (a.mode === "hidden" || a.mode === "block") return;          // (block: placed by the FINAL BARRAGE code)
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
            if (!isBoss(t) && !t.gone && !spared(t)) { t.gone = true; tearApart(t); kill(t, true); }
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
            const fin = S.ab.finisherTgt === t;
            if (fin) {                                     // the combo finisher: both fists slam it, the ground shakes
              S.ab.finisherTgt = null;
              shockwave(T.x, T.y, AB.clapBlast * AB.combo.blast, AB.throwDamage * 2 * AB.combo.damage * (1 + S.wave * 0.04), "SLAM!");
              ring(T.x, T.y, AB.clapBlast * AB.combo.blast * 1.6, "#ff3b3b", 0.6); S.flash = 0.18; S.flashC = "#ff3b3b"; shake(0.8); SFX.big();
            } else shockwave(T.x, T.y, AB.clapBlast, AB.throwDamage * 2 * (1 + S.wave * 0.04), "CLAP!");
            if (!isBoss(t) && !t.gone && !spared(t)) { t.gone = true; tearApart(t); kill(t, true); }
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
            e.hp -= (speed / 110) * mult * (HARD ? HARD.abilities.damage : 1); e.hit = 0.1;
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
        if (EQ && A.on <= 0 && A.cd <= 0 && (A.eq ?? 1) < 1) A.eq = Math.min(1, (A.eq ?? 1) + EQ.regen * dt);   // repairs while off
        if (A.tearCd > 0) A.tearCd = Math.max(0, A.tearCd - dt);
        if (A.comboCd > 0) A.comboCd = Math.max(0, A.comboCd - dt);
        updateShards(dt);
        if (A.buffer != null && A.on > 0 && A.comboCd <= 0) { if (S.t - A.buffer > 1.2) A.buffer = null; else comboHit(); }   // a waiting press
        A.open += ((A.on > 0 || A.arms.some((a) => a.mode === "return") ? 1 : 0) - A.open) * Math.min(1, dt * 5);
        A.padT -= dt;
        if (A.padT <= 0 && api.button) {
          A.padT = 0.2;
          api.button("1", S.opp ? { text: "SEALED", cls: "cooldown" } : A.on > 0 ? { text: Math.ceil(A.on) + "s" + (EQ ? " " + Math.round((A.eq ?? 1) * 100) + "%" : ""), cls: "active" } : A.cd > 0 ? { text: Math.ceil(A.cd) + "s", cls: "cooldown" }
            : EQ && (A.eq ?? 1) < 1 ? { text: "FIX " + Math.round((A.eq ?? 1) * 100) + "%", cls: (A.eq ?? 1) >= EQ.minToUse ? "ready" : "cooldown" } : { text: "READY", cls: "ready" });
          if (AB.tear) api.button("3", A.on <= 0 ? { text: "", cls: "cooldown" } : A.tearing ? { text: "RIP!", cls: "active" } : A.tearCd > 0 ? { text: Math.ceil(A.tearCd) + "s", cls: "cooldown" } : { text: "READY", cls: "glow" });
          if (AB.defence) {
            const next = S.t - (A.comboAt ?? -99) <= AB.combo.window ? (A.combo || 0) : 0;
            api.button("z", A.on <= 0 ? { text: "", cls: "cooldown" } : A.comboCd > 0 ? { text: "REST", cls: "cooldown" } : { text: COMBO_MOVES[next].toUpperCase(), cls: next === 3 ? "glow" : "ready" });
          }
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
          if (t && d2(t, r) < ((t.r || 26) + 8) ** 2) { r.gone = true; blast(r.x, r.y, AB.barrage.blast, AB.barrage.damage * (1 + S.wave * 0.03), ["#ff3b3b", "#ffd23f", "#ffffff"]); shake(0.12, rnd(-6, 6), rnd(-6, 6)); if (!(api.sound && api.sound("missileHit")) && Math.random() < 0.35) SFX.boom(); }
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
              if (d2(b, p) < sr * sr || A.arms.some((a) => a.mode !== "hidden" && d2(b, a) < br * br)) { b.gone = true; boom(b.x, b.y, def ? C_BLOCK_DEF : C_BLOCK_ATK, 3, 110, SMALL); armDamage(b.r ? 2 : 0.5); }
            }
            for (const e of S.enemies) if (!e.gone && !e.grabbed && d2(e, p) < 105 * 105) {   // too close to you: swatted away into another enemy, or ripped apart
              const o = Math.random() < AB.smackChance ? nearestOther(e.x, e.y, e) : null;
              if (o) { const dir = Math.atan2(o.y - e.y, o.x - e.x); launchEnemy(e, Math.cos(dir) * AB.throwSpeed, Math.sin(dir) * AB.throwSpeed, rnd(-18, 18), o, "SWATTED!"); armHit(0.8); kick(SHK.throw * 0.7); }
              else if (spared(e)) { const a0 = Math.atan2(e.y - p.y, e.x - p.x); e.x = p.x + Math.cos(a0) * 130; e.y = p.y + Math.sin(a0) * 130; armDamage(2); }   // HARD: knocked back, hurt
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
        if (!LOW) ctx.drawImage(G.aura, -80, -80, 160, 160);            // LOW GFX: no glow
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
        drawShards();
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
      // HARD: equipment health as its own row in the ability panel (label, bar, %)
      function equipBar(label, v, x, y) {
        const c = v < 0.3 ? "#ff3b3b" : v < 0.6 ? "#ffd23f" : "#2bd96b";
        txt(label, x + 8, y, "#8d96c9", 7);
        ctx.fillStyle = "#262d66"; ctx.fillRect(x + 66, y - 7, 110, 6);
        ctx.fillStyle = c; ctx.fillRect(x + 66, y - 7, 110 * clamp(v, 0, 1), 6);
        txt(Math.round(v * 100) + "%", x + 218, y, c, 7, "right");
      }
      function drawAbilityHud(by) {
        if (api.isTouch) return;                // phones show all of this on the buttons instead
        const A = S.ab;
        if (!AB) return;
        const extra = EQ ? 16 : 0, x = SW - 236, y = by - 62 - extra;           // HARD: one more row for the ARMOUR bar
        ctx.fillStyle = "#060920"; ctx.fillRect(x, y, 226, 56 + extra);
        ctx.strokeStyle = A.on > 0 ? "#5b7cff" : A.cd > 0 ? "#4b5490" : "#ffffff"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, 224, 54 + extra);
        if (EQ) equipBar("ARMOUR", A.eq ?? 1, x, y + 62);
        if (AB.defence) txt("Z ATTACK", x + 8, y + 48, A.on > 0 && A.arms.some(armFree) ? "#ff3b3b" : "#4b5490", 7);
        if (AB.tear) txt((api.isTouch ? "" : "3 ") + "TEAR " + (A.tearing ? "!" : A.tearCd > 0 ? Math.ceil(A.tearCd) + "s" : A.on > 0 ? "READY" : ""), x + 136, y + 48, A.on > 0 && A.tearCd <= 0 ? "#ffd23f" : "#4b5490", 7);
        const ready = A.on <= 0 && A.cd <= 0;
        txt((api.isTouch ? "" : "1 ") + AB.name, x + 8, y + 15, ready ? (Math.floor(performance.now() / 400) % 2 ? "#ffffff" : "#b18cff") : A.on > 0 ? "#b18cff" : "#8d96c9", 8);
        const frac = clamp(A.on > 0 ? A.on / AB.duration : A.cd > 0 ? 1 - A.cd / Math.max(A.cdMax || 0, A.cd, AB.cooldown) : 1, 0, 1);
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
        const a = { x: e.x, y: e.y, vx: 0, vy: 0, type: e.sprite ? e.type : "jet", sprite: e.sprite, color: e.color, r: e.r, fire: rnd(0.2, 0.6), t: rnd(0, 6), glow: 1, life: HC.allyTime, leaving: false };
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
            if (spared(e)) chainFrom(e); else { kill(e); chainFrom(e); }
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
        if (S.opp) return sealed();
        // HARD: the fleet has health (V.fleet: 1 = every plane); a damaged fleet sends fewer planes
        const fl = EQ ? (V.fleet ?? 1) : 1;
        if (EQ && fl < EQ.minToUse) { say("FLEET REPAIRING " + Math.round(fl * 100) + "%", clamp(S.p.x - 90, 10, W - 240), S.p.y - 90, "#ff8a1f", 9); return; }
        const nb = Math.max(1, Math.round(HF.b2 * fl)), nf = Math.max(1, Math.round(HF.f22 * fl)), na = Math.max(1, Math.round(HF.a10 * fl));
        V.usedFr = true;
        V.frT = 0; V.noisy = 0;
        const q = [], lanes = b2Lanes(nb);       // B-2s first, then the Raptors, then the Warthogs
        for (let i = 0; i < nb; i++) q.push({ at: i * 0.08, kind: "b2", x: lanes[i] });
        for (let i = 0; i < nf; i++) q.push({ at: 0.6 + i * 0.06, kind: "f22", x: X(rnd(50, W - 50)) });
        for (let i = 0; i < na; i++) q.push({ at: 1.6 + i * 0.09, kind: "a10", x: X(W * (0.12 + (0.76 * ((i * 7) % na)) / Math.max(1, na - 1))) });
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
        if (EQ) {                                        // HARD: every plane lost costs cooldown and fleet health
          const V = S.hv;
          V.cdPen = (V.cdPen || 0) + EQ.planeLost;
          V.fleet = Math.max(0, (V.fleet ?? 1) - 1 / (HF.b2 + HF.f22 + HF.a10));
          if (V.fleet <= 0 && V.frT >= 0) {               // the whole fleet is gone: the strike ends
            V.frQueue = []; V.cdPen += EQ.destroyed;
            banner("FLEET DESTROYED", "+" + EQ.destroyed + "s COOLDOWN", "#ff3b3b", 2.2);
          }
        }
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
          if (!V.frQueue.length && !V.planes.length && !V.bombs.length && !V.fmissiles.length) {
            V.frT = -1;
            if (EQ && (V.fleet ?? 1) > 0) V.fleet = Math.min(V.fleet ?? 1, EQ.comeBack);   // used, not destroyed: 75% at most
          }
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
          if (V.on <= 0) { V.on = 0; V.cd = HC.cooldown + (V.cdPen || 0); V.cdMax = V.cd; V.cdPen = 0; SFX.pause(); }
          else {
            for (const e of S.enemies) {             // every incoming aircraft gets one roll
              if (e.gone || e.charmRoll || e.y < 10) continue;
              e.charmRoll = true;
              if (V.allies.reduce((n, a) => n + (a.leaving ? 0 : 1), 0) < HC.maxAllies && Math.random() < HC.convertChance) convert(e);
            }
            if (Math.random() < 0.5) { const a = rnd(0, Math.PI * 2); addPart(S.p.x + Math.cos(a) * HC.auraRadius, S.p.y + Math.sin(a) * HC.auraRadius, 0, -40, 0.5, 0.5, pick(C_HOLY), 2); }
          }
        } else if (V.cd > 0) V.cd = Math.max(0, V.cd - dt);
        else if (EQ && (V.fleet ?? 1) < 1) V.fleet = Math.min(1, (V.fleet ?? 1) + EQ.regen * dt);   // the fleet repairs while off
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
        const extra = EQ ? 16 : 0, V = S.hv, x = SW - 236, y = by - 62 - extra, blink = Math.floor(performance.now() / 300) % 2;
        ctx.fillStyle = "#060920"; ctx.fillRect(x, y, 226, 56 + extra);
        ctx.strokeStyle = V.on > 0 ? "#fff3b0" : V.cd > 0 ? "#4b5490" : "#ffffff"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, 224, 54 + extra);
        if (EQ) equipBar("FLEET", V.fleet ?? 1, x, y + 62);
        const ready = V.on <= 0 && V.cd <= 0;
        txt("1 " + HC.name, x + 8, y + 15, ready ? (blink ? "#ffffff" : "#ffd23f") : V.on > 0 ? "#fff3b0" : "#8d96c9", 7);
        const frac = clamp(V.on > 0 ? V.on / HC.duration : V.cd > 0 ? 1 - V.cd / Math.max(V.cdMax || 0, V.cd, HC.cooldown) : 1, 0, 1);
        ctx.fillStyle = "#262d66"; ctx.fillRect(x + 8, y + 22, 120, 8);
        ctx.fillStyle = V.on > 0 ? "#fff3b0" : ready ? "#ffffff" : "#4b5490"; ctx.fillRect(x + 8, y + 22, 120 * frac, 8);
        txt("ALLIES " + V.allies.length + "/" + HC.maxAllies, x + 8, y + 48, V.allies.length ? "#ffe866" : "#4b5490", 7);
        const st = (busy, cd) => (busy ? "!" : cd > 0 ? " " + Math.ceil(cd) : "");
        const col = (busy, cd) => (busy ? "#ffe866" : V.on > 0 && cd <= 0 ? (blink ? "#ffffff" : "#ffd23f") : "#4b5490");
        txt("2 RODS" + st(V.rodsT > 0, V.rodsCd), x + 140, y + 30, col(V.rodsT > 0, V.rodsCd), 7);
        txt("3 FREEDOM" + (V.frT >= 0 ? "!" : V.usedFr && V.on > 0 ? " USED" : ""), x + 140 - 14, y + 48, col(V.frT >= 0, V.usedFr ? 1 : 0), 7);
      }

      // ╔═════════════════════ SPACE RAPTURE (Varun) ═════════════════════╗
      // Press 1: time grinds to a halt, three bone cracks split space open (the cracks snap in on each crack in the sound),
      // then the cero plays and a black hole bursts out of your ship. Everything floats; enemies inside the cracks
      // shatter on the heartbeats. It stays like that until you press 1 again: the black hole collapses, pops, time restarts.
      const HOLE_R = RP ? ABILITIES.heavenly.charm.auraRadius * Math.sqrt(RP.holeArea) * RP.holeSize : 0;   // black hole radius
      const HB = RP ? RP.heartbeat : null;
      // the crack moments inside bones-crack.mp3 (seconds after the sound starts, after its 0.3 s skip) and how hard each one is
      const BONE_SNAPS = [[0.10, 8], [0.40, 4], [0.50, 10], [0.60, 8], [0.95, 16], [1.25, 24], [1.45, 4]];
      const C_RAPT = ["#ffffff", "#d9c2ff", "#b18cff", "#ffe7a3"], C_RGOLD = ["#ffffff", "#ffe7a3", "#ffd23f", "#b18cff"];
      // the accretion disc is drawn as a glowing ring all round the black zone (a flat screen can't show the 3D disc)
      const DISC_OUT = 2.4, INNER_OUT = 1.75;      // outer edge of the slow outer ring and the fast inner ring (× hole radius)
      const easeBack = (x) => { x = clamp(x, 0, 1) - 1; return 1 + 2.7 * x * x * x + 1.7 * x * x; };
      const wrapAng = (a) => Math.atan2(Math.sin(a), Math.cos(a));

      // the smallest circle around (ox, oy) that covers `share` of the playfield
      function coverRadius(ox, oy, share) {
        const d = [];
        for (let y = 10; y < H; y += 20) for (let x = 10; x < W; x += 20) d.push(Math.hypot(x - ox, y - oy));
        d.sort((a, b) => a - b);
        return d[Math.floor(share * (d.length - 1))];
      }
      // a canvas drawn at a lower resolution (k) for soft glows; you draw into it in full-size units
      function softImage(w, h, k, fn) { return makeImage(w * k, h * k, (g) => { g.scale(k, k); fn(g); }); }

      // The crack web: radial cracks out of the ship, rings joining them, branches, hairlines, glass panes, loose fragments.
      // Drawn ONCE into two images (dark gaps + light), then only revealed / faded each frame. No shadowBlur (slow on phones):
      // the glow is several wide, faint strokes under the bright core.
      function genCracks(ox, oy, R) {
        const N = 18 + Math.floor(rnd(0, 5)), rad = [], chords = [], branches = [], hair = [], nodes = [], panes = [], frags = [];
        const dist = (pt) => Math.hypot(pt[0] - ox, pt[1] - oy);
        for (let i = 0; i < N; i++) {
          const base = ((i + rnd(-0.3, 0.3)) / N) * Math.PI * 2, len = R * rnd(0.85, 1.2) * (Math.random() < 0.3 ? 1.35 : 1);
          const pts = [[ox + Math.cos(base) * 8, oy + Math.sin(base) * 8]];
          let a = base, r = 8;
          while (r < len) {                           // long straight runs with sharp kinks, like broken glass
            r += rnd(30, 72); a += (Math.random() < 0.22 ? rnd(-0.28, 0.28) : rnd(-0.07, 0.07)) + (base - a) * 0.45;
            pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
          }
          rad.push({ pts, w: rnd(1.1, 2.4) });
        }
        const at = (rd, r) => {                      // the point on a radial crack at distance r from the centre
          for (let j = 1; j < rd.pts.length; j++) {
            const a = rd.pts[j - 1], b = rd.pts[j], d0 = dist(a), d1 = dist(b);
            if (d1 >= r) { const k = clamp((r - d0) / Math.max(0.001, d1 - d0), 0, 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
          }
          return null;
        };
        const RINGS = [0.06, 0.12, 0.19, 0.27, 0.36, 0.46, 0.58, 0.71, 0.86], web = RINGS.map(() => []);
        RINGS.forEach((f, k) => {
          for (let i = 0; i < N; i++) {
            if (Math.random() > (k < 3 ? 0.9 : k < 6 ? 0.65 : 0.45)) continue;
            const rr = R * f, A = at(rad[i], rr * rnd(0.92, 1.08)), B = at(rad[(i + 1) % N], rr * rnd(0.92, 1.08));
            if (!A || !B) continue;
            const pts = [A], bow = rnd(-0.04, 0.07), mids = Math.random() < 0.5 ? 1 : 2;
            for (let m = 1; m <= mids; m++) {
              const t = m / (mids + 1), x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, d = Math.hypot(x - ox, y - oy) || 1;
              const push = Math.sin(t * Math.PI) * bow * rr;
              pts.push([x + ((x - ox) / d) * push + rnd(-2, 2), y + ((y - oy) / d) * push + rnd(-2, 2)]);
            }
            pts.push(B);
            const c = { pts, w: rnd(0.7, 1.5), dA: dist(A), dB: dist(B) };
            chords.push(c); web[k][i] = c; nodes.push(A, B);
          }
        });
        for (let k = 0; k < RINGS.length - 1; k++) for (let i = 0; i < N; i++) {     // panes of broken glass between two rings
          const c0 = web[k][i], c1 = web[k + 1][i];
          if (!c0 || !c1 || Math.random() < 0.2) continue;
          const sideB = rad[(i + 1) % N].pts.filter((q) => dist(q) > c0.dB && dist(q) < c1.dB);
          const sideA = rad[i].pts.filter((q) => dist(q) > c0.dA && dist(q) < c1.dA).reverse();
          panes.push({ pts: [...c0.pts, ...sideB, ...c1.pts.slice().reverse(), ...sideA], style: pick(["glass", "glass", "gold", "dark", "violet", "glass"]) });
        }
        const grow = (s, a0, len, w, list) => {      // a straight-ish crack from point s
          const pts = [s]; let a = a0;
          for (let r = 0; r < len;) { r += rnd(22, 55); a += rnd(-0.1, 0.1); pts.push([s[0] + Math.cos(a) * r, s[1] + Math.sin(a) * r]); }
          const b = { pts, w }; list.push(b); return b;
        };
        rad.forEach((rd) => {                         // side branches (some with their own branch)
          const nb = 2 + Math.floor(rnd(0, 3));
          for (let b = 0; b < nb; b++) {
            const j = Math.floor(rnd(1, Math.max(2, rd.pts.length - 1))), s = rd.pts[j], p0 = rd.pts[j - 1]; if (!s || !p0) continue;
            const a0 = Math.atan2(s[1] - p0[1], s[0] - p0[0]) + (Math.random() < 0.5 ? -1 : 1) * rnd(0.35, 0.95);
            const br = grow(s, a0, rnd(30, 150), rnd(0.5, 1.1), branches); nodes.push(s);
            if (br.pts.length > 2 && Math.random() < 0.5) { const m = br.pts[1]; grow(m, a0 + (Math.random() < 0.5 ? -1 : 1) * rnd(0.4, 1), rnd(20, 70), rnd(0.4, 0.7), branches); nodes.push(m); }
          }
        });
        const major = [...rad, ...chords, ...branches];
        const randPt = () => {                       // a random point on a random crack (inside the cracked area)
          for (let n = 0; n < 6; n++) {
            const l = pick(major), j = Math.floor(rnd(1, l.pts.length)), a = l.pts[j - 1], b = l.pts[j], t = Math.random();
            const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            if (dist(q) < R * 1.05) return q;
          }
          return null;
        };
        for (let i = 0; i < 150; i++) {              // fine hairline cracks
          const s = randPt(); if (!s) continue;
          const pts = [s]; let a = rnd(0, Math.PI * 2), x = s[0], y = s[1];
          for (let m = 0, n = 2 + Math.floor(rnd(0, 2)); m < n; m++) { const l = rnd(8, 24); a += rnd(-0.5, 0.5); x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); }
          hair.push({ pts, w: rnd(0.35, 0.65), gold: Math.random() < 0.3 });
        }
        for (let i = 0; i < 80; i++) {               // loose fragments of glass near the cracks
          const s = randPt(); if (!s) continue;
          const c = [s[0] + rnd(-12, 12), s[1] + rnd(-12, 12)], z = rnd(3, 9), a = rnd(0, 6.3);
          frags.push([0, 1, 2].map((m) => [c[0] + Math.cos(a + m * 2.1 + rnd(-0.4, 0.4)) * z, c[1] + Math.sin(a + m * 2.1 + rnd(-0.4, 0.4)) * z]));
        }
        // the pieces the whole web breaks into when the rapture ends: every cell between two radial cracks and two rings
        const atX = (rd, r) => {                     // like at(), but carries on straight past the end of the crack
          const q = at(rd, r); if (q) return q;
          const a = rd.pts[rd.pts.length - 2], b = rd.pts[rd.pts.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = r - dist(b);
          return [b[0] + ((b[0] - a[0]) / l) * d, b[1] + ((b[1] - a[1]) / l) * d];
        };
        const CELL_R = [0.03, 0.1, 0.18, 0.27, 0.37, 0.48, 0.6, 0.73, 0.87, 1.02, 1.25], cells = [];
        for (let k = 0; k < CELL_R.length - 1; k++) for (let i = 0; i < N; i++) {
          const r0 = R * CELL_R[k], r1 = R * CELL_R[k + 1], ra = rad[i], rb = rad[(i + 1) % N];
          const between = (rd) => rd.pts.filter((q) => dist(q) > r0 && dist(q) < r1);
          cells.push([atX(ra, r0), atX(rb, r0), ...between(rb), atX(rb, r1), atX(ra, r1), ...between(ra).reverse()]);
        }
        const path = (g, pts) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); };
        const strokeAll = (g, list, width, style) => { g.strokeStyle = style; list.forEach((l) => { g.lineWidth = width(l); path(g, l.pts); g.stroke(); }); };
        const box = (pts) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; pts.forEach((q) => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }); return [x0, y0, x1, y1]; };
        // 1) under the enemies: the void showing through (dark), tinted glass panes, black gaps
        const low = makeImage(W, H, (g) => {
          g.lineJoin = g.lineCap = "round";
          const dk = g.createRadialGradient(ox, oy, 0, ox, oy, R * 1.08);
          dk.addColorStop(0, "rgba(3,0,10,.62)"); dk.addColorStop(0.7, "rgba(8,0,22,.42)"); dk.addColorStop(1, "rgba(8,0,22,0)");
          g.fillStyle = dk; g.fillRect(0, 0, W, H);
          panes.forEach((pn) => {
            const [x0, y0, x1, y1] = box(pn.pts);
            if (pn.style === "glass" || pn.style === "gold") {
              const lg = g.createLinearGradient(x0, y0, x1, y1), gold = pn.style === "gold";
              lg.addColorStop(0, gold ? "rgba(255,220,140,.2)" : "rgba(225,205,255,.2)"); lg.addColorStop(0.5, "rgba(160,110,255,.06)"); lg.addColorStop(1, gold ? "rgba(255,200,90,.16)" : "rgba(255,230,170,.12)");
              g.fillStyle = lg;
            } else g.fillStyle = pn.style === "dark" ? "rgba(0,0,0,.5)" : "rgba(110,40,210,.2)";
            path(g, pn.pts); g.closePath(); g.fill();
          });
          g.fillStyle = "rgba(0,0,0,.55)"; frags.forEach((f) => { path(g, f); g.closePath(); g.fill(); });
          strokeAll(g, major, (l) => l.w * 2.6 + 1.5, "rgba(0,0,0,.85)");
          strokeAll(g, hair, () => 1.4, "rgba(0,0,0,.6)");
        });
        // 2) added as light: purple energy clouds, a warm yellow glow, layered glowing cracks, sheen on the glass, sparkles
        const glow = makeImage(W, H, (g) => {
          g.lineJoin = g.lineCap = "round";
          const puff = (q, r, c, a) => { const rg = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], r); rg.addColorStop(0, `rgba(${c},${a})`); rg.addColorStop(1, `rgba(${c},0)`); g.fillStyle = rg; g.fillRect(q[0] - r, q[1] - r, r * 2, r * 2); };
          rad.forEach((rd) => rd.pts.forEach((q) => {
            if (Math.random() < 0.35) return;
            const k = dist(q) / R, r = rnd(20, 64) * (1 - Math.min(0.6, k * 0.5));
            puff(q, r, pick(["123,59,255", "150,70,255", "100,40,230"]), rnd(0.1, 0.2).toFixed(2));
            if (k < 0.45 && Math.random() < 0.6) puff(q, r * 0.7, "255,205,110", (0.13 * (1 - k)).toFixed(2));   // warm light near the core
          }));
          strokeAll(g, major, (l) => l.w * 9, "rgba(110,50,255,.05)");
          strokeAll(g, major, (l) => l.w * 5, "rgba(140,80,255,.1)");
          strokeAll(g, major, (l) => l.w * 4.2, "rgba(255,200,100,.12)");          // yellowish glow on every crack
          strokeAll(g, major, (l) => l.w * 2.2, "rgba(255,214,130,.2)");
          strokeAll(g, major, (l) => l.w * 2.4, "rgba(170,130,255,.3)");
          g.strokeStyle = "rgba(255,206,110,.5)";                                   // stronger gold where the light is strongest
          major.forEach((l) => { const inner = l.pts.filter((q) => dist(q) < R * 0.55); if (inner.length > 1) { g.lineWidth = l.w * 1.8; path(g, inner); g.stroke(); } });
          strokeAll(g, major, (l) => l.w * 1.1, "rgba(240,225,255,.72)");
          strokeAll(g, major, (l) => l.w * 0.5, "#ffffff");
          hair.forEach((l) => { g.lineWidth = 1.6; g.strokeStyle = l.gold ? "rgba(255,210,120,.22)" : "rgba(170,120,255,.2)"; path(g, l.pts); g.stroke(); });
          hair.forEach((l) => { g.lineWidth = l.w; g.strokeStyle = l.gold ? "rgba(255,236,190,.85)" : "rgba(230,215,255,.8)"; path(g, l.pts); g.stroke(); });
          panes.forEach((pn) => {                      // a streak of shine across the glass, and one lit edge
            if (pn.style !== "glass" && pn.style !== "gold") return;
            const [x0, y0, x1, y1] = box(pn.pts), sh = g.createLinearGradient(x0, y0, x1, y1), m = rnd(0.3, 0.7);
            sh.addColorStop(0, "rgba(255,255,255,0)"); sh.addColorStop(m - 0.06, "rgba(255,255,255,0)"); sh.addColorStop(m, pn.style === "gold" ? "rgba(255,230,160,.2)" : "rgba(255,255,255,.16)");
            sh.addColorStop(m + 0.06, "rgba(255,255,255,0)"); sh.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = sh; path(g, pn.pts); g.closePath(); g.fill();
            g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1.2; path(g, pn.pts.slice(0, Math.ceil(pn.pts.length / 2))); g.stroke();
          });
          frags.forEach((f) => { g.fillStyle = "rgba(200,170,255,.14)"; path(g, f); g.closePath(); g.fill(); g.strokeStyle = "rgba(255,245,230,.65)"; g.lineWidth = 0.8; g.stroke(); });
          nodes.forEach((q) => {                       // sparkles where cracks meet
            if (Math.random() < 0.45) return;
            const near = dist(q) < R * 0.5, s = rnd(4, 12) * (near ? 1.35 : 1);
            const rg = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], s);
            rg.addColorStop(0, "rgba(255,255,255,.95)"); rg.addColorStop(0.3, near ? "rgba(255,220,150,.6)" : "rgba(210,180,255,.55)"); rg.addColorStop(1, "rgba(123,59,255,0)");
            g.fillStyle = rg; g.fillRect(q[0] - s, q[1] - s, s * 2, s * 2);
            g.strokeStyle = "rgba(255,250,235,.8)"; g.lineWidth = 1; g.beginPath();
            g.moveTo(q[0] - s * 1.5, q[1]); g.lineTo(q[0] + s * 1.5, q[1]); g.moveTo(q[0], q[1] - s * 1.5); g.lineTo(q[0], q[1] + s * 1.5); g.stroke();
            if (s > 11 && Math.random() < 0.35) {    // a soft lens flare on the brightest joints
              const lg = g.createLinearGradient(q[0] - s * 3, q[1], q[0] + s * 3, q[1]);
              lg.addColorStop(0, "rgba(255,214,130,0)"); lg.addColorStop(0.5, "rgba(255,226,160,.5)"); lg.addColorStop(1, "rgba(255,214,130,0)");
              g.strokeStyle = lg; g.lineWidth = 1.5; g.beginPath(); g.moveTo(q[0] - s * 3, q[1]); g.lineTo(q[0] + s * 3, q[1]); g.stroke();
            }
          });
        });
        // points that twinkle every frame (picked from the crack joints)
        const glints = [];
        for (let i = 0; i < RP.glints && nodes.length; i++) { const q = pick(nodes); glints.push({ x: q[0], y: q[1], d: dist(q), s: rnd(0.5, 1.2), ph: rnd(0, 6.3), sp: rnd(2, 5) }); }
        return { low, glow, rad, at, glints, cells, built: [] };
      }
      // small ready-made pictures (the big soft ones at reduced resolution: less memory, same look)
      let rpImgs = null, rpVig = null;
      function raptureImages() {
        if (rpImgs) return rpImgs;
        const Rh = HOLE_R, D = Rh * 3.1, Di = Rh * 2.1, HALO = Rh * 2.6;
        const disk = (outer, inner, streaks, cols, k) => softImage(outer * 2, outer * 2, k, (g) => {
          const c = outer, rg = g.createRadialGradient(c, c, inner * 0.95, c, c, outer);
          rg.addColorStop(0, "rgba(255,255,255,0)"); rg.addColorStop(0.04, "rgba(255,252,235,1)"); rg.addColorStop(0.18, "rgba(255,214,120,.9)");
          rg.addColorStop(0.45, "rgba(205,140,255,.55)"); rg.addColorStop(0.75, "rgba(123,59,255,.22)"); rg.addColorStop(1, "rgba(80,20,200,0)");
          g.fillStyle = rg; g.beginPath(); g.arc(c, c, outer, 0, Math.PI * 2); g.arc(c, c, inner * 0.95, 0, Math.PI * 2, true); g.fill();
          g.globalCompositeOperation = "lighter"; g.lineCap = "round";
          for (let i = 0; i < streaks; i++) {          // swirling strands
            const r = rnd(inner * 1.02, outer * 0.95), a = rnd(0, Math.PI * 2), q = (r - inner) / (outer - inner);
            g.strokeStyle = pick(cols); g.globalAlpha = rnd(0.12, 0.5) * (1 - q * 0.7); g.lineWidth = rnd(1, 3.4);
            g.beginPath(); g.arc(c, c, r, a, a + rnd(0.25, 1.5)); g.stroke();
          }
        });
        const glowDot = (r, k, stops) => softImage(r * 2, r * 2, k, (g) => { const rg = g.createRadialGradient(r, r, 0, r, r, r); stops.forEach(([o, c]) => rg.addColorStop(o, c)); g.fillStyle = rg; g.fillRect(0, 0, r * 2, r * 2); });
        rpImgs = {
          D, Di, HALO, HOLE: Rh * 1.12, RING: Rh * 1.4,
          disk: disk(D, Rh * 1.12, 300, ["#ffffff", "#ffe7a3", "#ffd23f", "#d9c2ff", "#b18cff", "#7b3bff"], 0.6),
          inner: disk(Di, Rh * 1.08, 200, ["#ffffff", "#fff3c4", "#ffd23f", "#ffffff"], 0.7),
          halo: glowDot(HALO, 0.25, [[0, "rgba(200,150,255,.42)"], [0.3, "rgba(150,80,255,.24)"], [0.65, "rgba(110,40,230,.08)"], [1, "rgba(80,20,200,0)"]]),
          hole: glowDot(Rh * 1.12, 0.5, [[0, "rgba(0,0,0,1)"], [0.86, "rgba(0,0,0,1)"], [0.93, "rgba(4,0,12,.85)"], [1, "rgba(10,0,30,0)"]]),
          ring: softImage(Rh * 2.8, Rh * 2.8, 0.75, (g) => {   // the photon ring: gold-white light hugging the black disc
            const c = Rh * 1.4, arc = (r, w, col) => { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke(); };
            arc(Rh * 1.06, 22, "rgba(255,200,90,.08)"); arc(Rh * 1.05, 12, "rgba(255,210,110,.18)"); arc(Rh * 1.04, 6, "rgba(255,220,140,.75)");
            arc(Rh * 1.015, 2.2, "#ffffff"); arc(Rh * 1.17, 3, "rgba(190,140,255,.4)");
          }),
          spark: glowDot(16, 1, [[0, "rgba(255,255,255,1)"], [0.3, "rgba(255,230,170,.8)"], [1, "rgba(180,120,255,0)"]]),
          star: makeImage(48, 48, (g) => {             // a twinkle: soft dot + 4-point flare
            const rg = g.createRadialGradient(24, 24, 0, 24, 24, 12); rg.addColorStop(0, "rgba(255,255,255,1)"); rg.addColorStop(0.35, "rgba(255,225,160,.6)"); rg.addColorStop(1, "rgba(180,120,255,0)");
            g.fillStyle = rg; g.fillRect(0, 0, 48, 48);
            const ray = (x0, y0, x1, y1) => { const lg = g.createLinearGradient(x0, y0, x1, y1); lg.addColorStop(0, "rgba(255,240,210,0)"); lg.addColorStop(0.5, "rgba(255,250,240,.95)"); lg.addColorStop(1, "rgba(255,240,210,0)"); g.strokeStyle = lg; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
            ray(0, 24, 48, 24); ray(24, 4, 24, 44);
          }),
          crack: makeImage(72, 72, (g) => {             // cracks across an enemy
            g.lineCap = "round";
            for (let i = 0; i < 6; i++) {
              let a = (i / 6) * Math.PI * 2 + rnd(-0.3, 0.3), x = 36, y = 36; g.beginPath(); g.moveTo(x, y);
              for (let r = 0; r < 34;) { r += rnd(6, 12); a += rnd(-0.25, 0.25); x = 36 + Math.cos(a) * r; y = 36 + Math.sin(a) * r; g.lineTo(x, y); }
              g.strokeStyle = "rgba(160,110,255,.35)"; g.lineWidth = 5; g.stroke();
              g.strokeStyle = "rgba(255,214,130,.6)"; g.lineWidth = 2.4; g.stroke(); g.strokeStyle = "#ffffff"; g.lineWidth = 0.9; g.stroke();
            }
          }),
          shards: Array.from({ length: 8 }, () => makeImage(30, 30, (g) => {   // pieces of broken space
            const n = Math.random() < 0.6 ? 3 : 4, pts = [];
            for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rnd(-0.5, 0.5), r = rnd(7, 14); pts.push([15 + Math.cos(a) * r, 15 + Math.sin(a) * r]); }
            const lg = g.createLinearGradient(0, 0, 30, 30); lg.addColorStop(0, "rgba(235,220,255,.55)"); lg.addColorStop(0.5, "rgba(255,225,160,.3)"); lg.addColorStop(1, "rgba(100,45,210,.18)");
            g.fillStyle = lg; g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.fill();
            g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1; g.stroke();
          }))
        };
        return rpImgs;
      }

      // ╔═══════ SPATIAL SHIFT (Varun, key 2): dive into the black hole and skip waves ═══════╗
      const SHF = RP ? ABS.spaceRapture.shift : null;
      const isBossWave = (w) => w % WAVES.allBossesEvery === 0 || w % WAVES.bossEvery === 0;
      // the most a wave can give: every enemy killed, the combo counting up from zero (as kill() does)
      function groupsMaxScore(groups) {
        let n = 0, pts = 0;
        for (const g of groups) for (let i = 0; i < g.n; i++) {
          n++;
          const base = g.members ? Math.round(HT[g.members[i]].score * HARD.points) : ETYPE[g.type].score;
          pts += Math.round(base * Math.min(4, 1 + Math.floor(n / 5) * 0.5));
        }
        return pts;
      }
      // how many waves can be skipped right now (0 = can't), and why not
      function shiftCheck() {
        const R = S.rp;
        if (!SHF || !R.on || R.shift || !R.burst || R.t < RP.minOn || R.collapseAt < Infinity || (CHN && S.ch.on) || paused || S.state === "choose") return { k: 0 };
        if (S.bosses.length) return { k: 0, why: "NOT WITH A BOSS HERE" };
        if (HARD && HARD.abilities.shiftOnce && S.shiftUsed) return { k: 0, why: "ONCE PER GAME" };
        let k = 0; while (k < SHF.waves && !isBossWave(S.wave + k + 1)) k++;
        return k ? { k } : { k: 0, why: "BOSS WAVE NEXT" };
      }
      function startShift() {
        const R = S.rp, c = shiftCheck();
        if (!c.k) { if (c.why) say(c.why, clamp(S.p.x - 100, 10, W - 240), S.p.y - 60, "#ff4fd8", 10); return; }
        S.shiftUsed = true;
        const N = S.wave, fight = S.state === "fight", credits = [];
        let owed = 0;
        for (let j = 1; j <= c.k; j++) {
          let pts = groupsMaxScore(makeWave(N + j));
          if (fight) { pts += WAVES.clearBonus * (N + j - 1); if (j === 1) pts += groupsMaxScore(S.queue); if ((N + j - 1) % WAVES.upgradeEvery === 0) owed++; }
          else { pts += WAVES.clearBonus * (N + j); if ((N + j) % WAVES.upgradeEvery === 0) owed++; }
          credits.push(pts);
        }
        if (fight) S.queue = [];                    // the rest of this wave is skipped too (its score is in the first tick)
        S.upgOwed = (S.upgOwed || 0) + owed;
        const t = R.t, sh = { at: t, k: c.k, credits, i: 0, from: N, label: "", sub: "", labelT: 0 };
        sh.tick0 = t + SHF.diveTime + 0.35;
        sh.closeAt = sh.tick0 + (c.k - 1) * SHF.tickGap + 0.9;
        sh.endAt = sh.closeAt + SHF.closeTime;
        sh.swells = [sh.closeAt + 0.7, sh.closeAt + 1.9];   // the cero's hits, backwards
        sh.front = R.front;
        R.shift = sh; R.collapseAt = R.resumeAt = sh.endAt;
        const p = S.p; p.fvx = p.fvy = 0; p.spin = 6;
        banner(SHF.name, "SKIPPING " + c.k + " WAVE" + (c.k > 1 ? "S" : ""), "#d9c2ff", 1.6);
        S.flash = 0.25; S.flashC = "#b18cff"; shake(0.6); haptic("boss"); SFX.start();
        ring(R.ox, R.oy, HOLE_R * 2.6, "#ffffff", 0.6);
      }
      function updateShift(dt, t) {
        const R = S.rp, sh = R.shift, p = S.p, sT = t - sh.at, ease = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
        // the ship is pulled into the black hole, spinning and shrinking
        if (t < sh.endAt) {
          const k = Math.min(1, dt * 5);
          p.x += (R.ox - p.x) * k; p.y += (R.oy - p.y) * k; p.sc = 1 - ease(sT / SHF.diveTime);
        }
        // inside: one tick per skipped wave, each paying out that wave's full score
        while (sh.i < sh.k && t >= sh.tick0 + sh.i * SHF.tickGap) {
          const pts = sh.credits[sh.i]; sh.i++;
          S.wave = sh.from + sh.i; S.score += pts;
          sh.label = "WAVE " + S.wave + " SKIPPED"; sh.sub = "+" + pts; sh.labelT = 0;
          S.flash = Math.max(S.flash, 0.12); S.flashC = "#d9c2ff"; shake(0.35); haptic("hit"); SFX.power();
        }
        sh.labelT += dt;
        // the black hole: swells as you go in, then closes (cero backwards) while the cracks heal
        if (!sh.closing && t >= sh.closeAt) {
          sh.closing = true;
          if (R.humSnd) R.humSnd.stop(0.5);
          const s = api.sound && api.sound("ceroReverse"); if (s && s.stop) R.revSnd = s;
        }
        while (sh.swells.length && t >= sh.swells[0]) { sh.swells.shift(); R.swell = 1; shake(0.5); haptic("hit"); }
        if (t < sh.closeAt) R.hole = 1 + 0.7 * ease(sT / SHF.diveTime);
        else {
          const x = clamp((t - sh.closeAt) / SHF.closeTime, 0, 1);
          R.hole = 1.7 * (1 - Math.pow(x, 1.6));
          R.front = R.frontTo = sh.front * (1 - ease(x));   // the cracks pull back in (time running backwards)
          R.spin -= dt * (2 + 9 * x);                         // the disc winds backwards, faster and faster
          S.cam.trauma = Math.max(S.cam.trauma, 0.2 + 0.5 * x);
        }
        // the warp tunnel fades in once you're inside and out as the hole closes
        R.tunnel = t < sh.closeAt ? clamp((sT - SHF.diveTime * 0.6) / (SHF.diveTime * 0.4), 0, 1) : clamp(1 - (t - sh.closeAt) / 0.5, 0, 1);
      }
      function shiftOut(t) {                       // the black hole snaps shut and spits you back out
        const R = S.rp, p = S.p;
        R.resumed = true; resumeAll();
        for (const e of S.enemies) { e.hp = Math.min(e.hp, Math.max(1, Math.ceil(e.maxHp * SHF.leftHealth))); e.hit = 0.2; e.crk = 0; }
        p.x = clamp(R.ox, BOUND.x0, BOUND.x1); p.y = clamp(R.oy, BOUND.y0, BOUND.y1); p.vx = p.vy = 0; p.rot = 0; p.sc = 0.01;
        R.tunnel = 0; R.hole = 0;
        S.flash = 0.55; S.flashC = "#ffffff"; shake(0.8); haptic("boss");
        ring(p.x, p.y, 140, "#ffffff", 0.5); ring(p.x, p.y, 240, "#b18cff", 0.7);
        boom(p.x, p.y, C_RGOLD, 40, 360, BIG);
        if (api.duck) api.duck(false);
        banner("BACK", "WAVE " + S.wave, "#d9c2ff", 1.4);
      }

      // key 1 / RAPTURE button: on, or off again
      function toggleRapture() { if (S.rp.on) stopRapture(); else startRapture(); }
      function startRapture() {
        const p = S.p, old = S.rp;
        if (!RP || old.on || old.cd > 0 || p.dead || S.state === "choose" || S.t === 0 || paused) return;
        const ox = p.x, oy = p.y, R = coverRadius(ox, oy, RP.crackCover);
        // every crack moment of the three bone sounds, in order, each pushing the cracks further out
        const snaps = [];
        RP.bones.forEach((b) => BONE_SNAPS.forEach(([dt, w]) => snaps.push({ t: b + dt, w })));
        snaps.sort((a, b) => a.t - b.t);
        const total = snaps.reduce((s, n) => s + n.w, 0); let sum = 0;
        snaps.forEach((n) => { sum += n.w; n.front = R * 1.25 * Math.pow(sum / total, 0.8); });
        snaps[snaps.length - 1].front = R * 2;     // the last one shows every crack tip (and lets drawing skip the clip)
        S.rp = { on: true, cd: 0, padT: 0, t: 0, t0: performance.now(), scale: 1, ox, oy, dy: 0, R, front: 0, frontTo: 0, snaps, snapI: 0,
                 bonesI: 0, cero: false, ceroSnd: null, humSnd: null, humAt: RP.humAt, burst: false, swellI: 0, frozen: false, resumed: false,
                 collapseAt: Infinity, resumeAt: Infinity, collapsing: false, hole: 0, swell: 0, spin: 0,
                 quake: 0, pieces: null, shift: null, tunnel: 0, beatNext: 0.45, lub: -9, pulse: 0, beatZoom: 0, dark: 0, glow: 0, shards: [], dust: [], dustAcc: 0, broken: 0, beats: 0, played: 0,
                 cracks: genCracks(ox, oy, R) };
        raptureImages();
        layers.forEach((l, i) => l.forEach((s) => { const a = rnd(0, Math.PI * 2), v = RP.drift * rnd(0.3, 1) * (0.5 + i * 0.4); s.fx = Math.cos(a) * v; s.fy = Math.sin(a) * v; }));
        keys.boost = false;
        banner(RP.name, (api.isTouch ? "TAP RAPTURE" : "PRESS 1") + " AGAIN TO END IT", "#d9c2ff", 2.6);
        if (api.duck) api.duck(true);
        S.flash = 0.3; S.flashC = "#ffffff"; shake(0.5); haptic("boss");
        ring(ox, oy, 110, "#b18cff", 0.6);
      }
      function stopRapture() {                      // switched off: the black hole collapses (no sooner than just after the burst)
        const R = S.rp;
        if (!RP || !R.on || R.collapseAt < Infinity || paused) return;
        R.collapseAt = Math.max(R.t, RP.minOn); R.resumeAt = R.collapseAt + RP.collapseTime;
        haptic("pick");
      }
      // the wall clock drives the rapture so it stays in time with the sounds even if frames are slow
      function raptureClock() {
        const R = S.rp;
        if (!paused) R.t = (performance.now() - R.t0) / 1000;
        const t = R.t, ft = RP.freezeTime;
        R.scale = t < ft ? Math.pow(1 - t / ft, 2) : t < R.resumeAt ? 0 : t < R.resumeAt + ft ? Math.pow((t - R.resumeAt) / ft, 2) : 1;
        return R.scale;
      }
      function rapturePause(on) {
        const R = S.rp;
        if (on) {
          R.pausedAt = performance.now();
          if (R.ceroSnd) R.ceroSnd.stop(0.1); if (R.humSnd) R.humSnd.stop(0.1); if (R.revSnd) R.revSnd.stop(0.1); R.ceroSnd = R.humSnd = R.revSnd = null;
          if (api.stopSound) ["bonesCrack", "cero", "spaceHum", "ceroReverse"].forEach(api.stopSound);
          R.humAt = Math.min(R.humAt, R.t);         // after the pause the space hum takes over straight away
        } else if (R.pausedAt) { R.t0 += performance.now() - R.pausedAt; R.pausedAt = 0; }
      }
      function freezeAll() {
        const f = (o, k, sk) => { const a = rnd(0, Math.PI * 2), v = RP.drift * rnd(0.35, 1.1) * k; o.fvx = Math.cos(a) * v; o.fvy = Math.sin(a) * v; o.spin = rnd(-1, 1) * RP.spin * sk; o.rot = o.rot || 0.0001; o.fx0 = o.x; };
        S.enemies.forEach((e) => f(e, 1, 1)); S.bosses.forEach((B) => f(B, 0.3, 0.12)); S.items.forEach((it) => f(it, 0.6, 0));
        for (const b of S.bullets) { b.fvx = b.vx * 0.012 + rnd(-5, 5); b.fvy = b.vy * 0.012 + rnd(-5, 5); }
        for (const b of S.eb) { b.fvx = b.vx * 0.03 + rnd(-6, 6); b.fvy = b.vy * 0.03 + rnd(-6, 6); }
        const p = S.p, a = rnd(0, Math.PI * 2);
        p.fvx = Math.cos(a) * RP.shipDrift; p.fvy = Math.sin(a) * RP.shipDrift; p.spin = (Math.random() < 0.5 ? -1 : 1) * rnd(0.16, 0.3); p.rot = p.rot || 0;
        p.vx = p.vy = 0; p.boosting = false;
      }
      function floatAll(dt, t) {
        const k = Math.min(1, (t - RP.freezeTime) / 1.5) * dt;     // drifting starts gently
        const mv = (o) => { o.x += (o.fvx || 0) * k; o.y += (o.fvy || 0) * k; if (o.spin) o.rot += o.spin * k; };
        const keepIn = (o) => {                     // it can stay on for a long time: things bounce softly off the edges
          if ((o.x < LANE.x0 + 20 && o.fvx < 0) || (o.x > LANE.x1 - 20 && o.fvx > 0)) o.fvx *= -1;
          if ((o.y < 20 && o.fvy < 0) || (o.y > H - 40 && o.fvy > 0)) o.fvy *= -1;
        };
        for (const e of S.enemies) { mv(e); keepIn(e); if (CHN && (e.kvx || e.kvy || e.rotV)) knock(e, dt); }
        for (const B of S.bosses) { mv(B); keepIn(B); }
        for (const it of S.items) { mv(it); keepIn(it); }
        S.bullets.forEach(mv); S.eb.forEach(mv);
        const p = S.p;
        p.x += p.fvx * k; p.y += p.fvy * k; p.rot += p.spin * k;
        if (p.x < BOUND.x0 || p.x > BOUND.x1) p.fvx *= -1;
        if (p.y < BOUND.y0 || p.y > BOUND.y1) p.fvy *= -1;
        p.x = clamp(p.x, BOUND.x0, BOUND.x1); p.y = clamp(p.y, BOUND.y0, BOUND.y1);
      }
      function resumeAll() {                       // time starts again: enemies carry on from where they floated to
        for (const e of S.enemies) {
          const dx = e.x - (e.fx0 ?? e.x);
          if (e.type === "weaver" || e.type === "gunner") e.bx += dx;
          const B = e.boss;
          if (e.type === "escort" && B && S.bosses.includes(B)) { const ry = (e.y - B.y) / 0.65; e.ang = Math.atan2(ry, e.x - B.x); e.rad = Math.hypot(e.x - B.x, ry); }
          e.rot = wrapAng(e.rot || 0);
        }
        for (const B of S.bosses) { B.homeX += B.x - (B.homeX + Math.sin(B.t * 0.7) * B.amp); B.rot = wrapAng(B.rot || 0); }
        const p = S.p; p.rot = wrapAng(p.rot || 0); p.inv = Math.max(p.inv, RP.freezeTime + 1.2);
      }
      function shatter(e) {
        if (spared(e)) { e.dieAt = 0; e.crk = 0; boom(e.x, e.y, C_RAPT, 8, 140, SMALL); return; }
        e.gone = true; S.rp.broken++;
        kill(e, true);
        boom(e.x, e.y, C_RAPT, 14, 180, SMALL);
        addShards(e.x, e.y, 4, 90);
      }
      function addShards(x, y, n, sp) {
        const L = S.rp.shards;
        for (let i = 0; i < n && L.length < 140; i++) {
          const a = rnd(0, Math.PI * 2), v = rnd(sp * 0.2, sp);
          L.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: rnd(0, 6.3), spin: rnd(-3, 3), img: Math.floor(rnd(0, 8)), s: rnd(0.5, 1.2), life: rnd(2.5, 5), max: 5 });
        }
      }
      // a cracked boss keeps losing health while the rapture is on, but never below RP.bossFloor (half)
      function drainBoss(B, share, big) {
        if (B.dying || !B.crk) return;
        const d = Math.min(B.maxHp * share, B.hp - B.maxHp * RP.bossFloor);
        if (d <= 0) return;
        hitBoss(B, d); B.hit = 0.12;
        boom(B.x + rnd(-B.r, B.r) * 0.5, B.y + rnd(-B.r, B.r) * 0.5, C_RAPT, big ? 26 : 8, big ? 260 : 160, big ? MID : SMALL);
        addShards(B.x, B.y, big ? 6 : 1, big ? 140 : 90);
        if (big) ring(B.x, B.y, B.r * 1.8, "#d9c2ff", 0.6);
      }
      const hitBossesRapture = (share) => { for (const B of S.bosses) drainBoss(B, share, true); };
      // ---- the ending: the cracked space breaks into real pieces of glass that fly at the camera ----
      // Each piece is a cut-out of the crack pictures, made a few at a time while the black hole collapses.
      function buildPieces(max) {
        const C = S.rp.cracks; if (!C) return;
        while (C.built.length < C.cells.length && max-- > 0) {
          const poly = C.cells[C.built.length];
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
          poly.forEach((q) => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); });
          x0 = Math.floor(x0) - 2; y0 = Math.floor(y0) - 2; x1 = Math.ceil(x1) + 2; y1 = Math.ceil(y1) + 2;
          const w = Math.max(2, x1 - x0), h = Math.max(2, y1 - y0);
          if (w > W * 1.5 || h > H * 1.5) { C.built.push(null); continue; }
          const img = makeImage(w, h, (g) => {
            g.beginPath(); poly.forEach((q, i) => (i ? g.lineTo(q[0] - x0, q[1] - y0) : g.moveTo(q[0] - x0, q[1] - y0))); g.closePath();
            g.save(); g.clip();
            g.fillStyle = "rgba(60,20,130,.3)"; g.fillRect(0, 0, w, h);          // tinted glass, so a piece shows over plain space
            g.drawImage(C.low, x0, y0, w, h, 0, 0, w, h);
            g.globalCompositeOperation = "lighter"; g.drawImage(C.glow, x0, y0, w, h, 0, 0, w, h);
            const sh = g.createLinearGradient(0, 0, w, h), m = rnd(0.25, 0.75);  // a glint of light across it
            sh.addColorStop(0, "rgba(255,255,255,0)"); sh.addColorStop(m - 0.08, "rgba(255,255,255,0)"); sh.addColorStop(m, "rgba(255,240,210,.28)");
            sh.addColorStop(m + 0.08, "rgba(255,255,255,0)"); sh.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = sh; g.fillRect(0, 0, w, h);
            g.restore();
            g.strokeStyle = "rgba(255,236,200,.9)"; g.lineWidth = 1.4; g.stroke();     // the freshly broken edge
          });
          C.built.push({ img, x: x0 + w / 2, y: y0 + h / 2, w, h });
        }
      }
      function shatterSpace() {
        const R = S.rp, C = R.cracks; if (!C) return;
        buildPieces(1e9);
        R.pieces = [];
        for (const b of C.built) {
          if (!b) continue;
          const dx = b.x - R.ox, dy = b.y - R.oy, d = Math.hypot(dx, dy) || 1, k = Math.max(0, 1 - d / R.R);
          const sp = rnd(140, 380) + 700 * k;
          R.pieces.push({ img: b.img, x: b.x, y: b.y, w: b.w, h: b.h, vx: (dx / d) * sp + rnd(-60, 60), vy: (dy / d) * sp + rnd(-60, 60),
                          rot: 0, spin: rnd(-3, 3) * (1 + k), s: 1, grow: rnd(0.4, 1.4), delay: d / (RP.endKillSpeed * 1.3), life: rnd(1.1, 1.6) });
        }
        for (let i = 0; i < 60; i++) {             // plus a spray of small shards along the cracks
          const q = C.at(pick(C.rad), rnd(0.05, 1) * R.R); if (q) addShards(q[0], q[1], 1, 320);
        }
      }
      function snap(n) {                           // one crack in the sound: the cracks jump outward
        const R = S.rp, C = R.cracks;
        R.frontTo = n.front; R.glow = Math.min(1.3, R.glow + 0.25 + n.w / 40);
        shake(0.06 + n.w / 160, rnd(-8, 8), rnd(-8, 8));
        S.flash = Math.max(S.flash, 0.03 + n.w / 500); S.flashC = "#fff3d6";
        haptic(n.w >= 10 ? "hit" : "kill");
        const f = Math.min(n.front, R.R * 1.2);
        for (const rd of C.rad) {                  // sparks fly off the crack tips
          if (Math.random() < 0.5) continue;
          const q = C.at(rd, f * rnd(0.85, 1)); if (!q) continue;
          for (let i = 0; i < 3; i++) addPart(q[0], q[1], rnd(-140, 140), rnd(-140, 140), rnd(0.3, 0.7), 0.7, pick(C_RAPT), Math.random() < 0.3 ? 3 : 2);
        }
        for (let i = 0; i < Math.round(n.w / 6); i++) {   // pieces of space break off along the cracks
          const q = C.at(pick(C.rad), rnd(0.2, 1) * f);
          if (q) addShards(q[0], q[1], 1, 26);
        }
      }
      function updateRapture(dt) {
        const R = S.rp, t = R.t, p = S.p, ox = R.ox, oy = R.oy;
        // sounds: three bone cracks, then the cero, then a quiet loop of it for as long as it stays on
        while (R.bonesI < RP.bones.length && t >= RP.bones[R.bonesI] && !R.collapsing) { R.bonesI++; R.played++; if (!(api.sound && api.sound("bonesCrack"))) SFX.hurt(); }
        if (!R.cero && t >= RP.ceroAt) {             // (still loading? try again for up to a second before giving up)
          const s = api.sound && api.sound("cero");
          if (s || t > RP.ceroAt + 1) { R.cero = true; R.played++; if (s && s.stop) R.ceroSnd = s; else if (!s) SFX.warn(); }
        }
        if (R.cero && !R.collapsing && !R.humSnd && t >= R.humAt) { const s = api.sound && api.sound("spaceHum"); R.humSnd = s && s.stop ? s : { stop() {} }; }
        // the cracks
        while (R.snapI < R.snaps.length && t >= R.snaps[R.snapI].t) snap(R.snaps[R.snapI++]);
        R.front += (R.frontTo - R.front) * Math.min(1, dt * 16);
        R.glow = Math.max(0, R.glow - dt * 2.5);
        if (t < R.resumeAt) {
          const reach = Math.min(R.front, R.R);    // only inside the cracked 75% of the field
          for (const e of S.enemies) if (!e.crk && Math.hypot(e.x - ox, e.y - oy) < reach) { e.crk = 1; e.crkA = rnd(0, 6.3); }
          for (const B of S.bosses) if (!B.crk && B.y > -B.r * 0.5 && Math.hypot(B.x - ox, B.y - oy) - B.r < reach) { B.crk = 1; B.crkA = rnd(0, 6.3); }
        }
        // time stops, everything floats
        if (!R.frozen && t >= RP.freezeTime) { R.frozen = true; freezeAll(); }
        if (R.frozen && !R.resumed) floatAll(dt, t);
        // the black hole
        if (!R.burst && t >= RP.burstAt) {
          R.burst = true;
          S.flash = 0.45; S.flashC = "#f3e8ff"; shake(1, rnd(-20, 20), 20); haptic("boss");
          ring(ox, oy, HOLE_R * 3.4, "#b18cff", 0.9); ring(ox, oy, HOLE_R * 2.2, "#ffd23f", 0.7); ring(ox, oy, HOLE_R * 1.3, "#ffffff", 0.5);
          boom(ox, oy, C_RGOLD, 50, 420, BIG);
          let n = 0;
          for (const b of S.eb) if (Math.hypot(b.x - ox, b.y - oy) < R.R) { b.gone = true; if (n++ < 40) boom(b.x, b.y, C_RAPT, 2, 80, SMALL); }   // bullets in the cracks shatter
          prune(S.eb, (b) => !b.gone);
          hitBossesRapture(RP.bossDrain * 2);
        }
        if (R.swellI < RP.swells.length && t >= RP.swells[R.swellI] && !R.collapsing) {
          R.swellI++; R.swell = 1; shake(0.6); haptic("hit");
          S.flash = Math.max(S.flash, 0.14); S.flashC = "#c9a8ff";
          ring(ox, oy, HOLE_R * 2.8, "#d9c2ff", 0.7); boom(ox, oy, C_RGOLD, 24, 320);
          hitBossesRapture(RP.bossDrain * 2);
        }
        R.swell = Math.max(0, R.swell - dt * 1.6);
        if (!R.collapsing && t >= R.collapseAt) {  // switched off: the sound fades as the hole caves in
          R.collapsing = true;
          if (R.ceroSnd) R.ceroSnd.stop(0.35); if (R.humSnd) R.humSnd.stop(0.35);
          shake(0.5); S.flash = Math.max(S.flash, 0.12); S.flashC = "#b18cff";
        }
        if (R.collapsing && !R.resumed && !R.shift) buildPieces(Math.ceil(R.cracks.cells.length / 24));
        const charge0 = RP.ceroAt + 0.1;
        let hs = 0;
        if (t >= charge0 && t < RP.burstAt) hs = 0.07 * (t - charge0) / (RP.burstAt - charge0);
        else if (t >= RP.burstAt && t < R.collapseAt) hs = 0.07 + 0.93 * easeBack((t - RP.burstAt) / 0.65);
        else if (t >= R.collapseAt && t < R.resumeAt) hs = 1 - Math.pow((t - R.collapseAt) / RP.collapseTime, 2.2);
        R.hole = hs;
        R.spin += dt * (1.1 + (R.collapsing ? 14 * (t - R.collapseAt) : 0));
        if (R.shift) updateShift(dt, t);
        if (R.burst && t < R.resumeAt) S.cam.trauma = Math.max(S.cam.trauma, 0.16 + 0.25 * R.swell + (R.collapsing ? 0.35 + 0.6 * (t - R.collapseAt) / RP.collapseTime : 0));
        // matter spiralling in
        if (t >= charge0 && t < R.resumeAt) {
          R.dustAcc += dt * (R.collapsing ? 140 : 70);
          while (R.dustAcc >= 1 && R.dust.length < 150) { R.dustAcc--; R.dust.push({ a: rnd(0, 6.3), r: HOLE_R * rnd(1.15, 2.4) }); }
          if (R.dustAcc > 1) R.dustAcc = 0;
        }
        const eat = Math.max(4, HOLE_R * R.hole);
        for (const d of R.dust) { d.r -= (40 + 5200 / Math.max(d.r, 12)) * dt * (R.collapsing ? 3 : 1); d.a += (240 / Math.max(d.r, 30)) * dt * 2; if (d.r < eat) d.gone = true; }
        prune(R.dust, (d) => !d.gone);
        // heartbeat: lub-dub, faster once the black hole is out
        if (t < R.resumeAt && t >= R.beatNext) {
          R.lub = R.beatNext; R.beatNext += t < RP.burstAt ? HB.slow : HB.fast; R.beats++;
          if (R.beatNext < t) R.beatNext = t + HB.fast;   // after a pause: don't fire a burst of missed beats
          haptic("kill"); shake(0.07);
          if (t >= RP.breakFrom && !R.collapsing && !R.shift) for (const B of S.bosses) drainBoss(B, RP.bossDrain);
          if (RP.breakEnemies && t >= RP.breakFrom && !R.collapsing && !R.shift) {   // a batch of the cracked enemies shatters
            const list = S.enemies.filter((e) => !e.gone && e.crk).sort((a, b) => d2(a, { x: ox, y: oy }) - d2(b, { x: ox, y: oy }));
            const n = Math.ceil(list.length * RP.breakShare);
            for (let i = 0; i < n; i++) shatter(list[i]);
            if (n) prune(S.enemies, (e) => !e.gone);
          }
        }
        const x = t - R.lub, I = t < RP.burstAt ? 0.4 + 0.4 * (t / RP.burstAt) : t < R.resumeAt ? 1 : Math.max(0, 1 - (t - R.resumeAt) / RP.fadeTime);
        const beat = Math.exp(-x * 9) + (x > 0.19 ? 0.7 * Math.exp(-(x - 0.19) * 9) : 0);
        R.pulse = beat * I; R.beatZoom = HB.zoom * R.pulse;
        R.dark = HB.dark * I * (0.45 + 0.55 * Math.min(1, beat));
        // the pop: time starts again
        if (!R.resumed && t >= R.resumeAt && R.shift) shiftOut(t);   // back from the SPATIAL SHIFT (a different ending)
        if (!R.resumed && t >= R.resumeAt) {
          R.resumed = true; resumeAll();
          S.flash = 0.6; S.flashC = "#ffffff"; shake(1, rnd(-40, 40), rnd(-40, 40)); haptic("boss");
          R.quake = 1;                             // the extreme shake (CAMERA.raptureEndIntensity)
          if (!(api.sound && api.sound("bossExplode"))) SFX.big();
          if (api.sound) api.sound("bonesCrack");  // the glass breaking
          ring(ox, oy, HOLE_R * 3, "#ffffff", 0.8); ring(ox, oy, HOLE_R * 2, "#b18cff", 0.7); ring(ox, oy, R.R, "#ffe7a3", 0.9);
          boom(ox, oy, C_RGOLD, 60, 480, BIG); addShards(ox, oy, 14, 320);
          shatterSpace();
          // EVERY enemy dies, cracked or not, in a wave spreading out from the black hole
          for (const e of S.enemies) e.dieAt = t + Math.hypot(e.x - ox, e.y - oy) / RP.endKillSpeed;
          for (const b of S.eb) if (Math.random() < 0.3) addPart(b.x, b.y, rnd(-80, 80), rnd(-80, 80), 0.4, 0.4, pick(C_RAPT), 2);
          S.eb.length = 0;
          for (const B of S.bosses) if (!B.dying) { hitBoss(B, HARD ? B.hp * HARD.abilities.damage : B.hp + 1); boom(B.x, B.y, C_RAPT, 40, 340, BIG); addShards(B.x, B.y, 10, 260); ring(B.x, B.y, B.r * 2.2, "#ffffff", 0.7); }   // bosses die too
          if (api.duck) api.duck(false);
        }
        if (R.resumed) {                           // things straighten up again
          let n = 0;
          for (const e of S.enemies) if (e.dieAt && t >= e.dieAt && !e.gone) { shatter(e); n++; }
          if (n) prune(S.enemies, (e) => !e.gone);
          for (const pc of R.pieces || []) {
            if (t < R.resumeAt + pc.delay) continue;   // the break spreads outward
            pc.x += pc.vx * dt; pc.y += pc.vy * dt; pc.rot += pc.spin * dt; pc.s += pc.grow * dt; pc.life -= dt;
          }
          if (R.pieces) prune(R.pieces, (pc) => pc.life > 0);
          const k = Math.pow(0.004, dt);
          for (const e of S.enemies) if (e.rot) e.rot *= k;
          for (const B of S.bosses) if (B.rot) B.rot *= k;
          if (p.rot) p.rot *= k;
          if (p.sc !== undefined && p.sc < 1) p.sc = Math.min(1, p.sc + dt * 2.5);
        }
        // broken pieces of space drift (and fly off when time comes back)
        for (const s of R.shards) { const f = R.resumed ? 2.2 : 1; s.x += s.vx * dt * f; s.y += s.vy * dt * f; s.vx *= 0.995; s.vy *= 0.995; s.rot += s.spin * dt; s.life -= dt * (R.resumed ? 2 : 0.5); }
        prune(R.shards, (s) => s.life > 0);
        if (t >= R.resumeAt + RP.fadeTime) {       // all over: the cooldown starts now
          R.on = false; R.cd = RP.cooldown; R.cracks = null; R.pieces = null; R.shards.length = 0; R.dust.length = 0; R.beatZoom = 0;
          for (const e of S.enemies) { e.rot = 0; e.crk = 0; }
          for (const B of S.bosses) { B.rot = 0; B.crk = 0; }
          p.rot = 0; p.sc = 1;
          if (R.shift && S.upgOwed && S.state === "break") offerUpgrade();   // upgrades earned by the skipped waves
        }
        raptureIdle(dt);
      }
      function raptureIdle(dt) {                   // cooldowns + the phone buttons
        const R = S.rp, C = S.ch;
        if (!R.on && R.cd > 0) R.cd = Math.max(0, R.cd - dt);
        if (!C.on && C.cd > 0) C.cd = Math.max(0, C.cd - dt);
        R.padT -= dt;
        if (R.padT <= 0 && api.button) {
          R.padT = 0.2;
          api.button("1", R.on ? (R.collapseAt < Infinity ? { text: "", cls: "active" } : { text: "STOP", cls: "glow" })
            : R.cd > 0 ? { text: Math.ceil(R.cd) + "s", cls: "cooldown" } : { text: "READY", cls: "ready" });
          const sc = shiftCheck();
          api.button("2", R.shift ? { text: "!!!", cls: "active" } : sc.k ? { text: "READY", cls: "glow" } : { text: sc.why ? "BOSS" : "", cls: "cooldown" });
          api.button("3", C.on ? (C.phase === "qte" ? { text: "NOW!", cls: "glow" } : { text: "", cls: "active" }) : C.cd > 0 ? { text: Math.ceil(C.cd) + "s", cls: "cooldown" } : { text: "READY", cls: "ready" });
        }
      }

      // ---- drawing ----
      const crackAlpha = () => { const R = S.rp; return R.t < R.resumeAt ? 1 : Math.max(0, 1 - (R.t - R.resumeAt) / 0.1); };   // at the pop the pieces take over
      // the cracks are revealed by a growing circle; once fully out there is nothing to hide, so no clipping (cheaper)
      function clipFront() { const R = S.rp; if (R.snapI >= R.snaps.length && R.front > R.R * 1.9) return; ctx.beginPath(); ctx.arc(R.ox, R.oy, Math.max(1, R.front), 0, Math.PI * 2); ctx.clip(); }
      // under the enemies: the darkness and the gaps of broken space
      function drawRaptureLow() {
        const R = S.rp; if (!R.cracks || R.front < 2 || crackAlpha() <= 0) return;
        ctx.save(); clipFront(); ctx.globalAlpha = crackAlpha();
        ctx.drawImage(R.cracks.low, 0, R.dy);
        ctx.restore();
      }
      // above the enemies: glowing cracks, twinkles, cracked enemies, broken pieces, the black hole
      function drawRaptureHigh() {
        const R = S.rp, I = raptureImages(), a = crackAlpha();
        ctx.save(); ctx.imageSmoothingEnabled = true;
        ctx.globalCompositeOperation = "lighter";
        if (R.cracks && R.front >= 2 && a > 0) {
          ctx.save(); clipFront();
          ctx.globalAlpha = a * Math.min(1, 0.74 + 0.26 * R.pulse); ctx.drawImage(R.cracks.glow, 0, R.dy);
          if (R.glow > 0.05) { ctx.globalAlpha = a * Math.min(0.6, R.glow * 0.45); ctx.drawImage(R.cracks.glow, 0, R.dy); }   // a crack just snapped: flare
          const now = performance.now() / 1000;
          for (const g of R.cracks.glints) {      // sparkles twinkling on the cracks
            if (g.d > R.front) continue;
            const tw = Math.sin(now * g.sp + g.ph); if (tw < 0.1) continue;
            const z = 48 * g.s * (0.4 + 0.6 * tw) * (1 + 0.3 * R.pulse);
            ctx.globalAlpha = a * tw; ctx.drawImage(I.star, g.x - z / 2, g.y + R.dy - z / 2, z, z);
          }
          ctx.restore();
        }
        const cr = (o, size) => { ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.crkA + (o.rot || 0)); ctx.drawImage(I.crack, -size / 2, -size / 2, size, size); ctx.restore(); };
        ctx.globalAlpha = a * 0.9;
        for (const e of S.enemies) if (e.crk) cr(e, e.r * 2.6);
        for (const B of S.bosses) if (B.crk && !B.dying) cr(B, B.r * 2.5);
        for (const s of R.shards) {
          ctx.globalAlpha = Math.min(1, s.life) * 0.9;
          ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot); ctx.scale(s.s, s.s); ctx.drawImage(I.shards[s.img], -15, -15); ctx.restore();
        }
        ctx.globalAlpha = 1;
        if (R.hole > 0) drawHole(I);
        if (R.pieces && R.pieces.length) {         // flying pieces of broken space
          ctx.globalCompositeOperation = "source-over";
          for (const pc of R.pieces) {
            ctx.globalAlpha = Math.min(1, pc.life / 0.6);
            ctx.save(); ctx.translate(pc.x, pc.y + R.dy); ctx.rotate(pc.rot); ctx.scale(pc.s, pc.s);
            ctx.drawImage(pc.img, -pc.w / 2, -pc.h / 2); ctx.restore();
          }
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
      // the black hole: purple halo, two rings of swirling matter turning at different speeds, matter falling in,
      // the black zone, and the photon ring hugging its edge
      function drawHole(I) {
        const R = S.rp, s = R.hole * (1 + 0.12 * R.swell + 0.04 * R.pulse), Rh = HOLE_R;
        ctx.save(); ctx.translate(R.ox, R.oy);
        ctx.globalCompositeOperation = "lighter";
        const hr = I.HALO * s * (1 + 0.08 * R.pulse);
        ctx.globalAlpha = Math.min(1, 0.7 + 0.5 * R.pulse); ctx.drawImage(I.halo, -hr, -hr, hr * 2, hr * 2); ctx.globalAlpha = 1;
        const dr = Rh * DISC_OUT * s * (1 + 0.05 * R.pulse), ir = Rh * INNER_OUT * s;
        ctx.save(); ctx.rotate(R.spin); ctx.drawImage(I.disk, -dr, -dr, dr * 2, dr * 2); ctx.restore();
        ctx.save(); ctx.rotate(R.spin * 1.9); ctx.drawImage(I.inner, -ir, -ir, ir * 2, ir * 2); ctx.restore();
        for (const d of R.dust) ctx.drawImage(I.spark, Math.cos(d.a) * d.r - 4, Math.sin(d.a) * d.r - 4, 8, 8);
        ctx.globalCompositeOperation = "source-over";
        const h = I.HOLE * s; ctx.drawImage(I.hole, -h, -h, h * 2, h * 2);
        ctx.globalCompositeOperation = "lighter";
        const rr = I.RING * s; ctx.globalAlpha = Math.min(1, 0.8 + 0.4 * R.pulse); ctx.drawImage(I.ring, -rr, -rr, rr * 2, rr * 2); ctx.globalAlpha = 1;
        ctx.restore();
      }
      // flat on the screen: the heartbeat darkening the edges
      function drawRaptureScreen() {
        const R = S.rp;
        if (R.dark <= 0.01) return;
        if (!rpVig || rpVig.k !== SW + "x" + SH) {
          rpVig = softImage(SW, SH, 0.25, (g) => {
            const rg = g.createRadialGradient(SW / 2, SH / 2, Math.min(SW, SH) * 0.22, SW / 2, SH / 2, Math.hypot(SW, SH) * 0.55);
            rg.addColorStop(0, "rgba(20,0,40,0)"); rg.addColorStop(0.55, "rgba(30,0,60,.55)"); rg.addColorStop(1, "rgba(6,0,14,1)");
            g.fillStyle = rg; g.fillRect(0, 0, SW, SH);
          });
          rpVig.k = SW + "x" + SH;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = Math.min(1, R.dark); ctx.drawImage(rpVig, 0, 0, SW, SH);
        ctx.imageSmoothingEnabled = false;
        if (R.pulse > 0.05) { ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.07 * R.pulse; ctx.fillStyle = "#7b3bff"; ctx.fillRect(0, 0, SW, SH); ctx.globalCompositeOperation = "source-over"; }
        ctx.globalAlpha = 1;
      }
      function drawRaptureHud(by) {
        if (api.isTouch || !RP) return;              // phones show this on the buttons
        const R = S.rp, C = S.ch, x = SW - 236, y = by - 62, blink = Math.floor(performance.now() / 300) % 2;
        ctx.fillStyle = "#060920"; ctx.fillRect(x, y, 226, 56);
        ctx.strokeStyle = R.on ? "#d9c2ff" : R.cd > 0 ? "#4b5490" : "#ffffff"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, 224, 54);
        const ready = !R.on && R.cd <= 0, ending = R.on && R.collapseAt < Infinity;
        txt(R.on ? (R.shift ? "SHIFTING..." : ending ? "ENDING..." : "1 = END " + RP.name) : "1 " + RP.name, x + 8, y + 15, ready || (R.on && !ending) ? (blink ? "#ffffff" : "#d9c2ff") : "#8d96c9", 7);
        const frac = clamp(R.on ? 0.75 + 0.25 * R.pulse : R.cd > 0 ? 1 - R.cd / Math.max(R.cd, RP.cooldown) : 1, 0, 1);
        ctx.fillStyle = "#262d66"; ctx.fillRect(x + 8, y + 22, 210, 8);
        ctx.fillStyle = R.on ? "#b18cff" : ready ? "#ffffff" : "#4b5490"; ctx.fillRect(x + 8, y + 22, 210 * frac, 8);
        const sc = shiftCheck();
        txt(R.shift ? "2 SHIFT!" : "2 SHIFT", x + 8, y + 47, R.shift ? "#ffe7a3" : sc.k ? (blink ? "#ffffff" : "#d9c2ff") : "#4b5490", 7);
        txt("3 CHAIN" + (C.on ? "!" : C.cd > 0 ? " " + Math.ceil(C.cd) : ""), x + 118, y + 47, C.on ? "#ffe7a3" : C.cd > 0 ? "#4b5490" : (blink ? "#ffffff" : "#d9c2ff"), 7);
      }

      // ╔═══════ CHAIN RAPTURE (Varun, key 3): the ship becomes a crack in space and jumps enemy to enemy ═══════╗
      const CHN = RP ? ABS.spaceRapture.chain : null;
      const C_CHAIN = ["#ffffff", "#ffe7a3", "#d9c2ff", "#b18cff"];
      // a jagged crack from a to b, with a few short forks
      function crackPath(a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, n = Math.max(5, Math.round(L / 15));
        const pts = [[a.x, a.y]], forks = [], amp = Math.min(30, L * 0.12), dir = Math.atan2(dy, dx);
        for (let i = 1; i < n; i++) { const t = i / n, o = rnd(-1, 1) * amp * (0.4 + Math.sin(t * Math.PI) * 0.6); pts.push([a.x + dx * t + nx * o, a.y + dy * t + ny * o]); }
        pts.push([b.x, b.y]);
        // two thin strands twisting around the main crack
        const strands = [0, 1].map(() => pts.map((q, i) => (i === 0 || i === n ? q : [q[0] + nx * rnd(-1, 1) * amp * 0.45, q[1] + ny * rnd(-1, 1) * amp * 0.45])));
        const branch = (s0, ang, parts, lmin, lmax) => {
          const fp = [s0]; let x = s0[0], y = s0[1], a2 = ang;
          for (let m = 0; m < parts; m++) { const l = rnd(lmin, lmax); a2 += rnd(-0.45, 0.45); x += Math.cos(a2) * l; y += Math.sin(a2) * l; fp.push([x, y]); }
          return fp;
        };
        const nf = Math.min(7, 2 + Math.round(L / 90));
        for (let f = 0; f < nf; f++) {
          const j = Math.floor(rnd(1, pts.length - 1)), side = Math.random() < 0.5 ? -1 : 1;
          const fp = branch(pts[j], dir + side * rnd(0.45, 1.15), Math.floor(rnd(3, 6)), 9, 24);
          forks.push({ pts: fp, j });
          if (Math.random() < 0.55) { const k = Math.floor(rnd(1, fp.length)); forks.push({ pts: branch(fp[k], dir + side * rnd(0.9, 1.7), 2, 6, 14), j, thin: 1 }); }
        }
        const knots = [];                              // bright points where the crack bends
        for (let i = 2; i < n - 1; i += 3) knots.push(i);
        return { pts, strands, forks, knots };
      }
      const chainOk = (o) => (S.enemies.includes(o) ? !o.gone && !o.grabbed : S.bosses.includes(o) && !o.dying);
      const posOf = (o) => ({ x: o.x, y: o.y });
      function nextTarget(from, done) {             // the nearest enemy (or boss) not hit yet, in reach and on screen
        let best = null, bd = CHN.range * CHN.range;
        for (const e of S.enemies) { if (e.gone || e.grabbed || done.includes(e) || e.y < 10 || e.y > H - 10 || e.x < 0 || e.x > W) continue; const d = d2(e, from); if (d < bd) { bd = d; best = e; } }
        for (const B of S.bosses) { if (B.dying || done.includes(B) || B.y < 60) continue; const d = d2(B, from); if (d < bd) { bd = d; best = B; } }
        return best;
      }
      function chainPress() {
        if (!CHN) return;
        const C = S.ch;
        if (C.on) { if (C.phase === "qte") qteJudge(); return; }
        startChain();
      }
      function startChain() {
        const p = S.p, C0 = S.ch;
        if (C0.cd > 0 || p.dead || S.state === "choose" || S.t === 0 || paused) return;
        if (RP && S.rp.on && (S.rp.shift || S.rp.collapseAt < Infinity)) return;   // not while the rapture is ending / shifting
        const first = nextTarget(p, []);
        if (!first) { say("NO TARGETS", clamp(p.x - 60, 10, W - 160), p.y - 60, "#d9c2ff", 10); return; }
        raptureImages();
        S.ch = { on: true, cd: 0, padT: 0, phase: "hop", home: { x: p.x, y: p.y }, head: { x: p.x, y: p.y }, from: { x: p.x, y: p.y }, tgt: first,
                 hopT: 0, restT: 0, hits: 0, done: [], segs: [], nodes: [], slow: 1, qte: null, checked: 0, wave: null, t: 0, cur: null };
        newSeg(S.ch.from, first);
        keys.boost = false; S.ch.ghosts = []; S.ch.ghostT = 0;
        say(CHN.name + "!", clamp(p.x - 90, 10, W - 220), p.y - 70, "#d9c2ff", 11);
        S.flash = 0.18; S.flashC = "#d9c2ff"; shake(0.3); haptic("hit");
        boom(p.x, p.y, C_CHAIN, 30, 300); ring(p.x, p.y, 70, "#ffffff", 0.4);
      }
      function newSeg(a, tgt) {                     // a new crack, growing from a towards a target
        const C = S.ch, seg = { a: { x: a.x, y: a.y }, b: posOf(tgt), tgt, grow: 0, life: 1.4, max: 1.4, jagT: 0, path: null };
        seg.path = crackPath(seg.a, seg.b); C.segs.push(seg); C.cur = seg;
        return seg;
      }
      function chainHit(tgt) {
        const C = S.ch, x = tgt.x, y = tgt.y;
        if (!(api.sound && api.sound("chainHit"))) SFX.hit();
        const kd = Math.hypot(x - C.from.x, y - C.from.y) || 1;   // kicked the way the ship was flying
        shake(CAMERA.chainHitShake, (x - C.from.x) / kd * CAMERA.chainHitKick, (y - C.from.y) / kd * CAMERA.chainHitKick); haptic("hit");
        S.flash = Math.max(S.flash, 0.06); S.flashC = "#f3e8ff";
        boom(x, y, C_CHAIN, 22, 320, MID); ring(x, y, 60, "#ffffff", 0.35); ring(x, y, 34, "#ffe7a3", 0.3);
        C.nodes.push({ x, y, life: 1.2 });
        C.done.push(tgt); C.hits++;
        if (S.bosses.includes(tgt)) hitBoss(tgt, CHN.bossHit);
        else {
          tgt.hp -= Math.max(1, Math.ceil(tgt.maxHp * CHN.hitDamage)); tgt.hit = 0.15; tgt.chk = 1; tgt.crkA = rnd(0, 6.3);
          if (tgt.hp <= 0) { tgt.gone = true; kill(tgt, true); prune(S.enemies, (e) => !e.gone); }
        }
      }
      function startQte() {
        const C = S.ch, zw = CHN.qteZone;
        C.phase = "qte"; C.checked = C.hits;
        C.qte = { t: 0, pos: 0, dir: 1, speed: CHN.qteSpeed, zw, z0: rnd(0.28, 1 - zw - 0.08), res: null, resT: 0, edge: 0 };
        SFX.warn(); haptic("pick");
      }
      function qteJudge() {
        const C = S.ch, q = C.qte;
        if (q.pos >= q.z0 && q.pos <= q.z0 + q.zw) {
          q.res = "GREAT!"; q.resT = 0.8; C.phase = "rest"; C.restT = 0.05;
          S.flash = Math.max(S.flash, 0.12); S.flashC = "#ffe7a3"; haptic("pick"); SFX.power(); shake(0.2);
        } else chainFail("MISSED!");
      }
      function chainFail(why) {
        const C = S.ch; C.qte.res = why; C.qte.resT = 0.9;
        haptic("hit"); chainBlast(C.head);
      }
      function chainBlast(at) {                     // the shockwave: everything nearby is thrown back and hurt
        const C = S.ch, x = at.x, y = at.y, R = CHN.shockRadius;
        C.phase = "blast"; C.blastT = 0; C.slow = Math.max(C.slow, 0.5);
        C.wave = { x, y, t: 0 };
        if (!(api.sound && api.sound("chainBlast"))) SFX.big();
        S.flash = 0.45; S.flashC = "#e9dcff"; shake(1, rnd(-50, 50), rnd(-50, 50)); haptic("boss");
        C.quake = 1;                                  // the intense shake (CAMERA.chainBlastIntensity)
        ring(x, y, R, "#ffffff", 0.55); ring(x, y, R * 0.7, "#b18cff", 0.7); ring(x, y, R * 1.15, "#ffd23f", 0.85);
        boom(x, y, C_RGOLD, 50, 460, BIG);
        for (const e of S.enemies) {
          if (e.gone) continue;
          const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy);
          if (d > R) continue;
          const a = d < 1 ? rnd(0, 6.3) : Math.atan2(dy, dx), f = 1 - (d / R) * 0.6;
          e.kvx = (e.kvx || 0) + Math.cos(a) * CHN.shockPush * f; e.kvy = (e.kvy || 0) + Math.sin(a) * CHN.shockPush * f;
          e.rotV = rnd(-1, 1) * 7 * f;
          e.hp -= Math.max(1, Math.round(e.maxHp * CHN.shockDamage)); e.hit = 0.15;
          if (e.hp <= 0) { e.gone = true; kill(e, true); }
        }
        prune(S.enemies, (e) => !e.gone);
        for (const B of S.bosses) if (!B.dying && Math.hypot(B.x - x, B.y - y) < R + B.r) hitBoss(B, B.maxHp * CHN.bossShockDamage);
        let n = 0;
        for (const b of S.eb) if (Math.hypot(b.x - x, b.y - y) < R) { b.gone = true; if (n++ < 30) addPart(b.x, b.y, rnd(-90, 90), rnd(-90, 90), 0.35, 0.35, pick(C_CHAIN), 2); }
        prune(S.eb, (b) => !b.gone);
      }
      // the push: real momentum that slides to a stop (works in normal time, slow motion and while the rapture has time stopped)
      function knock(e, dt) {
        const dx = (e.kvx || 0) * dt, dy = (e.kvy || 0) * dt;
        e.x += dx; e.y += dy;
        if (e.bx !== undefined) e.bx += dx;                    // weavers / gunners sway around bx
        if (e.type === "escort") e.rad = (e.rad || 0) + Math.hypot(dx, dy) * 0.8;   // escorts get flung out of their orbit
        if ((e.x < 16 && e.kvx < 0) || (e.x > W - 16 && e.kvx > 0)) e.kvx *= -0.5;   // they bounce off the sides...
        if ((e.y < 24 && e.kvy < 0) || (e.y > H - 90 && e.kvy > 0)) e.kvy *= -0.5;   // ...and never get thrown off the screen
        const f = Math.pow(CHN.shockFriction, dt);
        e.kvx *= f; e.kvy *= f;
        if (Math.abs(e.kvx) + Math.abs(e.kvy) < 3) e.kvx = e.kvy = 0;
        if (e.rotV) { e.rot = (e.rot || 0) + e.rotV * dt; e.rotV *= f; if (Math.abs(e.rotV) < 0.05) e.rotV = 0; }
        else if (e.rot && !(RP && S.rp.on)) { e.rot *= Math.pow(0.02, dt); if (Math.abs(e.rot) < 0.01) e.rot = 0; }
      }
      function updateChain(dt) {                     // real time: the chain itself never slows down
        const C = S.ch, p = S.p;
        if (!C.segs) return;
        // the cracks, orbs and shockwave fade out on their own, even after the chain is over
        const growing = C.on && C.phase === "hop";
        for (const sg of C.segs) {
          if (sg === C.cur && growing && chainOk(sg.tgt)) sg.b = posOf(sg.tgt);
          sg.jagT -= dt; if (sg.jagT <= 0) { sg.jagT = 0.05; sg.path = crackPath(sg.a, sg.b); }   // flicker
          if (sg !== C.cur || !growing) sg.life -= dt;
        }
        prune(C.segs, (sg) => sg.life > 0);
        for (const nd of C.nodes) nd.life -= dt;
        prune(C.nodes, (nd) => nd.life > 0);
        for (const g of C.ghosts) g.life -= dt;
        prune(C.ghosts, (g) => g.life > 0);
        if (C.wave) { C.wave.t += dt; if (C.wave.t > 0.6) C.wave = null; }
        if (C.qte && C.qte.resT > 0) C.qte.resT -= dt;
        if (!C.on) return;
        C.t += dt;
        C.slow += ((C.phase === "qte" ? CHN.slowMo : 1) - C.slow) * Math.min(1, dt * (C.phase === "qte" ? 10 : 4));
        if (Math.random() < 0.8) addPart(C.head.x + rnd(-6, 6), C.head.y + rnd(-6, 6), rnd(-120, 120), rnd(-120, 120), rnd(0.2, 0.5), 0.5, pick(C_CHAIN), 2);
        if (C.phase === "hop") {
          const sg = C.cur; C.hopT += dt;
          const f = Math.min(1, C.hopT / CHN.hopTime); sg.grow = f;
          C.head.x = C.from.x + (sg.b.x - C.from.x) * f; C.head.y = C.from.y + (sg.b.y - C.from.y) * f;
          if (f >= 1) {
            if (chainOk(C.tgt)) chainHit(C.tgt);
            C.phase = "rest"; C.restT = CHN.pauseTime;
          }
        } else if (C.phase === "rest") {
          if (chainOk(C.tgt)) { C.head.x = C.tgt.x; C.head.y = C.tgt.y; }
          C.restT -= dt;
          if (C.restT <= 0) {
            if (C.hits >= CHN.hits) chainBlast(C.head);
            else if (C.hits % CHN.checkEvery === 0 && C.checked !== C.hits) startQte();
            else {
              const nt = nextTarget(C.head, C.done);
              if (!nt) chainBlast(C.head);                  // nobody left to jump to
              else { C.from = { x: C.head.x, y: C.head.y }; C.tgt = nt; C.hopT = 0; C.phase = "hop"; newSeg(C.from, nt); }
            }
          }
        } else if (C.phase === "qte") {
          const q = C.qte; q.t += dt; q.edge = Math.max(0, q.edge - dt * 4);
          q.pos += q.dir * q.speed * dt;
          if (q.pos >= 1) { q.pos = 2 - q.pos; q.dir = -1; q.speed *= CHN.qteSpeedUp; q.edge = 1; }
          if (q.pos <= 0) { q.pos = -q.pos; q.dir = 1; q.speed *= CHN.qteSpeedUp; q.edge = 1; }
          if (chainOk(C.tgt)) { C.head.x = C.tgt.x; C.head.y = C.tgt.y; }
          if (q.t >= CHN.qteTime) chainFail("TOO LATE!");
        } else if (C.phase === "blast") {
          p.rot += dt * 9 * Math.max(0, 0.5 - C.blastT);   // spun by its own shockwave
          C.blastT += dt;
          if (C.blastT > 0.5) {                             // the ship dashes back to where it started
            C.phase = "return"; C.hopT = 0; C.from = { x: C.head.x, y: C.head.y };
            C.homeAt = { x: clamp(C.home.x, BOUND.x0, BOUND.x1), y: clamp(C.home.y, BOUND.y0, BOUND.y1) };
          }
        } else if (C.phase === "return") {
          C.hopT += dt; const f = Math.min(1, C.hopT / 0.3), e = 1 - Math.pow(1 - f, 3);
          C.head.x = C.from.x + (C.homeAt.x - C.from.x) * e; C.head.y = C.from.y + (C.homeAt.y - C.from.y) * e;
          if (f >= 1) {
            C.on = false; C.cd = CHN.cooldown; C.slow = 1; C.cur = null;
            p.x = C.homeAt.x; p.y = C.homeAt.y; p.vx = p.vy = 0; p.rot = 0; p.inv = 0.6;
            S.flash = Math.max(S.flash, 0.15); S.flashC = "#ffffff"; ring(p.x, p.y, 80, "#ffffff", 0.45); boom(p.x, p.y, C_CHAIN, 24, 260); haptic("pick");
            C.endFade = 0.6;
          }
        }
        // the ship rides the head of the crack, nose first
        if (C.on) {
          const mx = C.head.x - p.x, my = C.head.y - p.y;
          if (mx * mx + my * my > 4) {
            const want = Math.atan2(my, mx) + Math.PI / 2;
            p.rot = C.phase === "blast" ? p.rot : p.rot + wrapAng(want - p.rot) * Math.min(1, dt * 30);
            C.ghostT -= dt; if (C.ghostT <= 0) { C.ghostT = LOW ? 0.06 : 0.025; C.ghosts.push({ x: p.x, y: p.y, rot: p.rot, life: 0.22 }); }
          }
          p.x = C.head.x; p.y = C.head.y;
        }
      }
      // ---- chain drawing ----
      const CH_LAYERS = [[26, "rgba(110,50,255,.12)"], [15, "rgba(160,100,255,.22)"], [8.5, "rgba(255,206,110,.45)"], [4.2, "rgba(235,220,255,.9)"], [1.8, "#ffffff"]];   // outer purple glow → gold → white core
      function drawChain() {
        const C = S.ch;
        if (!C.segs || (!C.on && !C.segs.length && !C.wave)) return;
        const I = raptureImages();
        ctx.save(); ctx.imageSmoothingEnabled = true; ctx.globalCompositeOperation = "lighter"; ctx.lineJoin = ctx.lineCap = "round";
        const now = performance.now() / 1000, line = (pts, n) => { ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]); };
        for (const sg of C.segs) {
          const P = sg.path, pts = P.pts, n = Math.max(2, Math.ceil(sg.grow * (pts.length - 1)) + 1), a = Math.min(1, sg.life / 0.5);
          ctx.globalAlpha = a;
          for (const [w, c] of CH_LAYERS) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); line(pts, n); ctx.stroke(); }
          ctx.globalAlpha = a * 0.9;                     // the twisting side strands
          ctx.strokeStyle = "rgba(150,90,255,.28)"; ctx.lineWidth = 5; ctx.beginPath(); for (const st of P.strands) line(st, n); ctx.stroke();
          ctx.strokeStyle = "rgba(240,225,255,.75)"; ctx.lineWidth = 1.2; ctx.beginPath(); for (const st of P.strands) line(st, n); ctx.stroke();
          ctx.strokeStyle = "rgba(160,100,255,.3)"; ctx.lineWidth = 5; ctx.beginPath();   // forks
          for (const fk of P.forks) if (fk.j < n && !fk.thin) line(fk.pts, fk.pts.length);
          ctx.stroke();
          ctx.strokeStyle = "rgba(255,236,190,.85)"; ctx.lineWidth = 1.5; ctx.beginPath();
          for (const fk of P.forks) if (fk.j < n) line(fk.pts, fk.pts.length);
          ctx.stroke();
          for (const k of P.knots) {                     // bright knots where it bends
            if (k >= n) break;
            const z = 18 + 10 * Math.sin(now * 40 + k * 1.7); ctx.globalAlpha = a * 0.9;
            ctx.drawImage(I.spark, pts[k][0] - z / 2, pts[k][1] - z / 2, z, z);
          }
          if (sg.grow < 1) { const q = pts[n - 1], z = 46; ctx.globalAlpha = 1; ctx.drawImage(I.spark, q[0] - z / 2, q[1] - z / 2, z, z); }   // the growing tip
        }
        for (const nd of C.nodes) {                  // glowing orbs where it struck
          const a = Math.min(1, nd.life / 0.6), z = 70 * (0.6 + 0.4 * a);
          ctx.globalAlpha = a; ctx.drawImage(I.spark, nd.x - z / 2, nd.y - z / 2, z, z);
        }
        for (const e of S.enemies) if (e.chk && C.on) { ctx.globalAlpha = 0.85; ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.crkA + (e.rot || 0)); ctx.drawImage(I.crack, -e.r * 1.3, -e.r * 1.3, e.r * 2.6, e.r * 2.6); ctx.restore(); }
        for (const g of C.ghosts) {                  // after-images of the ship as it dashes
          ctx.globalAlpha = (g.life / 0.22) * 0.55; ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.rot);
          ctx.drawImage(I.crack, -26, -26, 52, 52); ctx.drawImage(I.spark, -22, -22, 44, 44); ctx.restore();
        }
        if (C.on) {                                  // the ship, wrapped in cracked space
          const p = S.p, pz = 1 + 0.15 * Math.sin(now * 30);
          ctx.globalAlpha = 0.9; const z = 76 * pz; ctx.drawImage(I.spark, p.x - z / 2, p.y - z / 2, z, z);
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(now * 3); const sz = 110 * pz; ctx.drawImage(I.star, -sz / 2, -sz / 2, sz, sz);
          ctx.rotate(-now * 5); ctx.globalAlpha = 0.85; ctx.drawImage(I.crack, -40, -40, 80, 80); ctx.restore();
        }
        if (C.wave) {                                // the shockwave front
          const f = C.wave.t / 0.6, r = CHN.shockRadius * 1.2 * (1 - Math.pow(1 - f, 3)), a = 1 - f;
          ctx.globalAlpha = a; ctx.strokeStyle = "rgba(160,100,255,.5)"; ctx.lineWidth = 26 * (1 - f) + 2; ctx.beginPath(); ctx.arc(C.wave.x, C.wave.y, r, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = "rgba(255,226,160,.8)"; ctx.lineWidth = 7 * (1 - f) + 1; ctx.stroke();
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.stroke();
        }
        ctx.restore();
      }
      // the timing bar (flat on the screen)
      let qteBg = null;
      function drawChainScreen() {
        const C = S.ch, q = C.qte;
        if (!q || (C.phase !== "qte" && !(q.resT > 0))) return;
        const bw = Math.min(SW * 0.64, 400), bh = 30, bx = Math.round(SW / 2 - bw / 2), by = Math.round(SH * (LAND ? 0.66 : 0.7));
        if (!qteBg || qteBg.k !== bw) {               // the bar: a strip of deep space (made once)
          qteBg = makeImage(bw, bh, (g) => {
            const lg = g.createLinearGradient(0, 0, bw, 0); lg.addColorStop(0, "#0a0322"); lg.addColorStop(0.5, "#1a0838"); lg.addColorStop(1, "#0a0322");
            g.fillStyle = lg; g.fillRect(0, 0, bw, bh);
            for (let i = 0; i < 4; i++) { const x = rnd(0, bw), r = rnd(20, 50), rg = g.createRadialGradient(x, bh / 2, 0, x, bh / 2, r); rg.addColorStop(0, "rgba(123,59,255,.35)"); rg.addColorStop(1, "rgba(123,59,255,0)"); g.fillStyle = rg; g.fillRect(x - r, 0, r * 2, bh); }
            for (let i = 0; i < 50; i++) { g.fillStyle = Math.random() < 0.3 ? "#ffe7a3" : "#ffffff"; g.globalAlpha = rnd(0.3, 1); g.fillRect(Math.floor(rnd(0, bw)), Math.floor(rnd(0, bh)), 1, 1); }
            g.globalAlpha = 1;
          });
          qteBg.k = bw;
        }
        const live = C.phase === "qte", blink = Math.floor(performance.now() / 160) % 2;
        ctx.save();
        ctx.globalAlpha = live ? 1 : Math.min(1, q.resT * 2);
        ctx.fillStyle = "rgba(6,0,16,.7)"; ctx.fillRect(bx - 12, by - 40, bw + 24, bh + 64);
        ctx.drawImage(qteBg, bx, by);
        const zx = bx + q.z0 * bw, zw = q.zw * bw, pul = 0.75 + 0.25 * Math.sin(performance.now() / 90);
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(255,206,110,${0.3 * pul})`; ctx.fillRect(zx - 6, by - 6, zw + 12, bh + 12);   // the zone: a glowing rift
        ctx.fillStyle = `rgba(255,206,110,${0.7 * pul})`; ctx.fillRect(zx, by, zw, bh);
        ctx.fillStyle = `rgba(177,140,255,${0.6 * pul})`; ctx.fillRect(zx + 4, by + 4, zw - 8, bh - 8);
        ctx.fillStyle = `rgba(255,255,255,${0.5 * pul})`; ctx.fillRect(zx + 4, by + bh / 2 - 1, zw - 8, 2);
        ctx.fillStyle = "#ffe7a3"; ctx.fillRect(zx, by - 3, 2, bh + 6); ctx.fillRect(zx + zw - 2, by - 3, 2, bh + 6);
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = q.edge > 0 ? "#ffffff" : "#b18cff"; ctx.lineWidth = 2; ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
        const px = bx + q.pos * bw;                   // the pin
        ctx.fillStyle = "rgba(255,230,170,.35)"; ctx.fillRect(px - 6, by - 10, 12, bh + 20);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(px - 2, by - 8, 4, bh + 16);
        ctx.beginPath(); ctx.moveTo(px - 8, by - 16); ctx.lineTo(px + 8, by - 16); ctx.lineTo(px, by - 6); ctx.closePath(); ctx.fill();
        if (live) {
          const left = 1 - q.t / CHN.qteTime;            // time left
          ctx.fillStyle = "#262d66"; ctx.fillRect(bx, by + bh + 8, bw, 4);
          ctx.fillStyle = left < 0.35 ? "#ff3b3b" : "#d9c2ff"; ctx.fillRect(bx, by + bh + 8, bw * left, 4);
          txt(api.isTouch ? "TAP CHAIN IN THE RIFT!" : "PRESS 3 IN THE RIFT!", SW / 2, by - 22, blink ? "#ffffff" : "#ffe7a3", 9, "center");
          txt(C.hits + " / " + CHN.hits, bx + bw, by + bh + 24, "#c9cff5", 7, "right");
        } else txt(q.res, SW / 2, by - 22, q.res === "GREAT!" ? "#ffe7a3" : "#ff4fd8", 12, "center");
        ctx.restore();
      }
      // SPATIAL SHIFT: the warp tunnel (flat on the screen)
      const tunnelStreaks = Array.from({ length: 70 }, () => ({ a: rnd(0, Math.PI * 2), off: Math.random(), sp: rnd(0.5, 1.1), c: Math.random() < 0.3 ? 1 : 0 }));
      function drawShiftScreen() {
        const R = S.rp, A = R.tunnel;
        if (!R.shift || A <= 0.01) return;
        const cx = SW / 2, cy = SH / 2, maxR = Math.hypot(SW, SH) / 2, now = performance.now() / 1000, I = raptureImages();
        ctx.save(); ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = A * 0.9; ctx.fillStyle = "#05000e"; ctx.fillRect(0, 0, SW, SH);
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 10; i++) {               // rings rushing past
          const f = (now * 0.8 + i / 10) % 1, r = f * f * maxR;
          ctx.globalAlpha = A * f * 0.55; ctx.strokeStyle = i % 3 ? "#7b3bff" : "#ffd23f"; ctx.lineWidth = 1 + f * 7;
          ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        }
        for (let c = 0; c < 2; c++) {                // star streaks flying out of the centre
          ctx.globalAlpha = A * 0.85; ctx.strokeStyle = c ? "#ffe7a3" : "#d9c2ff"; ctx.lineWidth = c ? 2 : 1.5; ctx.beginPath();
          for (const s of tunnelStreaks) {
            if (s.c !== c) continue;
            const f = (now * s.sp + s.off) % 1, r1 = Math.pow(f, 2.2) * maxR, r2 = r1 + 10 + 200 * f * f;
            ctx.moveTo(cx + Math.cos(s.a) * r1, cy + Math.sin(s.a) * r1); ctx.lineTo(cx + Math.cos(s.a) * r2, cy + Math.sin(s.a) * r2);
          }
          ctx.stroke();
        }
        const z = 260 * (1 + 0.1 * Math.sin(now * 6)); ctx.globalAlpha = A; ctx.drawImage(I.halo, cx - z, cy - z, z * 2, z * 2);
        ctx.drawImage(I.spark, cx - 60, cy - 60, 120, 120);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = A;
        txt(SHF.name, cx, cy - 90, "#d9c2ff", 14, "center");
        const sh = R.shift;
        if (sh.label) {
          const pop = Math.min(1, sh.labelT * 6);
          ctx.globalAlpha = A * pop;
          txt(sh.label, cx, cy + 70, "#ffffff", 13, "center");
          txt(sh.sub, cx, cy + 100, "#ffe7a3", 16, "center");
        }
        ctx.restore();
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
        if (!LOW) nebulas.forEach((n) => {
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
          const n = LOW ? l.length >> 1 : l.length;     // LOW GFX: half the stars
          for (let k = 0; k < n; k++) { const s = l[k]; ctx.rect(Math.floor(s.x - off), Math.floor(s.y), s.s, s.s * (i === 2 ? 3 : 1) * stretch); }
          ctx.fill();
        });
        // boost speed lines
        ctx.fillStyle = "rgba(255,255,255,.35)";
        S.lines.forEach((l) => ctx.fillRect(l.x, l.y, 2, l.len));
      }
      function drawShip() {
        const p = S.p;
        if (p.dead) return;
        if (p.inv > 0 && Math.floor(p.inv * 14) % 2 && !(S.bar && S.bar.caught)) return;   // (no blinking while held by the barrage)
        const sc = p.sc ?? 1; if (sc < 0.02) return;        // shrinking into / growing out of the black hole (SPATIAL SHIFT)
        ctx.save(); ctx.translate(p.x, p.y); if (sc < 1) ctx.scale(sc, sc);
        ctx.rotate(p.bank * 0.18 + (p.rot || 0));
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
        if (e.rot) {                   // tumbling while time is stopped (Space Rapture)
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.rot); ctx.translate(-e.x, -e.y);
          const r = e.rot; e.rot = 0; drawEnemy(e); e.rot = r; ctx.restore(); return;
        }
        if (e.stretch) {               // being pulled apart by both fists
          ctx.save(); ctx.translate(e.x + rnd(-3, 3), e.y + rnd(-2, 2)); ctx.scale(1 + e.stretch * 0.7, 1 - e.stretch * 0.25); ctx.translate(-e.x, -e.y);
          const st = e.stretch; e.stretch = 0; drawEnemy(e); e.stretch = st; ctx.restore(); return;
        }
        const x = Math.floor(e.x), y = Math.floor(e.y);
        if (e.hard) return drawHard(e, x, y);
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
      // HARD enemies: a face in a coloured ring, plus what each type is doing (aim lines while locking on)
      const FLYBY_COLS = { k: "#f5f7ff", d: "#8d96c9", c: "#ffffff", r: "#33e1ff" };
      function drawHard(e, x, y) {
        const T = HT[e.type];
        if (e.type === "flyby") {
          ctx.save(); ctx.translate(x, y); ctx.rotate(e.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
          drawArt(ctx, JET, -22, -20, 4, FLYBY_COLS);
          if (e.hit > 0) { ctx.globalAlpha = 0.6; ctx.fillStyle = "#fff"; ctx.fillRect(-22, -20, 44, 40); ctx.globalAlpha = 1; }
          ctx.restore();
        } else {
          // aim line while locking on (rusher / gunner / cannoneer / shotgunner)
          if (e.st === "lock" && e.aimX != null) {
            const k = e.type === "cannoneer" ? e.stT / T.lock : e.type === "rusher" ? e.stT / (e.lockT || 1) : 1;
            ctx.globalAlpha = 0.25 + 0.5 * k; ctx.strokeStyle = e.type === "rusher" ? "#2bd96b" : e.type === "shotgunner" ? "#ffd23f" : "#ff3b3b";
            ctx.lineWidth = e.type === "cannoneer" ? 3 : 1.5; ctx.setLineDash([8, 6]);
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(e.aimX, e.aimY); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
          }
          if (e.type === "rusher" && e.st === "charge") { ctx.globalAlpha = 0.35; ctx.fillStyle = T.color; ctx.beginPath(); ctx.arc(x - e.cvx * 0.05, y - e.cvy * 0.05, 26, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
          if (e.type === "cannoneer" && e.st === "lock") {                         // charging the cannon
            const k = Math.min(1, e.stT / T.lock); ctx.globalAlpha = 0.35 + 0.4 * k; ctx.fillStyle = "#ff3b3b";
            ctx.beginPath(); ctx.arc(x, y + 30, 5 + 12 * k, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
          }
          ctx.fillStyle = e.type === "death" ? "#000" : "#0b1033"; ctx.beginPath(); ctx.arc(x, y, 29, 0, Math.PI * 2); ctx.fill();
          upright(x, y, () => ctx.drawImage(e.sprite, -26, -26, 52, 52));
          if (e.type === "death") { ctx.globalAlpha = 0.55; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
          const ringC = e.hit > 0 ? "#fff" : e.type === "death" ? (Math.floor(e.t * 6) % 2 ? "#ff3b3b" : "#3a0a10") : T.color;
          ctx.strokeStyle = ringC; ctx.lineWidth = e.type === "cannoneer" || e.type === "shield" ? 6 : 4; ctx.beginPath(); ctx.arc(x, y, 28, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = T.color;
          if (e.type === "gunner") ctx.fillRect(x - 4, y + 26, 8, 12);
          else if (e.type === "cannoneer") ctx.fillRect(x - 8, y + 24, 16, 16);
          else if (e.type === "shotgunner") { ctx.fillRect(x - 12, y + 26, 6, 10); ctx.fillRect(x - 3, y + 26, 6, 12); ctx.fillRect(x + 6, y + 26, 6, 10); }
          else if (e.type === "shield") { ctx.fillRect(x - 30, y + 30, 60, 7); ctx.fillStyle = "#9fd8ff"; ctx.fillRect(x - 26, y + 31, 52, 2); }
          else if (e.type === "rusher") { ctx.fillRect(x - 10, y + 30, 6, 6); ctx.fillRect(x + 4, y + 30, 6, 6); ctx.fillRect(x - 3, y + 36, 6, 6); }
          if (e.hit > 0) { ctx.globalAlpha = 0.6; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
          if (e.st === "lock" && e.type !== "shield") upright(x, y - 42, () => { ctx.fillStyle = e.type === "rusher" ? "#2bd96b" : "#ff3b3b"; ctx.font = font(12); ctx.textAlign = "center"; ctx.fillText("!", 0, 4); });
        }
        if (e.hp < e.maxHp) { ctx.fillStyle = "#262d66"; ctx.fillRect(x - 24, y - 40, 48, 5); ctx.fillStyle = T.color === "#14141c" ? "#ff3b3b" : T.color; ctx.fillRect(x - 24, y - 40, 48 * (e.hp / e.maxHp), 5); }
      }
      function drawBoss(B) {
        if (B.immune) {                                    // FINAL BARRAGE: an unbreakable red shell
          const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 70);
          ctx.globalAlpha = 0.25 + 0.25 * pulse; ctx.strokeStyle = "#ff3b3b"; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.arc(B.x, B.y, B.r + 16 + pulse * 4, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
        }
        if (B.rot) { ctx.save(); ctx.translate(B.x, B.y); ctx.rotate(B.rot); ctx.translate(-B.x, -B.y); const r = B.rot; B.rot = 0; drawBoss(B); B.rot = r; ctx.restore(); return; }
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
        api.fps && api.fps(ctx, 16, S.combo >= 5 ? 76 : 58);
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
        drawAbilityHud(by); drawHeavenHud(by); drawRaptureHud(by);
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
        const beatZ = RP && S.rp.on ? 1 + S.rp.beatZoom : 1;                // SPACE RAPTURE heartbeat punch
        ctx.scale(cam.zoom * beatZ, cam.zoom * beatZ * (1 - cam.pitch * CAMERA.pitchSquash)); ctx.translate(-W / 2, -H / 2);   // the camera
        drawBg();
        if (RP && S.rp.on) drawRaptureLow();
        S.items.forEach(drawItem);
        S.enemies.forEach(drawEnemy);
        S.bosses.forEach(drawBoss);
        if (HARD) drawBossFx();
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
        S.eb.forEach((b) => {
          if (b.r) {                                   // HARD cannon ball
            ctx.fillStyle = "#2a0509"; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#ff8a8a"; ctx.fillRect(b.x - b.r * 0.45, b.y - b.r * 0.45, b.r * 0.5, b.r * 0.5);
            return;
          }
          ctx.fillStyle = b.c; ctx.fillRect(b.x - 6, b.y - 6, 12, 12); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 3, b.y - 3, 6, 6);
        });
        if (RP && S.rp.on) drawRaptureHigh();
        if (CHN) drawChain();
        if (S.rip) drawRip();
        drawShip();
        S.rings.forEach((r) => { ctx.globalAlpha = Math.max(0, r.life / r.total); ctx.strokeStyle = r.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke(); });
        drawParts();
        if (HV) drawHeavenHigh();
        S.texts.forEach((t) => { ctx.globalAlpha = Math.min(1, t.life); upright(t.x, t.y, () => txt(t.txt, 0, 0, t.c, t.size)); });
        ctx.globalAlpha = 1;
        ctx.restore();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (RP && S.rp.on) { drawRaptureScreen(); drawShiftScreen(); }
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
        if (CHN) drawChainScreen();
      }

      function frame(now) {
        const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;   // never a negative step
        LOW = !!(api.low && api.low());
        if (!paused && running) update(dt);
        draw();
        if (running) raf = requestAnimationFrame(frame);
      }

      return {
        start() {
          reset(); running = true; paused = false;
          // build the heavy pictures and load the voice clip NOW, not the moment an ability is first used (that hitched)
          if (AB) { gauntletImages("attack"); gauntletImages("defence"); if (api.preloadVoice && AB.sound) api.preloadVoice(AB.sound); }
          if (HARD) { getFist(); getGlow(); }
          addEventListener("keydown", onKey); addEventListener("keyup", onKey);
          cv.addEventListener("pointerdown", onDown); addEventListener("pointermove", onMove); addEventListener("pointerup", onUp); addEventListener("pointercancel", onUp);
          last = performance.now(); raf = requestAnimationFrame(frame);
        },
        stop() {
          running = false; cancelAnimationFrame(raf);
          removeEventListener("keydown", onKey); removeEventListener("keyup", onKey);
          cv.removeEventListener("pointerdown", onDown); removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
        },
        pause(p) {
          paused = p; ptr.on = false; for (const k in keys) keys[k] = false; if (!p) last = performance.now();
          if (RP && S && S.rp.on) rapturePause(p);
        },
        // phone rotated / browser bars changed: stretch the playfield to the new screen shape
        setLength(L) {
          if (!LAND || !L || L === H) return;
          const shift = L - H;
          H = L; SW = H; BOUND = makeBound(); ctx.imageSmoothingEnabled = false;   // a resized canvas forgets this
          if (S) {                                   // keep everything the same distance from your end of the field
            [S.p, ...S.enemies, ...S.bosses, ...S.items, ...S.bullets, ...S.eb, ...S.parts, ...S.ab.thrown, ...S.ab.rockets, ...S.ab.arms, ...S.hv.allies, ...S.hv.arrows, ...S.hv.planes, ...S.hv.bombs, ...S.hv.fmissiles].forEach((o) => { if (o && typeof o.y === "number") o.y += shift; });
            S.bosses.forEach((B) => { if (typeof B.ty === "number") B.ty += Math.max(0, shift * 0.3); });
            if (S.rp.on) { S.rp.dy += shift; S.rp.oy += shift; }
            S.p.x = clamp(S.p.x, BOUND.x0, BOUND.x1); S.p.y = clamp(S.p.y, BOUND.y0, BOUND.y1);
          }
        },
        // testing helper: jump straight to a wave (ARCADE.wave(n) in the browser console)
        progress: () => ({ score: S.score, wave: S.wave, stats: Object.assign({}, S.st) }),   // live score, checked by the server every 10 s (accounts.js)
        _wave(n) { S.wave = n - 1; S.enemies = []; S.queue = []; S.bosses = []; S.state = "break"; S.stateT = 0.01; S.t = S.t || 0.001; },
        _boss(frac = 0.09, who) { S.bosses.forEach((B) => { if (!who || B.f.key === who) { if (frac <= 0) { B.hp = 0; B.dying = B.dying || 0.001; } else B.hp = Math.max(0.01, B.maxHp * frac); } }); },   // 0 = kill it   // testing: drop the bosses' health (optionally one: "ganesh"…)
        _clear() { S.queue = []; S.enemies = []; S.bosses = []; S.state = "fight"; S.t = S.t || 0.001; },
        _debug() { return { paused, running, state: S.state, wave: S.wave, t: S.t, mode: HARD ? "hard" : "normal",
          bosses: S.bosses.map((B) => B.f.key + ":" + Math.round((B.hp / B.maxHp) * 100) + "%"), px: Math.round(S.p.x), py: Math.round(S.p.y), inv: +S.p.inv.toFixed(2), bx: S.bosses.map((B) => Math.round(B.x)), by: S.bosses.map((B) => Math.round(B.y)), barX: S.bar ? Math.round(S.bar.x) : null, bar: S.bar ? S.bar.phase + (S.bar.caught ? ":caught" : "") : null,
          opp: !!S.opp, bombs: (S.hbombs || []).length, fists: (S.bfists || []).length, eq: S.ab ? S.ab.eq : null, fleet: S.hv ? S.hv.fleet : null, combo: S.ab ? S.ab.combo : null,
          foes: S.enemies.reduce((m, e) => { const k = e.type + (e.st ? ":" + e.st : ""); m[k] = (m[k] || 0) + 1; return m; }, {}), queue: S.queue.map((g) => g.pack || g.type), ab: { on: S.ab.on, cd: S.ab.cd, missiles: S.ab.missiles, stats: S.ab.stats, modes: S.ab.arms.map((a) => a.mode), moves: S.ab.moveLog, stance: S.ab.stance, tearCd: S.ab.tearCd },
          ch: CHN ? { on: S.ch.on, quake: S.ch.quake || 0, trauma: +S.cam.trauma.toFixed(2), segs: (S.ch.segs || []).length, phase: S.ch.phase, hits: S.ch.hits, cd: S.ch.cd, slow: S.ch.slow, qte: S.ch.qte && { pos: S.ch.qte.pos, speed: S.ch.qte.speed, z0: S.ch.qte.z0, zw: S.ch.qte.zw, t: S.ch.qte.t, res: S.ch.qte.res } } : null,
          rp: RP ? { on: S.rp.on, t: S.rp.t, cd: S.rp.cd, frozen: S.rp.on && S.rp.scale === 0, R: S.rp.R, front: S.rp.front, hole: S.rp.hole, broken: S.rp.broken, beats: S.rp.beats, played: S.rp.played, enemies: S.enemies.length, queue: S.queue.length, score: S.score, wave: S.wave, shift: !!S.rp.shift, upgOwed: S.upgOwed, bossHp: S.bosses.map((B) => +(B.hp / B.maxHp).toFixed(3)), bossAt: S.bosses.map((B) => [Math.round(B.x), Math.round(B.y), Math.round(B.r), B.crk || 0]), at: [Math.round(S.rp.ox || 0), Math.round(S.rp.oy || 0)], enemyHp: S.enemies.map((e) => +(e.hp / e.maxHp).toFixed(2)) } : null,
          hv: HV ? { on: S.hv.on, cd: S.hv.cd, allies: S.hv.allies.length, rodsT: S.hv.rodsT, rodsCd: S.hv.rodsCd, arrows: S.hv.arrows.length, frT: S.hv.frT, usedFr: S.hv.usedFr, planes: S.hv.planes.length, bombs: S.hv.bombs.length, stats: S.hv.stats } : null, dead: S.p.dead, hp: S.p.hp, lives: S.p.lives }; }
      };
    }
  };
})();
