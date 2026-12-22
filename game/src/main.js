// MOCHI GRAND PRIX — an original anime kart racer.
// Pseudo-3D road, 8 racers, 3 circuits, items, drifting, laps & podium.
// Screens: title/garage -> countdown -> race -> results. ?shot=1..4&seed=N
// renders deterministic stills for judging; window.__mochi exposes state
// for headless smoke tests.
import { makeRng, clamp, lerp, fmtTime, TAU } from "./rng.js";
import { SoundBank } from "./audio.js";
import { TRACKS, DRIVERS, buildTrack, SEG_LEN, ROAD_W } from "./tracks.js";
import {
  poly, rr, text, outlinedText, drawBackdrop, drawScenery, drawKart,
  drawItemIcon, ITEM_INFO, shade,
} from "./render.js";

const W = 1280, H = 720;
const cv = document.getElementById("cv");
const ctx = cv.getContext("2d");
const params = new URLSearchParams(location.search);
const SEED = parseInt(params.get("seed") || "7", 10) || 7;
const SHOT = parseInt(params.get("shot") || "0", 10) || 0;

const CAM_H = 1150, CAM_DEPTH = 0.84, DRAW = 110, FOG = 5.2;
const PLAYER_Z = CAM_H * CAM_DEPTH;
const MAX_SPEED = SEG_LEN * 60;              // world units / second
const CENTRIFUGAL = 0.31;
const ITEM_KINDS = ["soda", "shield", "peel", "bomb"];

const snd = new SoundBank();
const keys = {};
let screen = "title";           // title | count | race | result
let menuTrack = 0, menuDriver = 0;
let G = null;                   // race state
let titleT = 0;
let banner = null;              // {text, sub, until}
let shotMode = SHOT > 0;

function newRace(trackIdx, driverIdx, seed) {
  const def = TRACKS[trackIdx];
  const track = buildTrack(def, seed);
  const rng = makeRng(seed * 104729 + trackIdx * 17 + 3);
  const racers = DRIVERS.map((d, i) => {
    const isPlayer = i === driverIdx;
    const gridRow = Math.floor(i / 2), gridCol = i % 2;
    return {
      driver: d, idx: i, isPlayer,
      // grid behind the start line (segment 6), player starts mid-pack
      dist: (2.2 - gridRow * 1.15) * SEG_LEN,
      x: gridCol === 0 ? -0.42 : 0.42,
      speed: 0, lap: 1, finished: false, finishTime: null,
      item: null, shieldT: 0, boostT: 0, spinT: 0, drift: 0,
      aiOffset: (rng() - 0.5) * 0.9, aiPhase: rng() * TAU,
      bestLap: null, lapStart: 0, rank: i + 1, offroad: false,
      itemTimer: 4 + rng() * 7,
    };
  });
  // put the player 5th on the grid for a fair fight through the pack
  const p = racers[driverIdx];
  const fifth = racers[4];
  [p.dist, fifth.dist] = [fifth.dist, p.dist];
  [p.x, fifth.x] = [fifth.x, p.x];
  return {
    def, track, racers, player: p, rng,
    time: 0, countT: 3.999, position: 0, skyOff: 0, hillOff: 0,
    traps: [], particles: [], raceOver: false, finalRank: null,
    msg: "", msgUntil: 0, camShake: 0, lastLapShown: 1,
  };
}

function segAt(track, dist) {
  const n = track.total;
  const i = ((Math.floor(dist / SEG_LEN) % n) + n) % n;
  return track.segs[i];
}
function progress(r) { return (r.lap - 1) * G.track.length + r.dist; }

function showMsg(str, secs = 2.2) {
  G.msg = str; G.msgUntil = G.time + secs;
}

function grantItem(r) {
  if (r.item) return;
  // rubber-band the table: trailing racers draw stronger items
  const behind = r.rank >= 6;
  const pool = behind
    ? ["soda", "soda", "bomb", "shield"]
    : ["peel", "shield", "soda", "peel"];
  r.item = pool[Math.floor(G.rng() * pool.length)];
  if (r.isPlayer) { snd.pickup(); showMsg(`${ITEM_INFO[r.item].name} — ${ITEM_INFO[r.item].desc}  [SPACE]`, 2.6); }
}

function useItem(r) {
  if (!r.item || r.spinT > 0 || r.finished) return;
  const kind = r.item; r.item = null;
  if (kind === "soda") {
    r.boostT = Math.max(r.boostT, 1.6);
    if (r.isPlayer) { snd.boost(); showMsg("TURBO SODA! ⚡"); }
  } else if (kind === "shield") {
    r.shieldT = 9;
    if (r.isPlayer) { snd.shieldUp(); showMsg("BUBBLE SHIELD UP!"); }
  } else if (kind === "peel") {
    G.traps.push({ dist: r.dist - SEG_LEN * 0.8, x: r.x, lap: r.lap, owner: r.idx, born: G.time });
    if (r.isPlayer) showMsg("STAR PEEL DROPPED!");
  } else if (kind === "bomb") {
    const ahead = G.racers
      .filter((o) => o !== r && !o.finished && progress(o) > progress(r))
      .sort((a, b) => progress(a) - progress(b))[0];
    if (ahead && progress(ahead) - progress(r) < SEG_LEN * 42) {
      hitRacer(ahead, r);
      if (r.isPlayer) showMsg(`STAR BOMB HIT ${ahead.driver.name}! 💥`);
    } else if (r.isPlayer) showMsg("STAR BOMB FIZZLED…");
    if (r.isPlayer) snd.bonk();
  }
}

function hitRacer(r, by) {
  if (r.finished || r.spinT > 0) return;
  if (r.shieldT > 0) {
    r.shieldT = 0;
    spawnBurst(r, "#7fd4ff", 16);
    if (r.isPlayer) showMsg("SHIELD BLOCKED THE HIT!");
    return;
  }
  r.spinT = 1.5; r.speed *= 0.25; r.boostT = 0;
  spawnBurst(r, "#ffd93d", 20);
  if (r.isPlayer) { snd.bonk(); G.camShake = 0.5; showMsg("SPUN OUT! 💫", 1.8); }
  else if (by && by.isPlayer) snd.bonk();
}

function spawnBurst(r, color, n) {
  for (let i = 0; i < n; i++) {
    G.particles.push({
      dist: r.dist, x: r.x, y: 40 + G.rng() * 60,
      vx: (G.rng() - 0.5) * 2.4, vy: 60 + G.rng() * 160,
      life: 0.7 + G.rng() * 0.5, color, size: 5 + G.rng() * 9,
    });
  }
}

function updateRacer(r, dt) {
  const track = G.track;
  const seg = segAt(track, r.dist);
  const speedPct = r.speed / MAX_SPEED;
  const maxNow = MAX_SPEED * (r.boostT > 0 ? 1.34 : 1) * (r.isPlayer ? 1 : r.driver.skill + 0.035);
  r.boostT = Math.max(0, r.boostT - dt);
  r.shieldT = Math.max(0, r.shieldT - dt);
  r.spinT = Math.max(0, r.spinT - dt);
  r.offroad = Math.abs(r.x) > 1;

  if (r.isPlayer) {
    const steer = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    const dx = dt * 2.05 * (0.35 + speedPct * 0.85);
    const drifting = (keys.ShiftLeft || keys.ShiftRight) && steer !== 0 && speedPct > 0.42;
    if (r.spinT <= 0 && !r.finished) {
      r.x += steer * dx * (drifting ? 1.45 : 1);
      const prevDrift = r.drift;
      r.drift = drifting ? clamp(r.drift + dt, 0, 1.4) : 0;
      if (!drifting && prevDrift > 0.55) { // release drift -> mini turbo
        r.boostT = Math.max(r.boostT, 0.55 + prevDrift * 0.5);
        snd.boost(); showMsg("DRIFT BOOST! 🔥", 1.2);
        r.drift = 0;
      }
      const gas = keys.ArrowUp || keys.KeyW;
      const brake = keys.ArrowDown || keys.KeyS;
      if (gas) r.speed += MAX_SPEED * 0.42 * dt;
      else r.speed -= MAX_SPEED * 0.16 * dt;
      if (brake) r.speed -= MAX_SPEED * 0.85 * dt;
    } else {
      r.speed -= MAX_SPEED * 0.5 * dt;
    }
    r.steerVis = lerp(r.steerVis || 0, steer, Math.min(1, dt * 10));
  } else {
    // AI: chase a wandering racing line, lift for sharp curves, use items
    const target = clamp(r.aiOffset + Math.sin(G.time * 0.35 + r.aiPhase) * 0.45
      - seg.curve * 0.16, -0.82, 0.82);
    const steerRate = dt * (1.1 + speedPct);
    r.x += clamp(target - r.x, -steerRate, steerRate);
    r.steerVis = clamp((target - r.x) * 2, -1, 1);
    // gentle rubber-banding keeps the pack honest but beatable
    const gap = progress(G.player) - progress(r);
    const band = clamp(gap / (SEG_LEN * 90), -0.045, 0.055);
    const curveLimit = MAX_SPEED * (1 - Math.min(0.34, Math.abs(seg.curve) * 0.052));
    const want = Math.min(maxNow * (1 + band), Math.max(curveLimit, MAX_SPEED * 0.62))
      * (r.boostT > 0 ? 1.3 : 1);
    if (r.spinT > 0 || r.finished) r.speed -= MAX_SPEED * 0.5 * dt;
    else r.speed += clamp(want - r.speed, -MAX_SPEED * 0.7 * dt, MAX_SPEED * 0.36 * dt);
    r.itemTimer -= dt;
    if (r.item && r.itemTimer <= 0) { useItem(r); r.itemTimer = 5 + G.rng() * 8; }
  }

  // centrifugal push + offroad drag + kart-to-kart bumps
  r.x -= seg.curve * speedPct * dt * CENTRIFUGAL * 1.9;
  if (r.offroad && r.speed > MAX_SPEED * 0.34)
    r.speed -= MAX_SPEED * 0.85 * dt;
  for (const o of G.racers) {
    if (o === r) continue;
    const dd = progress(o) - progress(r);
    if (Math.abs(dd) < SEG_LEN * 0.55 && Math.abs(o.x - r.x) < 0.30) {
      r.x += (r.x < o.x ? -1 : 1) * dt * 1.6;
      if (dd > 0 && r.speed > o.speed) r.speed = Math.max(o.speed * 0.96, r.speed - MAX_SPEED * dt);
    }
  }
  r.x = clamp(r.x, -2.3, 2.3);
  r.speed = clamp(r.speed, 0, MAX_SPEED * 1.38);

  const prevDist = r.dist;
  r.dist += r.speed * dt;
  // item boxes
  const nowSeg = segAt(track, r.dist);
  if (nowSeg.itemBox && !r.item && Math.abs(r.x) < 1.05 && r.speed > 0)
    grantItem(r);
  // traps
  for (const tr of G.traps) {
    if (tr.owner === r.idx && G.time - tr.born < 2.5) continue;
    if (tr.lap === r.lap && Math.abs(tr.dist - r.dist) < SEG_LEN * 0.4
        && Math.abs(tr.x - r.x) < 0.34 && r.spinT <= 0) {
      tr.dead = true; hitRacer(r, null);
      if (!r.isPlayer) showMsg(`${r.driver.name} HIT A STAR PEEL!`, 1.6);
    }
  }
  G.traps = G.traps.filter((tr) => !tr.dead && G.time - tr.born < 45);

  // lap crossing (start line at segment 6)
  const line = 6 * SEG_LEN;
  if (prevDist < line && r.dist >= line && r.speed > 0 && screen === "race") {
    if (r.lap >= 1 && G.time > 4) {
      const lapTime = G.time - r.lapStart;
      if (r.lapStart > 0 && (!r.bestLap || lapTime < r.bestLap)) r.bestLap = lapTime;
      r.lapStart = G.time;
    }
    if (r.lap >= G.def.laps) {
      if (!r.finished) {
        r.finished = true; r.finishTime = G.time;
        if (r.isPlayer) finishRace();
        else if (G.player.finished === false) showMsg(`${r.driver.name} FINISHED!`, 2);
      }
    } else {
      r.lap += 1;
      if (r.isPlayer) {
        snd.beep(true);
        showMsg(r.lap === G.def.laps ? "🏁 FINAL LAP!" : `LAP ${r.lap} / ${G.def.laps}`, 2.4);
      }
    }
  }
  if (r.dist >= track.length) { r.dist -= track.length; }
  if (r.dist < 0) r.dist += track.length;
}

function updateRanks() {
  const sorted = [...G.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return progress(b) - progress(a);
  });
  sorted.forEach((r, i) => { r.rank = i + 1; });
  return sorted;
}

function finishRace() {
  updateRanks();
  G.finalRank = G.player.rank;
  G.raceOver = true;
  snd.fanfare(); snd.stopEngine();
  setTimeout(() => { if (screen === "race") screen = "result"; }, shotMode ? 0 : 1600);
}

function updateRace(dt) {
  if (screen === "count") {
    const before = Math.ceil(G.countT);
    G.countT -= dt;
    const after = Math.ceil(G.countT);
    if (after !== before && after >= 0) snd.beep(after === 0);
    if (G.countT <= 0) { screen = "race"; G.time = 0; G.racers.forEach((r) => { r.lapStart = 0; }); }
    // revving on the grid
    G.racers.forEach((r) => { r.speed = 0; });
    return;
  }
  G.time += dt;
  for (const r of G.racers) updateRacer(r, dt);
  updateRanks();
  for (const p of G.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 420 * dt;
  }
  G.particles = G.particles.filter((p) => p.life > 0);
  const p = G.player;
  G.skyOff += segAt(G.track, p.dist).curve * (p.speed / MAX_SPEED) * dt * 26;
  G.hillOff += segAt(G.track, p.dist).curve * (p.speed / MAX_SPEED) * dt * 60;
  G.camShake = Math.max(0, G.camShake - dt * 1.6);
  snd.setEngine(p.speed / MAX_SPEED, screen === "race");
  // AI finishers after the player: freeze the board once everyone is home
  if (G.raceOver && G.racers.every((r) => r.finished) && screen === "race")
    screen = "result";
}

// ---- race rendering -------------------------------------------------------
function project(p, camX, camY, camZ) {
  const dz = Math.max(1, p.z - camZ);
  const scale = CAM_DEPTH / dz;
  return {
    scale,
    x: W / 2 + scale * (p.x - camX) * W / 2,
    y: H / 2 - scale * (p.y - camY) * H / 2,
    w: scale * ROAD_W * W / 2,
  };
}

function renderRace() {
  const { def, track, player } = G;
  drawBackdrop(ctx, W, H, def, G.skyOff, G.hillOff, G.time + titleT, SEED);
  const baseSeg = segAt(track, player.dist);
  const basePct = (player.dist % SEG_LEN) / SEG_LEN;
  const playerSeg = segAt(track, player.dist + PLAYER_Z);
  const playerPct = ((player.dist + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSeg.y1, playerSeg.y2, playerPct);
  const shakeX = G.camShake ? (Math.random() - 0.5) * 14 * G.camShake : 0;
  const shakeY = G.camShake ? (Math.random() - 0.5) * 10 * G.camShake : 0;

  // ground apron so the frame bottom is never sky-coloured
  ctx.fillStyle = def.ground[0];
  ctx.fillRect(0, H * 0.56, W, H * 0.44);
  let maxY = H, x = 0, dx = -(baseSeg.curve * basePct);
  const drawn = [];
  for (let n = -2; n < DRAW; n++) {
    const idx = baseSeg.index + n;
    const seg = track.segs[((idx % track.total) + track.total) % track.total];
    const zOff = idx < 0 ? -track.length : idx >= track.total ? track.length : 0;
    const fog = Math.pow(Math.max(0, n) / DRAW, 2) * FOG;
    const camZ = player.dist - PLAYER_Z;
    const p1 = project({ x: x - player.x * ROAD_W, y: seg.y1, z: seg.z1 + zOff },
      0, playerY + CAM_H, camZ);
    const p2 = project({ x: x + dx - player.x * ROAD_W, y: seg.y2, z: seg.z2 + zOff },
      0, playerY + CAM_H, camZ);
    x += dx; dx += seg.curve;
    seg._p1 = p1; seg._p2 = p2; seg._fog = fog; seg._clip = maxY;
    if (n > 3 && p2.y >= p1.y) { seg._skip = true; continue; } // hill crest hides it
    seg._skip = false;
    drawn.push(seg);
    maxY = Math.min(maxY, p1.y);
  }
  // paint far -> near
  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i], p1 = seg._p1, p2 = seg._p2, band = seg.band;
    // ground
    ctx.fillStyle = def.ground[band];
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    if (def.id === "sakura" && band === 0) { // mowed stripes sparkle
      ctx.fillStyle = "rgba(255,255,255,.05)";
      ctx.fillRect(0, p2.y, W, (p1.y - p2.y) / 2);
    }
    const r1 = p1.w * 0.14, r2 = p2.w * 0.14;
    // rumble strips
    poly(ctx, p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y, def.rumble[band]);
    poly(ctx, p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y, def.rumble[band]);
    // asphalt (chequered on the finish segment)
    if (seg.finish) {
      const cols = 8;
      for (let c = 0; c < cols; c++) {
        const xa1 = p1.x - p1.w + (2 * p1.w * c) / cols, xb1 = p1.x - p1.w + (2 * p1.w * (c + 1)) / cols;
        const xa2 = p2.x - p2.w + (2 * p2.w * c) / cols, xb2 = p2.x - p2.w + (2 * p2.w * (c + 1)) / cols;
        poly(ctx, xa1, p1.y, xb1, p1.y, xb2, p2.y, xa2, p2.y, (c + band) % 2 ? "#14161f" : "#f5f7ff");
      }
    } else {
      poly(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, def.road[band]);
      if (band === 0) { // lane dashes
        for (const laneX of [-0.34, 0.34]) {
          const lw1 = p1.w * 0.018, lw2 = p2.w * 0.018;
          poly(ctx, p1.x + laneX * p1.w - lw1, p1.y, p1.x + laneX * p1.w + lw1, p1.y,
            p2.x + laneX * p2.w + lw2, p2.y, p2.x + laneX * p2.w - lw2, p2.y, def.lane);
        }
      }
    }
    // fog wash
    if (seg._fog > 0.02) {
      ctx.fillStyle = `rgba(${def.id === "sakura" ? "207,238,255" : "43,17,96"},${Math.min(0.82, seg._fog / 6)})`;
      ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    }
  }
  // sprites + karts + boxes, far -> near, clipped by hill crests
  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i], p1 = seg._p1;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, seg._clip); ctx.clip();
    for (const spr of seg.sprites) {
      const sx = p1.x + spr.offset * p1.w;
      drawScenery(ctx, spr.kind, spr.kind === "banner" || spr.kind === "gantry" ? p1.x : sx,
        p1.y, p1.w, spr.scale, G.time + titleT, seg.index);
    }
    if (seg.itemBox) {
      for (let b = -2; b <= 2; b++) {
        const bx = p1.x + b * 0.42 * p1.w;
        const bob = Math.sin((G.time + titleT) * 3 + b) * p1.w * 0.03;
        const s = p1.w * 0.30;
        if (s > 5) {
          ctx.save(); ctx.translate(bx, p1.y - p1.w * 0.30 + bob);
          ctx.rotate(Math.sin((G.time + titleT) * 2.2 + b * 1.3) * 0.16);
          const g = ctx.createLinearGradient(0, -s / 2, 0, s / 2);
          g.addColorStop(0, "rgba(255,217,61,.96)"); g.addColorStop(1, "rgba(255,92,138,.96)");
          rr(ctx, -s / 2, -s / 2, s, s, s * 0.18, g, "rgba(255,255,255,.95)");
          text(ctx, "?", 0, s * 0.04, s * 0.62, "#ffffff");
          ctx.restore();
        }
      }
    }
    // traps on this segment
    for (const tr of G.traps) {
      if (segAt(track, tr.dist) === seg) {
        const tx = p1.x + tr.x * p1.w, s = p1.w * 0.34;
        if (s > 6) drawItemIcon(ctx, "peel", tx, p1.y - s * 0.32, s, G.time);
      }
    }
    // rival karts whose segment this is
    for (const r of G.racers) {
      if (r.isPlayer) continue;
      if (segAt(track, r.dist) !== seg) continue;
      const pct = (r.dist % SEG_LEN) / SEG_LEN;
      const kx = lerp(seg._p1.x, seg._p2.x, pct) + r.x * lerp(seg._p1.w, seg._p2.w, pct);
      const ky = lerp(seg._p1.y, seg._p2.y, pct);
      const kw = lerp(seg._p1.w, seg._p2.w, pct) * 0.55;
      const bounce = Math.sin((G.time + titleT) * 22 + r.idx * 3) * kw * 0.012 * (r.speed / MAX_SPEED);
      drawKart(ctx, kx, ky, kw, r.driver, {
        steer: r.steerVis || 0, bounce, boost: r.boostT > 0,
        shield: r.shieldT > 0, spin: r.spinT > 0 ? G.time : 0, number: r.idx + 1,
      });
      if (kw > 46) { // name tag
        rr(ctx, kx - 34, ky - kw * 1.22, 68, 19, 9, "rgba(20,10,50,.62)");
        text(ctx, r.driver.name, kx, ky - kw * 1.22 + 10, 12, "#ffffff");
      }
    }
    ctx.restore();
  }
  // particles (screen-space around their kart's segment projection)
  for (const p of G.particles) {
    const seg = segAt(track, p.dist);
    if (!seg._p1 || seg._skip) continue;
    const px = seg._p1.x + p.x * seg._p1.w;
    const py = seg._p1.y - p.y * seg._p1.scale * 2.2;
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(px, py, Math.max(1.5, p.size * seg._p1.scale * 900), 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // player kart, big in frame
  const speedPct = player.speed / MAX_SPEED;
  const kartW = 300;
  const kartX = W / 2 + shakeX + (player.steerVis || 0) * 26;
  const kartY = H - 26 + shakeY + Math.sin(titleT * 26) * 2.2 * speedPct
    + (player.offroad && speedPct > 0.2 ? Math.sin(titleT * 47) * 4 : 0);
  if (player.boostT > 0) { // speed lines
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 3; ctx.lineCap = "round";
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + titleT * 2;
      const r0 = 330 + (i % 3) * 60, r1 = r0 + 90;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r0, H * 0.55 + Math.sin(a) * r0 * 0.6);
      ctx.lineTo(W / 2 + Math.cos(a) * r1, H * 0.55 + Math.sin(a) * r1 * 0.6);
      ctx.stroke();
    }
  }
  drawKart(ctx, kartX, kartY, kartW, player.driver, {
    steer: player.steerVis || 0, boost: player.boostT > 0,
    shield: player.shieldT > 0, spin: player.spinT > 0 ? G.time : 0,
    number: player.idx + 1,
  });
  if (player.drift > 0.1) { // drift sparks
    ctx.fillStyle = player.drift > 0.55 ? "#ffb020" : "#7fd4ff";
    for (let i = 0; i < 10; i++) {
      const sx = kartX + (Math.random() - 0.5) * 260;
      ctx.beginPath(); ctx.arc(sx, kartY - Math.random() * 16, 3.4, 0, TAU); ctx.fill();
    }
  }
  drawHUD();
  if (screen === "count") drawCountdown();
}

function ordinal(n) { return n + (["th", "st", "nd", "rd"][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || "th"); }

function drawHUD() {
  const p = G.player;
  // position tower (left)
  const sorted = updateRanks();
  rr(ctx, 18, 16, 196, 8 * 27 + 34, 14, "rgba(18,8,44,.66)", "rgba(255,255,255,.22)");
  text(ctx, "POSITION", 116, 34, 13, "#ffd93d");
  sorted.forEach((r, i) => {
    const y = 58 + i * 27;
    if (r.isPlayer) rr(ctx, 26, y - 12, 180, 24, 8, "rgba(255,92,138,.85)");
    ctx.fillStyle = r.driver.kart;
    ctx.beginPath(); ctx.arc(48, y, 8, 0, TAU); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, `${i + 1}`, 68, y + 1, 15, "#ffffff", "left");
    text(ctx, r.driver.name + (r.isPlayer ? " (YOU)" : ""), 92, y + 1, 14,
      r.isPlayer ? "#ffffff" : "#e6defc", "left");
    if (r.finished) text(ctx, "🏁", 196, y + 1, 13, "#ffd93d", "right");
  });
  // big rank + lap (top centre)
  outlinedText(ctx, ordinal(p.rank), W / 2 - 66, 52, 54, p.rank === 1 ? "#ffd93d" : "#ffffff");
  text(ctx, `/ ${G.racers.length}`, W / 2 + 6, 62, 22, "rgba(255,255,255,.85)", "left");
  rr(ctx, W / 2 + 58, 26, 168, 52, 13, "rgba(18,8,44,.66)", "rgba(255,255,255,.22)");
  text(ctx, `LAP ${Math.min(p.lap, G.def.laps)} / ${G.def.laps}`, W / 2 + 142, 44, 20, "#ffffff");
  text(ctx, fmtTime(G.time), W / 2 + 142, 66, 15, "#9ff7ff");
  // item slot (top right)
  rr(ctx, W - 142, 16, 124, 124, 18, "rgba(18,8,44,.66)", p.item ? "#ffd93d" : "rgba(255,255,255,.22)");
  if (p.item) {
    drawItemIcon(ctx, p.item, W - 80, 72, 86, titleT);
    text(ctx, ITEM_INFO[p.item].name, W - 80, 126, 12.5, "#ffd93d");
  } else {
    text(ctx, "?", W - 80, 70, 52, "rgba(255,255,255,.35)");
    text(ctx, "ITEM", W - 80, 126, 12.5, "rgba(255,255,255,.6)");
  }
  // speedometer (bottom right)
  const kmh = Math.round((p.speed / MAX_SPEED) * 186);
  const cx = W - 118, cy = H - 104;
  ctx.fillStyle = "rgba(18,8,44,.66)";
  ctx.beginPath(); ctx.arc(cx, cy, 84, 0, TAU); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = 2; ctx.stroke();
  for (let i = 0; i <= 9; i++) {
    const a = Math.PI * 0.75 + (i / 9) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 8 ? "#ff5252" : "rgba(255,255,255,.75)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 66, cy + Math.sin(a) * 66);
    ctx.lineTo(cx + Math.cos(a) * 76, cy + Math.sin(a) * 76);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(p.speed / (MAX_SPEED * 1.38), 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = "#ff5c8a"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * 62, cy + Math.sin(na) * 62); ctx.stroke();
  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, TAU); ctx.fill();
  outlinedText(ctx, String(kmh), cx, cy + 40, 34, "#ffffff");
  text(ctx, "km/h", cx, cy + 64, 13, "#9ff7ff");
  if (p.boostT > 0) text(ctx, "⚡ BOOST", cx, cy - 96, 17, "#ffd93d");
  // minimap (bottom left): loop ribbon with racer dots
  drawMinimap(118, H - 108, 86);
  // centre message
  if (G.msg && G.time < G.msgUntil) {
    const a = clamp((G.msgUntil - G.time) / 0.4, 0, 1);
    ctx.globalAlpha = a;
    outlinedText(ctx, G.msg, W / 2, 148, 30, "#ffd93d");
    ctx.globalAlpha = 1;
  }
  if (p.offroad && p.speed > MAX_SPEED * 0.3)
    outlinedText(ctx, "OFF ROAD!", W / 2, H - 196, 26, "#ff9f1c");
  text(ctx, "↑ gas · ↓ brake · ←→ steer · SHIFT drift · SPACE item · P pause · M mute",
    W / 2, H - 14, 13, "rgba(255,255,255,.75)");
}

function drawMinimap(cx, cy, R) {
  const track = G.track;
  ctx.fillStyle = "rgba(18,8,44,.66)";
  ctx.beginPath(); ctx.arc(cx, cy, R + 12, 0, TAU); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = 2; ctx.stroke();
  // trace the loop by integrating curve headings
  const pts = [];
  let hx = 0, hy = 0, ang = -Math.PI / 2;
  for (let i = 0; i < track.total; i += 2) {
    pts.push([hx, hy]);
    ang += track.segs[i].curve * 0.058;
    hx += Math.cos(ang) * 2; hy += Math.sin(ang) * 2;
  }
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const [px, py] of pts) {
    minX = Math.min(minX, px); maxX = Math.max(maxX, px);
    minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  }
  const sc = (R * 1.7) / Math.max(maxX - minX, maxY - minY, 1);
  const map = ([px, py]) => [
    cx + (px - (minX + maxX) / 2) * sc,
    cy + (py - (minY + maxY) / 2) * sc,
  ];
  ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 7; ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach((pt, i) => { const [mx, my] = map(pt); i ? ctx.lineTo(mx, my) : ctx.moveTo(mx, my); });
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = "#3a3f52"; ctx.lineWidth = 4; ctx.stroke();
  const at = (r) => map(pts[((Math.floor(r.dist / SEG_LEN / 2) % pts.length) + pts.length) % pts.length]);
  for (const r of G.racers) {
    if (r.isPlayer) continue;
    const [mx, my] = at(r);
    ctx.fillStyle = r.driver.kart;
    ctx.beginPath(); ctx.arc(mx, my, 5, 0, TAU); ctx.fill();
  }
  const [px, py] = at(G.player);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(px, py, 7.5, 0, TAU); ctx.fill();
  ctx.fillStyle = G.player.driver.kart;
  ctx.beginPath(); ctx.arc(px, py, 5, 0, TAU); ctx.fill();
  text(ctx, G.def.name, cx, cy + R + 26, 12, "rgba(255,255,255,.8)");
}

function drawCountdown() {
  const n = Math.ceil(G.countT);
  const frac = G.countT - Math.floor(G.countT);
  ctx.fillStyle = "rgba(10,4,30,.28)"; ctx.fillRect(0, 0, W, H);
  // start lights
  for (let i = 0; i < 3; i++) {
    const on = n <= 3 - i;
    ctx.fillStyle = on ? "#ff3b3b" : "rgba(255,255,255,.25)";
    ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 74, 196, 27, 0, TAU); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = 4; ctx.stroke();
  }
  const label = n >= 1 ? String(n) : "GO!";
  const scale = 1 + (1 - frac) * 0.25;
  ctx.save(); ctx.translate(W / 2, 330); ctx.scale(scale, scale);
  outlinedText(ctx, label, 0, 0, 150, n >= 1 ? "#ffffff" : "#2fd6a3");
  ctx.restore();
  outlinedText(ctx, G.def.name, W / 2, 452, 34, "#ffd93d");
  text(ctx, `${G.def.laps} laps · 8 racers · grab ? boxes for items`, W / 2, 490, 19, "#ffffff");
}

// ---- title / garage -------------------------------------------------------
function renderTitle() {
  const def = TRACKS[menuTrack];
  drawBackdrop(ctx, W, H, def, titleT * 14, titleT * 30, titleT, SEED);
  // rolling road strip at the bottom for depth
  const horizon = H * 0.66;
  ctx.fillStyle = def.ground[0]; ctx.fillRect(0, horizon, W, H - horizon);
  poly(ctx, W * 0.30, H, W * 0.70, H, W * 0.545, horizon, W * 0.455, horizon, def.road[0]);
  poly(ctx, W * 0.30, H, W * 0.335, H, W * 0.462, horizon, W * 0.455, horizon, def.rumble[1]);
  poly(ctx, W * 0.70, H, W * 0.665, H, W * 0.538, horizon, W * 0.545, horizon, def.rumble[1]);
  for (let i = 0; i < 6; i++) {
    const t = ((i / 6) + (titleT * 0.55) % (1 / 6)) % 1;
    const y = horizon + Math.pow(t, 2.1) * (H - horizon);
    const wdt = 3 + t * 26;
    ctx.fillStyle = def.lane;
    ctx.fillRect(W / 2 - wdt / 2, y, wdt, 3 + t * 20);
  }
  // hero karts parade (behind the menu panels)
  const bob = Math.sin(titleT * 6) * 4;
  drawKart(ctx, W / 2 - 330, H - 36 + Math.sin(titleT * 6 + 2) * 3, 170,
    DRIVERS[(menuDriver + 3) % 8], { number: ((menuDriver + 3) % 8) + 1 });
  drawKart(ctx, W / 2 + 330, H - 36 + Math.sin(titleT * 6 + 4) * 3, 170,
    DRIVERS[(menuDriver + 5) % 8], { shield: true, number: ((menuDriver + 5) % 8) + 1 });
  drawKart(ctx, W / 2, H - 30 + bob, 252, DRIVERS[menuDriver],
    { steer: Math.sin(titleT * 1.4) * 0.6, boost: true, number: menuDriver + 1 });

  // logo
  const pulse = 1 + Math.sin(titleT * 2.4) * 0.015;
  ctx.save(); ctx.translate(W / 2, 108); ctx.scale(pulse, pulse); ctx.rotate(-0.02);
  outlinedText(ctx, "MOCHI", 0, -34, 92, "#ff5c8a");
  outlinedText(ctx, "GRAND PRIX", 0, 40, 92, "#ffd93d");
  ctx.restore();
  outlinedText(ctx, "★ TURBO KART RACING ★", W / 2, 196, 26, "#ffffff");

  // track cards
  TRACKS.forEach((tr, i) => {
    const x = W / 2 + (i - 1) * 330, y = 258;
    const sel = i === menuTrack;
    rr(ctx, x - 152, y, 304, 118, 16,
      sel ? "rgba(255,255,255,.94)" : "rgba(18,8,44,.62)",
      sel ? "#ffd93d" : "rgba(255,255,255,.25)");
    // mini sky swatch
    const g = ctx.createLinearGradient(x - 140, y + 12, x - 140, y + 62);
    g.addColorStop(0, tr.sky[0]); g.addColorStop(1, tr.sky[2]);
    rr(ctx, x - 140, y + 12, 280, 48, 10, g);
    ctx.fillStyle = tr.hillNear;
    ctx.beginPath();
    ctx.moveTo(x - 140, y + 60);
    ctx.quadraticCurveTo(x - 60, y + 26, x, y + 52);
    ctx.quadraticCurveTo(x + 70, y + 24, x + 140, y + 60);
    ctx.closePath(); ctx.fill();
    text(ctx, tr.name, x, y + 80, 19, sel ? "#2b1160" : "#ffffff");
    text(ctx, `${tr.sub} · ${tr.diff}`, x, y + 102, 13.5, sel ? "#6a5a9e" : "#cfc4f5");
  });
  // driver picker
  text(ctx, "◀  CHOOSE YOUR RACER  ▶", W / 2, 404, 16, "rgba(255,255,255,.9)");
  DRIVERS.forEach((d, i) => {
    const x = W / 2 + (i - 3.5) * 96, y = 452;
    const sel = i === menuDriver;
    if (sel) {
      ctx.fillStyle = "rgba(255,217,61,.9)";
      ctx.beginPath(); ctx.arc(x, y, 40, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = "rgba(18,8,44,.55)";
    ctx.beginPath(); ctx.arc(x, y, 36, 0, TAU); ctx.fill();
    drawKart(ctx, x, y + 30, 62, d, { number: i + 1 });
    text(ctx, d.name, x, y + 56, 13, sel ? "#ffd93d" : "#ffffff");
  });
  rr(ctx, W / 2 - 318, 522, 636, 78, 18, "rgba(18,8,44,.78)", "rgba(255,217,61,.65)");
  const blink = Math.sin(titleT * 4) > -0.2;
  if (blink) outlinedText(ctx, "PRESS ENTER TO RACE!", W / 2, 548, 34, "#2fd6a3");
  text(ctx, "←→ track · ↑↓ racer · ENTER start · in race: SHIFT drift-boost, SPACE item",
    W / 2, 584, 15, "rgba(255,255,255,.92)");
}

// ---- results / podium -----------------------------------------------------
function renderResult() {
  const def = G.def;
  drawBackdrop(ctx, W, H, def, G.skyOff, G.hillOff, titleT, SEED);
  ctx.fillStyle = "rgba(12,5,36,.45)"; ctx.fillRect(0, 0, W, H);
  // confetti
  const rng = makeRng(SEED * 31 + 7);
  const cols = ["#ff5c8a", "#ffd93d", "#2fd6a3", "#2f9df4", "#b18cff"];
  for (let i = 0; i < 110; i++) {
    const x = rng() * W;
    const y = ((rng() * H + titleT * (46 + rng() * 60)) % (H + 30)) - 15;
    ctx.save(); ctx.translate(x, y); ctx.rotate(titleT * 2 + i);
    ctx.fillStyle = cols[i % 5];
    ctx.fillRect(-5, -3, 10, 6);
    ctx.restore();
  }
  const sorted = updateRanks();
  const p = G.player;
  outlinedText(ctx, p.rank === 1 ? "🏆 CHAMPION!" : `FINISHED ${ordinal(p.rank)}!`,
    W / 2, 64, 58, p.rank === 1 ? "#ffd93d" : "#ffffff");
  text(ctx, `${def.name} · your time ${fmtTime(p.finishTime)} · best lap ${fmtTime(p.bestLap)}`,
    W / 2, 106, 19, "#e6defc");
  // podium: 2nd, 1st, 3rd
  const spots = [
    { r: sorted[1], x: W / 2 - 268, h: 128, label: "2nd", col: "#cfd6e4" },
    { r: sorted[0], x: W / 2, h: 176, label: "1st", col: "#ffd93d" },
    { r: sorted[2], x: W / 2 + 268, h: 96, label: "3rd", col: "#f0a35e" },
  ];
  for (const s of spots) {
    if (!s.r) continue;
    const baseY = 486;
    rr(ctx, s.x - 104, baseY - s.h, 208, s.h, 10, s.col);
    rr(ctx, s.x - 104, baseY - s.h, 208, 16, 8, shade(s.col.startsWith("#") ? s.col : "#ffd93d", -34));
    outlinedText(ctx, s.label, s.x, baseY - s.h / 2 + 8, 44, "#2b1160");
    drawKart(ctx, s.x, baseY - s.h - 6 + Math.sin(titleT * 5 + s.x) * 3, 168,
      s.r.driver, { number: s.r.idx + 1, boost: s.label === "1st" });
    outlinedText(ctx, s.r.driver.name + (s.r.isPlayer ? " ★YOU" : ""),
      s.x, baseY - s.h - 142, 24, "#ffffff");
    if (s.label === "1st") text(ctx, "👑", s.x, baseY - s.h - 182, 40, "#ffd93d");
  }
  // full classification
  rr(ctx, W / 2 - 330, 502, 660, 168, 16, "rgba(18,8,44,.72)", "rgba(255,255,255,.22)");
  sorted.forEach((r, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = W / 2 - 308 + col * 330, y = 530 + row * 36;
    if (r.isPlayer) rr(ctx, x - 8, y - 15, 316, 30, 8, "rgba(255,92,138,.8)");
    ctx.fillStyle = r.driver.kart;
    ctx.beginPath(); ctx.arc(x + 14, y, 9, 0, TAU); ctx.fill();
    text(ctx, `${i + 1}. ${r.driver.name}`, x + 34, y + 1, 17, "#ffffff", "left");
    text(ctx, r.finishTime ? fmtTime(r.finishTime) : "DNF", x + 300, y + 1, 15, "#9ff7ff", "right");
  });
  if (Math.sin(titleT * 4) > -0.2)
    outlinedText(ctx, "ENTER — RACE AGAIN · ESC — GARAGE", W / 2, 694, 22, "#2fd6a3");
}

// ---- flow / input ---------------------------------------------------------
let paused = false;
function startRace() {
  snd.ensure(); snd.startEngine();
  G = newRace(menuTrack, menuDriver, SEED);
  screen = "count"; paused = false;
}
addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code))
    e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  snd.ensure();
  if (screen === "title") {
    if (e.code === "ArrowLeft" || e.code === "KeyA") menuTrack = (menuTrack + 2) % 3;
    if (e.code === "ArrowRight" || e.code === "KeyD") menuTrack = (menuTrack + 1) % 3;
    if (e.code === "ArrowUp" || e.code === "KeyW") menuDriver = (menuDriver + 7) % 8;
    if (e.code === "ArrowDown" || e.code === "KeyS") menuDriver = (menuDriver + 1) % 8;
    if (e.code === "Enter" || e.code === "Space") startRace();
  } else if (screen === "race" || screen === "count") {
    if (e.code === "Space" && screen === "race") useItem(G.player);
    if (e.code === "KeyP") paused = !paused;
    if (e.code === "KeyM") snd.muted = !snd.muted;
    if (e.code === "KeyR") startRace();
    if (e.code === "Escape") { screen = "title"; snd.stopEngine(); }
  } else if (screen === "result") {
    if (e.code === "Enter" || e.code === "Space") startRace();
    if (e.code === "Escape") screen = "title";
  }
});
addEventListener("keyup", (e) => { keys[e.code] = false; });
cv.addEventListener("pointerdown", () => {
  snd.ensure();
  if (screen === "title") startRace();
  else if (screen === "race") useItem(G.player);
  else if (screen === "result") startRace();
});

// ---- deterministic stills (?shot=1..4) ------------------------------------
function setupShot(n) {
  shotMode = true;
  if (n === 1) { screen = "title"; menuTrack = 0; menuDriver = 0; titleT = 2.4; return; }
  if (n === 4) {
    G = newRace(0, 0, SEED);
    screen = "result"; titleT = 3.1;
    const times = [184.2, 179.8, 188.5, 191.0, 195.4, 199.9, 204.3, 210.7];
    G.racers.forEach((r, i) => {
      r.finished = true; r.finishTime = times[i]; r.lap = 3;
    });
    G.player.finishTime = 179.8; G.player.bestLap = 58.412;
    G.racers[1].finishTime = 184.2;
    updateRanks();
    return;
  }
  // 2 = sakura coast mid-race with item; 3 = neon night drift battle
  const trackIdx = n === 3 ? 1 : 0;
  menuTrack = trackIdx; menuDriver = 0;
  G = newRace(trackIdx, 0, SEED);
  screen = "race"; titleT = 5.2;
  const p = G.player;
  G.time = 74.36;
  p.lap = 2; p.dist = G.track.length * (n === 3 ? 0.46 : 0.38);
  p.x = n === 3 ? -0.28 : 0.18;
  p.speed = MAX_SPEED * (n === 3 ? 0.94 : 0.88);
  p.steerVis = n === 3 ? -0.85 : 0.35;
  p.drift = n === 3 ? 0.9 : 0;
  p.boostT = n === 3 ? 0 : 1.1;
  p.shieldT = n === 3 ? 4 : 0;
  p.item = n === 3 ? "bomb" : "soda";
  p.bestLap = 61.208; p.lapStart = 41.0;
  // pack the rivals around the player for a dense frame
  const gaps = [2.4, 4.2, 6.4, 9.0, 12.5, -7, 17];
  let gi = 0;
  for (const r of G.racers) {
    if (r.isPlayer) continue;
    r.lap = 2;
    r.dist = p.dist + gaps[gi] * SEG_LEN;
    r.x = [-0.55, 0.5, -0.2, 0.72, -0.75, 0.1, 0.35][gi];
    r.speed = MAX_SPEED * 0.9;
    r.steerVis = (gi % 3 - 1) * 0.5;
    if (gi === 1) r.boostT = 1;
    if (gi === 3) r.shieldT = 5;
    gi++;
  }
  G.traps.push({ dist: p.dist + SEG_LEN * 9, x: -0.3, lap: 2, owner: 3, born: 70 });
  updateRanks();
  // settle sky/hill offsets so the backdrop matches the curve
  G.skyOff = 120; G.hillOff = 260;
}

// ---- main loop ------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (shotMode) dt = 0;
  titleT += dt;
  if (!paused && (screen === "count" || screen === "race") && G) updateRace(dt);
  if (screen === "title") renderTitle();
  else if (screen === "result") renderResult();
  else if (G) renderRace();
  if (paused) {
    ctx.fillStyle = "rgba(10,4,30,.55)"; ctx.fillRect(0, 0, W, H);
    outlinedText(ctx, "PAUSED", W / 2, H / 2 - 20, 64, "#ffffff");
    text(ctx, "P resume · R restart · ESC garage", W / 2, H / 2 + 34, 19, "#e6defc");
  }
}
if (SHOT) setupShot(SHOT);
requestAnimationFrame(frame);

// Headless smoke-test hooks (also handy for curious players in devtools).
window.__mochi = {
  state: () => ({
    screen, paused,
    track: G ? G.def.id : TRACKS[menuTrack].id,
    time: G ? +G.time.toFixed(2) : 0,
    player: G ? {
      rank: G.player.rank, lap: G.player.lap,
      speedKmh: Math.round((G.player.speed / MAX_SPEED) * 186),
      dist: Math.round(G.player.dist), x: +G.player.x.toFixed(2),
      item: G.player.item, finished: G.player.finished,
      boost: G.player.boostT > 0, shield: G.player.shieldT > 0,
    } : null,
    ranks: G ? updateRanks().map((r) => r.driver.name) : [],
  }),
  start: (track = 0, driver = 0) => { menuTrack = track; menuDriver = driver; startRace(); },
  skipCountdown: () => { if (G) { G.countT = 0.01; } },
  giveItem: (kind) => { if (G) G.player.item = kind; },
  useItem: () => { if (G) useItem(G.player); },
  teleport: (frac) => { if (G) G.player.dist = G.track.length * frac; },
  setLap: (lap) => { if (G) G.player.lap = lap; },
  press: (code, down = true) => { keys[code] = down; },
};
