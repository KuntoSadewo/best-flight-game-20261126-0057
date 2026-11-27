// The world of Kestrel Run: a coastal valley built from maths, not assets.
// A curving shoreline with the sea to the west, patchwork fields, a river
// that winds down the valley, a small town, wooded hills to the east and
// one grass-and-asphalt strip to land on. Every feature is a function of
// position, so the renderer, the flight model and the missions all read
// the same ground.

import { PALETTE } from './config.js';
import { cellHash, clamp, makeRng, smoothstep } from './util.js';

export const GROUND = {
  SEA: 'sea',
  SAND: 'sand',
  FIELD: 'field',
  MEADOW: 'meadow',
  WOOD: 'wood',
  RIVER: 'river',
  RUNWAY: 'runway',
  APRON: 'apron',
  TOWN: 'town',
  ROCK: 'rock',
};

/** The strip: a 900 m runway, 45 m wide, running north-south. */
export const RUNWAY = {
  centerX: 1072,
  halfWidth: 22.5,
  zNorth: -450,
  zSouth: 450,
  elevation: 12,
};

/** The town of Kestrel Bay: a rectangle of streets east of the strip. */
export const TOWN = {
  centerX: 1750,
  centerZ: -250,
  halfWidth: 300,
  halfDepth: 230,
  elevation: 20,
};

/** Where the shoreline sits at a given z: the sea is west of this x. */
export function coastX(z) {
  return -650 + 190 * Math.sin(z * 0.00055) + 60 * Math.sin(z * 0.0017 + 2.1);
}

/** Where the river's centreline sits at a given z. */
export function riverX(z) {
  return 430 + 250 * Math.sin(z * 0.00042 + 1.7) + 55 * Math.sin(z * 0.0016);
}

function rollingHills(x, z) {
  return (
    13 * Math.sin(x * 0.0011 + 1.3) * Math.sin(z * 0.0009 + 0.4) +
    8 * Math.sin(x * 0.0031 + 4.0) * Math.sin(z * 0.0026 + 2.0) +
    4 * Math.sin(x * 0.009 + 0.7) * Math.sin(z * 0.0075 + 1.1)
  );
}

/** Ground height in metres at (x, z), before features carve it. */
function baseHeight(x, z) {
  const coast = coastX(z);
  if (x < coast - 40) return -3;
  const inland = smoothstep(coast - 40, coast + 700, x);
  let height = 4 + inland * 10 + rollingHills(x, z) * (0.35 + inland * 0.65);
  // The ground climbs to wooded hills in the far east.
  height += 95 * smoothstep(2300, 3600, x) + 30 * smoothstep(1900, 3000, x) * Math.sin(z * 0.001 + 1.0);
  return height;
}

function blendTo(height, target, amount) {
  return height + (target - height) * amount;
}

/** Ground height in metres at (x, z), with river, strip and town applied. */
export function terrainHeight(x, z) {
  let height = baseHeight(x, z);
  // The river carves a shallow valley down to near sea level.
  const riverDistance = Math.abs(x - riverX(z));
  height = blendTo(height, 2.5, smoothstep(120, 30, riverDistance));
  // The strip is graded flat, with a gentle apron around it.
  const stripDistance = Math.max(
    Math.abs(x - RUNWAY.centerX) - RUNWAY.halfWidth,
    Math.max(RUNWAY.zNorth - z, z - RUNWAY.zSouth, 0) > 0
      ? Math.hypot(Math.abs(x - RUNWAY.centerX) - RUNWAY.halfWidth, Math.max(RUNWAY.zNorth - z, z - RUNWAY.zSouth))
      : Math.abs(x - RUNWAY.centerX) - RUNWAY.halfWidth,
  );
  height = blendTo(height, RUNWAY.elevation, smoothstep(150, 25, stripDistance));
  // The town sits on its own flattened terrace.
  const townDistance = Math.max(Math.abs(x - TOWN.centerX) - TOWN.halfWidth, Math.abs(z - TOWN.centerZ) - TOWN.halfDepth);
  height = blendTo(height, TOWN.elevation, smoothstep(160, 20, townDistance));
  return height;
}

/** Whether (x, z) is on the runway surface itself. */
export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.centerX) <= RUNWAY.halfWidth && z >= RUNWAY.zNorth && z <= RUNWAY.zSouth;
}

const FIELD_TONES = ['#6fae4e', '#7fae3f', '#a9b356', '#c2a95c', '#5d9b52', '#8fae45', '#b5a04e', '#77a24b'];

/** What the ground is at (x, z): a GROUND kind plus the colour to paint it. */
export function groundAt(x, z) {
  if (onRunway(x, z)) return { kind: GROUND.RUNWAY, color: PALETTE.runway };
  const apronDistance = Math.max(Math.abs(x - RUNWAY.centerX) - 60, Math.max(RUNWAY.zNorth - 60 - z, z - RUNWAY.zSouth - 60));
  if (apronDistance <= 0 && Math.abs(x - RUNWAY.centerX) <= 90 && z >= RUNWAY.zNorth - 90 && z <= RUNWAY.zSouth + 90) {
    return { kind: GROUND.APRON, color: '#8b8d84' };
  }
  if (Math.abs(x - riverX(z)) < 34) return { kind: GROUND.RIVER, color: PALETTE.river };
  const coast = coastX(z);
  if (x < coast - 12) return { kind: GROUND.SEA, color: PALETTE.sea };
  if (x < coast + 26) return { kind: GROUND.SAND, color: PALETTE.sand };
  if (Math.abs(x - TOWN.centerX) <= TOWN.halfWidth && Math.abs(z - TOWN.centerZ) <= TOWN.halfDepth) {
    return { kind: GROUND.TOWN, color: '#a49a88' };
  }
  const height = terrainHeight(x, z);
  if (height > 78) return { kind: GROUND.ROCK, color: '#8d8578' };
  if (height > 46) return { kind: GROUND.WOOD, color: '#4e7d3a' };
  const cell = 230;
  const cx = Math.floor(x / cell);
  const cz = Math.floor(z / cell);
  const tone = FIELD_TONES[Math.floor(cellHash(cx, cz) * FIELD_TONES.length)];
  if (cellHash(cx + 91, cz - 57) > 0.82) return { kind: GROUND.MEADOW, color: '#86b364' };
  return { kind: GROUND.FIELD, color: tone };
}

/**
 * The scatter of the valley — trees, town houses, the coast lighthouse and
 * the strip's hangars — generated once from a fixed seed so every flight
 * and every screenshot sees the same world.
 */
export function buildScatter() {
  const rng = makeRng(20261126);
  const objects = [];
  for (let i = 0; i < 2600; i += 1) {
    const x = -1400 + rng() * 4200;
    const z = -2600 + rng() * 5200;
    const ground = groundAt(x, z);
    if (ground.kind === GROUND.FIELD || ground.kind === GROUND.MEADOW || ground.kind === GROUND.WOOD) {
      objects.push({ kind: 'tree', x, z, y: terrainHeight(x, z), size: 7 + rng() * 7, tone: rng() });
    }
  }
  for (let gx = 0; gx < 7; gx += 1) {
    for (let gz = 0; gz < 5; gz += 1) {
      const x = TOWN.centerX - TOWN.halfWidth + 45 + gx * 85 + (rng() - 0.5) * 14;
      const z = TOWN.centerZ - TOWN.halfDepth + 45 + gz * 88 + (rng() - 0.5) * 14;
      objects.push({
        kind: 'house',
        x,
        z,
        y: TOWN.elevation,
        width: 20 + rng() * 14,
        depth: 16 + rng() * 10,
        height: 8 + rng() * 9,
        tone: rng(),
      });
    }
  }
  objects.push({ kind: 'lighthouse', x: coastX(-1500) - 30, z: -1500, y: 1, size: 30, tone: 0.5 });
  objects.push({ kind: 'hangar', x: RUNWAY.centerX + 85, z: -120, y: RUNWAY.elevation, width: 42, depth: 30, height: 11, tone: 0.2 });
  objects.push({ kind: 'hangar', x: RUNWAY.centerX + 85, z: -30, y: RUNWAY.elevation, width: 36, depth: 26, height: 9, tone: 0.7 });
  objects.push({ kind: 'tower', x: RUNWAY.centerX - 80, z: 260, y: RUNWAY.elevation, size: 24, tone: 0.4 });
  return objects;
}
