// Lantern Row world data: one dense district, six blocks, three landmarks.
// Roads form a drivable loop; alleys and the market arcade are foot shortcuts,
// so crossing the same block on foot and by vehicle plays differently.

export const WORLD = { w: 2520, h: 1680 };

// Vertical avenues and horizontal streets (centre lines, road half-width 58).
export const AVENUES = [300, 840, 1380, 1920, 2280];
export const STREETS = [280, 760, 1240, 1520];
export const ROAD_HALF = 58;

const blockNames = [
  "Clocktower Market", "Lantern Stalls", "Tea House Row",
  "Canal Gate", "Neon Arcade", "Courier Depot",
  "Rain Garden", "Noodle Alley", "Ferry Steps",
  "Paper Lantern Works", "Night Clinic", "Harbour Stores",
];
const palettes = [
  ["#7a3b2e", "#e8a34c"], ["#274b5c", "#f2c14e"], ["#4c2e4f", "#ff8f6b"],
  ["#1f4d43", "#ffd166"], ["#33255e", "#5ee7df"], ["#5c3327", "#ffb35c"],
  ["#24503a", "#a7e08b"], ["#6b2d3a", "#ffc46b"], ["#274156", "#8fd0ff"],
  ["#5e4420", "#ffe08a"], ["#3d4a5c", "#bfe3ff"], ["#503a63", "#f2a7ff"],
];

// Buildings fill the blocks between roads; each is a solid collider with a
// lit shopfront sign so the district reads alive in a single frame.
export function buildBuildings() {
  const out = [];
  const xs = [70, ...AVENUES, WORLD.w - 70];
  const ys = [60, ...STREETS, WORLD.h - 60];
  let n = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const x0 = xs[i] + (i === 0 ? 0 : ROAD_HALF + 26);
      const x1 = xs[i + 1] - (i === xs.length - 2 ? 0 : ROAD_HALF + 26);
      const y0 = ys[j] + (j === 0 ? 0 : ROAD_HALF + 26);
      const y1 = ys[j + 1] - (j === ys.length - 2 ? 0 : ROAD_HALF + 26);
      if (x1 - x0 < 130 || y1 - y0 < 110) continue;
      // Two buildings per block with a foot alley between them.
      const mid = (x0 + x1) / 2;
      for (const [bx0, bx1] of [[x0, mid - 34], [mid + 34, x1]]) {
        const [wall, sign] = palettes[n % palettes.length];
        out.push({
          x: bx0, y: y0, w: bx1 - bx0, h: y1 - y0,
          name: blockNames[n % blockNames.length], wall, sign,
          seed: (n * 37) % 997, floors: 2 + (n % 4),
        });
        n++;
      }
    }
  }
  return out;
}

export const LANDMARKS = [
  { id: "clock", name: "Clocktower Market", x: 840, y: 470, color: "#ffd166" },
  { id: "canal", name: "Canal Gate", x: 2280, y: 1000, color: "#5ee7df" },
  { id: "arcade", name: "Neon Arcade", x: 1380, y: 1240, color: "#f2a7ff" },
];

// Market stalls with warm lanterns along the central avenue.
export function buildStalls() {
  const out = [];
  const goods = ["TEA", "NOODLES", "LANTERNS", "FRUIT", "BOOKS", "SPICE", "CAKES", "FLOWERS"];
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    out.push({
      x: 840 + side * 92, y: 380 + Math.floor(i / 2) * 118,
      label: goods[i % goods.length], hue: ["#ffb35c", "#ff8f6b", "#ffd166", "#a7e08b"][i % 4],
    });
  }
  return out;
}

// Parked, drivable vehicles: two classes with different handling.
export const PARKED_CARS = [
  { x: 760, y: 700, angle: -Math.PI / 2, color: "#e4572e", kind: "courier van", top: 330, grip: 2.6 },
  { x: 1460, y: 1180, angle: 0, color: "#2ec4b6", kind: "city coupe", top: 410, grip: 3.4 },
  { x: 2200, y: 340, angle: Math.PI / 2, color: "#f2c14e", kind: "courier van", top: 330, grip: 2.6 },
  { x: 380, y: 1300, angle: 0, color: "#7b6fd6", kind: "city coupe", top: 410, grip: 3.4 },
];

export const MISSIONS = [
  {
    id: "deliver", title: "Mission 1 · The Last Parcel",
    brief: "Pick up the parcel at Courier Depot, drive to Clocktower Market, carry it through the stalls on foot.",
    cash: 120,
  },
  {
    id: "race", title: "Mission 2 · Six Lanterns",
    brief: "Hit all 6 checkpoints by car before the market bell. Traffic is live; alleys do not fit a van.",
    cash: 180,
  },
  {
    id: "escape", title: "Mission 3 · Lose the Lights",
    brief: "Heat is on. Break line of sight, ditch the car, cut through an alley and reach the Canal Gate clean.",
    cash: 260,
  },
];

export const CHECKPOINTS = [
  { x: 300, y: 280 }, { x: 1380, y: 280 }, { x: 2280, y: 760 },
  { x: 1920, y: 1240 }, { x: 840, y: 1520 }, { x: 300, y: 760 },
];

export function onRoad(x, y) {
  return AVENUES.some((a) => Math.abs(x - a) < ROAD_HALF) ||
    STREETS.some((s) => Math.abs(y - s) < ROAD_HALF);
}
