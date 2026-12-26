// Last Mile: Lantern Row — an open-world courier game in one dense district.
// Walk, drive, deliver, race checkpoints, and lose the police, all in a
// rain-soaked night-market district crossed on foot or by vehicle.

import {
  WORLD, AVENUES, STREETS, ROAD_HALF, buildBuildings, buildStalls,
  LANDMARKS, PARKED_CARS, MISSIONS, CHECKPOINTS, onRoad,
} from "./world.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- state ----------
const buildings = buildBuildings();
const stalls = buildStalls();
const keys = new Set();
let mode = "title"; // title | play | map | win
let time = 0, cash = 0, health = 100, wanted = 0, heatTimer = 0;
let missionIdx = 0, stage = 0, missionTimer = 0, message = "", messageT = 0;
let shake = 0, bell = 0;

const player = { x: 1060, y: 700, vx: 0, vy: 0, angle: -Math.PI / 2, walk: 0, inCar: null, parcel: false };
const cars = PARKED_CARS.map((c) => ({ ...c, vx: 0, vy: 0, speed: 0, parked: true }));
// Traffic: lane-following cars on avenues and streets.
const traffic = [];
for (let i = 0; i < 14; i++) {
  const vertical = i % 2 === 0;
  traffic.push({
    vertical, lane: vertical ? AVENUES[i % AVENUES.length] : STREETS[i % STREETS.length],
    pos: 200 + i * 170, dir: i % 4 < 2 ? 1 : -1, speed: 95 + (i % 5) * 22,
    color: ["#4a90d9", "#d94a6b", "#53b06a", "#c9c9c9", "#e8a34c"][i % 5],
  });
}
// Pedestrians stroll the sidewalks and scatter from fast cars.
const peds = [];
for (let i = 0; i < 26; i++) {
  peds.push({
    x: AVENUES[i % AVENUES.length] + (i % 2 ? 74 : -74),
    y: 180 + ((i * 137) % 1350), dir: i % 2 ? 1 : -1,
    speed: 26 + (i % 4) * 8, color: ["#ffd166", "#5ee7df", "#ff8f6b", "#a7e08b", "#f2a7ff"][i % 5],
    phase: i * 1.7,
  });
}
const police = [];
function spawnPolice(n) {
  police.length = 0;
  for (let i = 0; i < n; i++) {
    police.push({
      x: player.x + (i % 2 ? 520 : -520), y: player.y + (i < 2 ? -420 : 420),
      angle: 0, speed: 0, seen: 0,
    });
  }
}

function objective() {
  if (missionIdx === 0) {
    if (stage === 0) return { x: 1920, y: 1240, label: "Pick up the parcel at Courier Depot" };
    if (stage === 1) return { x: 840, y: 560, label: "Drive the parcel to Clocktower Market" };
    return { x: 840, y: 430, label: "Carry the parcel through the stalls to the clocktower door" };
  }
  if (missionIdx === 1) {
    const c = CHECKPOINTS[Math.min(stage, CHECKPOINTS.length - 1)];
    return { x: c.x, y: c.y, label: `Checkpoint ${Math.min(stage + 1, 6)}/6 — beat the market bell` };
  }
  if (missionIdx === 2) return { x: 2280, y: 1000, label: "Reach the Canal Gate with no police watching" };
  return { x: 840, y: 470, label: "Lantern Row is yours, courier" };
}
function say(text) { message = text; messageT = 4; }
function addWanted(n, why) {
  if (wanted === 0 && n > 0) spawnPolice(2);
  wanted = clamp(wanted + n, 0, 5);
  heatTimer = 14;
  if (why) say(why);
}

// ---------- audio: synthesized rain, engine, chimes ----------
let audio = null, engineOsc = null, engineGain = null;
function startAudio() {
  if (audio) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audio.createOscillator(); engineGain = audio.createGain();
    engineOsc.type = "sawtooth"; engineOsc.frequency.value = 55; engineGain.gain.value = 0;
    const filter = audio.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(audio.destination); engineOsc.start();
  } catch { audio = null; }
}
function beep(freq, dur = 0.14, gain = 0.08, type = "sine") {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
}
function chime() { beep(880, 0.16); setTimeout(() => beep(1318, 0.22), 110); }
function siren() { beep(720, 0.18, 0.05, "triangle"); setTimeout(() => beep(960, 0.18, 0.05, "triangle"), 180); }

// ---------- collision ----------
function collide(p, r) {
  p.x = clamp(p.x, 40, WORLD.w - 40); p.y = clamp(p.y, 40, WORLD.h - 40);
  for (const b of buildings) {
    const nx = clamp(p.x, b.x, b.x + b.w), ny = clamp(p.y, b.y, b.y + b.h);
    const dx = p.x - nx, dy = p.y - ny, d2 = dx * dx + dy * dy;
    if (d2 < r * r && d2 > 0.01) {
      const d = Math.sqrt(d2);
      p.x = nx + (dx / d) * r; p.y = ny + (dy / d) * r;
      return true;
    }
    if (d2 <= 0.01) { p.y = b.y - r; return true; }
  }
  return false;
}

// ---------- update: walking, driving, traffic, police, missions ----------
function nearestCar() {
  let best = null, bd = 92;
  for (const c of cars) { const d = dist(player, c); if (d < bd) { bd = d; best = c; } }
  return best;
}
function toggleCar() {
  if (player.inCar) {
    const c = player.inCar;
    player.x = c.x + Math.cos(c.angle + Math.PI / 2) * 44;
    player.y = c.y + Math.sin(c.angle + Math.PI / 2) * 44;
    player.inCar = null; c.parked = true; c.speed = 0;
    say("On foot. Alleys and arcades are yours now.");
    beep(330, 0.1);
  } else {
    const c = nearestCar();
    if (c) {
      player.inCar = c; c.parked = false;
      say(`Driving the ${c.kind}. WASD to drive, E to step out.`);
      beep(440, 0.1);
    }
  }
}

function updatePlayer(dt) {
  const up = keys.has("w") || keys.has("arrowup"), down = keys.has("s") || keys.has("arrowdown");
  const left = keys.has("a") || keys.has("arrowleft"), right = keys.has("d") || keys.has("arrowright");
  if (player.inCar) {
    const c = player.inCar;
    const accel = up ? 300 : down ? -210 : 0;
    c.speed += accel * dt;
    c.speed -= c.speed * 0.85 * dt;
    c.speed = clamp(c.speed, -150, c.top);
    if (Math.abs(c.speed) > 8) {
      const steer = (left ? -1 : 0) + (right ? 1 : 0);
      c.angle += steer * c.grip * dt * clamp(Math.abs(c.speed) / 190, 0, 1) * Math.sign(c.speed);
    }
    c.x += Math.cos(c.angle) * c.speed * dt;
    c.y += Math.sin(c.angle) * c.speed * dt;
    const before = c.speed;
    if (collide(c, 34) && Math.abs(before) > 150) {
      c.speed *= 0.35; shake = 7; health = clamp(health - 4, 1, 100);
      addWanted(1, "Crash! Police are coming.");
      beep(90, 0.25, 0.14, "square");
    }
    player.x = c.x; player.y = c.y; player.angle = c.angle;
    // Reckless driving near pedestrians draws heat.
    if (Math.abs(c.speed) > 250) {
      for (const p of peds) if (dist(c, p) < 70 && Math.random() < dt * 0.5) addWanted(1, "Near miss! Witnesses called it in.");
    }
    if (engineGain) {
      engineGain.gain.value = 0.035;
      engineOsc.frequency.value = 52 + Math.abs(c.speed) * 0.32;
    }
  } else {
    const run = keys.has("shift") ? 1.65 : 1;
    let dx = (right ? 1 : 0) - (left ? 1 : 0), dy = (down ? 1 : 0) - (up ? 1 : 0);
    const len = Math.hypot(dx, dy) || 1;
    player.x += (dx / len) * 205 * run * dt * (dx || dy ? 1 : 0);
    player.y += (dy / len) * 205 * run * dt * (dx || dy ? 1 : 0);
    if (dx || dy) { player.angle = Math.atan2(dy, dx); player.walk += dt * (run > 1 ? 13 : 9); }
    collide(player, 17);
    if (engineGain) engineGain.gain.value = 0;
  }
}

function updateWorld(dt) {
  for (const t of traffic) {
    t.pos += t.dir * t.speed * dt;
    const limit = t.vertical ? WORLD.h - 90 : WORLD.w - 90;
    if (t.pos > limit) { t.pos = limit; t.dir = -1; }
    if (t.pos < 90) { t.pos = 90; t.dir = 1; }
    t.x = t.vertical ? t.lane + t.dir * 27 : t.pos;
    t.y = t.vertical ? t.pos : t.lane + t.dir * 27;
    // Traffic bumps: a hard hit costs health and draws heat.
    if (player.inCar && dist(player, t) < 58 && Math.abs(player.inCar.speed) > 130) {
      player.inCar.speed *= 0.4; shake = 8; health = clamp(health - 6, 1, 100);
      addWanted(1, "You hit traffic! Police inbound.");
      beep(80, 0.3, 0.15, "square");
    }
  }
  for (const p of peds) {
    p.y += p.dir * p.speed * dt;
    if (p.y > WORLD.h - 80) p.dir = -1;
    if (p.y < 80) p.dir = 1;
    if (player.inCar && Math.abs(player.inCar.speed) > 120 && dist(player, p) < 95) {
      p.x += (p.x < player.x ? -1 : 1) * 130 * dt; // scatter
    }
  }
  // Police chase the player; losing line of sight cools the heat.
  let anySees = false;
  for (const cop of police) {
    const d = dist(cop, player);
    const sees = d < 560;
    if (sees) { anySees = true; cop.seen = 2.5; } else cop.seen = Math.max(0, cop.seen - dt);
    const targetAngle = Math.atan2(player.y - cop.y, player.x - cop.x);
    let diff = targetAngle - cop.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    cop.angle += clamp(diff, -2.4 * dt, 2.4 * dt);
    const top = player.inCar ? 355 : 250;
    cop.speed = lerp(cop.speed, d > 74 ? top : 0, dt * 1.6);
    cop.x += Math.cos(cop.angle) * cop.speed * dt;
    cop.y += Math.sin(cop.angle) * cop.speed * dt;
    collide(cop, 32);
    if (d < 66 && wanted > 0) {
      health = clamp(health - 9 * dt, 1, 100); shake = Math.max(shake, 3);
      if (health <= 1) { health = 55; wanted = 0; police.length = 0; player.x = 1060; player.y = 700; player.inCar = null; say("You woke up at the depot. The parcel survived; your pride did not."); }
    }
  }
  if (wanted > 0) {
    if (anySees) heatTimer = 14;
    else {
      heatTimer -= dt;
      if (heatTimer <= 0) { wanted = Math.max(0, wanted - 1); heatTimer = 10; if (wanted === 0) { police.length = 0; say("Heat cleared. Lantern Row forgets fast."); chime(); } }
    }
    if (Math.random() < dt * 0.35) siren();
  }
}

function completeMission() {
  cash += MISSIONS[missionIdx].cash;
  chime(); bell = 1;
  say(`${MISSIONS[missionIdx].title} complete. +$${MISSIONS[missionIdx].cash}`);
  missionIdx++; stage = 0; missionTimer = 0;
  if (missionIdx === 2) { addWanted(2, "Mission 3: the lights are already on you. Run."); }
  if (missionIdx >= MISSIONS.length) mode = "win";
}

function updateMissions(dt) {
  missionTimer += dt;
  const o = objective();
  const near = dist(player, o) < 78;
  if (missionIdx === 0) {
    if (stage === 0 && near && !player.inCar) { stage = 1; player.parcel = true; say("Parcel in hand. Get it to Clocktower Market — a car helps."); chime(); }
    else if (stage === 1 && near) { stage = 2; say("Market reached. Step out and carry it through the stalls."); }
    else if (stage === 2 && near && !player.inCar) { player.parcel = false; completeMission(); }
  } else if (missionIdx === 1) {
    if (near && player.inCar) {
      stage++; beep(990, 0.15);
      if (stage >= CHECKPOINTS.length) completeMission();
      else say(`Checkpoint ${stage}/6. Keep rolling.`);
    }
    if (missionTimer > 150 && mode === "play") { missionTimer = 0; stage = 0; say("The bell rang. Six Lanterns restarts — traffic forgives, clocks do not."); }
  } else if (missionIdx === 2) {
    if (near && wanted === 0 && !player.inCar) completeMission();
    else if (near && wanted > 0 && messageT <= 0) say("Police can still see you. Break line of sight first.");
  }
}

// ---------- rendering: wet streets, lanterns, landmarks, HUD, minimap ----------
function camera() {
  return {
    x: clamp(player.x - W / 2, 0, WORLD.w - W),
    y: clamp(player.y - H / 2, 0, WORLD.h - H),
  };
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawCar(x, y, angle, color, label, policeCar = false) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = "rgba(0,0,0,.4)"; roundRect(-34, -16, 74, 38, 12); ctx.fill();
  ctx.fillStyle = policeCar ? "#eef2f5" : color; roundRect(-38, -20, 76, 40, 13); ctx.fill();
  ctx.fillStyle = policeCar ? "#17365d" : "rgba(255,255,255,.28)"; roundRect(-14, -16, 34, 32, 8); ctx.fill();
  ctx.fillStyle = "#10222e"; roundRect(-8, -13, 22, 26, 6); ctx.fill();
  ctx.fillStyle = "#ffe9a8";
  ctx.beginPath(); ctx.arc(37, -13, 5, 0, 7); ctx.arc(37, 13, 5, 0, 7); ctx.fill();
  // Headlight cone on wet asphalt.
  const grad = ctx.createLinearGradient(38, 0, 150, 0);
  grad.addColorStop(0, "rgba(255,233,168,.30)"); grad.addColorStop(1, "rgba(255,233,168,0)");
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.moveTo(38, -14); ctx.lineTo(150, -42); ctx.lineTo(150, 42); ctx.lineTo(38, 14); ctx.closePath(); ctx.fill();
  if (policeCar) {
    const flash = Math.floor(time * 6) % 2 === 0;
    ctx.fillStyle = flash ? "#ff3b30" : "#7a1712"; ctx.beginPath(); ctx.arc(2, -9, 8, 0, 7); ctx.fill();
    ctx.fillStyle = flash ? "#17365d" : "#2e7bff"; ctx.beginPath(); ctx.arc(2, 9, 8, 0, 7); ctx.fill();
    ctx.fillStyle = "#17365d"; ctx.font = "bold 11px Verdana"; ctx.textAlign = "center";
    ctx.fillText("POLICE", -22, 4);
  }
  ctx.restore();
  if (label) {
    ctx.fillStyle = "rgba(4,16,24,.72)"; roundRect(x - 52, y - 52, 104, 20, 8); ctx.fill();
    ctx.fillStyle = "#ffe9a8"; ctx.font = "bold 12px Verdana"; ctx.textAlign = "center";
    ctx.fillText(label, x, y - 38);
  }
}
function drawPerson(x, y, angle, color, walk, parcel = false, isPlayer = false) {
  const bob = Math.sin(walk) * 3;
  ctx.save(); ctx.translate(x, y + bob * 0.3);
  ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.beginPath(); ctx.ellipse(0, 16, 16, 6, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = "#1c2b36"; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 4); ctx.lineTo(Math.sin(walk) * 10, 17);
  ctx.moveTo(0, 4); ctx.lineTo(-Math.sin(walk) * 10, 17); ctx.stroke();
  ctx.fillStyle = color; roundRect(-11, -14, 22, 24, 8); ctx.fill();
  ctx.fillStyle = "#f2c49b"; ctx.beginPath(); ctx.arc(0, -22, 10, 0, 7); ctx.fill();
  ctx.fillStyle = isPlayer ? "#e4572e" : "#22384a";
  ctx.beginPath(); ctx.arc(0, -25, 10, Math.PI, 0); ctx.fill();
  ctx.fillRect(-11, -26, 22, 4);
  if (parcel) {
    ctx.fillStyle = "#c98d4b"; roundRect(10, -8, 20, 16, 3); ctx.fill();
    ctx.strokeStyle = "#8a5a24"; ctx.lineWidth = 2; ctx.strokeRect(10, -8, 20, 16);
    ctx.beginPath(); ctx.moveTo(20, -8); ctx.lineTo(20, 8); ctx.stroke();
  }
  ctx.restore();
  if (isPlayer) {
    ctx.fillStyle = "#ffd166"; ctx.font = "bold 13px Verdana"; ctx.textAlign = "center";
    ctx.fillText("▼ YOU · COURIER", x, y - 46);
  }
}

function drawWorld(cam) {
  // Ground: teal-wet district base.
  ctx.fillStyle = "#173b3a"; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(-cam.x + (shake ? (Math.random() - 0.5) * shake : 0), -cam.y);
  // Canal along the east edge.
  ctx.fillStyle = "#0d4d63"; ctx.fillRect(2360, 0, 160, WORLD.h);
  ctx.strokeStyle = "rgba(94,231,223,.5)"; ctx.lineWidth = 3;
  for (let y = 60; y < WORLD.h; y += 90) {
    ctx.beginPath(); ctx.moveTo(2380, y + Math.sin(time * 2 + y) * 5);
    ctx.quadraticCurveTo(2440, y + 18, 2500, y); ctx.stroke();
  }
  ctx.fillStyle = "#bfefff"; ctx.font = "bold 20px Verdana"; ctx.textAlign = "center";
  ctx.save(); ctx.translate(2445, 840); ctx.rotate(Math.PI / 2); ctx.fillText("LANTERN CANAL", 0, 0); ctx.restore();
  // Roads.
  ctx.fillStyle = "#22384a";
  for (const a of AVENUES) ctx.fillRect(a - ROAD_HALF, 0, ROAD_HALF * 2, WORLD.h);
  for (const s of STREETS) ctx.fillRect(0, s - ROAD_HALF, WORLD.w, ROAD_HALF * 2);
  // Wet reflections + lane dashes.
  ctx.fillStyle = "rgba(94,231,223,.10)";
  for (const a of AVENUES) ctx.fillRect(a - ROAD_HALF + 8, 0, 16, WORLD.h);
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4; ctx.setLineDash([26, 24]);
  for (const a of AVENUES) { ctx.beginPath(); ctx.moveTo(a, 0); ctx.lineTo(a, WORLD.h); ctx.stroke(); }
  for (const s of STREETS) { ctx.beginPath(); ctx.moveTo(0, s); ctx.lineTo(WORLD.w, s); ctx.stroke(); }
  ctx.setLineDash([]);
  const o = objective();
  // Buildings with lit windows and shop signs.
  for (const b of buildings) {
    if (b.x + b.w < cam.x || b.x > cam.x + W || b.y + b.h < cam.y || b.y > cam.y + H) continue;
    ctx.fillStyle = "rgba(0,0,0,.45)"; roundRect(b.x + 8, b.y + 12, b.w, b.h, 12); ctx.fill();
    ctx.fillStyle = b.wall; roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.10)"; roundRect(b.x + 10, b.y + 10, b.w - 20, 26, 8); ctx.fill();
    for (let wy = b.y + 52; wy < b.y + b.h - 24; wy += 42) {
      for (let wx = b.x + 18; wx < b.x + b.w - 22; wx += 40) {
        const lit = ((wx * 7 + wy * 13 + b.seed) % 5) !== 0;
        ctx.fillStyle = lit ? "rgba(255,209,102,.92)" : "rgba(16,34,46,.8)";
        ctx.fillRect(wx, wy, 22, 26);
      }
    }
    ctx.fillStyle = b.sign; roundRect(b.x + 12, b.y + b.h - 34, Math.min(b.w - 24, 210), 24, 7); ctx.fill();
    ctx.fillStyle = "#14232f"; ctx.font = "bold 14px Verdana"; ctx.textAlign = "left";
    ctx.fillText(b.name.toUpperCase(), b.x + 20, b.y + b.h - 17);
  }
  // Market stalls with lantern strings.
  for (const s of stalls) {
    ctx.fillStyle = "#5c3327"; roundRect(s.x - 42, s.y - 26, 84, 52, 8); ctx.fill();
    ctx.fillStyle = s.hue; ctx.beginPath();
    ctx.moveTo(s.x - 50, s.y - 24); ctx.lineTo(s.x, s.y - 52); ctx.lineTo(s.x + 50, s.y - 24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#14232f"; ctx.font = "bold 13px Verdana"; ctx.textAlign = "center";
    ctx.fillText(s.label, s.x, s.y + 6);
    for (let i = -2; i <= 2; i++) {
      const glow = ctx.createRadialGradient(s.x + i * 20, s.y - 38, 2, s.x + i * 20, s.y - 38, 26);
      glow.addColorStop(0, "rgba(255,209,102,.95)"); glow.addColorStop(1, "rgba(255,209,102,0)");
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(s.x + i * 20, s.y - 38, 26, 0, 7); ctx.fill();
    }
  }
  // Landmarks: clocktower, canal gate, neon arcade.
  drawClocktower(840, 430); drawCanalGate(2280, 1000); drawArcade(1380, 1150);
  // Route line to the objective: the route the brief asks to see.
  ctx.strokeStyle = "rgba(255,209,102,.85)"; ctx.lineWidth = 6; ctx.setLineDash([16, 13]);
  ctx.lineDashOffset = -time * 60;
  ctx.beginPath(); ctx.moveTo(player.x, player.y);
  ctx.lineTo(o.x, player.y); ctx.lineTo(o.x, o.y); ctx.stroke();
  ctx.setLineDash([]);
  // Objective beacon.
  const pulse = 34 + Math.sin(time * 5) * 8;
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(o.x, o.y, pulse, 0, 7); ctx.stroke();
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 30px Verdana"; ctx.textAlign = "center";
  ctx.fillText("★", o.x, o.y - pulse - 12);
  if (missionIdx === 1) {
    CHECKPOINTS.forEach((c, i) => {
      ctx.strokeStyle = i < stage ? "#53b06a" : i === stage ? "#ffd166" : "rgba(255,255,255,.45)";
      ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(c.x, c.y, 44, 0, 7); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = "bold 22px Verdana"; ctx.fillText(String(i + 1), c.x, c.y + 8);
    });
  }
  // Actors.
  for (const t of traffic) {
    const angle = t.vertical ? (t.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (t.dir > 0 ? 0 : Math.PI);
    drawCar(t.x, t.y, angle, t.color, "");
  }
  for (const c of cars) if (c !== player.inCar) drawCar(c.x, c.y, c.angle, c.color, dist(player, c) < 220 ? `E · ${c.kind}` : "");
  for (const p of peds) drawPerson(p.x, p.y, 0, p.color, time * 8 + p.phase);
  for (const cop of police) drawCar(cop.x, cop.y, cop.angle, "#fff", "", true);
  if (player.inCar) drawCar(player.x, player.y, player.inCar.angle, player.inCar.color, "YOU · " + player.inCar.kind);
  else drawPerson(player.x, player.y, player.angle, "#e4572e", player.walk, player.parcel, true);
  ctx.restore();
  // Rain streaks.
  ctx.strokeStyle = "rgba(191,239,255,.28)"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 70; i++) {
    const rx = (i * 173 + time * 620) % W, ry = (i * 97 + time * 880) % H;
    ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + 20);
  }
  ctx.stroke();
}
function drawClocktower(x, y) {
  ctx.fillStyle = "#6b4423"; roundRect(x - 46, y - 150, 92, 190, 10); ctx.fill();
  ctx.fillStyle = "#8a5a24"; ctx.beginPath();
  ctx.moveTo(x - 62, y - 146); ctx.lineTo(x, y - 218); ctx.lineTo(x + 62, y - 146); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff3cf"; ctx.beginPath(); ctx.arc(x, y - 104, 38, 0, 7); ctx.fill();
  ctx.strokeStyle = "#14232f"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x, y - 104); ctx.lineTo(x, y - 132);
  ctx.moveTo(x, y - 104); ctx.lineTo(x + 24, y - 92); ctx.stroke();
  ctx.fillStyle = "#ffd166"; roundRect(x - 118, y + 48, 236, 34, 9); ctx.fill();
  ctx.fillStyle = "#14232f"; ctx.font = "bold 19px Verdana"; ctx.textAlign = "center";
  ctx.fillText("CLOCKTOWER MARKET", x, y + 71);
}
function drawCanalGate(x, y) {
  ctx.fillStyle = "#175263"; roundRect(x - 26, y - 130, 52, 260, 12); ctx.fill();
  ctx.fillStyle = "#5ee7df"; roundRect(x - 96, y - 158, 192, 38, 10); ctx.fill();
  ctx.fillStyle = "#0b2b36"; ctx.font = "bold 21px Verdana"; ctx.textAlign = "center";
  ctx.fillText("CANAL GATE", x, y - 132);
  ctx.strokeStyle = "#5ee7df"; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(x, y, 74, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
}
function drawArcade(x, y) {
  ctx.fillStyle = "#33255e"; roundRect(x - 150, y - 70, 300, 120, 14); ctx.fill();
  ctx.fillStyle = "#f2a7ff"; ctx.font = "bold 34px Verdana"; ctx.textAlign = "center";
  ctx.fillText("NEON ARCADE", x, y - 18);
  ctx.fillStyle = "#5ee7df"; ctx.font = "bold 17px Verdana";
  ctx.fillText("OPEN ALL NIGHT · FOOT SHORTCUT", x, y + 18);
}

function drawMinimap() {
  const mx = W - 292, my = 18, mw = 274, mh = 184;
  ctx.fillStyle = "rgba(4,16,24,.86)"; roundRect(mx - 8, my - 8, mw + 16, mh + 42, 14); ctx.fill();
  ctx.fillStyle = "#173b3a"; ctx.fillRect(mx, my, mw, mh);
  const sx = mw / WORLD.w, sy = mh / WORLD.h;
  ctx.strokeStyle = "#7fb6c9"; ctx.lineWidth = 5;
  for (const a of AVENUES) { ctx.beginPath(); ctx.moveTo(mx + a * sx, my); ctx.lineTo(mx + a * sx, my + mh); ctx.stroke(); }
  for (const s of STREETS) { ctx.beginPath(); ctx.moveTo(mx, my + s * sy); ctx.lineTo(mx + mw, my + s * sy); ctx.stroke(); }
  ctx.fillStyle = "#0d4d63"; ctx.fillRect(mx + 2360 * sx, my, 160 * sx, mh);
  const o = objective();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.moveTo(mx + player.x * sx, my + player.y * sy);
  ctx.lineTo(mx + o.x * sx, my + player.y * sy); ctx.lineTo(mx + o.x * sx, my + o.y * sy); ctx.stroke();
  ctx.setLineDash([]);
  for (const lm of LANDMARKS) {
    ctx.fillStyle = lm.color; ctx.beginPath();
    ctx.arc(mx + lm.x * sx, my + lm.y * sy, 6, 0, 7); ctx.fill();
  }
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 17px Verdana"; ctx.textAlign = "center";
  ctx.fillText("★", mx + o.x * sx, my + o.y * sy + 6);
  for (const cop of police) {
    ctx.fillStyle = Math.floor(time * 6) % 2 ? "#ff3b30" : "#2e7bff";
    ctx.beginPath(); ctx.arc(mx + cop.x * sx, my + cop.y * sy, 5, 0, 7); ctx.fill();
  }
  ctx.fillStyle = "#fff"; ctx.beginPath();
  ctx.arc(mx + player.x * sx, my + player.y * sy, 7, 0, 7); ctx.fill();
  ctx.strokeStyle = "#e4572e"; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = "#ffe9a8"; ctx.font = "bold 14px Verdana"; ctx.textAlign = "left";
  ctx.fillText("LANTERN ROW MAP · M = full map", mx, my + mh + 24);
}

function drawHUD() {
  // Wanted stars + cash + health, top-left.
  ctx.fillStyle = "rgba(4,16,24,.86)"; roundRect(16, 16, 330, 104, 14); ctx.fill();
  ctx.font = "bold 30px Verdana"; ctx.textAlign = "left";
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < wanted ? "#ffd166" : "rgba(255,255,255,.25)";
    ctx.fillText("★", 30 + i * 36, 56);
  }
  ctx.fillStyle = "#a7e08b"; ctx.font = "bold 24px Verdana";
  ctx.fillText("$" + cash, 228, 56);
  ctx.fillStyle = "#22384a"; roundRect(30, 72, 290, 20, 9); ctx.fill();
  ctx.fillStyle = health > 35 ? "#53b06a" : "#ff3b30";
  roundRect(30, 72, 290 * health / 100, 20, 9); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "bold 14px Verdana";
  ctx.fillText("HEALTH " + Math.round(health), 38, 87);
  // Mission banner, bottom-centre: the task, always readable.
  const o = objective();
  ctx.fillStyle = "rgba(4,16,24,.90)"; roundRect(W / 2 - 430, H - 118, 860, 96, 16); ctx.fill();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 3; roundRect(W / 2 - 430, H - 118, 860, 96, 16); ctx.stroke();
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 24px Verdana"; ctx.textAlign = "center";
  ctx.fillText(missionIdx < 3 ? MISSIONS[missionIdx].title : "All missions complete", W / 2, H - 84);
  ctx.fillStyle = "#fff"; ctx.font = "bold 20px Verdana";
  ctx.fillText(o.label + "  ·  " + Math.round(dist(player, o) / 10) + " m", W / 2, H - 52);
  ctx.fillStyle = "#bfe3ff"; ctx.font = "15px Verdana";
  const controls = player.inCar
    ? "WASD drive · E step out · M map · R reset"
    : "WASD walk · Shift run · E enter car · M map · mouse: click a car to walk to it";
  ctx.fillText(controls, W / 2, H - 30);
  if (player.inCar) {
    ctx.fillStyle = "rgba(4,16,24,.86)"; roundRect(16, H - 118, 190, 96, 14); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "bold 34px Verdana"; ctx.textAlign = "center";
    ctx.fillText(Math.round(Math.abs(player.inCar.speed) * 0.36) + "", 111, H - 66);
    ctx.font = "bold 15px Verdana"; ctx.fillStyle = "#bfe3ff";
    ctx.fillText("KM/H · " + player.inCar.kind.toUpperCase(), 111, H - 40);
  }
  if (messageT > 0) {
    ctx.fillStyle = "rgba(122,59,46,.94)"; roundRect(W / 2 - 320, 24, 640, 48, 12); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "bold 20px Verdana"; ctx.textAlign = "center";
    ctx.fillText(message, W / 2, 56);
  }
  drawMinimap();
}

function drawFullMap() {
  ctx.fillStyle = "rgba(4,16,24,.96)"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 31px Verdana"; ctx.textAlign = "center";
  ctx.fillText("LANTERN ROW — 1 DISTRICT · 6 BLOCKS · 3 LANDMARKS · 3 MISSIONS", W / 2, 58);
  const mx = 90, my = 92, mw = 1100, mh = 560, sx = mw / WORLD.w, sy = mh / WORLD.h;
  ctx.fillStyle = "#173b3a"; ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = "#7fb6c9"; ctx.lineWidth = 13;
  for (const a of AVENUES) { ctx.beginPath(); ctx.moveTo(mx + a * sx, my); ctx.lineTo(mx + a * sx, my + mh); ctx.stroke(); }
  for (const s of STREETS) { ctx.beginPath(); ctx.moveTo(mx, my + s * sy); ctx.lineTo(mx + mw, my + s * sy); ctx.stroke(); }
  ctx.fillStyle = "#0d4d63"; ctx.fillRect(mx + 2360 * sx, my, 160 * sx, mh);
  const o = objective();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 6; ctx.setLineDash([14, 11]);
  ctx.beginPath(); ctx.moveTo(mx + player.x * sx, my + player.y * sy);
  ctx.lineTo(mx + o.x * sx, my + player.y * sy); ctx.lineTo(mx + o.x * sx, my + o.y * sy); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = "bold 19px Verdana";
  for (const lm of LANDMARKS) {
    ctx.fillStyle = lm.color; ctx.beginPath();
    ctx.arc(mx + lm.x * sx, my + lm.y * sy, 11, 0, 7); ctx.fill();
    ctx.fillText(lm.name, mx + lm.x * sx, my + lm.y * sy - 20);
  }
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 34px Verdana";
  ctx.fillText("★ TASK", mx + o.x * sx, my + o.y * sy + 12);
  ctx.fillStyle = "#fff"; ctx.beginPath();
  ctx.arc(mx + player.x * sx, my + player.y * sy, 12, 0, 7); ctx.fill();
  ctx.strokeStyle = "#e4572e"; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.font = "bold 21px Verdana";
  ctx.fillText("YOU", mx + player.x * sx, my + player.y * sy - 22);
  ctx.fillStyle = "#bfe3ff"; ctx.font = "19px Verdana";
  ctx.fillText("Cars take the avenues. Feet take alleys, stalls and the arcade. Press M to return.", W / 2, 712);
  ctx.fillText(MISSIONS.map((m, i) => (i < missionIdx ? "✓ " : i === missionIdx ? "▶ " : "· ") + m.title).join("    "), W / 2, 748);
}

function drawTitle() {
  drawWorld(camera());
  ctx.fillStyle = "rgba(4,16,24,.58)"; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 84px Verdana";
  ctx.fillText("LAST MILE", W / 2, 230);
  ctx.fillStyle = "#5ee7df"; ctx.font = "bold 52px Verdana";
  ctx.fillText("LANTERN ROW", W / 2, 296);
  ctx.fillStyle = "#fff"; ctx.font = "bold 24px Verdana";
  ctx.fillText("One rain-soaked district. Walk it, drive it, deliver through it.", W / 2, 352);
  ctx.font = "20px Verdana"; ctx.fillStyle = "#ffe9a8";
  ctx.fillText("3 missions · 3 landmarks · traffic, crowds and police · foot or vehicle", W / 2, 392);
  ctx.fillStyle = "#e4572e"; roundRect(W / 2 - 190, 440, 380, 74, 16); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "bold 30px Verdana";
  ctx.fillText("▶  START SHIFT", W / 2, 488);
  ctx.font = "17px Verdana"; ctx.fillStyle = "#bfe3ff";
  ctx.fillText("WASD move · E enter/exit car · Shift run · M map · click also works", W / 2, 562);
}
function drawWin() {
  drawWorld(camera()); drawHUD();
  ctx.fillStyle = "rgba(4,16,24,.72)"; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 72px Verdana";
  ctx.fillText("SHIFT COMPLETE", W / 2, 300);
  ctx.fillStyle = "#fff"; ctx.font = "bold 30px Verdana";
  ctx.fillText(`Parcel delivered · six lanterns lit · lights lost · $${cash} earned`, W / 2, 368);
  ctx.font = "21px Verdana"; ctx.fillStyle = "#bfe3ff";
  ctx.fillText("Free roam Lantern Row, or press R to run the shift again.", W / 2, 420);
}

// ---------- input, staged screenshot scenes, main loop ----------
let clickTarget = null;
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  keys.add(k); startAudio();
  if (k === "e" && mode === "play") toggleCar();
  if (k === "m" && (mode === "play" || mode === "map")) mode = mode === "map" ? "play" : "map";
  if (k === "r") location.reload();
  if ((k === " " || k === "enter") && mode === "title") mode = "play";
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener("pointerdown", (e) => {
  startAudio();
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) / rect.width * W;
  const my = (e.clientY - rect.top) / rect.height * H;
  if (mode === "title") { mode = "play"; return; }
  if (mode === "map") { mode = "play"; return; }
  const cam = camera();
  clickTarget = { x: mx + cam.x, y: my + cam.y };
});

// Deterministic staged scenes so screenshots are real renders of this code
// showing the whole game at a glance: cover, driving, map, police escape.
function stageShot(name) {
  mode = "play"; time = 3.2;
  if (name === "cover") {
    missionIdx = 0; stage = 2; player.parcel = true; cash = 0; wanted = 2; health = 86;
    player.x = 790; player.y = 620; player.inCar = null; player.walk = 2.2;
    cars[0].x = 720; cars[0].y = 700; cars[0].angle = -Math.PI / 2;
    spawnPolice(2); police[0].x = 840; police[0].y = 860; police[0].angle = -Math.PI / 2;
    police[1].x = 500; police[1].y = 760; police[1].angle = 0;
    say("Parcel in hand — clocktower door ahead. Police behind you.");
  } else if (name === "drive") {
    missionIdx = 1; stage = 2; cash = 120; wanted = 1; health = 92;
    player.inCar = cars[1]; cars[1].x = 1900; cars[1].y = 760; cars[1].angle = 0; cars[1].speed = 285;
    player.x = 1900; player.y = 760;
    spawnPolice(1); police[0].x = 1560; police[0].y = 760; police[0].angle = 0;
    say("Checkpoint 3/6 — traffic is live, keep rolling.");
  } else if (name === "map") {
    missionIdx = 1; stage = 3; cash = 120; wanted = 1;
    player.x = 1380; player.y = 760; mode = "map";
  } else if (name === "escape") {
    missionIdx = 2; stage = 0; cash = 300; wanted = 3; health = 74;
    player.x = 1985; player.y = 1000; player.inCar = null; player.walk = 5.1;
    cars[2].x = 1920; cars[2].y = 900; cars[2].angle = Math.PI / 2;
    spawnPolice(3);
    police[0].x = 1920; police[0].y = 1180; police[0].angle = -Math.PI / 2;
    police[1].x = 1920; police[1].y = 700; police[1].angle = Math.PI / 2;
    police[2].x = 2280; police[2].y = 1300; police[2].angle = -Math.PI / 2;
    say("Ditch the car, cut the alley, reach the Canal Gate clean.");
  }
}
const shot = new URLSearchParams(location.search).get("shot");
if (shot) stageShot(shot);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!shot) time += dt;
  shake = Math.max(0, shake - dt * 22);
  messageT = Math.max(0, messageT - dt);
  if (mode === "play" && !shot) {
    if (clickTarget && !player.inCar) {
      const d = dist(player, clickTarget);
      if (d < 24) clickTarget = null;
      else {
        player.angle = Math.atan2(clickTarget.y - player.y, clickTarget.x - player.x);
        player.x += Math.cos(player.angle) * 205 * dt;
        player.y += Math.sin(player.angle) * 205 * dt;
        player.walk += dt * 9; collide(player, 17);
      }
    }
    updatePlayer(dt); updateWorld(dt); updateMissions(dt);
  }
  if (mode === "title") drawTitle();
  else if (mode === "map") { drawWorld(camera()); drawFullMap(); }
  else if (mode === "win") drawWin();
  else { drawWorld(camera()); drawHUD(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
