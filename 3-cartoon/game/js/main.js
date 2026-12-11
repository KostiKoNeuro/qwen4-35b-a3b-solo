/* ============================================================
   main.js — "The Snowman Who Wanted to See Summer"
   A 39-second New Year cartoon, drawn entirely in code.
   No words on screen; everything told by actions and emotions.
   ============================================================ */
"use strict";

const cv = document.getElementById("cv");
const ctx = cv.getContext("2d");
const W = 1280, H = 720;

const SHOW_DUR = 39.2;   // total show length (music fade ends here)
const END_AT  = 38.95;   // end screen appears

const PLOT_LINE =
  "A snowman who dreams of summer fails at every attempt to catch it — " +
  "but on New Year's Eve a firework spark lands in his hand and becomes a sparkler, " +
  "and he discovers he can be the sun himself, lighting up the whole winter night for everyone.";

/* ---------------- math helpers ---------------- */
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = v => clamp(v, 0, 1);
const seg = (t, a, b) => clamp01((t - a) / (b - a));          // 0..1 progress
const easeIO = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
const easeOut = k => 1 - Math.pow(1 - k, 3);
const easeIn = k => k * k * k;
function srand(i) {                                            // deterministic pseudo-random 0..1
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function mixc(c1, c2, k) {
  return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/* ---------------- world constants ---------------- */
function groundY(x) { return 640 + 14 * Math.sin(x / 230) + 9 * Math.sin(x / 101 + 2); }

const FENCE = { x0: 700, x1: 1010, base: 606 };
const PAPER = { x: 880, y: 522, w: 92, h: 72 };   // summer drawing on the fence
const BIG_FIR = { x: 55, base: 648, h: 215 };
const SMALL_FIR = { x: 330, base: 652, h: 96 };
const DRIFT = { x: 1130, rx: 96, ry: 68 };
const TOWER = { x: 750, w: 46, top: 330, base: 556 };
const CLOCK = { x: TOWER.x + TOWER.w / 2, y: 376, r: 17 };

const BUILDINGS = [
  { x: 16,  w: 52, h: 84 },  { x: 76,  w: 44, h: 126 }, { x: 128, w: 58, h: 96 },
  { x: 480, w: 60, h: 122 }, { x: 548, w: 44, h: 172 }, { x: 600, w: 70, h: 100 },
  { x: 678, w: 50, h: 152 }, { x: 812, w: 56, h: 132 }, { x: 980, w: 64, h: 182 },
  { x: 1052, w: 48, h: 112 },{ x: 1108, w: 70, h: 142 },{ x: 1186, w: 54, h: 92 },
];

const KIDS = [
  { coat: "#39a7a0", hat: "#e8625a", skin: "#f2c9a2", target: 250 },
  { coat: "#7a6fd0", hat: "#f2c14e", skin: "#96603c", target: 332 },
  { coat: "#e8843a", hat: "#4a90d9", skin: "#eec39a", target: 552 },
  { coat: "#57a85e", hat: "#d95a8a", skin: "#c98f6a", target: 645 },
];

/* fireworks: [launchT, dur, bx, by, color, size, vol] */
const FIREWORKS = [
  [27.5, 0.9, 1050, 185, [255, 120, 170], 1.0, 0.40],
  [28.2, 1.1,  350, 150, [120, 220, 255], 1.0, 0.45],
  [29.0, 0.8,  820, 120, [255, 210, 120], 0.8, 0.35],
  [29.9, 1.4,  640, 140, [255, 200,  90], 1.6, 0.70],
  [33.4, 0.7,  190, 150, [190, 140, 255], 0.65, 0.15],
  [34.6, 0.7, 1120, 140, [130, 235, 150], 0.70, 0.15],
  [35.8, 0.7,  480, 120, [255, 210, 120], 0.70, 0.14],
  [36.9, 0.7,  950, 150, [255, 140, 190], 0.60, 0.13],
];

/* ============================================================
   LIGHTING / SKY
   ============================================================ */
function cloudCover(t) {                    // how much the scripted cloud hides the sun
  if (t < 16.8 || t > 19.4) return 0;
  return seg(t, 17.0, 17.6) * (1 - seg(t, 18.5, 19.2));
}

function skyAt(t) {
  const cover = cloudCover(t);
  const stops = [
    [0,    [74, 144, 226], [200, 230, 255]],
    [16,   [74, 144, 226], [200, 230, 255]],
    [19.5, [96, 110, 196], [255, 202, 138]],
    [22,   [44,  54, 122], [152, 98, 142]],
    [25.5, [8,   14,  48], [26,  42,  96]],
    [39.2, [6,   11,  42], [22,  36,  86]],
  ];
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const a = stops[i], b = stops[i + 1];
  const k = easeIO(seg(t, a[0], b[0]));
  let top = mixc(a[1], b[1], k), bot = mixc(a[2], b[2], k);
  // cloud cover dims and cools the sky a bit
  top = mixc(top, [60, 70, 110], cover * 0.35);
  bot = mixc(bot, [120, 120, 140], cover * 0.35);
  return { top, bot };
}

function lights(t) {
  const cover = cloudCover(t);
  const w = seg(t, 17, 19.5) * (1 - seg(t, 22.5, 25)) * (1 - cover * 0.75); // golden warmth
  const d = seg(t, 23.5, 26.5);                                              // darkness
  let snowTop = [255, 255, 255], snowBot = [201, 217, 238];
  let gTop = [244, 249, 255], gBot = [185, 205, 232];
  snowTop = mixc(snowTop, [255, 233, 196], w); snowBot = mixc(snowBot, [227, 177, 132], w);
  gTop = mixc(gTop, [255, 228, 188], w);       gBot = mixc(gBot, [217, 168, 119], w);
  snowTop = mixc(snowTop, [147, 167, 217], d); snowBot = mixc(snowBot, [84, 103, 158], d);
  gTop = mixc(gTop, [126, 147, 201], d);       gBot = mixc(gBot, [70, 88, 140], d);
  return { snowTop, snowBot, gTop, gBot, w, d };
}

/* ============================================================
   POSE SCRIPT — the snowman's whole performance as f(t)
   ============================================================ */
function poseAt(t) {
  const p = {
    x: 430, gy: groundY(430), mode: "stand",
    lean: 0, squash: 1, headTilt: Math.sin(t * 1.3) * 1.5,
    armL: 16, armR: 16,
    eye: "normal", ex: 0, ey: 0,
    mouth: "smile", brow: "none",
    breath: 0, snowCover: 0,
    glasses: false, glassesAskew: 0, hatAskew: 0,
    dizzy: 0, starPop: 0, speedLines: 0, fan: 0,
    sparkler: 0, glow: 0, hopY: 0, wiggle: 0,
    rollX: 0, rollR: 55, rollRot: 0, rollHop: 0,
  };

  /* ---- 0 – 6.7  INTRO: longing ---- */
  if (t < 6.7) {
    const look = easeIO(seg(t, 1.2, 2.2));
    p.headTilt = lerp(Math.sin(t * 1.3) * 1.5, -14, look);
    p.ex = 3 * look; p.ey = -3 * look;
    const toPaper = easeIO(seg(t, 3.0, 3.7)) * (1 - seg(t, 6.1, 6.6));
    p.ex = lerp(p.ex, 4.5, toPaper); p.ey = lerp(p.ey, 1, toPaper);
    p.headTilt = lerp(p.headTilt, -6, toPaper * 0.6);
    const sigh = seg(t, 4.6, 5.2) * (1 - seg(t, 6.0, 6.5));
    p.squash = 1 - 0.035 * sigh;
    p.armL = lerp(p.armL, 7, sigh); p.armR = lerp(p.armR, 7, sigh);
    p.mouth = sigh > 0.5 ? "flat" : "smile";
    if (t > 1.8 && t < 6.2) {
      const ph = ((t - 1.8) % 1.9) / 1.9;
      p.breath = ph < 0.55 ? ph / 0.55 : 0;
    }
  }

  /* ---- 6.7 – 7.3  IDEA! ---- */
  if (t >= 6.5) {
    const idea = easeOut(seg(t, 6.7, 6.95));
    const relax = seg(t, 6.95, 7.3);
    p.headTilt = lerp(p.headTilt, -16, idea * (1 - relax));
    p.eye = idea > 0.3 && relax < 0.7 ? "wide" : p.eye;
    p.ex = lerp(p.ex, 0, idea); p.ey = lerp(p.ey, -2, idea);
    p.armL = lerp(p.armL, 75, idea * (1 - relax * 0.5));
    p.armR = lerp(p.armR, 75, idea * (1 - relax * 0.5));
    p.starPop = seg(t, 6.7, 6.9) * (1 - seg(t, 7.1, 7.45));
  }

  /* ---- 7.3 – 12.0  GAG A: fan himself ---- */
  if (t >= 7.3 && t < 12.0) {
    // reach for a branch off the small fir (left arm)
    const reach = easeIO(seg(t, 7.3, 7.62));
    const pull = easeIO(seg(t, 7.62, 7.85));
    p.lean = lerp(p.lean, -6, reach) * (1 - pull);
    p.armL = lerp(16, 108, reach);
    p.armL = lerp(p.armL, 88, pull);
    if (t >= 7.7 && t < 9.65) {                    // fan hard
      p.armL = 100 + Math.sin(t * 9) * 30;
      p.speedLines = 1;
      p.x += Math.sin(t * 9) * 1.5;
      p.headTilt = Math.sin(t * 4.5) * 3;
    }
    if (t >= 9.65 && t < 10.73) {                  // snow blows back into his face
      const sw = seg(t, 9.7, 10.0);
      p.eye = "half"; p.mouth = "flat";
      p.headTilt = lerp(p.headTilt, 4, sw);
      p.armL = lerp(p.armL, 40, seg(t, 9.65, 10.0));
      // wind-up for the sneeze
      const wind = seg(t, 9.95, 10.7);
      p.headTilt = lerp(p.headTilt, -10, wind);
      p.eye = wind > 0.25 ? "closed" : "half";
      p.mouth = wind > 0.25 ? "open" : "flat";
      p.squash = 1 + 0.05 * wind;
    }
    if (t >= 10.73 && t < 11.1) {                  // ACHOO!
      const k = seg(t, 10.73, 10.85);
      p.headTilt = lerp(-10, 22, easeOut(k));
      p.squash = lerp(1.05, 0.93, easeOut(k));
      p.eye = "closed"; p.mouth = "open";
      p.armL = 70; p.armR = 40;
    }
    if (t >= 11.1 && t < 11.6) {                   // recover, snow covers him
      const r = seg(t, 11.1, 11.45);
      p.headTilt = lerp(22, 0, easeIO(r));
      p.squash = lerp(0.93, 1, r);
      p.eye = "half"; p.mouth = "flat";
      p.snowCover = seg(t, 10.8, 11.0);
      p.armL = 25; p.armR = 16;
    }
    if (t >= 11.6) {                               // shake the snow off
      const s = seg(t, 11.6, 12.0);
      p.headTilt = Math.sin(t * 15) * 9 * (1 - s * 0.5);
      p.snowCover = lerp(1, 0.25, s);
      p.eye = "normal"; p.mouth = "smile";
      p.fan = 2;                                   // broken stub still in hand
    }
    if (t < 10.95) p.fan = 1;                      // whole branch fan
    p.x = 430;
  }

  /* ---- 12.0 – 18.5  GAG B: sunbathing ---- */
  if (t >= 12.0 && t < 19.2) {
    p.fan = 0; p.speedLines = 0;
    // hop over to the stuck umbrella
    if (t < 12.45) {
      const k = seg(t, 12.0, 12.45);
      p.x = lerp(430, 560, easeIO(k));
      p.hopY = -Math.abs(Math.sin(k * Math.PI * 2)) * 24;
      p.lean = 8;
      p.armL = 45; p.armR = 45;
      p.mouth = "smile";
    } else if (t < 12.95) {
      p.x = 560; p.lean = 4;
      p.armL = 62;                                  // holding the pole
      p.mouth = "smile";
    } else if (t < 14.95) {
      // lie down under the umbrella (lean ~82° = lying on his back)
      const lie = easeIO(seg(t, 12.95, 13.5));
      p.x = lerp(560, 470, lie);
      p.lean = lerp(4, 82, lie);
      p.squash = lerp(1, 0.96, lie);
      p.headTilt = lerp(0, -12, lie);
      p.armL = lerp(62, 30, lie); p.armR = lerp(16, 26, lie);
      p.eye = lie > 0.6 ? "happy" : "normal";
      p.mouth = "smile";
      if (t >= 13.55) { p.glasses = true; }
      // contented little wiggle
      p.wiggle = t > 13.7 && t < 14.5 ? Math.sin(t * 2.2) * 1.2 : 0;
    } else if (t < 15.2) {
      // sit up — the crow just stole his sunglasses
      const k = easeIO(seg(t, 14.95, 15.2));
      p.x = 470; p.lean = lerp(82, 0, k);
      p.eye = "wide"; p.mouth = "oh";
      p.armL = lerp(30, 90, k); p.armR = lerp(26, 90, k);
      p.glasses = false;
    } else if (t < 16.45) {
      // hop-chase the crow
      const ct = t - 15.2;
      p.x = lerp(470, 540, seg(t, 15.2, 15.5)) + Math.sin(ct * 3.2) * 40;
      p.hopY = -Math.abs(Math.sin(ct * 7.5)) * 24;
      p.armL = 112; p.armR = 112;
      p.eye = "wide"; p.mouth = "oh";
      p.headTilt = Math.sin(ct * 3.2) * 8;
    } else if (t < 17.4) {
      // glasses dropped on his nose; he pushes them up, smug
      p.x = lerp(510, 540, easeOut(seg(t, 16.45, 16.8)));
      const k = seg(t, 16.55, 17.0);
      p.glasses = t >= 16.55;
      p.glassesAskew = 1 - easeIO(k);
      p.eye = k > 0.5 ? "half" : "wide";
      p.mouth = "smile";
      p.headTilt = lerp(0, -5, k);
      p.armR = t < 16.9 ? lerp(112, 148, seg(t, 16.45, 16.75)) : lerp(148, 20, seg(t, 16.9, 17.3));
      p.armL = 20;
    } else if (t < 18.55) {
      // cloud hides the sun — he shivers
      p.x = 540;
      const sh = seg(t, 17.6, 17.8) * (1 - seg(t, 18.2, 18.4));
      p.x += Math.sin(t * 28) * 2.5 * sh;
      p.armL = lerp(20, 52, sh); p.armR = lerp(20, 52, sh);
      p.eye = sh > 0.3 ? "closed" : "half";
      p.mouth = "wavy";
      p.headTilt = Math.sin(t * 20) * 1.5 * sh;
      p.glasses = true; p.glassesAskew = 0;
    } else {
      // umbrella collapses on him; he pushes it aside and sits up
      p.x = 540;
      const sit = easeIO(seg(t, 18.55, 19.0));
      p.lean = lerp(82, 0, sit);
      p.glasses = true; p.glassesAskew = 1;
      p.snowCover = 1 - seg(t, 19.0, 19.6) * 0.5;
      p.eye = "half"; p.mouth = "flat";
      p.armR = t < 18.9 ? 68 : lerp(68, 20, seg(t, 18.9, 19.2));
      p.armL = 20;
    }
  }

  /* ---- 18.5 – 24.5  GAG C: chase the setting sun ---- */
  if (t >= 19.2 && t < 21.9) {
    p.fan = 0; p.glasses = false; p.speedLines = 0;
    p.x = 540;
    if (t < 20.6) {                                  // watch the sun sink
      const k = seg(t, 19.2, 19.8);
      p.headTilt = lerp(0, -7, k);
      p.ex = 3 * k; p.ey = -2 * k;
      p.mouth = "flat"; p.eye = "normal";
      p.snowCover = 0.5 * (1 - seg(t, 19.2, 20.2));
    } else if (t < 21.25) {                          // sad
      const k = easeIO(seg(t, 20.6, 21.1));
      p.headTilt = lerp(-7, 10, k);
      p.ex = lerp(3, 0, k); p.ey = lerp(-2, 2, k);
      p.mouth = "sad"; p.brow = "sad";
      p.armL = lerp(20, 6, k); p.armR = lerp(20, 6, k);
      p.squash = 1 - 0.03 * k;
    } else {                                         // determined!
      const k = easeOut(seg(t, 21.25, 21.65));
      p.headTilt = lerp(10, -4, k);
      p.eye = "wide"; p.mouth = "flat"; p.brow = "det";
      p.lean = lerp(0, 10, k);
      p.armL = lerp(6, -18, k); p.armR = lerp(6, -18, k);
      p.squash = lerp(0.97, 1.03, k);
    }
  }

  /* ---- 21.9 – 23.25  ROLLING after the sun ---- */
  if (t >= 21.9 && t < 23.25) {
    p.mode = "roll";
    const k = seg(t, 21.9, 23.25);
    p.rollX = 530 + 455 * Math.pow(k, 1.35);
    p.rollR = lerp(55, 78, k);
    p.rollRot = (p.rollX - 530) / 55;
    // bounce off the little mound at ~22.85
    const kb = seg(t, 22.8, 23.2);
    p.rollHop = kb > 0 && kb < 1 ? -44 * Math.sin(Math.PI * kb) : 0;
    p.x = p.rollX;
  }

  /* ---- 23.25 – 24.35  CRASH + dizzy ---- */
  if (t >= 23.25 && t < 24.35) {
    p.mode = t < 23.55 ? "hidden" : "stand";
    p.x = 1040;
    p.squash = 0.62;
    p.eye = "spiral"; p.mouth = "wavy";
    p.dizzy = 1; p.hatAskew = 1; p.snowCover = 0.8;
    p.glasses = false;
    p.headTilt = 6;
    p.armL = 30; p.armR = 30;
  }

  /* ---- 24.35 – 24.9  pops back up ---- */
  if (t >= 24.35 && t < 24.9) {
    p.mode = "stand"; p.x = 1040;
    const k = seg(t, 24.35, 24.5);
    const k2 = seg(t, 24.5, 24.85);
    p.squash = k < 1 ? lerp(0.62, 1.18, easeOut(k)) : lerp(1.18, 1.0, easeIO(k2));
    p.eye = "spiral"; p.mouth = "wavy";
    p.dizzy = 1 - seg(t, 24.6, 24.9);
    p.hatAskew = 1; p.snowCover = 0.8;
    p.headTilt = 4;
  }

  /* ---- 24.9 – 26.3  wobbly hop home ---- */
  if (t >= 24.9 && t < 26.3) {
    p.mode = "stand";
    const k = easeIO(seg(t, 24.9, 26.3));
    p.x = lerp(1040, 430, k);
    const ht = t - 24.9;
    p.hopY = -Math.abs(Math.sin(ht * 6.5)) * 18 * (1 - seg(t, 26.0, 26.3));
    p.lean = Math.sin(ht * 6.5) * 6;
    p.eye = "half"; p.mouth = "flat";
    p.hatAskew = 1 - seg(t, 24.9, 25.5);
    p.snowCover = lerp(0.8, 0.45, k);
    p.dizzy = 0;
  }

  /* ---- 26.3 – 30.4  night: watching the city ---- */
  if (t >= 26.3 && t < 30.4) {
    p.mode = "stand"; p.x = 430;
    const up = seg(t, 26.4, 27.2);
    p.headTilt = lerp(0, -9, up);
    p.ex = 2 * up; p.ey = lerp(2, -3, up);
    p.eye = t > 29.9 ? "wide" : "normal";
    p.mouth = t > 29.95 ? "oh" : "flat";
    p.snowCover = lerp(0.45, 0.15, seg(t, 26.3, 27.5));
    p.armL = 14; p.armR = 14;
  }

  /* ---- 30.4 – 32.7  THE SPARK becomes a sparkler ---- */
  if (t >= 30.4) {
    p.mode = "stand"; p.x = 430;
    p.headTilt = -9; p.ex = 2; p.ey = -3;
    // the spark lands: tiny recoil
    const rec = seg(t, 31.35, 31.75);
    if (rec > 0 && rec < 1) {
      p.x -= 14 * Math.sin(Math.PI * rec);
      p.hopY = -10 * Math.sin(Math.PI * rec);
    }
    // raise the sparkler arm
    const raise = easeIO(seg(t, 31.45, 32.15));
    p.armR = lerp(16, 150, raise);
    // curious wiggle
    if (t > 32.2) p.armR = 150 + Math.sin((t - 32.2) * 6) * 12;
    p.armL = lerp(14, 30, raise);
    p.sparkler = seg(t, 31.4, 31.7);
    p.glow = seg(t, 31.4, 32.2);
    p.eye = t < 31.6 ? "wide" : (t < 34.2 ? "happy" : "happy");
    p.mouth = t < 31.6 ? "oh" : "smile";
    p.ey = -3;
  }

  /* ---- 34.2 – end  JOY ---- */
  if (t >= 34.2) {
    p.mode = "stand"; p.x = 430;
    const joy = easeOut(seg(t, 34.2, 34.7));
    p.armL = lerp(p.armL, 158, joy);
    if (t > 32.2) p.armR = 150 + Math.sin((t - 32.2) * 6) * 12;
    p.hopY = -Math.abs(Math.sin((t - 34.2) * 4.2)) * 9 * joy;
    p.headTilt = lerp(-9, -4, joy);
    p.eye = "happy"; p.mouth = "smile";
    p.ex = 0; p.ey = -2;
    p.sparkler = Math.max(p.sparkler, 1);
    p.glow = Math.max(p.glow, 1);
  }

  p.gy = groundY(p.x);
  return p;
}

/* head world position helper (lean rotates around the ground contact point) */
function headWorld(p) {
  const a = (p.lean * Math.PI) / 180;
  return { x: p.x + 186 * Math.sin(a), y: p.gy - 186 * Math.cos(a) + p.hopY };
}
function handWorld(p, side) {
  const a = (p.lean * Math.PI) / 180;
  const th = ((side === "L" ? p.armL : p.armR) * Math.PI) / 180;
  const sx = side === "L" ? -40 : 40, sy = -128;
  const dirX = side === "L" ? -Math.sin(th) : Math.sin(th);
  const dirY = -Math.cos(th);
  // rotate by lean around (0,0)
  const hx = sx + dirX * 52, hy = sy + dirY * 52;
  const rx = hx * Math.cos(a) - hy * Math.sin(a);
  const ry = hx * Math.sin(a) + hy * Math.cos(a);
  return { x: p.x + rx, y: p.gy + ry + p.hopY };
}

/* ============================================================
   CROW SCRIPT
   ============================================================ */
function crowAt(t) {
  if (t < 3.8) return null;
  let x, y, dir = 1, flap = 0, beak = 0, carry = false;
  if (t < 4.6) {                                     // fly in from the right
    const k = seg(t, 3.8, 4.6);
    x = lerp(1330, 742, easeIO(k));
    y = lerp(370, 548, easeIO(k)) - 40 * Math.sin(Math.PI * k);
    dir = -1; flap = 1;
  } else if (t < 14.7) {                             // perch on the fence
    x = 742; y = 548;
    if ((t > 4.6 && t < 4.95) || (t > 5.7 && t < 6.05)) beak = 1;
    y += Math.sin(t * 2.4) * 1.2;
  } else if (t < 14.95) {                            // swoop at the sunglasses
    const k = easeIn(seg(t, 14.7, 14.95));
    x = lerp(742, 640, k); y = lerp(548, 596, k);
    dir = -1; flap = 1; beak = 1;
    carry = t > 14.85;
  } else if (t < 16.45) {                            // circling loop with the glasses
    const th = 0.85 - (t - 14.95) * 2.6;
    x = 545 + 125 * Math.cos(th);
    y = 470 + 130 * Math.sin(th);
    dir = Math.sin(th) > 0 ? 1 : -1;
    flap = 1; carry = true;
  } else if (t < 17.35) {                            // fly back to the fence
    const k = easeIO(seg(t, 16.45, 17.35));
    x = lerp(420, 742, k); y = lerp(458, 548, k) - 60 * Math.sin(Math.PI * k);
    dir = 1; flap = 1;
  } else if (t < 35.3) {                             // perch, watching
    x = 742; y = 548;
    y += Math.sin(t * 2.2) * 1.2;
  } else if (t < 35.95) {                            // fly to the snowman's hat
    const p = poseAt(t);
    const hw = headWorld(p);
    const k = easeIO(seg(t, 35.3, 35.95));
    x = lerp(742, hw.x + 6, k);
    y = lerp(548, hw.y - 34, k) - 70 * Math.sin(Math.PI * k);
    dir = 1; flap = 1;
  } else {                                           // perch on the hat
    const p = poseAt(t);
    const hw = headWorld(p);
    x = hw.x + 6; y = hw.y - 34 + Math.sin(t * 3) * 1.5;
    dir = 1;
    if ((t > 36.4 && t < 36.7) || (t > 37.4 && t < 37.7)) beak = 1;
  }
  return { x, y, dir, flap, beak, carry };
}

/* ============================================================
   KIDS
   ============================================================ */
function kidAt(i, t) {
  const k = KIDS[i];
  const t0 = 32.8 + i * 0.15;
  if (t < t0) return null;
  let x, mode = "run";
  const runK = easeOut(seg(t, t0, t0 + 1.4));
  x = lerp(1330, k.target, runK);
  if (i === 3 && t > 34.4) {                          // kid 4 fetches the umbrella
    mode = "walk";
    if (t < 34.9) x = lerp(645, 604, seg(t, 34.4, 34.9));
    else if (t < 35.1) { x = 604; mode = "pick"; }
    else if (t < 35.6) { x = lerp(604, 672, seg(t, 35.1, 35.6)); mode = "carry"; }
    else if (t < 36.1) { x = lerp(672, 645, seg(t, 35.6, 36.1)); mode = "walk"; }
    else x = 645;
  }
  if (t > t0 + 1.4 && !(i === 3 && t > 34.4)) mode = "dance";
  const ph = t * (mode === "run" ? 9 : 4.5) + i * 1.7;
  const bounce = mode === "run" ? -Math.abs(Math.sin(ph)) * 11 : -Math.abs(Math.sin(ph)) * 8;
  const sway = mode === "dance" ? Math.sin(t * 3 + i * 2) * 5 : (mode === "run" ? -7 : 0);
  return { x, gy: groundY(x), bounce, sway, mode, i };
}

/* ============================================================
   SCENE DRAWING
   ============================================================ */
function drawSky(t) {
  const s = skyAt(t);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, rgb(s.top));
  g.addColorStop(1, rgb(s.bot));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function drawStars(t) {
  const a = seg(t, 25.2, 27);
  if (a <= 0) return;
  ctx.save();
  for (let i = 0; i < 70; i++) {
    const x = srand(i) * W, y = srand(i + 200) * 400;
    const tw = 0.55 + 0.45 * Math.sin(t * (1.5 + srand(i + 90) * 2) + i);
    ctx.globalAlpha = a * tw * (0.4 + srand(i + 50) * 0.6);
    ctx.fillStyle = "#eaf2ff";
    ctx.beginPath();
    ctx.arc(x, y, 0.9 + srand(i + 300) * 1.3, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

function drawSun(t) {
  if (t > 23.2) return;
  const k = seg(t, 0, 22.5);
  const x = lerp(980, 1245, k), y = lerp(115, 610, easeIn(k) * 0.35 + k * 0.65);
  const fade = 1 - seg(t, 22.2, 23.2);
  const cover = cloudCover(t);
  const a = fade * (0.35 + 0.65 * (1 - cover));
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const glow = ctx.createRadialGradient(x, y, 8, x, y, 130);
  glow.addColorStop(0, `rgba(255,236,170,${0.55 * a})`);
  glow.addColorStop(1, "rgba(255,236,170,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, 130, 0, 7); ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = a;
  ctx.fillStyle = "#fff3c4";
  ctx.beginPath(); ctx.arc(x, y, 44, 0, 7); ctx.fill();
  ctx.fillStyle = "#ffe28a";
  ctx.beginPath(); ctx.arc(x, y, 36, 0, 7); ctx.fill();
  ctx.restore();
  return { x, y };
}

function drawClouds(t) {
  // two drifting clouds + one scripted cloud that hides the sun (16.8–19.4)
  const L = lights(t);
  const col = rgb(mixc([255, 255, 255], [130, 140, 185], L.d * 0.8), 0.92);
  const puff = (cx, cy, s, a) => {
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, 30 * s, 0, 7);
    ctx.arc(cx + 26 * s, cy + 6 * s, 22 * s, 0, 7);
    ctx.arc(cx - 26 * s, cy + 8 * s, 20 * s, 0, 7);
    ctx.arc(cx + 8 * s, cy - 14 * s, 20 * s, 0, 7);
    ctx.fill();
    ctx.restore();
  };
  const d1 = ((t * 9) % 1600) - 160;
  puff(d1, 120, 1.1, 0.8);
  const d2 = ((t * 6 + 700) % 1600) - 160;
  puff(d2, 210, 0.8, 0.65);
  // scripted sun-hiding cloud
  if (t > 16.6 && t < 19.6) {
    const k = seg(t, 16.8, 17.6);
    const out = seg(t, 18.5, 19.4);
    const sunX = lerp(980, 1245, seg(17.5, 0, 22.5));
    const sunY = lerp(115, 610, easeIn(seg(17.5, 0, 22.5)) * 0.35 + seg(17.5, 0, 22.5) * 0.65);
    const cx = lerp(1400, sunX, easeIO(k)) + out * 400;
    const cy = lerp(300, sunY - 10, easeIO(k)) - out * 120;
    const a = (1 - out) * clamp01(k * 2);
    puff(cx, cy, 1.5, a);
  }
}

function drawHills(t) {
  const L = lights(t);
  const far = mixc([223, 233, 247], [60, 74, 130], L.d);
  const near = mixc([238, 245, 253], [76, 92, 150], L.d);
  ctx.save();
  ctx.fillStyle = rgb(mixc(far, [255, 226, 190], L.w * 0.5));
  ctx.beginPath();
  ctx.moveTo(-500, 560);
  ctx.lineTo(-20, 560);
  ctx.quadraticCurveTo(160, 452, 380, 520);
  ctx.quadraticCurveTo(560, 574, 760, 500);
  ctx.quadraticCurveTo(980, 430, 1160, 510);
  ctx.quadraticCurveTo(1260, 548, 1300, 530);
  ctx.lineTo(1780, 540);
  ctx.lineTo(1780, 1200); ctx.lineTo(-500, 1200); ctx.closePath(); ctx.fill();
  ctx.fillStyle = rgb(mixc(near, [255, 232, 200], L.w * 0.6));
  ctx.beginPath();
  ctx.moveTo(-500, 610);
  ctx.lineTo(-20, 600);
  ctx.quadraticCurveTo(220, 522, 470, 574);
  ctx.quadraticCurveTo(700, 620, 920, 556);
  ctx.quadraticCurveTo(1120, 502, 1300, 578);
  ctx.lineTo(1780, 590);
  ctx.lineTo(1780, 1200); ctx.lineTo(-500, 1200); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawCity(t) {
  const L = lights(t);
  const sil = mixc([157, 184, 216], [14, 22, 54], L.d);
  ctx.save();
  for (let b = 0; b < BUILDINGS.length; b++) {
    const B = BUILDINGS[b];
    const top = 556 - B.h;
    ctx.fillStyle = rgb(sil, 0.9);
    ctx.fillRect(B.x, top, B.w, B.h + 20);
    // roof detail
    ctx.fillRect(B.x + B.w * 0.2, top - 8, B.w * 0.25, 8);
    // windows light up at night
    if (L.d > 0.15) {
      const cols = Math.floor(B.w / 15), rows = Math.floor(B.h / 18);
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        const lit = seg(t, 24.6 + srand(b * 97 + c * 13 + r * 7) * 1.9, 24.9 + srand(b * 97 + c * 13 + r * 7) * 1.9);
        if (lit > 0) {
          ctx.fillStyle = `rgba(255,222,140,${0.85 * lit * L.d})`;
          ctx.fillRect(B.x + 6 + c * 15, top + 8 + r * 18, 7, 9);
        }
      }
    }
  }
  // clock tower
  const tx = TOWER.x, tw = TOWER.w, ty = TOWER.top;
  ctx.fillStyle = rgb(mixc(sil, [90, 100, 140], 0.3), 1);
  ctx.fillRect(tx, ty, tw, TOWER.base - ty);
  ctx.beginPath();                                 // spire roof
  ctx.moveTo(tx - 6, ty);
  ctx.lineTo(tx + tw / 2, ty - 42);
  ctx.lineTo(tx + tw + 6, ty);
  ctx.closePath();
  ctx.fillStyle = rgb(mixc([120, 60, 60], [40, 24, 60], L.d), 1);
  ctx.fill();
  // clock face
  const lit = L.d;
  ctx.beginPath(); ctx.arc(CLOCK.x, CLOCK.y, CLOCK.r, 0, 7);
  ctx.fillStyle = lit > 0.3 ? "#fff6dd" : "#e8eef8";
  ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = rgb(mixc([70, 80, 110], [200, 170, 90], lit), 1);
  ctx.stroke();
  // hands: minute sweeps to 12 at 26.2–26.9
  const mk = easeIO(seg(t, 26.2, 26.9));
  const minAng = lerp(-Math.PI / 3, 0, mk) - Math.PI / 2;
  const hrAng = -Math.PI / 2 - 0.28;
  ctx.lineWidth = 2.2; ctx.strokeStyle = "#333a55"; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(CLOCK.x, CLOCK.y);
  ctx.lineTo(CLOCK.x + Math.cos(hrAng) * 8, CLOCK.y + Math.sin(hrAng) * 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(CLOCK.x, CLOCK.y);
  ctx.lineTo(CLOCK.x + Math.cos(minAng) * 13, CLOCK.y + Math.sin(minAng) * 13); ctx.stroke();
  if (lit > 0.3 && t > 26.9 && t < 28.2) {         // bell glow pulse
    const g = ctx.createRadialGradient(CLOCK.x, CLOCK.y, 4, CLOCK.x, CLOCK.y, 60);
    const a = 0.35 * (1 - seg(t, 26.9, 28.2)) * lit;
    g.addColorStop(0, `rgba(255,230,150,${a})`); g.addColorStop(1, "rgba(255,230,150,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(CLOCK.x, CLOCK.y, 60, 0, 7); ctx.fill();
  }
  ctx.restore();
}

function drawFence(t) {
  const L = lights(t);
  const wood = mixc([168, 130, 92], [66, 58, 96], L.d);
  const woodD = mixc([130, 98, 66], [46, 40, 74], L.d);
  ctx.save();
  ctx.lineCap = "round";
  // posts
  for (let x = FENCE.x0; x <= FENCE.x1; x += 62) {
    ctx.fillStyle = rgb(woodD);
    ctx.fillRect(x - 5, FENCE.base - 92, 10, 92);
    ctx.beginPath();                              // pointed top
    ctx.moveTo(x - 5, FENCE.base - 92); ctx.lineTo(x, FENCE.base - 102); ctx.lineTo(x + 5, FENCE.base - 92);
    ctx.closePath(); ctx.fill();
  }
  // rails
  ctx.fillStyle = rgb(wood);
  ctx.fillRect(FENCE.x0 - 8, FENCE.base - 78, FENCE.x1 - FENCE.x0 + 16, 9);
  ctx.fillRect(FENCE.x0 - 8, FENCE.base - 40, FENCE.x1 - FENCE.x0 + 16, 9);
  // snow on rails
  ctx.fillStyle = rgb(mixc([255, 255, 255], [150, 165, 210], L.d), 0.95);
  ctx.fillRect(FENCE.x0 - 8, FENCE.base - 82, FENCE.x1 - FENCE.x0 + 16, 5);

  // --- the summer drawing taped to the fence ---
  const px = PAPER.x, py = PAPER.y, pw = PAPER.w, ph = PAPER.h;
  ctx.save();
  ctx.translate(px + pw / 2, py + ph / 2);
  ctx.rotate(-0.03);
  ctx.translate(-pw / 2, -ph / 2);
  ctx.fillStyle = "rgba(255,252,240,0.96)";
  ctx.fillRect(0, 0, pw, ph);
  // tape
  ctx.fillStyle = "rgba(220,230,245,0.8)";
  ctx.fillRect(pw / 2 - 9, -5, 18, 10);
  // crayon sun
  ctx.strokeStyle = "#f5a623"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(22, 20, 9, 0, 7); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + 0.2;
    ctx.beginPath();
    ctx.moveTo(22 + Math.cos(a) * 12, 20 + Math.sin(a) * 12);
    ctx.lineTo(22 + Math.cos(a) * 16, 20 + Math.sin(a) * 16);
    ctx.stroke();
  }
  // crayon palm tree
  ctx.strokeStyle = "#8a5a2b"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(62, 58); ctx.quadraticCurveTo(60, 38, 64, 24); ctx.stroke();
  ctx.strokeStyle = "#4aa54a"; ctx.lineWidth = 2.4;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.55;
    ctx.beginPath();
    ctx.moveTo(64, 24);
    ctx.quadraticCurveTo(64 + Math.cos(a) * 12, 24 + Math.sin(a) * 10 - 4, 64 + Math.cos(a) * 20, 24 + Math.sin(a) * 14 + 4);
    ctx.stroke();
  }
  // beach ball
  ctx.beginPath(); ctx.arc(42, 56, 8, 0, 7);
  ctx.fillStyle = "#e85a4f"; ctx.fill();
  ctx.beginPath(); ctx.arc(42, 56, 8, -0.6, 0.9); ctx.lineTo(42, 56); ctx.closePath();
  ctx.fillStyle = "#4a90d9"; ctx.fill();
  // wavy sea line
  ctx.strokeStyle = "#4aa5d9"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 6; x < pw - 6; x += 4) ctx.lineTo(x, 64 + Math.sin(x * 0.7) * 1.6);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawFir(x, base, h, wobble, t, cut) {
  const L = lights(t);
  const green = mixc([64, 128, 84], [30, 52, 84], L.d);
  const greenD = mixc([46, 100, 64], [22, 38, 66], L.d);
  ctx.save();
  ctx.translate(x, base);
  if (wobble) ctx.rotate(Math.sin(t * 18) * 0.05 * wobble);
  ctx.fillStyle = rgb(mixc([110, 78, 50], [56, 46, 74], L.d));
  ctx.fillRect(-6, -14, 12, 16);
  const layers = 3;
  for (let i = 0; i < layers; i++) {
    const ly = -12 - i * (h - 20) / layers;
    const lw = (h * 0.42) * (1 - i * 0.24);
    ctx.fillStyle = rgb(i % 2 ? green : greenD);
    ctx.beginPath();
    ctx.moveTo(0, ly - (h - 20) / layers - 8);
    ctx.lineTo(-lw, ly); ctx.lineTo(lw, ly);
    ctx.closePath(); ctx.fill();
    // snow on the layer
    ctx.fillStyle = rgb(mixc([255, 255, 255], [150, 165, 210], L.d), 0.9);
    ctx.beginPath();
    ctx.moveTo(0, ly - (h - 20) / layers - 8);
    ctx.lineTo(-lw * 0.55, ly - (h - 20) / layers * 0.45);
    ctx.lineTo(lw * 0.55, ly - (h - 20) / layers * 0.45);
    ctx.closePath(); ctx.fill();
  }
  if (cut) {                                       // broken stub after the branch was taken
    ctx.strokeStyle = rgb(mixc([110, 78, 50], [56, 46, 74], L.d));
    ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-8, -h * 0.55); ctx.lineTo(-16, -h * 0.55 - 4); ctx.stroke();
  }
  ctx.restore();
}

function drawGround(t) {
  const L = lights(t);
  ctx.save();
  const g = ctx.createLinearGradient(0, 600, 0, H + 200);
  g.addColorStop(0, rgb(L.gTop));
  g.addColorStop(1, rgb(L.gBot));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-500, groundY(-500));
  for (let x = -500; x <= W + 500; x += 20) ctx.lineTo(x, groundY(x));
  ctx.lineTo(W + 500, 1400); ctx.lineTo(-500, 1400);
  ctx.closePath(); ctx.fill();
  // sparkle glints on the snow (day) / soft sheen (night)
  ctx.globalAlpha = 0.5 * (1 - L.d);
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 40; i++) {
    const x = srand(i + 500) * W;
    const y = groundY(x) + 8 + srand(i + 700) * 60;
    const tw = 0.5 + 0.5 * Math.sin(t * 2 + i * 2.4);
    ctx.globalAlpha = 0.4 * tw * (1 - L.d);
    ctx.beginPath(); ctx.arc(x, y, 1.4, 0, 7); ctx.fill();
  }
  ctx.restore();
}

function drawDrift(t) {
  const L = lights(t);
  const gy = groundY(DRIFT.x);
  // wobble after the crash
  let sx = 1, sy = 1;
  if (t > 23.25 && t < 24.2) {
    const w = Math.exp(-(t - 23.25) * 3.5);
    sx = 1 + 0.09 * Math.sin((t - 23.25) * 18) * w;
    sy = 1 - 0.09 * Math.sin((t - 23.25) * 18) * w;
  }
  ctx.save();
  ctx.translate(DRIFT.x, gy + 8);
  ctx.scale(sx, sy);
  const g = ctx.createRadialGradient(-20, -DRIFT.ry * 0.6, 10, 0, 0, DRIFT.rx * 1.2);
  g.addColorStop(0, rgb(mixc(L.snowTop, [255, 255, 255], 0.4)));
  g.addColorStop(1, rgb(L.snowBot));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, DRIFT.rx, DRIFT.ry, 0, Math.PI, 0);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

/* ---------------- umbrella ---------------- */
function umbrellaState(t, kid4) {
  // returns {x, tiltDeg, open(0..1), mode}
  if (t < 12.5) return { x: 600, tilt: 14, open: 0, mode: "stuck" };
  if (t < 12.68) return { x: 588, tilt: -12, open: seg(t, 12.5, 12.68), mode: "open" };
  if (t < 18.35) return { x: 588, tilt: -12, open: 1, mode: "open" };
  if (t < 18.75) {
    const k = seg(t, 18.35, 18.75);
    return { x: lerp(588, 606, k), tilt: lerp(-12, 78, easeIn(k)), open: 1 - k, mode: "fall" };
  }
  if (t < 34.9) return { x: 606, tilt: 84, open: 0, mode: "fallen" };
  if (kid4 && t < 35.1) return { x: kid4.x + 12, tilt: lerp(84, 8, seg(t, 34.9, 35.1)), open: 0, mode: "picked" };
  if (kid4 && t < 35.6) return { x: kid4.x + 12, tilt: 8, open: 0, mode: "carried" };
  if (t < 35.75) return { x: 680, tilt: 8, open: 0, mode: "placed" };
  return { x: 680, tilt: 8, open: easeOut(seg(t, 35.75, 35.95)), mode: "open2" };
}

function drawUmbrella(t) {
  const kid4 = kidAt(3, t);
  const u = umbrellaState(t, kid4);
  const L = lights(t);
  ctx.save();
  if (u.mode === "fallen") {
    // lying flat on the snow
    ctx.translate(u.x, groundY(u.x) - 4);
    ctx.fillStyle = rgb(mixc([138, 90, 43], [70, 60, 92], L.d));
    ctx.lineWidth = 4; ctx.strokeStyle = ctx.fillStyle; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-62, 0); ctx.lineTo(10, 0); ctx.stroke();
    // folded canopy
    ctx.fillStyle = rgb(mixc([200, 60, 50], [110, 40, 60], L.d * 0.6));
    ctx.beginPath();
    ctx.moveTo(10, 0); ctx.lineTo(34, -12); ctx.lineTo(30, 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = rgb(mixc([240, 240, 245], [140, 150, 190], L.d * 0.6), 0.9);
    ctx.beginPath(); ctx.ellipse(-20, -4, 26, 5, 0, 0, 7); ctx.fill();
    ctx.restore();
    return;
  }
  const gy = groundY(u.x);
  ctx.translate(u.x, gy + 2);
  ctx.rotate((u.tilt * Math.PI) / 180);
  // pole
  ctx.strokeStyle = rgb(mixc([138, 90, 43], [70, 60, 92], L.d));
  ctx.lineWidth = 4.5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, -86); ctx.stroke();
  if (u.mode === "stuck") {
    // upside down in the snow: closed canopy poking out, handle up top
    ctx.fillStyle = rgb(mixc([190, 55, 48], [110, 42, 60], L.d * 0.6));
    ctx.beginPath();
    ctx.moveTo(-9, 2); ctx.lineTo(9, 2); ctx.lineTo(5, -36); ctx.lineTo(-5, -36);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgb(mixc([140, 40, 36], [80, 32, 48], L.d * 0.6));
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(-1.5, -34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(2, -34); ctx.stroke();
    // snow piled around the base
    ctx.fillStyle = rgb(mixc([255, 255, 255], [150, 165, 210], L.d), 0.95);
    ctx.beginPath(); ctx.ellipse(0, 1, 16, 6, 0, 0, 7); ctx.fill();
    // pole + handle above the canopy
    ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(0, -88); ctx.stroke();
    ctx.beginPath(); ctx.arc(6, -92, 7, Math.PI * 0.9, Math.PI * 2.1); ctx.stroke();
    ctx.restore();
    return;
  }
  // canopy (open or scaling open)
  if (u.open > 0.02) {
    const s = u.open;
    ctx.save();
    ctx.translate(0, -86);
    ctx.scale(s, s);
    const red = mixc([224, 69, 58], [130, 45, 70], L.d * 0.5);
    ctx.fillStyle = rgb(red);
    ctx.beginPath();
    ctx.moveTo(-66, 6);
    ctx.quadraticCurveTo(-34, -40, 0, -42);
    ctx.quadraticCurveTo(34, -40, 66, 6);
    // scalloped bottom edge
    for (let i = 0; i < 4; i++) {
      const x0 = 66 - i * 33, x1 = x0 - 33;
      ctx.quadraticCurveTo((x0 + x1) / 2, 16, x1, 6);
    }
    ctx.closePath(); ctx.fill();
    // white panels
    ctx.fillStyle = "rgba(255,250,240,0.92)";
    for (const cx of [-33, 33]) {
      ctx.beginPath();
      ctx.moveTo(0, -42);
      ctx.quadraticCurveTo(cx * 0.5, -20, cx + 11, 6);
      ctx.quadraticCurveTo(cx, 12, cx - 11, 6);
      ctx.quadraticCurveTo(cx * 0.5, -20, 0, -42);
      ctx.closePath(); ctx.fill();
    }
    // tip
    ctx.fillStyle = rgb(mixc([138, 90, 43], [70, 60, 92], L.d));
    ctx.beginPath(); ctx.moveTo(-2.5, -42); ctx.lineTo(2.5, -42); ctx.lineTo(0, -52); ctx.closePath(); ctx.fill();
    ctx.restore();
  } else {
    // closed canopy hanging at the base
    ctx.fillStyle = rgb(mixc([200, 60, 50], [110, 40, 60], L.d * 0.6));
    ctx.beginPath();
    ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.lineTo(2.5, -22); ctx.lineTo(-2.5, -22);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/* ---------------- snowman ---------------- */
function drawSnowball(cx, cy, r, L) {
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.15, cx, cy, r * 1.05);
  g.addColorStop(0, rgb(L.snowTop));
  g.addColorStop(1, rgb(L.snowBot));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
}

function drawEye(x, y, type, ex, ey, blink) {
  ctx.save();
  ctx.translate(x, y);
  if (type === "spiral") {
    ctx.strokeStyle = "#2b2b33"; ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 4; a += 0.25) {
      const r = 1 + a * 1.15;
      const px = Math.cos(a + blink) * r, py = Math.sin(a + blink) * r * 0.9;
      a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore(); return;
  }
  if (type === "happy" || type === "closed") {
    ctx.strokeStyle = "#2b2b33"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
    ctx.beginPath();
    if (type === "happy") ctx.arc(0, 2, 5.5, Math.PI * 1.15, Math.PI * 1.85);
    else { ctx.moveTo(-5, 0); ctx.lineTo(5, 0); }
    ctx.stroke();
    ctx.restore(); return;
  }
  const big = type === "wide";
  const rw = big ? 7 : 6, rh = big ? 8 : 7.2;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(52,72,112,0.85)"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(0, 0, rw, rh, 0, 0, 7); ctx.fill(); ctx.stroke();
  if (type === "half") {
    // lid covering the top half
    ctx.fillStyle = "#eef3fa";
    ctx.beginPath(); ctx.ellipse(0, -rh * 0.45, rw + 0.6, rh * 0.62, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = "rgba(52,72,112,0.85)"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-rw, -rh * 0.42); ctx.lineTo(rw, -rh * 0.42); ctx.stroke();
    ctx.fillStyle = "#2b2b33";
    ctx.beginPath(); ctx.arc(ex, ey * 0.4 + 1.5, big ? 2.8 : 3.1, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = "#2b2b33";
    ctx.beginPath(); ctx.arc(ex, ey, big ? 2.9 : 3.3, 0, 7); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(ex - 1.1, ey - 1.3, 1, 0, 7); ctx.fill();
  }
  ctx.restore();
}

function drawMouth(type) {
  ctx.save();
  ctx.fillStyle = "#2b2b33";
  if (type === "smile") {
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * (0.18 + 0.64 * i / 6);
      ctx.beginPath(); ctx.arc(Math.cos(a) * 12, 12 + Math.sin(a) * 8, 1.7, 0, 7); ctx.fill();
    }
  } else if (type === "flat") {
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.arc(-9 + i * 4.5, 14, 1.6, 0, 7); ctx.fill();
    }
  } else if (type === "sad") {
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * (1.2 + 0.6 * i / 6);
      ctx.beginPath(); ctx.arc(Math.cos(a) * 11, 18 + Math.sin(a) * 7, 1.7, 0, 7); ctx.fill();
    }
  } else if (type === "open" || type === "oh") {
    const r = type === "oh" ? 5 : 6.5;
    ctx.fillStyle = "#3a2a22";
    ctx.beginPath(); ctx.ellipse(0, 15, r * 0.85, r, 0, 0, 7); ctx.fill();
  } else if (type === "wavy") {
    ctx.strokeStyle = "#2b2b33"; ctx.lineWidth = 2; ctx.lineCap = "round";
    ctx.beginPath();
    for (let x = -10; x <= 10; x += 2) ctx.lineTo(x, 14 + Math.sin(x * 0.8) * 2.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSparklerAt(x, y, I, t, scale = 1) {
  if (I <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalCompositeOperation = "lighter";
  // glow
  const fl = 0.85 + 0.15 * Math.sin(t * 37);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 70 * I * fl);
  g.addColorStop(0, `rgba(255,225,140,${0.55 * I})`);
  g.addColorStop(0.4, `rgba(255,190,90,${0.22 * I})`);
  g.addColorStop(1, "rgba(255,190,90,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, 70 * I * fl, 0, 7); ctx.fill();
  // radiating sparks
  ctx.lineCap = "round";
  for (let i = 0; i < 14; i++) {
    const a = t * 2.6 + i * (Math.PI * 2 / 14) + srand(i) * 0.6;
    const len = (9 + 15 * srand(i + 9)) * (0.65 + 0.35 * Math.sin(t * 23 + i * 2.1)) * I;
    const al = (0.5 + 0.5 * Math.sin(t * 31 + i * 5)) * I;
    ctx.strokeStyle = `rgba(255,220,130,${al})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
    ctx.lineTo(Math.cos(a) * (3 + len), Math.sin(a) * (3 + len));
    ctx.stroke();
  }
  // falling embers
  for (let i = 0; i < 6; i++) {
    const ph = ((t * 1.4 + srand(i + 40)) % 1);
    const ex = (srand(i + 60) - 0.5) * 34 * ph;
    const ey = ph * ph * 46;
    ctx.fillStyle = `rgba(255,180,80,${(1 - ph) * 0.8 * I})`;
    ctx.beginPath(); ctx.arc(ex, ey, 1.6 * (1 - ph * 0.5), 0, 7); ctx.fill();
  }
  // core
  ctx.fillStyle = `rgba(255,250,220,${0.95 * I})`;
  ctx.beginPath(); ctx.arc(0, 0, (4.5 + 1.2 * Math.sin(t * 43)) * I, 0, 7); ctx.fill();
  ctx.restore();
}

function drawSnowman(t, p) {
  const L = lights(t);
  ctx.save();
  ctx.translate(p.x, p.gy + p.hopY);
  // shadow
  ctx.save();
  ctx.globalAlpha = 0.16 * (1 - L.d * 0.6);
  ctx.fillStyle = "#1a2450";
  ctx.beginPath();
  ctx.ellipse(6, 3, 66 * (p.mode === "roll" ? p.rollR / 60 : 1), 11, 0, 0, 7);
  ctx.fill();
  ctx.restore();

  if (p.mode === "hidden") { ctx.restore(); return; }

  if (p.mode === "roll") {
    // rolling snowball with his face orbiting
    const r = p.rollR;
    ctx.translate(0, -r + p.rollHop);
    drawSnowball(0, 0, r, L);
    ctx.save();
    ctx.rotate(p.rollRot);
    // face at the rim, orbiting but staying upright
    ctx.translate(0, -r * 0.55);
    ctx.rotate(-p.rollRot);
    drawEye(-9, 0, "closed", 0, 0, 0);
    drawEye(9, 0, "closed", 0, 0, 0);
    ctx.fillStyle = "#f0812e";                     // carrot
    ctx.beginPath(); ctx.moveTo(2, 4); ctx.lineTo(2, 10); ctx.lineTo(24, 8); ctx.closePath(); ctx.fill();
    // beanie
    ctx.fillStyle = "#d9453a";
    ctx.beginPath(); ctx.arc(0, -10, 15, Math.PI, 0); ctx.fill();
    ctx.fillStyle = "#fff4e0";
    ctx.fillRect(-16, -12, 32, 6);
    ctx.beginPath(); ctx.arc(0, -26, 6, 0, 7); ctx.fill();
    ctx.restore();
    ctx.restore();
    return;
  }

  ctx.rotate((p.lean * Math.PI) / 180);
  ctx.scale(1, p.squash);
  ctx.translate(0, p.wiggle);

  // --- body balls ---
  drawSnowball(0, -58, 60, L);
  drawSnowball(0, -128, 44, L);
  // coal buttons
  ctx.fillStyle = "#2b2b33";
  for (const by of [-106, -128, -150]) {
    ctx.beginPath(); ctx.arc(0, by, 4.4, 0, 7); ctx.fill();
  }

  // --- arms (twigs) ---
  const armCol = rgb(mixc([138, 90, 43], [80, 66, 100], L.d));
  const drawArm = (side, ang) => {
    const th = (ang * Math.PI) / 180;
    const sx = side === "L" ? -38 : 38;
    const dirX = (side === "L" ? -1 : 1) * Math.sin(th);
    const dirY = -Math.cos(th);
    const hx = sx + dirX * 52, hy = -128 + dirY * 52;
    ctx.strokeStyle = armCol; ctx.lineWidth = 4.2; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(sx, -128); ctx.lineTo(hx, hy); ctx.stroke();
    // finger twigs
    ctx.lineWidth = 2.6;
    const fa = Math.atan2(dirY, dirX);
    ctx.beginPath(); ctx.moveTo(hx - dirX * 10, hy - dirY * 10);
    ctx.lineTo(hx - dirX * 10 + Math.cos(fa + 0.7) * 11, hy - dirY * 10 + Math.sin(fa + 0.7) * 11);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - dirX * 16, hy - dirY * 16);
    ctx.lineTo(hx - dirX * 16 + Math.cos(fa - 0.6) * 10, hy - dirY * 16 + Math.sin(fa - 0.6) * 10);
    ctx.stroke();
    return { hx, hy };
  };
  const handL = drawArm("L", p.armL);
  const handR = drawArm("R", p.armR);

  // held items
  if (p.fan === 1 && t < 10.95) {
    // fir-branch fan in the left hand
    ctx.save();
    ctx.translate(handL.hx, handL.hy);
    const osc = t > 7.7 && t < 9.65 ? Math.sin(t * 9) * 0.5 : 0;
    ctx.rotate(-0.5 + osc);
    ctx.strokeStyle = armCol; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(-6, -34); ctx.stroke();
    ctx.strokeStyle = rgb(mixc([64, 128, 84], [34, 56, 88], L.d));
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const yy = -6 - i * 4.2;
      ctx.beginPath(); ctx.moveTo(-2 - i * 0.5, yy); ctx.lineTo(-14 - i * 1.2, yy - 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-2 - i * 0.5, yy); ctx.lineTo(8 + i * 0.6, yy - 8); ctx.stroke();
    }
    ctx.restore();
  } else if (p.fan === 2) {
    // broken stub
    ctx.save();
    ctx.translate(handL.hx, handL.hy);
    ctx.strokeStyle = armCol; ctx.lineWidth = 3.2; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(-4, -10); ctx.stroke();
    ctx.restore();
  }
  if (p.sparkler > 0) {
    drawSparklerAt(handR.hx, handR.hy - 4, p.sparkler, t);
  }

  // speed lines while fanning
  if (p.speedLines > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - L.d)})`;
    ctx.lineWidth = 2.4; ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const ph = ((t * 1.6 + i * 0.33) % 1);
      const x0 = handL.hx - 26 + ph * 66, y0 = handL.hy - 26 + i * 14;
      ctx.globalAlpha = (1 - ph) * 0.6;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + 16, y0 + 5, x0 + 32, y0);
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- scarf ---
  const scarfCol = rgb(mixc([224, 69, 58], [140, 50, 72], L.d * 0.55));
  ctx.fillStyle = scarfCol;
  ctx.beginPath();
  ctx.roundRect(-27, -164, 54, 15, 7);
  ctx.fill();
  // fluttering tail
  const windAmp = (p.speedLines > 0 ? 2.2 : 1) * (t > 17.4 && t < 18.6 ? 1.8 : 1);
  ctx.save();
  ctx.translate(20, -156);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  const tl = 46;
  for (let i = 0; i <= 6; i++) {
    const k = i / 6;
    ctx.lineTo(k * tl * 0.8, 6 + k * 30 + Math.sin(t * 3.4 + k * 4) * 3.5 * windAmp * k);
  }
  for (let i = 6; i >= 0; i--) {
    const k = i / 6;
    ctx.lineTo(k * tl * 0.8 - 9, 10 + k * 30 + Math.sin(t * 3.4 + k * 4) * 3.5 * windAmp * k);
  }
  ctx.closePath();
  ctx.fill();
  // fringe
  ctx.strokeStyle = scarfCol; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const k = 1;
    const fx = tl * 0.8 - 6 + i * 4;
    const fy = 38 + Math.sin(t * 3.4 + 4) * 3.5 * windAmp;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + 2, fy + 7); ctx.stroke();
  }
  ctx.restore();
  // knot
  ctx.fillStyle = scarfCol;
  ctx.beginPath(); ctx.arc(21, -155, 7, 0, 7); ctx.fill();

  // --- head ---
  ctx.save();
  ctx.translate(0, -156);                          // neck pivot
  ctx.rotate((p.headTilt * Math.PI) / 180);
  const hc = { x: 0, y: -30 };                     // head center
  drawSnowball(hc.x, hc.y, 32, L);

  // snow cover blobs
  if (p.snowCover > 0.05) {
    ctx.save();
    ctx.globalAlpha = p.snowCover * 0.9;
    ctx.fillStyle = rgb(mixc(L.snowTop, [255, 255, 255], 0.5));
    ctx.beginPath();
    ctx.ellipse(-14, -52, 14, 7, -0.3, 0, 7);
    ctx.ellipse(12, -50, 11, 6, 0.3, 0, 7);
    ctx.ellipse(0, -14, 16, 6, 0, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  // face
  drawEye(-12, hc.y - 7, p.eye, p.ex, p.ey, t * 3);
  drawEye(12, hc.y - 7, p.eye, p.ex, p.ey, t * 3);
  // brows
  if (p.brow !== "none") {
    ctx.strokeStyle = "#2b2b33"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
    if (p.brow === "sad") {
      ctx.beginPath(); ctx.moveTo(-17, hc.y - 17); ctx.lineTo(-7, hc.y - 21); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(17, hc.y - 17); ctx.lineTo(7, hc.y - 21); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(-17, hc.y - 21); ctx.lineTo(-7, hc.y - 16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(17, hc.y - 21); ctx.lineTo(7, hc.y - 16); ctx.stroke();
    }
  }
  // carrot nose
  ctx.save();
  ctx.translate(hc.x + 2, hc.y + 2);
  const cg = ctx.createLinearGradient(0, -5, 28, 6);
  cg.addColorStop(0, "#ff9c3f"); cg.addColorStop(1, "#e86f1e");
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(0, -5.5); ctx.quadraticCurveTo(14, -2, 29, 1.5);
  ctx.quadraticCurveTo(14, 5.5, 0, 5.5);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(160,80,20,0.5)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(8, -3); ctx.lineTo(9, 3.5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(16, -2.2); ctx.lineTo(17, 3); ctx.stroke();
  ctx.restore();
  drawMouthAt(p.mouth, hc);

  // sunglasses
  if (p.glasses) {
    ctx.save();
    ctx.translate(hc.x, hc.y - 7);
    ctx.rotate(p.glassesAskew * 0.28);
    ctx.fillStyle = "rgba(30,30,40,0.88)";
    ctx.strokeStyle = "#1e1e28"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(-12, 0, 8.5, 7.5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(12, 0, 8.5, 7.5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-4, -1); ctx.quadraticCurveTo(0, -4, 4, -1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-20, -2); ctx.lineTo(-30, -6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, -2); ctx.lineTo(30, -6); ctx.stroke();
    // glint
    ctx.strokeStyle = "rgba(255,255,255,0.65)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-15, -3); ctx.lineTo(-10, -5); ctx.stroke();
    ctx.restore();
  }

  // beanie hat
  ctx.save();
  ctx.translate(hc.x + p.hatAskew * 5, hc.y);
  ctx.rotate(p.hatAskew * 0.3);
  ctx.fillStyle = rgb(mixc([217, 69, 58], [130, 48, 70], L.d * 0.5));
  ctx.beginPath();
  ctx.moveTo(-29, -22);
  ctx.quadraticCurveTo(-26, -48, 0, -50);
  ctx.quadraticCurveTo(26, -48, 29, -22);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff4e0";
  ctx.beginPath(); ctx.roundRect(-30, -26, 60, 9, 4); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -54, 7, 0, 7); ctx.fill();
  if (p.dizzy > 0.3) {                             // snowball landed on the hat
    ctx.fillStyle = rgb(mixc([250, 252, 255], [160, 175, 215], L.d));
    ctx.beginPath(); ctx.arc(15, -48, 10, 0, 7); ctx.fill();
  }
  ctx.restore();

  // breath puff
  if (p.breath > 0.02) {
    ctx.save();
    ctx.globalAlpha = (1 - p.breath) * 0.75;
    ctx.fillStyle = "#ffffff";
    const bx = 16 + p.breath * 14, by = hc.y + 12 - p.breath * 22;
    ctx.beginPath();
    ctx.arc(bx, by, 5 + p.breath * 7, 0, 7);
    ctx.arc(bx + 7, by + 3, 4 + p.breath * 5, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  // dizzy stars orbiting
  if (p.dizzy > 0.05) {
    ctx.save();
    ctx.globalAlpha = p.dizzy;
    for (let i = 0; i < 3; i++) {
      const a = t * 3.6 + i * (Math.PI * 2 / 3);
      const sx = Math.cos(a) * 46, sy = -66 + Math.sin(a) * 12;
      drawStar(sx, sy, 5.5, "#ffd75e", t * 2 + i);
    }
    ctx.restore();
  }
  // idea sparkles
  if (p.starPop > 0.05) {
    ctx.save();
    ctx.globalAlpha = p.starPop;
    const s = 0.6 + p.starPop * 0.7;
    drawStar(-26, -78, 7 * s, "#ffe28a", t * 3);
    drawStar(28, -84, 8 * s, "#fff2c0", t * 3 + 1);
    drawStar(4, -96, 6 * s, "#ffe28a", t * 3 + 2);
    ctx.restore();
  }

  // warm glow on the face from the sparkler
  if (p.glow > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(24, -40, 4, 0, -30, 70);
    g.addColorStop(0, `rgba(255,200,110,${0.4 * p.glow})`);
    g.addColorStop(1, "rgba(255,200,110,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, -30, 70, 0, 7); ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // head
  ctx.restore(); // snowman
}

function drawMouthAt(type, hc) {
  ctx.save();
  ctx.translate(hc.x, hc.y + 8);
  drawMouth(type);
  ctx.restore();
}

function drawStar(x, y, r, col, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = col;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rr = i % 2 === 0 ? r : r * 0.42;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

/* ---------------- crow ---------------- */
function drawCrow(t) {
  const c = crowAt(t);
  if (!c) return;
  const L = lights(t);
  const body = rgb(mixc([38, 38, 50], [24, 24, 40], L.d));
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(c.dir, 1);
  // tail
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-12, -2); ctx.lineTo(-26, -8); ctx.lineTo(-24, 4);
  ctx.closePath(); ctx.fill();
  // body
  ctx.beginPath(); ctx.ellipse(0, 0, 16, 11, -0.15, 0, 7); ctx.fill();
  // head
  ctx.beginPath(); ctx.arc(11, -9, 8, 0, 7); ctx.fill();
  // beak
  const open = c.beak ? 0.35 : 0.06;
  ctx.fillStyle = "#f0a030";
  ctx.beginPath();
  ctx.moveTo(17, -10); ctx.lineTo(28, -9 - open * 8); ctx.lineTo(18, -6.5);
  ctx.closePath(); ctx.fill();
  if (c.beak) {
    ctx.beginPath();
    ctx.moveTo(17, -7); ctx.lineTo(27, -4 + open * 8); ctx.lineTo(18, -5);
    ctx.closePath(); ctx.fill();
  }
  // eye
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(13, -11, 2.6, 0, 7); ctx.fill();
  ctx.fillStyle = "#111";
  ctx.beginPath(); ctx.arc(13.8, -11, 1.3, 0, 7); ctx.fill();
  // wing
  ctx.fillStyle = rgb(mixc([52, 52, 68], [30, 30, 50], L.d));
  if (c.flap > 0) {
    const fa = Math.sin(t * 17) * 0.9;
    ctx.save();
    ctx.translate(-2, -4);
    ctx.rotate(fa);
    ctx.beginPath();
    ctx.ellipse(-6, 2, 15, 6.5, -0.4, 0, 7);
    ctx.fill();
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.ellipse(-3, 0, 12, 6, -0.25, 0, 7);
    ctx.fill();
  }
  // legs when perched
  if (!c.flap) {
    ctx.strokeStyle = "#f0a030"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-2, 10); ctx.lineTo(-3, 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3, 10); ctx.lineTo(3, 16); ctx.stroke();
  }
  // stolen sunglasses in the beak
  if (c.carry) {
    ctx.save();
    ctx.translate(26, -4);
    ctx.rotate(0.2);
    ctx.fillStyle = "rgba(30,30,40,0.9)";
    ctx.beginPath(); ctx.ellipse(-4, 0, 4.5, 4, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5, 0, 4.5, 4, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "#1e1e28"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(1, -1); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/* ---------------- kids ---------------- */
function drawKid(k, t) {
  const K = KIDS[k.i];
  const L = lights(t);
  ctx.save();
  ctx.translate(k.x, k.gy + k.bounce);
  ctx.rotate((k.sway * Math.PI) / 180);
  // shadow
  ctx.save();
  ctx.globalAlpha = 0.15 * (1 - L.d * 0.5);
  ctx.fillStyle = "#1a2450";
  ctx.beginPath(); ctx.ellipse(2, 2 - k.bounce, 16, 4.5, 0, 0, 7); ctx.fill();
  ctx.restore();
  // boots
  ctx.fillStyle = "#3a3040";
  ctx.beginPath(); ctx.ellipse(-6, -2, 5.5, 4, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(6, -2, 5.5, 4, 0, 0, 7); ctx.fill();
  // coat
  ctx.fillStyle = K.coat;
  ctx.beginPath();
  ctx.moveTo(-13, -6);
  ctx.quadraticCurveTo(-15, -34, 0, -38);
  ctx.quadraticCurveTo(15, -34, 13, -6);
  ctx.quadraticCurveTo(0, -2, -13, -6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.beginPath();
  ctx.moveTo(-13, -6); ctx.quadraticCurveTo(0, -2, 13, -6);
  ctx.quadraticCurveTo(0, -10, -13, -6);
  ctx.closePath(); ctx.fill();
  // arms
  ctx.strokeStyle = K.coat; ctx.lineWidth = 6; ctx.lineCap = "round";
  // left arm down
  ctx.beginPath(); ctx.moveTo(-10, -28); ctx.lineTo(-15, -16); ctx.stroke();
  // right arm up holding sparkler
  const wave = Math.sin(t * 5 + k.i * 2) * 0.35;
  const ax = 10 + Math.cos(-1.1 + wave) * 16, ay = -30 + Math.sin(-1.1 + wave) * 16;
  ctx.beginPath(); ctx.moveTo(10, -28); ctx.lineTo(ax, ay); ctx.stroke();
  // head
  ctx.fillStyle = K.skin;
  ctx.beginPath(); ctx.arc(0, -48, 12.5, 0, 7); ctx.fill();
  // face
  ctx.fillStyle = "#2b2b33";
  ctx.beginPath(); ctx.arc(-4.5, -50, 1.7, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(4.5, -50, 1.7, 0, 7); ctx.fill();
  ctx.strokeStyle = "#2b2b33"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, -45.5, 4.5, 0.25, Math.PI - 0.25); ctx.stroke();
  ctx.fillStyle = "rgba(240,120,110,0.4)";
  ctx.beginPath(); ctx.arc(-8, -46, 2.4, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(8, -46, 2.4, 0, 7); ctx.fill();
  // beanie
  ctx.fillStyle = K.hat;
  ctx.beginPath();
  ctx.moveTo(-12.5, -52);
  ctx.quadraticCurveTo(-11, -66, 0, -67);
  ctx.quadraticCurveTo(11, -66, 12.5, -52);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff6e8";
  ctx.beginPath(); ctx.roundRect(-13, -55, 26, 6, 3); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -70, 4.5, 0, 7); ctx.fill();
  // sparkler in hand
  const stickA = -1.1 + wave;
  const sx = ax + Math.cos(stickA) * 4, sy = ay + Math.sin(stickA) * 4;
  ctx.strokeStyle = "#6a6a72"; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + Math.cos(stickA - 0.5) * 20, sy + Math.sin(stickA - 0.5) * 20);
  ctx.stroke();
  const tipX = sx + Math.cos(stickA - 0.5) * 20, tipY = sy + Math.sin(stickA - 0.5) * 20;
  drawSparklerAt(tipX, tipY, 0.55 + 0.1 * Math.sin(t * 7 + k.i), t, 0.55);
  ctx.restore();
}

/* ---------------- fireworks & particles ---------------- */
function drawFireworks(t) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let fi = 0; fi < FIREWORKS.length; fi++) {
    const [lt, dur, bx, by, col, size] = FIREWORKS[fi];
    // rocket trail
    if (t > lt && t < lt + dur + 0.05) {
      const k = seg(t, lt, lt + dur);
      const gy0 = 648;
      const rx = lerp(bx + (srand(fi) - 0.5) * 60, bx, easeOut(k)) + Math.sin(k * 20) * 4;
      const ry = lerp(gy0, by, easeOut(k));
      for (let j = 0; j < 7; j++) {
        const kj = Math.max(0, k - j * 0.045);
        const tx = lerp(bx + (srand(fi) - 0.5) * 60, bx, easeOut(kj));
        const ty = lerp(gy0, by, easeOut(kj));
        ctx.fillStyle = `rgba(255,220,150,${(0.5 - j * 0.07) * (1 - seg(t, lt + dur, lt + dur + 0.05))})`;
        ctx.beginPath(); ctx.arc(tx, ty, 2.4 - j * 0.25, 0, 7); ctx.fill();
      }
      ctx.fillStyle = "rgba(255,240,200,0.95)";
      ctx.beginPath(); ctx.arc(rx, ry, 3, 0, 7); ctx.fill();
    }
    // burst
    const bt = lt + dur;
    const tau = t - bt;
    if (tau > 0 && tau < 2.3) {
      const life = 2.2;
      const N = 84;
      const fade = Math.pow(clamp01(1 - tau / life), 1.2);
      // flash
      if (tau < 0.16) {
        const fa = (1 - tau / 0.16) * 0.8;
        const g = ctx.createRadialGradient(bx, by, 4, bx, by, 130 * size);
        g.addColorStop(0, rgb([...col], fa));
        g.addColorStop(1, rgb([...col], 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(bx, by, 130 * size, 0, 7); ctx.fill();
      }
      // soft halo
      const hg = ctx.createRadialGradient(bx, by, 6, bx, by, 60 + 160 * size * Math.min(1, tau));
      hg.addColorStop(0, rgb(col, 0.16 * fade));
      hg.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.arc(bx, by, 60 + 160 * size * Math.min(1, tau), 0, 7); ctx.fill();
      for (let i = 0; i < N; i++) {
        const a = srand(fi * 100 + i) * Math.PI * 2;
        const spd = size * (150 + 260 * srand(fi * 100 + i + 50));
        const vx = Math.cos(a) * spd, vy = Math.sin(a) * spd;
        const drag = 1 - Math.exp(-tau * 1.15);
        const px = bx + (vx / 1.15) * drag + Math.sin(tau * 2 + i) * 2;
        const py = by + (vy / 1.15) * drag + 0.5 * 70 * tau * tau;
        const tw = 0.6 + 0.4 * Math.sin(tau * 26 + i * 3);
        ctx.strokeStyle = rgb(col, fade * tw * 0.95);
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(px - vx * 0.03, py - vy * 0.03);
        ctx.lineTo(px, py);
        ctx.stroke();
        // glowing head on each particle
        ctx.fillStyle = rgb(mixc(col, [255, 255, 255], 0.5), fade * tw * 0.7);
        ctx.beginPath(); ctx.arc(px, py, 1.7, 0, 7); ctx.fill();
      }
    }
  }
  ctx.restore();

  // the special spark drifting down to the snowman's hand (30.4–31.35)
  if (t > 30.4 && t < 31.5) {
    const p = poseAt(t);
    const hand = handWorld(p, "R");
    const k = easeIO(seg(t, 30.4, 31.35));
    const x0 = 640, y0 = 160, x2 = hand.x, y2 = hand.y - 8;
    const cx = 560, cy = 340;
    const sx = (1 - k) * (1 - k) * x0 + 2 * (1 - k) * k * cx + k * k * x2;
    const sy = (1 - k) * (1 - k) * y0 + 2 * (1 - k) * k * cy + k * k * y2;
    const wob = Math.sin(k * 22) * 9 * (1 - k);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(sx + wob, sy, 1, sx + wob, sy, 26);
    g.addColorStop(0, "rgba(255,230,150,0.8)");
    g.addColorStop(1, "rgba(255,230,150,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx + wob, sy, 26, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff6d8";
    ctx.beginPath(); ctx.arc(sx + wob, sy, 3.6, 0, 7); ctx.fill();
    // trail
    for (let j = 1; j < 6; j++) {
      const kj = Math.max(0, k - j * 0.05);
      const tx = (1 - kj) * (1 - kj) * x0 + 2 * (1 - kj) * kj * cx + kj * kj * x2;
      const ty = (1 - kj) * (1 - kj) * y0 + 2 * (1 - kj) * kj * cy + kj * kj * y2;
      ctx.fillStyle = `rgba(255,220,140,${0.4 - j * 0.06})`;
      ctx.beginPath(); ctx.arc(tx, ty, 2 - j * 0.25, 0, 7); ctx.fill();
    }
    // ignition flash
    if (t > 31.3) {
      const fa = 1 - seg(t, 31.3, 31.55);
      const g2 = ctx.createRadialGradient(x2, y2, 2, x2, y2, 60);
      g2.addColorStop(0, `rgba(255,240,190,${0.8 * fa})`);
      g2.addColorStop(1, "rgba(255,240,190,0)");
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.arc(x2, y2, 60, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
}

function drawSnowfall(t) {
  const L = lights(t);
  ctx.save();
  for (let i = 0; i < 110; i++) {
    const sp = 26 + srand(i + 7) * 52;
    const x = (srand(i) * W + t * (8 + srand(i + 99) * 16) + Math.sin(t * 0.6 + i) * 24 + W * 3) % W;
    const y = (srand(i + 50) * H + t * sp + H * 3) % H;
    const r = 1.3 + srand(i + 3) * 2.4;
    ctx.globalAlpha = 0.35 + srand(i + 11) * 0.45;
    ctx.fillStyle = L.d > 0.5 ? "#cdd8f2" : "#ffffff";
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  ctx.restore();
}

function drawActionParticles(t, p) {
  const hw = headWorld(p);
  ctx.save();
  // sneeze burst (10.73)
  if (t > 10.73 && t < 11.35) {
    const tau = t - 10.73;
    for (let i = 0; i < 20; i++) {
      const a = 0.35 + (srand(i + 31) - 0.5) * 0.9;
      const spd = 130 + 200 * srand(i + 61);
      const px = hw.x + 26 + Math.cos(a) * spd * tau;
      const py = hw.y + 10 + Math.sin(a) * spd * tau + 0.5 * 320 * tau * tau;
      ctx.globalAlpha = clamp01(1 - tau / 0.6) * 0.9;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(px, py, 1.8 + srand(i) * 2.6, 0, 7); ctx.fill();
    }
  }
  // snow swirling around the face before the sneeze (9.7–10.7)
  if (t > 9.7 && t < 10.73) {
    for (let i = 0; i < 12; i++) {
      const a = t * 5 + i * 0.55;
      const r = 34 + 9 * Math.sin(t * 7 + i);
      ctx.globalAlpha = 0.75 * seg(t, 9.7, 9.9) * (1 - seg(t, 10.5, 10.73));
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(hw.x + Math.cos(a) * r, hw.y + Math.sin(a) * r * 0.7, 2.2, 0, 7); ctx.fill();
    }
  }
  // shake-off flakes (11.6–12.0)
  if (t > 11.6 && t < 12.15) {
    const tau = t - 11.6;
    for (let i = 0; i < 9; i++) {
      ctx.globalAlpha = clamp01(1 - tau / 0.5) * 0.8;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(hw.x + (srand(i) - 0.5) * 50, hw.y - 20 + tau * tau * 160 + srand(i + 5) * 10, 2, 0, 7);
      ctx.fill();
    }
  }
  // sunglasses tumbling from the crow's beak onto his nose (16.42–16.58)
  if (t > 16.42 && t < 16.6) {
    const k = seg(t, 16.42, 16.57);
    const gx = lerp(426, p.x + 2, easeIn(k));
    const gy2 = lerp(462, p.gy - 197, easeIn(k)) - 26 * Math.sin(Math.PI * k) * (1 - k * 0.5);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(30,30,40,0.92)";
    ctx.beginPath(); ctx.ellipse(gx - 6, gy2, 4.6, 4, 0.2, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(gx + 6, gy2, 4.6, 4, -0.2, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(30,30,40,0.92)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(gx - 1, gy2 - 1); ctx.lineTo(gx + 1, gy2 - 1); ctx.stroke();
  }
  // shiver rattle (17.7–18.3)
  if (t > 17.7 && t < 18.35) {
    for (let i = 0; i < 8; i++) {
      const ph = ((t - 17.7) * 2.2 + srand(i + 13)) % 1;
      ctx.globalAlpha = (1 - ph) * 0.6;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(p.x + (srand(i) > 0.5 ? 1 : -1) * (42 + srand(i + 2) * 16), p.gy - 60 + ph * 55, 1.8, 0, 7);
      ctx.fill();
    }
  }
  // umbrella-collapse snow slide (18.4–19.0)
  if (t > 18.4 && t < 19.0) {
    const tau = t - 18.4;
    for (let i = 0; i < 8; i++) {
      ctx.globalAlpha = clamp01(1 - tau / 0.6) * 0.85;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(540 + (srand(i + 21) - 0.5) * 90, 560 + tau * tau * 300 + srand(i) * 20, 2.2, 0, 7);
      ctx.fill();
    }
  }
  // crash poof (23.25)
  if (t > 23.25 && t < 24.6) {
    const tau = t - 23.25;
    const ox = 1005, oy = groundY(1005) - 55;
    for (let i = 0; i < 26; i++) {
      const a = srand(i + 71) * Math.PI * 2;
      const spd = 90 + 220 * srand(i + 91);
      ctx.globalAlpha = clamp01(1 - tau / 1.2) * 0.85;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ox + Math.cos(a) * spd * tau, oy + Math.sin(a) * spd * tau * 0.8 + 0.5 * 260 * tau * tau,
              2.5 + srand(i + 11) * 4, 0, 7);
      ctx.fill();
    }
    for (let i = 0; i < 5; i++) {
      const g = clamp01(1 - tau / 1.3);
      ctx.globalAlpha = g * 0.5;
      ctx.fillStyle = "#f4f8ff";
      ctx.beginPath();
      ctx.arc(ox + (srand(i + 33) - 0.5) * 70, oy - 10 + (srand(i + 44) - 0.5) * 40 - tau * 14,
              16 + tau * 26 + srand(i) * 12, 0, 7);
      ctx.fill();
    }
  }
  // roll flecks trail
  if (p.mode === "roll") {
    for (let k2 = 0; k2 < 14; k2++) {
      const fx = p.rollX - (k2 * 21 + 12);
      if (fx < 520) continue;
      ctx.globalAlpha = 0.65 * (1 - k2 / 14);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(fx, groundY(fx) - 8 - srand(k2 + 55) * 24 + Math.sin(t * 18 + k2) * 3,
              2.5 + srand(k2 + 77) * 3, 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawOverlays(t) {
  const L = lights(t);
  // warm pool of light around the sparkler at night
  if (L.d > 0.3) {
    const p = poseAt(t);
    if (p.sparkler > 0.1) {
      const hand = handWorld(p, "R");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(hand.x, hand.y, 20, hand.x, hand.y, 330 * p.sparkler);
      g.addColorStop(0, `rgba(255,196,110,${0.13 * p.sparkler * L.d})`);
      g.addColorStop(1, "rgba(255,196,110,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(hand.x, hand.y, 330 * p.sparkler, 0, 7); ctx.fill();
      // warm patch on the snow below
      const g2 = ctx.createRadialGradient(p.x, p.gy + 10, 10, p.x, p.gy + 10, 240);
      g2.addColorStop(0, `rgba(255,190,100,${0.16 * p.glow * L.d})`);
      g2.addColorStop(1, "rgba(255,190,100,0)");
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.ellipse(p.x, p.gy + 12, 240, 70, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
  }
  // vignette
  ctx.save();
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, "rgba(4,8,26,0)");
  vg.addColorStop(1, `rgba(4,8,26,${0.2 + 0.16 * L.d})`);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  // fade in / fade out
  const fin = 1 - seg(t, 0, 1.2);
  const fout = seg(t, 37.9, 38.9) * 0.97;
  const a = Math.max(fin, fout);
  if (a > 0.005) {
    ctx.fillStyle = `rgba(5,9,28,${a})`;
    ctx.fillRect(0, 0, W, H);
  }
}

/* ============================================================
   MASTER DRAW
   ============================================================ */
function draw(t) {
  ctx.clearRect(0, 0, W, H);
  drawSky(t);
  drawStars(t);

  // camera: finale pull-back
  const pull = easeIO(seg(t, 35.5, 37.8));
  const s = lerp(1, 0.74, pull);
  ctx.save();
  ctx.translate(640, 520 + 26 * pull);
  ctx.scale(s, s);
  ctx.translate(-640, -520);

  drawSun(t);
  drawHills(t);
  drawCity(t);
  drawClouds(t);

  // mid-ground trees
  const wobbleA = t > 7.6 && t < 8.1 ? 1 - seg(t, 7.6, 8.1) : 0;
  const wobbleB = t > 10.95 && t < 11.5 ? 1 - seg(t, 10.95, 11.5) : 0;
  drawFir(BIG_FIR.x, BIG_FIR.base, BIG_FIR.h, 0, t, false);
  drawFir(SMALL_FIR.x, SMALL_FIR.base, SMALL_FIR.h, wobbleA + wobbleB, t, t > 7.85);

  drawFence(t);
  drawGround(t);
  drawDrift(t);
  drawUmbrella(t);

  const p = poseAt(t);
  if (p.mode !== "hidden") drawSnowman(t, p);
  drawActionParticles(t, p);
  drawCrow(t);

  for (let i = 0; i < KIDS.length; i++) {
    const k = kidAt(i, t);
    if (k) drawKid(k, t);
  }

  drawFireworks(t);

  ctx.restore(); // camera

  drawSnowfall(t);
  drawOverlays(t);
}

/* ============================================================
   PLAYBACK CONTROL
   ============================================================ */
let playing = false;
let startTime = 0;
let ended = false;
let manualT = null;   // debug: window.__seek(t) for frame inspection
window.__seek = v => {
  manualT = v; playing = false; ended = false;
  startScreen.classList.add("hidden");
  endScreen.classList.add("hidden");
};

const startScreen = document.getElementById("startScreen");
const endScreen = document.getElementById("endScreen");
const plotPanel = document.getElementById("plotPanel");
const watchBtn = document.getElementById("watchBtn");
const againBtn = document.getElementById("againBtn");
const plotBtn = document.getElementById("plotBtn");

function showEnd() {
  endScreen.classList.remove("hidden");
}

function startShow() {
  startScreen.classList.add("hidden");
  endScreen.classList.add("hidden");
  plotPanel.classList.add("hidden");
  playing = true;
  ended = false;
  startTime = performance.now();
  AudioEngine.startShow(SHOW_DUR);
}

watchBtn.addEventListener("click", startShow);
againBtn.addEventListener("click", startShow);
plotBtn.addEventListener("click", () => plotPanel.classList.toggle("hidden"));

plotPanel.textContent = PLOT_LINE;

function loop(now) {
  requestAnimationFrame(loop);
  let t;
  if (playing) {
    t = (now - startTime) / 1000;
    if (t >= END_AT && !ended) {
      ended = true;
      playing = false;
      showEnd();
      AudioEngine.stopShow();
    }
    t = Math.min(t, SHOW_DUR + 0.3);
  } else if (ended) {
    t = SHOW_DUR + 0.3;                    // frozen final frame behind the end screen
  } else if (manualT !== null) {
    t = manualT;                           // debug frame
  } else {
    t = (now / 1000) % 7.5;                // silent preview loop before pressing Watch
  }
  draw(t);
}
requestAnimationFrame(loop);