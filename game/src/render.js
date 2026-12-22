// All art is drawn with canvas paths — anime karts, scenery, HUD widgets.
// Nothing is loaded from disk or network.
import { clamp, TAU } from "./rng.js";

export function poly(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}
export function rr(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
export function text(ctx, str, x, y, size, color, align = "center", weight = 800, font = "") {
  ctx.font = `${weight} ${size}px ${font || '"Segoe UI",system-ui,sans-serif'}`;
  ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
export function outlinedText(ctx, str, x, y, size, fill, align = "center") {
  ctx.font = `900 ${size}px "Segoe UI",system-ui,sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = "rgba(30,10,60,.85)";
  ctx.lineJoin = "round"; ctx.strokeText(str, x, y);
  ctx.fillStyle = fill; ctx.fillText(str, x, y);
}

// ---- sky / backdrop -------------------------------------------------------
export function drawBackdrop(ctx, W, H, def, skyOff, hillOff, t, seed) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, def.sky[0]); g.addColorStop(0.55, def.sky[1]); g.addColorStop(1, def.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun / moon disc with glow
  const sx = W * 0.78 - (skyOff % W) * 0.12, sy = H * 0.16;
  const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 150);
  glow.addColorStop(0, def.sun); glow.addColorStop(0.35, def.sun + "aa"); glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow; ctx.fillRect(sx - 160, sy - 160, 320, 320);
  ctx.fillStyle = def.sun;
  ctx.beginPath(); ctx.arc(sx, sy, def.id === "neon" ? 34 : 42, 0, TAU); ctx.fill();
  if (def.id === "neon") { // crescent bite + stars
    ctx.fillStyle = def.sky[0];
    ctx.beginPath(); ctx.arc(sx + 16, sy - 8, 30, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.9)";
    for (let i = 0; i < 90; i++) {
      const x = ((i * 173 + seed * 31) % W), y = (i * 97) % (H * 0.42);
      const tw = 0.5 + 0.5 * Math.sin(t * 2 + i);
      ctx.globalAlpha = 0.35 + 0.6 * tw;
      ctx.fillRect(x, y, 2.2, 2.2);
    }
    ctx.globalAlpha = 1;
  }
  if (def.id === "aurora") { // aurora ribbons
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 32) {
        const y = 60 + band * 34 + Math.sin(x / 190 + t * 0.5 + band * 1.7) * 26;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ["rgba(80,255,190,.5)", "rgba(120,200,255,.38)", "rgba(255,140,220,.3)"][band];
      ctx.lineWidth = 20 - band * 4; ctx.lineCap = "round"; ctx.stroke();
    }
  }
  // clouds (parallax)
  ctx.fillStyle = def.id === "sakura" ? "rgba(255,255,255,.92)" : "rgba(255,255,255,.16)";
  for (let i = 0; i < 7; i++) {
    const cx = (((i * 331 - skyOff * 0.35) % (W + 360)) + W + 360) % (W + 360) - 180;
    const cy = 46 + (i % 3) * 52, s = 0.8 + (i % 4) * 0.22;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 74 * s, 24 * s, 0, 0, TAU);
    ctx.ellipse(cx + 44 * s, cy + 6, 52 * s, 18 * s, 0, 0, TAU);
    ctx.ellipse(cx - 48 * s, cy + 8, 46 * s, 16 * s, 0, 0, TAU);
    ctx.fill();
  }
  // far + near hill silhouettes
  const ridge = (off, base, amp, color, freq) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H * 0.62);
    for (let x = 0; x <= W; x += 24) {
      const y = base - Math.abs(Math.sin((x + off) / freq)) * amp
        - Math.sin((x + off) / (freq * 0.37)) * amp * 0.3;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H * 0.62); ctx.closePath(); ctx.fill();
  };
  ridge(hillOff * 0.4, H * 0.55, H * 0.17, def.hillFar, 340);
  if (def.id === "aurora") { // snow caps sparkle on far ridge
    ctx.fillStyle = "rgba(255,255,255,.85)";
    for (let i = 0; i < 26; i++) {
      const x = ((i * 211 - hillOff * 0.4) % (W + 80) + W + 80) % (W + 80) - 40;
      ctx.beginPath(); ctx.arc(x, H * 0.40 + (i % 5) * 9, 3, 0, TAU); ctx.fill();
    }
  }
  ridge(hillOff, H * 0.615, H * 0.10, def.hillNear, 230);
  if (def.id === "sakura") { // sea strip on the horizon
    ctx.fillStyle = def.water; ctx.fillRect(0, H * 0.585, W, H * 0.035);
    ctx.fillStyle = "rgba(255,255,255,.75)";
    for (let i = 0; i < 40; i++) {
      const x = ((i * 149 - hillOff * 1.4) % W + W) % W;
      ctx.fillRect(x, H * 0.592 + (i % 3) * 7, 26, 2.4);
    }
  }
}

// ---- roadside scenery (drawn at projected point, w = road half-width px) --
export function drawScenery(ctx, kind, x, y, w, scale, t, seedN) {
  const s = Math.min(w, 262) * scale;
  if (s < 2) return;
  if ((kind === "arch" || kind === "banner" || kind === "gantry") && w > 300) return;
  ctx.save(); ctx.translate(x, y);
  const u = s / 100; // unit: 100 = one road half-width
  switch (kind) {
    case "sakura": case "pine": case "pineSnow": {
      ctx.fillStyle = "#6b4632";
      ctx.fillRect(-3 * u, -34 * u, 6 * u, 34 * u);
      const blobs = kind === "sakura"
        ? [[0, -78, 34, "#ffb7d5"], [-26, -58, 24, "#ff9ec7"], [26, -58, 24, "#ffc9de"], [0, -52, 26, "#ff8fbc"]]
        : [[0, -96, 20], [-16, -66, 26], [16, -66, 26], [0, -44, 30]]
            .map(([bx, by, r]) => [bx, by, r, kind === "pineSnow" ? "#2e7d6b" : "#2f8f4e"]);
      for (const [bx, by, r, c] of blobs) {
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(bx * u, by * u, r * u, 0, TAU); ctx.fill();
      }
      if (kind === "pineSnow") {
        ctx.fillStyle = "rgba(255,255,255,.9)";
        ctx.beginPath(); ctx.arc(0, -104 * u, 13 * u, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(-14 * u, -74 * u, 11 * u, 0, TAU); ctx.fill();
      }
      if (kind === "sakura") { // drifting petals
        ctx.fillStyle = "rgba(255,183,213,.95)";
        for (let i = 0; i < 5; i++) {
          const px = Math.sin(t * 1.4 + seedN + i * 2.1) * 30 * u;
          const py = (-30 - ((t * 22 + i * 19 + seedN * 7) % 60)) * u;
          ctx.beginPath(); ctx.ellipse(px, py, 3.4 * u, 2 * u, t + i, 0, TAU); ctx.fill();
        }
      }
      break;
    }
    case "tower": {
      const hgt = (150 + (seedN % 5) * 34) * u, wid = 44 * u;
      ctx.fillStyle = ["#1d1440", "#251a52", "#170f38"][seedN % 3];
      ctx.fillRect(-wid / 2, -hgt, wid, hgt);
      ctx.fillStyle = seedN % 2 ? "#22e6ee" : "#ff5ca8";
      ctx.fillRect(-wid / 2, -hgt, wid, 3 * u);
      for (let r = 0; r < 9; r++) for (let c = 0; c < 3; c++) {
        const lit = ((seedN * 31 + r * 7 + c * 13) % 5) < 3;
        ctx.fillStyle = lit ? "rgba(255,224,130,.95)" : "rgba(120,140,220,.25)";
        ctx.fillRect(-wid / 2 + (6 + c * 13) * u, -hgt + (12 + r * 16) * u, 8 * u, 9 * u);
      }
      break;
    }
    case "neonSign": {
      ctx.fillStyle = "#2a2f45"; ctx.fillRect(-2.5 * u, -72 * u, 5 * u, 72 * u);
      const cols = ["#ff5ca8", "#22e6ee", "#ffd93d", "#7c5cff"];
      const c = cols[seedN % 4];
      rr(ctx, -30 * u, -108 * u, 60 * u, 38 * u, 7 * u, "rgba(10,6,32,.92)", c);
      text(ctx, ["RAMEN", "KART!", "MOCHI", "24H★"][seedN % 4], 0, -89 * u, 17 * u, c);
      break;
    }
    case "lamp": {
      ctx.fillStyle = "#3c4257"; ctx.fillRect(-2 * u, -64 * u, 4 * u, 64 * u);
      const gl = ctx.createRadialGradient(0, -68 * u, 1, 0, -68 * u, 26 * u);
      gl.addColorStop(0, "rgba(255,240,170,.95)"); gl.addColorStop(1, "transparent");
      ctx.fillStyle = gl; ctx.fillRect(-28 * u, -96 * u, 56 * u, 56 * u);
      ctx.fillStyle = "#fff3b0";
      ctx.beginPath(); ctx.arc(0, -68 * u, 6 * u, 0, TAU); ctx.fill();
      break;
    }
    case "sign": {
      ctx.fillStyle = "#5a4632"; ctx.fillRect(-2.5 * u, -46 * u, 5 * u, 46 * u);
      rr(ctx, -34 * u, -78 * u, 68 * u, 34 * u, 6 * u, "#fff7e6", "#e23b3b");
      text(ctx, ["GO! →", "★ GP ★", "TURBO", "MOCHI"][seedN % 4], 0, -61 * u, 16 * u, "#c22b4a");
      break;
    }
    case "balloon": {
      const bob = Math.sin(t * 1.2 + seedN) * 5 * u;
      ctx.strokeStyle = "rgba(60,40,90,.6)"; ctx.lineWidth = Math.max(1, 1.4 * u);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, (-84 + bob / u) * u); ctx.stroke();
      const cols = ["#ff5c8a", "#2f9df4", "#ffd93d", "#2fd6a3"];
      ctx.fillStyle = cols[seedN % 4];
      ctx.beginPath(); ctx.ellipse(0, -104 * u + bob, 21 * u, 26 * u, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.55)";
      ctx.beginPath(); ctx.ellipse(-7 * u, -114 * u + bob, 6 * u, 10 * u, -0.4, 0, TAU); ctx.fill();
      break;
    }
    case "crystal": {
      const cols = ["#7fe7ff", "#b18cff", "#7fffc9"];
      for (let i = -1; i <= 1; i++) {
        ctx.fillStyle = cols[(seedN + i + 3) % 3];
        ctx.globalAlpha = 0.88;
        ctx.beginPath();
        const bx = i * 15 * u, hh = (66 - Math.abs(i) * 20) * u;
        ctx.moveTo(bx - 9 * u, 0); ctx.lineTo(bx, -hh); ctx.lineTo(bx + 9 * u, 0);
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    }
    case "arch": case "banner": case "gantry": {
      // overhead structure spanning the road: x is road centre, w = half width
      const hw = w * 1.18, top = -w * 0.86;
      ctx.fillStyle = kind === "gantry" ? "#2b2f45" : "#3a2a6e";
      ctx.fillRect(-hw, top, w * 0.07, -top);
      ctx.fillRect(hw - w * 0.07, top, w * 0.07, -top);
      const grad = ctx.createLinearGradient(-hw, 0, hw, 0);
      grad.addColorStop(0, "#ff5c8a"); grad.addColorStop(0.5, "#ffd93d"); grad.addColorStop(1, "#2f9df4");
      ctx.fillStyle = grad;
      ctx.fillRect(-hw, top, hw * 2, w * 0.17);
      if (w > 60) {
        outlinedText(ctx, kind === "gantry" ? "★ MOCHI GRAND PRIX ★" : "TURBO ZONE",
          0, top + w * 0.085, w * 0.105, "#ffffff");
        // pennant flags under the beam
        for (let i = 0; i < 9; i++) {
          const fx = -hw + (i + 0.5) * (hw * 2 / 9);
          ctx.fillStyle = ["#ff5c8a", "#ffd93d", "#2fd6a3", "#2f9df4"][i % 4];
          ctx.beginPath();
          ctx.moveTo(fx - w * 0.05, top + w * 0.17);
          ctx.lineTo(fx + w * 0.05, top + w * 0.17);
          ctx.lineTo(fx, top + w * 0.30);
          ctx.closePath(); ctx.fill();
        }
      }
      break;
    }
    case "crowd": {
      // grandstand: tiered bench + rows of bobbing fans
      rr(ctx, -62 * u, -58 * u, 124 * u, 58 * u, 5 * u, "rgba(38,28,80,.88)");
      ctx.fillStyle = "#ff5c8a"; ctx.fillRect(-62 * u, -66 * u, 124 * u, 9 * u);
      const cols = ["#ffd93d", "#2f9df4", "#ff5c8a", "#2fd6a3", "#ffffff", "#ff9f1c"];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 11; c++) {
        const fx = (-52 + c * 10.4) * u;
        const fy = (-46 + r * 16 + Math.abs(Math.sin(t * 5 + c * 1.3 + r)) * -3.4) * u;
        ctx.fillStyle = cols[(c + r * 3 + seedN) % 6];
        ctx.beginPath(); ctx.arc(fx, fy, 4.4 * u, 0, TAU); ctx.fill();
        ctx.fillRect(fx - 4 * u, fy + 4 * u, 8 * u, 8 * u);
      }
      break;
    }
  }
  ctx.restore();
}

// ---- anime kart (rear 3/4 view), w = kart width px ------------------------
export function drawKart(ctx, x, y, w, driver, opts = {}) {
  const { steer = 0, bounce = 0, boost = false, shield = false, spin = 0, ghost = false } = opts;
  if (w < 4) return;
  ctx.save();
  ctx.translate(x, y + bounce);
  if (ghost) ctx.globalAlpha = 0.55;
  if (spin) ctx.rotate(Math.sin(spin * 14) * 0.5);
  ctx.rotate(steer * 0.06);
  const u = w / 100;
  // shadow
  ctx.fillStyle = "rgba(10,6,30,.35)";
  ctx.beginPath(); ctx.ellipse(0, 2 * u, 52 * u, 9 * u, 0, 0, TAU); ctx.fill();
  if (boost) { // flame cones
    for (const ex of [-26, 26]) {
      const fl = (34 + Math.sin(performance.now() / 28 + ex) * 12) * u;
      const fg = ctx.createLinearGradient(0, 0, 0, fl);
      fg.addColorStop(0, "#fff3b0"); fg.addColorStop(0.4, "#ff9f1c"); fg.addColorStop(1, "rgba(255,60,60,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo((ex - 8) * u, -8 * u); ctx.lineTo((ex + 8) * u, -8 * u); ctx.lineTo(ex * u, fl);
      ctx.closePath(); ctx.fill();
    }
  }
  // rear wheels
  for (const wx of [-44, 44]) {
    ctx.fillStyle = "#191c26";
    rr(ctx, (wx - 11) * u, -30 * u, 22 * u, 32 * u, 8 * u, "#191c26");
    ctx.fillStyle = "#e8ecf5";
    ctx.beginPath(); ctx.arc(wx * u, -14 * u, 6.5 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = driver.kart;
    ctx.beginPath(); ctx.arc(wx * u, -14 * u, 3 * u, 0, TAU); ctx.fill();
  }
  // body shell
  const body = ctx.createLinearGradient(0, -52 * u, 0, 0);
  body.addColorStop(0, driver.kart); body.addColorStop(1, shade(driver.kart, -46));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-46 * u, -6 * u);
  ctx.quadraticCurveTo(-48 * u, -34 * u, -30 * u, -40 * u);
  ctx.lineTo(30 * u, -40 * u);
  ctx.quadraticCurveTo(48 * u, -34 * u, 46 * u, -6 * u);
  ctx.quadraticCurveTo(0, 4 * u, -46 * u, -6 * u);
  ctx.fill();
  // white racing stripe + number roundel
  ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.fillRect(-7 * u, -40 * u, 14 * u, 34 * u);
  ctx.beginPath(); ctx.arc(0, -22 * u, 10 * u, 0, TAU); ctx.fill();
  text(ctx, String(opts.number ?? 1), 0, -21 * u, 13 * u, "#2b1160");
  // exhausts
  for (const ex of [-26, 26]) {
    ctx.fillStyle = "#9aa3b8";
    rr(ctx, (ex - 7) * u, -14 * u, 14 * u, 9 * u, 4 * u, "#9aa3b8");
    ctx.fillStyle = "#3c4257";
    ctx.beginPath(); ctx.ellipse(ex * u, -9 * u, 4.6 * u, 3 * u, 0, 0, TAU); ctx.fill();
  }
  // seat + driver torso
  rr(ctx, -20 * u, -62 * u, 40 * u, 30 * u, 9 * u, shade(driver.suit, -30));
  ctx.fillStyle = driver.suit;
  ctx.beginPath(); ctx.ellipse(0, -56 * u, 17 * u, 15 * u, 0, 0, TAU); ctx.fill();
  // arms to wheel
  ctx.strokeStyle = driver.suit; ctx.lineWidth = 8 * u; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-14 * u, -58 * u); ctx.lineTo(-11 * u, -44 * u); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(14 * u, -58 * u); ctx.lineTo(11 * u, -44 * u); ctx.stroke();
  // steering wheel
  ctx.strokeStyle = "#23263a"; ctx.lineWidth = 4.5 * u;
  ctx.beginPath(); ctx.ellipse(0, -43 * u, 13 * u, 8 * u, 0, 0, TAU); ctx.stroke();
  // head: skin, anime hair mass, twin tails / cap tuft, face hint
  ctx.fillStyle = driver.skin;
  ctx.beginPath(); ctx.arc(0, -76 * u, 15 * u, 0, TAU); ctx.fill();
  ctx.fillStyle = driver.hair;
  ctx.beginPath(); ctx.arc(0, -80 * u, 16.5 * u, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -84 * u, 16 * u, 11 * u, 0, Math.PI, TAU); ctx.fill();
  for (const sgn of [-1, 1]) { // side locks swinging with steer
    ctx.beginPath();
    ctx.ellipse((sgn * 16 - steer * 4) * u, -66 * u, 6 * u, 14 * u, sgn * 0.25, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath(); // ahoge cowlick
  ctx.ellipse(3 * u, -97 * u, 3 * u, 8 * u, 0.5, 0, TAU); ctx.fill();
  // hair shine + ribbon bow (rear view: hair is the face)
  ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 3.4 * u; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(0, -79 * u, 11.5 * u, Math.PI * 1.15, Math.PI * 1.65); ctx.stroke();
  ctx.fillStyle = driver.suit;
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse((sgn * 8) * u, -93 * u, 8 * u, 5 * u, sgn * 0.55, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, -93 * u, 3.6 * u, 0, TAU); ctx.fill();
  if (shield) {
    ctx.strokeStyle = "rgba(120,230,255,.9)"; ctx.lineWidth = Math.max(1.5, 3 * u);
    ctx.fillStyle = "rgba(120,230,255,.16)";
    ctx.beginPath(); ctx.ellipse(0, -46 * u, 58 * u, 56 * u, 0, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.8)";
    ctx.beginPath(); ctx.arc(0, -46 * u, 52 * u, -2.4, -1.4); ctx.stroke();
  }
  ctx.restore();
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255);
  const g = clamp(((n >> 8) & 255) + amt, 0, 255);
  const b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

// Item icons drawn inside HUD slot / floating boxes.
export function drawItemIcon(ctx, kind, x, y, s, t) {
  ctx.save(); ctx.translate(x, y);
  const u = s / 100;
  if (kind === "soda") { // Turbo Soda can
    rr(ctx, -26 * u, -42 * u, 52 * u, 84 * u, 10 * u, "#ff5252");
    ctx.fillStyle = "#ffd93d"; ctx.fillRect(-26 * u, -12 * u, 52 * u, 24 * u);
    text(ctx, "⚡", 0, 1 * u, 34 * u, "#c22b2b");
    ctx.fillStyle = "#cfd6e4"; ctx.fillRect(-20 * u, -48 * u, 40 * u, 9 * u);
  } else if (kind === "shield") { // Bubble Shield
    const g = ctx.createRadialGradient(-14 * u, -16 * u, 4, 0, 0, 46 * u);
    g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(0.5, "rgba(140,225,255,.55)");
    g.addColorStop(1, "rgba(80,160,255,.25)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 44 * u, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#7fd4ff"; ctx.lineWidth = 4 * u; ctx.stroke();
    text(ctx, "★", 0, 2 * u, 36 * u, "#ffffff");
  } else if (kind === "peel") { // Star Peel trap
    ctx.fillStyle = "#ffd93d";
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate((i - 1) * 0.7);
      ctx.beginPath(); ctx.ellipse(0, -26 * u, 11 * u, 30 * u, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = "#8a5a2a"; ctx.fillRect(-4 * u, -8 * u, 8 * u, 16 * u);
  } else if (kind === "bomb") { // Star Bomb
    ctx.fillStyle = "#2b2f45";
    ctx.beginPath(); ctx.arc(0, 8 * u, 36 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = "#ffd93d";
    text(ctx, "★", 0, 10 * u, 40 * u, "#ffd93d");
    ctx.strokeStyle = "#8a5a2a"; ctx.lineWidth = 5 * u;
    ctx.beginPath(); ctx.moveTo(0, -26 * u);
    ctx.quadraticCurveTo(14 * u, -44 * u, 26 * u, -40 * u); ctx.stroke();
    const sp = 6 + Math.sin(t * 18) * 3;
    ctx.fillStyle = "#ff9f1c";
    ctx.beginPath(); ctx.arc(28 * u, -40 * u, sp * u, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

export const ITEM_INFO = {
  soda:   { name: "TURBO SODA",   desc: "Instant boost!" },
  shield: { name: "BUBBLE SHIELD", desc: "Blocks one hit" },
  peel:   { name: "STAR PEEL",    desc: "Drop a spin trap" },
  bomb:   { name: "STAR BOMB",    desc: "Blast the kart ahead" },
};
