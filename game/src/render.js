// The renderer: a chase camera behind the Kestrel and a canvas that knows
// just enough three-dimensional maths to project the valley onto it. The
// ground is sampled on a fan of points ahead of the camera and painted
// far to near; the scatter, the rings and the runway markings are
// projected the same way; the aeroplane herself is drawn last, in screen
// space, banked and pitched with the flight.

import { CAMERA, PALETTE } from './config.js';
import { clamp, lerp } from './util.js';
import { forwardVector } from './flight.js';
import { groundAt, onRunway, RUNWAY, terrainHeight } from './terrain.js';

const SUN_DIRECTION = { x: -0.52, y: 0.34, z: -0.78 };

const CLOUDS = [];
for (let i = 0; i < 42; i += 1) {
  const a = i * 2.39996; // golden angle, a fair scatter
  const r = 1100 + (i % 7) * 430;
  CLOUDS.push({ x: Math.cos(a) * r, y: 640 + (i % 5) * 95, z: Math.sin(a) * r, size: 85 + (i % 4) * 34 });
}

function normalize(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross(a, b) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** The chase camera for this frame: position, basis and projector. */
export function buildCamera(plane, width, height) {
  const fwd = forwardVector(plane);
  const pos = {
    x: plane.x - fwd.x * CAMERA.chaseDistance,
    y: plane.y - fwd.y * CAMERA.chaseDistance + CAMERA.chaseHeight,
    z: plane.z - fwd.z * CAMERA.chaseDistance,
  };
  const target = {
    x: plane.x + fwd.x * CAMERA.lookAhead,
    y: plane.y + fwd.y * CAMERA.lookAhead,
    z: plane.z + fwd.z * CAMERA.lookAhead,
  };
  const look = normalize({ x: target.x - pos.x, y: target.y - pos.y, z: target.z - pos.z });
  let right0 = cross(look, { x: 0, y: 1, z: 0 });
  if (Math.hypot(right0.x, right0.y, right0.z) < 0.001) right0 = { x: 1, y: 0, z: 0 };
  right0 = normalize(right0);
  const up0 = cross(right0, look);
  // The camera takes a little over half the plane's bank, so the horizon
  // tilts honestly but never fights the pilot.
  const cr = -plane.roll * 0.55;
  const cos = Math.cos(cr);
  const sin = Math.sin(cr);
  const right = {
    x: right0.x * cos + up0.x * sin,
    y: right0.y * cos + up0.y * sin,
    z: right0.z * cos + up0.z * sin,
  };
  const up = {
    x: -right0.x * sin + up0.x * cos,
    y: -right0.y * sin + up0.y * cos,
    z: -right0.z * sin + up0.z * cos,
  };
  const focal = height * 0.92;
  return {
    pos,
    look,
    right,
    up,
    focal,
    project(point) {
      const v = { x: point.x - pos.x, y: point.y - pos.y, z: point.z - pos.z };
      const cz = dot(v, look);
      if (cz < CAMERA.near) return null;
      const scale = focal / cz;
      return {
        x: width / 2 + dot(v, right) * scale,
        y: height / 2 - dot(v, up) * scale,
        scale,
        depth: cz,
      };
    },
  };
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function fogMix(hex, depth) {
  const t = clamp((depth - 700) / 4200, 0, 0.82);
  if (t <= 0) return hex;
  const n = parseInt(hex.slice(1), 16);
  const fr = 207;
  const fg = 228;
  const fb = 242;
  const r = Math.round(lerp((n >> 16) & 255, fr, t));
  const g = Math.round(lerp((n >> 8) & 255, fg, t));
  const b = Math.round(lerp(n & 255, fb, t));
  return `rgb(${r},${g},${b})`;
}

function drawSky(ctx, camera, width, height) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height * 0.72);
  gradient.addColorStop(0, PALETTE.skyTop);
  gradient.addColorStop(1, PALETTE.skyHorizon);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  const sunPoint = camera.project({
    x: camera.pos.x + SUN_DIRECTION.x * 4300,
    y: camera.pos.y + SUN_DIRECTION.y * 4300,
    z: camera.pos.z + SUN_DIRECTION.z * 4300,
  });
  if (sunPoint) {
    const glow = ctx.createRadialGradient(sunPoint.x, sunPoint.y, 4, sunPoint.x, sunPoint.y, 150);
    glow.addColorStop(0, 'rgba(255, 244, 200, 0.95)');
    glow.addColorStop(0.25, PALETTE.sunGlow);
    glow.addColorStop(1, 'rgba(255, 236, 180, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunPoint.x - 160, sunPoint.y - 160, 320, 320);
  }
}

const ROWS = 40;
const COLS = 30;

function drawTerrain(ctx, camera) {
  const fwdLen = Math.hypot(camera.look.x, camera.look.z) || 1;
  const dir = { x: camera.look.x / fwdLen, z: camera.look.z / fwdLen };
  const rgt = { x: camera.right.x, z: camera.right.z };
  const rgtLen = Math.hypot(rgt.x, rgt.z) || 1;
  rgt.x /= rgtLen;
  rgt.z /= rgtLen;

  // Sample the ground on a fan ahead of the camera: rows grow geometrically
  // with distance, columns spread wider the further they reach.
  const grid = [];
  for (let i = 0; i <= ROWS; i += 1) {
    const d = 22 * Math.pow(1.155, i);
    const row = [];
    for (let j = 0; j <= COLS; j += 1) {
      const u = j / COLS - 0.5;
      const lat = Math.sign(u) * Math.pow(Math.abs(u) * 2, 1.25) * d * 1.15;
      const x = camera.pos.x + dir.x * d + rgt.x * lat;
      const z = camera.pos.z + dir.z * d + rgt.z * lat;
      const ground = groundAt(x, z);
      const y = ground.kind === 'sea' ? 0 : terrainHeight(x, z);
      row.push({ point: camera.project({ x, y, z }), color: ground.color });
    }
    grid.push(row);
  }
  for (let i = 0; i < ROWS; i += 1) {
    for (let j = 0; j < COLS; j += 1) {
      const a = grid[i][j];
      const b = grid[i][j + 1];
      const c = grid[i + 1][j + 1];
      const d = grid[i + 1][j];
      if (!a.point || !b.point || !c.point || !d.point) continue;
      ctx.fillStyle = fogMix(a.color, a.point.depth);
      ctx.beginPath();
      ctx.moveTo(a.point.x, a.point.y);
      ctx.lineTo(b.point.x, b.point.y);
      ctx.lineTo(c.point.x, c.point.y);
      ctx.lineTo(d.point.x, d.point.y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawRunwayMarkings(ctx, camera) {
  ctx.fillStyle = PALETTE.runwayMarking;
  const drawQuad = (x0, z0, x1, z1) => {
    const y = RUNWAY.elevation + 0.18;
    const corners = [
      camera.project({ x: x0, y, z: z0 }),
      camera.project({ x: x1, y, z: z0 }),
      camera.project({ x: x1, y, z: z1 }),
      camera.project({ x: x0, y, z: z1 }),
    ];
    if (corners.some((p) => !p)) return;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let k = 1; k < 4; k += 1) ctx.lineTo(corners[k].x, corners[k].y);
    ctx.closePath();
    ctx.fill();
  };
  const cx = RUNWAY.centerX;
  // Centreline dashes and the two threshold bars.
  for (let z = RUNWAY.zNorth + 40; z < RUNWAY.zSouth - 30; z += 60) drawQuad(cx - 1.1, z, cx + 1.1, z + 26);
  drawQuad(cx - 16, RUNWAY.zNorth + 6, cx + 16, RUNWAY.zNorth + 12);
  drawQuad(cx - 16, RUNWAY.zSouth - 12, cx + 16, RUNWAY.zSouth - 6);
  // Edge stripes.
  drawQuad(cx - RUNWAY.halfWidth + 1.5, RUNWAY.zNorth, cx - RUNWAY.halfWidth + 3.5, RUNWAY.zSouth);
  drawQuad(cx + RUNWAY.halfWidth - 3.5, RUNWAY.zNorth, cx + RUNWAY.halfWidth - 1.5, RUNWAY.zSouth);
}

function drawTree(ctx, camera, obj) {
  const base = camera.project({ x: obj.x, y: obj.y, z: obj.z });
  if (!base) return;
  const s = base.scale;
  const h = obj.size * s;
  const w = obj.size * 0.62 * s;
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = Math.max(1, 0.16 * obj.size * s * 0.14);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(base.x, base.y - h * 0.3);
  ctx.stroke();
  ctx.fillStyle = obj.tone > 0.5 ? '#3f7031' : '#356b2f';
  for (let tier = 0; tier < 3; tier += 1) {
    const ty = base.y - h * (0.22 + tier * 0.24);
    const tw = w * (1 - tier * 0.26);
    ctx.beginPath();
    ctx.moveTo(base.x - tw / 2, ty);
    ctx.lineTo(base.x + tw / 2, ty);
    ctx.lineTo(base.x, ty - h * 0.34);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHouse(ctx, camera, obj) {
  const hw = obj.width / 2;
  const hd = obj.depth / 2;
  const y0 = obj.y;
  const y1 = obj.y + obj.height;
  const corner = (dx, dy, dz) => camera.project({ x: obj.x + dx, y: dy, z: obj.z + dz });
  const b = [corner(-hw, y0, -hd), corner(hw, y0, -hd), corner(hw, y0, hd), corner(-hw, y0, hd)];
  const t = [corner(-hw, y1, -hd), corner(hw, y1, -hd), corner(hw, y1, hd), corner(-hw, y1, hd)];
  if ([...b, ...t].some((p) => !p)) return;
  const wall = obj.tone > 0.5 ? '#cfc4ae' : '#bfb49e';
  const face = (pts, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k += 1) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.closePath();
    ctx.fill();
  };
  face([b[0], b[1], t[1], t[0]], shade(wall === '#cfc4ae' ? '#cfc4ae' : '#bfb49e', 0.92));
  face([b[1], b[2], t[2], t[1]], shade('#cfc4ae', 0.78));
  face([b[2], b[3], t[3], t[2]], shade('#cfc4ae', 0.88));
  face([b[3], b[0], t[0], t[3]], shade('#cfc4ae', 0.7));
  face([t[0], t[1], t[2], t[3]], PALETTE.townRoof);
}

function drawTowerLike(ctx, camera, obj) {
  const base = camera.project({ x: obj.x, y: obj.y, z: obj.z });
  if (!base) return;
  const s = base.scale;
  const h = obj.size * s;
  const w = obj.size * 0.34 * s;
  if (obj.kind === 'lighthouse') {
    for (let band = 0; band < 4; band += 1) {
      const yA = base.y - (h * band) / 4;
      const yB = base.y - (h * (band + 1)) / 4;
      const wA = w * (1 - band * 0.09);
      const wB = w * (1 - (band + 1) * 0.09);
      ctx.fillStyle = band % 2 === 0 ? '#e8e4da' : '#c8433a';
      ctx.beginPath();
      ctx.moveTo(base.x - wA / 2, yA);
      ctx.lineTo(base.x + wA / 2, yA);
      ctx.lineTo(base.x + wB / 2, yB);
      ctx.lineTo(base.x - wB / 2, yB);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(base.x, base.y - h - 2 * s, Math.max(2, 3.2 * s), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // The strip's control tower: a shaft and a glass cab.
  ctx.fillStyle = '#b9b3a4';
  ctx.fillRect(base.x - w * 0.22, base.y - h * 0.82, w * 0.44, h * 0.82);
  ctx.fillStyle = '#33566b';
  ctx.fillRect(base.x - w / 2, base.y - h, w, h * 0.2);
}

function drawScatter(ctx, camera, scatter) {
  const visible = [];
  for (const obj of scatter) {
    const dx = obj.x - camera.pos.x;
    const dz = obj.z - camera.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 3300) continue;
    const p = camera.project({ x: obj.x, y: obj.y, z: obj.z });
    if (p) visible.push({ obj, depth: p.depth });
  }
  visible.sort((a, b) => b.depth - a.depth);
  for (const { obj } of visible) {
    if (obj.kind === 'tree') drawTree(ctx, camera, obj);
    else if (obj.kind === 'house' || obj.kind === 'hangar') drawHouse(ctx, camera, obj);
    else drawTowerLike(ctx, camera, obj);
  }
}

function drawClouds(ctx, camera) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  for (const cloud of CLOUDS) {
    const p = camera.project(cloud);
    if (!p || p.depth > 5000) continue;
    const s = p.scale * cloud.size;
    if (s < 6) continue;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, s, s * 0.2, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x - s * 0.5, p.y + s * 0.03, s * 0.6, s * 0.15, 0, 0, Math.PI * 2);
    ctx.ellipse(p.x + s * 0.5, p.y + s * 0.02, s * 0.66, s * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRing(ctx, camera, ring, state, time) {
  const nx = Math.sin(ring.heading);
  const nz = -Math.cos(ring.heading);
  const ux = Math.cos(ring.heading);
  const uz = Math.sin(ring.heading);
  const points = [];
  for (let i = 0; i <= 28; i += 1) {
    const a = (i / 28) * Math.PI * 2;
    points.push(
      camera.project({
        x: ring.x + ux * Math.cos(a) * ring.radius,
        y: ring.y + Math.sin(a) * ring.radius,
        z: ring.z + uz * Math.cos(a) * ring.radius,
      }),
    );
  }
  if (points.some((p) => !p)) return;
  const facing = Math.abs(nx * camera.look.x + nz * camera.look.z);
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  if (state === 'next') {
    ctx.fillStyle = 'rgba(255, 176, 46, 0.13)';
    ctx.fill();
    const pulse = 1 + 0.16 * Math.sin(time * 4);
    ctx.strokeStyle = PALETTE.ringNext;
    ctx.lineWidth = clamp(points[0].scale * ring.radius * 0.09 * pulse, 2, 10);
  } else {
    ctx.strokeStyle = ring.missed ? '#d95f4b' : PALETTE.ringWaiting;
    ctx.lineWidth = clamp(points[0].scale * ring.radius * 0.06, 1.5, 7);
  }
  ctx.globalAlpha = state === 'next' ? 1 : 0.75;
  ctx.stroke();
  ctx.globalAlpha = 1;
  void facing;
}

/** The plane's shadow on the ground, so height reads at a glance. */
function drawPlaneShadow(ctx, camera, plane) {
  const groundY = onRunway(plane.x, plane.z) ? RUNWAY.elevation : terrainHeight(plane.x, plane.z);
  const heightAbove = plane.y - groundY;
  if (heightAbove > 320) return;
  const p = camera.project({ x: plane.x, y: groundY + 0.4, z: plane.z });
  if (!p) return;
  const w = clamp(p.scale * 15, 4, 130) * clamp(1 - heightAbove / 380, 0.25, 1);
  ctx.fillStyle = `rgba(20, 30, 20, ${clamp(0.34 - heightAbove / 1000, 0.06, 0.34)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w * 0.3, -plane.roll * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/** The Kestrel herself, drawn in screen space from behind and above. */
export function drawPlaneSprite(ctx, plane, width, height, time) {
  const cx = width / 2 - plane.roll * width * 0.03;
  const cy = height * 0.53 + plane.pitch * height * 0.05;
  const span = Math.min(width * 0.3, 400);
  const unit = span / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.42);
  ctx.scale(1, 1 - Math.abs(plane.pitch) * 0.22);

  // Propeller blur at the nose, a translucent disc wider than the fuselage.
  const propSpin = 0.5 + 0.5 * Math.sin(plane.propAngle * 7 + time * 40);
  ctx.fillStyle = `rgba(40, 40, 44, ${0.1 + propSpin * 0.08})`;
  ctx.beginPath();
  ctx.ellipse(0, -unit * 0.1, unit * 0.3, unit * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main wing, then the tailplane behind it (lower on screen = nearer us).
  ctx.fillStyle = '#e8e2d4';
  ctx.strokeStyle = '#8d8574';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-unit, unit * 0.06);
  ctx.quadraticCurveTo(0, -unit * 0.1, unit, unit * 0.06);
  ctx.lineTo(unit * 0.94, unit * 0.2);
  ctx.quadraticCurveTo(0, unit * 0.06, -unit * 0.94, unit * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Wing stripes in the Kestrel's teal.
  ctx.fillStyle = '#1f7a72';
  ctx.fillRect(-unit * 0.98, unit * 0.1, unit * 0.34, unit * 0.07);
  ctx.fillRect(unit * 0.64, unit * 0.1, unit * 0.34, unit * 0.07);

  // Fuselage: a tapered body running up-screen toward the nose.
  const body = ctx.createLinearGradient(-unit * 0.2, 0, unit * 0.2, 0);
  body.addColorStop(0, '#cfc7b4');
  body.addColorStop(0.5, '#f4efe2');
  body.addColorStop(1, '#cfc7b4');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -unit * 0.44);
  ctx.quadraticCurveTo(unit * 0.19, -unit * 0.28, unit * 0.16, unit * 0.05);
  ctx.quadraticCurveTo(unit * 0.13, unit * 0.4, unit * 0.07, unit * 0.62);
  ctx.lineTo(-unit * 0.07, unit * 0.62);
  ctx.quadraticCurveTo(-unit * 0.13, unit * 0.4, -unit * 0.16, unit * 0.05);
  ctx.quadraticCurveTo(-unit * 0.19, -unit * 0.28, 0, -unit * 0.44);
  ctx.fill();
  // The canopy, glinting.
  ctx.fillStyle = '#2c4a5e';
  ctx.beginPath();
  ctx.ellipse(0, -unit * 0.08, unit * 0.085, unit * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(190, 225, 245, 0.75)';
  ctx.beginPath();
  ctx.ellipse(-unit * 0.03, -unit * 0.14, unit * 0.03, unit * 0.07, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Tail fin and rudder stripe.
  ctx.fillStyle = '#e8e2d4';
  ctx.beginPath();
  ctx.moveTo(0, unit * 0.34);
  ctx.lineTo(unit * 0.02, unit * 0.66);
  ctx.lineTo(-unit * 0.02, unit * 0.66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c8433a';
  ctx.fillRect(-unit * 0.018, unit * 0.44, unit * 0.036, unit * 0.2);
  // Tailplane.
  ctx.fillStyle = '#ddd5c2';
  ctx.beginPath();
  ctx.moveTo(-unit * 0.34, unit * 0.6);
  ctx.quadraticCurveTo(0, unit * 0.52, unit * 0.34, unit * 0.6);
  ctx.lineTo(unit * 0.3, unit * 0.7);
  ctx.quadraticCurveTo(0, unit * 0.62, -unit * 0.3, unit * 0.7);
  ctx.closePath();
  ctx.fill();

  // Gear: two struts and wheels when it is down.
  if (plane.gearDown) {
    ctx.strokeStyle = '#3c3f45';
    ctx.lineWidth = Math.max(2, unit * 0.03);
    ctx.beginPath();
    ctx.moveTo(-unit * 0.12, unit * 0.24);
    ctx.lineTo(-unit * 0.2, unit * 0.46);
    ctx.moveTo(unit * 0.12, unit * 0.24);
    ctx.lineTo(unit * 0.2, unit * 0.46);
    ctx.stroke();
    ctx.fillStyle = '#22242a';
    ctx.beginPath();
    ctx.arc(-unit * 0.2, unit * 0.48, unit * 0.055, 0, Math.PI * 2);
    ctx.arc(unit * 0.2, unit * 0.48, unit * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }

  // Navigation lights, lit: red on the left wingtip, green on the right.
  ctx.fillStyle = '#ff4b3e';
  ctx.beginPath();
  ctx.arc(-unit * 0.97, unit * 0.13, Math.max(2.4, unit * 0.028), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3eff7a';
  ctx.beginPath();
  ctx.arc(unit * 0.97, unit * 0.13, Math.max(2.4, unit * 0.028), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** One whole frame of the world: sky, ground, things, rings, the plane. */
export function drawWorld(ctx, plane, mission, scatter, width, height, time) {
  const camera = buildCamera(plane, width, height);
  drawSky(ctx, camera, width, height);
  drawTerrain(ctx, camera);
  drawRunwayMarkings(ctx, camera);
  drawScatter(ctx, camera, scatter);
  drawClouds(ctx, camera);
  drawPlaneShadow(ctx, camera, plane);
  const rings = mission ? mission.rings : [];
  rings.forEach((ring, index) => {
    if (ring.passed) return;
    drawRing(ctx, camera, ring, index === mission.ringIndex ? 'next' : 'waiting', time);
  });
  drawPlaneSprite(ctx, plane, width, height, time);
  return camera;
}
