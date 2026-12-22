// Three original circuits. Each is a list of straights/curves/hills that the
// builder expands into pseudo-3D road segments with roadside scenery tags.
import { makeRng } from "./rng.js";

export const SEG_LEN = 200;          // world units per segment
export const RUMBLE = 3;             // segments per rumble-strip band
export const ROAD_W = 1100;          // half-width of the road surface
export const LAPS = 3;

export const DRIVERS = [
  { name: "MOCHI",  hair: "#ff7eb6", suit: "#ff4d8d", kart: "#ff5c8a", skin: "#ffe3d0", skill: 0.97 },
  { name: "KAI",    hair: "#2b3a67", suit: "#2f6fed", kart: "#2f9df4", skin: "#f2c49b", skill: 0.99 },
  { name: "YUKI",   hair: "#e8f4ff", suit: "#7c5cff", kart: "#9b7bff", skin: "#fff0e6", skill: 0.95 },
  { name: "REN",    hair: "#ffb020", suit: "#ff7a1a", kart: "#ffb020", skin: "#e8a97e", skill: 0.96 },
  { name: "SORA",   hair: "#37d99a", suit: "#0fa47a", kart: "#2fd6a3", skin: "#ffe3d0", skill: 0.93 },
  { name: "HANA",   hair: "#8a4b2a", suit: "#e23b3b", kart: "#ff5252", skin: "#f7cfae", skill: 0.94 },
  { name: "JUN",    hair: "#22252d", suit: "#3ddad7", kart: "#26c6da", skin: "#d99c6c", skill: 0.92 },
  { name: "PICO",   hair: "#ffd93d", suit: "#ff9f1c", kart: "#ffd93d", skin: "#ffe9c9", skill: 0.90 },
];

export const TRACKS = [
  {
    id: "sakura", name: "SAKURA COAST GP", sub: "Petal Bay · seaside sweepers",
    laps: LAPS, diff: "★☆☆",
    sky: ["#7ec8ff", "#cfeeff", "#fff3d6"], sun: "#fff7c4",
    hillFar: "#7fb2e5", hillNear: "#4f9e6e", ground: ["#69c24f", "#5db545"],
    road: ["#5a5f6e", "#535866"], rumble: ["#ffffff", "#e23b3b"], lane: "#ffe9a8",
    scenery: ["sakura", "sakura", "pine", "lamp", "sign", "balloon"],
    water: "#3fa7e0",
    layout: [
      [46, 0, 0], [34, 1.6, 12], [26, 0, 26], [30, -2.4, 8], [22, 0, -18],
      [36, 3.2, -6], [24, 0, 20], [28, -1.8, 30], [20, 0, -26], [34, 2.2, -10],
      [26, -3.4, 4], [40, 0, 0],
    ],
  },
  {
    id: "neon", name: "NEON DOWNTOWN", sub: "Mochitown nights · tight 90s",
    laps: LAPS, diff: "★★☆",
    sky: ["#12082e", "#2b1160", "#5b1e7a"], sun: "#ff5ca8",
    hillFar: "#24104d", hillNear: "#1a0c3a", ground: ["#241447", "#1f113e"],
    road: ["#3a3f52", "#343947"], rumble: ["#22e6ee", "#ff5ca8"], lane: "#9ff7ff",
    scenery: ["tower", "tower", "neonSign", "lamp", "tower", "arch"],
    water: "#1b2a6b",
    layout: [
      [38, 0, 0], [24, 3.8, 0], [20, 0, 10], [24, -3.8, 6], [30, 0, -8],
      [22, 4.6, 0], [18, 0, 14], [22, -4.2, -4], [26, 0, 0], [24, 3.4, 8],
      [20, -3.4, -10], [36, 0, 0],
    ],
  },
  {
    id: "aurora", name: "AURORA PEAK CUP", sub: "Snowline ridge · big air crests",
    laps: LAPS, diff: "★★★",
    sky: ["#0b2a4a", "#14507a", "#7fe7c4"], sun: "#d8fff2",
    hillFar: "#bfe3f5", hillNear: "#8fc7e8", ground: ["#eef7ff", "#ddeefc"],
    road: ["#6b7a8f", "#627186"], rumble: ["#ffffff", "#2f6fed"], lane: "#ffffff",
    scenery: ["pineSnow", "pineSnow", "crystal", "lamp", "sign", "pineSnow"],
    water: "#9fd8f2",
    layout: [
      [40, 0, 10], [28, 2.6, 44], [22, 0, 30], [30, -3.6, -20], [24, 0, -44],
      [30, 4.2, 18], [20, 0, 52], [28, -2.8, -30], [22, 0, -18], [32, 3.0, 24],
      [24, -4.4, -8], [38, 0, -12],
    ],
  },
];

// Expand a layout into segments. Each segment: curve, world y at both ends,
// scenery sprites [{kind, offset}], item-box flag, start/finish paint flags.
export function buildTrack(def, seed) {
  const rng = makeRng(seed * 7919 + def.id.length * 131);
  const segs = [];
  let y = 0;
  const lastY = () => (segs.length ? segs[segs.length - 1].y2 : 0);
  const easeIn = (a, b, t) => a + (b - a) * t * t;
  const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);

  function addSeg(curve, y1, y2) {
    const n = segs.length;
    segs.push({
      index: n, curve, y1, y2,
      z1: n * SEG_LEN, z2: (n + 1) * SEG_LEN,
      sprites: [], itemBox: false, start: false, finish: false,
      band: Math.floor(n / RUMBLE) % 2,
    });
  }
  function addRoad(enter, hold, leave, curve, dy) {
    const startY = lastY(), endY = startY + dy * SEG_LEN * 0.32;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++)
      addSeg(easeIn(0, curve, n / enter),
        easeInOut(startY, endY, n / total), easeInOut(startY, endY, (n + 1) / total));
    for (let n = 0; n < hold; n++)
      addSeg(curve,
        easeInOut(startY, endY, (enter + n) / total),
        easeInOut(startY, endY, (enter + n + 1) / total));
    for (let n = 0; n < leave; n++)
      addSeg(easeInOut(curve, 0, n / leave),
        easeInOut(startY, endY, (enter + hold + n) / total),
        easeInOut(startY, endY, (enter + hold + n + 1) / total));
    y = endY;
  }
  for (const [len, curve, dy] of def.layout) {
    const third = Math.max(4, Math.floor(len / 3));
    addRoad(third, len - third * 2, third, curve, dy);
  }
  // Close the loop vertically: ease the tail back to y=0.
  const tail = 24, yEnd = lastY();
  for (let n = 0; n < tail; n++) {
    const t0 = n / tail, t1 = (n + 1) / tail;
    addSeg(0, easeInOut(yEnd, 0, t0), easeInOut(yEnd, 0, t1));
  }

  const total = segs.length;
  // Scenery: dense both sides, deterministic from the seed.
  for (let n = 0; n < total; n++) {
    const s = segs[n];
    if (n % 2 === 0) {
      const kind = def.scenery[Math.floor(rng() * def.scenery.length)];
      s.sprites.push({ kind, offset: -(1.7 + rng() * 2.6), scale: 0.8 + rng() * 0.7 });
    }
    if (n % 2 === 1) {
      const kind = def.scenery[Math.floor(rng() * def.scenery.length)];
      s.sprites.push({ kind, offset: 1.7 + rng() * 2.6, scale: 0.8 + rng() * 0.7 });
    }
    if (n % 17 === 5) s.sprites.push({ kind: "crowd", offset: rng() < 0.5 ? -3.4 : 3.4, scale: 1.15 });
    if (n % 23 === 9) s.sprites.push({ kind: "banner", offset: 0, scale: 1 });
  }
  // Item-box rows: every ~1/6 lap, five boxes across the road.
  for (let k = 1; k <= 6; k++) {
    const at = Math.floor((total * k) / 6) % total;
    segs[at].itemBox = true;
  }
  // Start gantry + chequered line near segment 6; grid sits behind it.
  for (let n = 4; n < 8; n++) segs[n].start = true;
  segs[6].finish = true;
  segs[6].sprites.push({ kind: "gantry", offset: 0, scale: 1 });
  return { def, segs, total, length: total * SEG_LEN };
}
