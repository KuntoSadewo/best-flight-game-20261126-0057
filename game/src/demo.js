// The demonstration pilot: an autopilot that flies the sortie hands-off
// (for ?demo=1) and the staged frames behind ?shot=1..4, which pose the
// real game — same world, same plane, same panel — at the moments the
// screenshots are taken from. Poses are computed from the actual ring and
// runway positions, so a staged frame is always honest about the game.

import { PLANE } from './config.js';
import { createPlane, placeOnRunway } from './flight.js';
import { activeRing, createMission, PHASE, startMission } from './missions.js';
import { RUNWAY, riverX } from './terrain.js';
import { clamp, wrapAngle } from './util.js';

/**
 * A control ask that flies the plane toward its current business: the
 * active ring, the climb after take-off, or the runway threshold.
 */
export function autopilotControls(plane, mission) {
  const controls = { pitch: 0, roll: 0, throttleDelta: 0, brake: false };
  let target = null;
  let targetAltitude = plane.y;
  let targetSpeed = 78;

  const ring = activeRing(mission);
  if (mission.phase === PHASE.TAKEOFF && plane.onGround) {
    controls.throttleDelta = 1;
    if (plane.speed > PLANE.rotateSpeed + 3) controls.pitch = 0.7;
    return controls;
  }
  if (ring) {
    // Fly the ring like a pilot, in two beats. First the gate: a point
    // on the ring's own axis, well out on whichever side the plane is
    // on, so the run at the ring starts lined up. Then the run itself,
    // straight down the axis at the ring. A miss sends the plane back
    // out to a gate on the far side. The beat is kept on the ring.
    const nx = Math.sin(ring.heading);
    const nz = -Math.cos(ring.heading);
    const relX = plane.x - ring.x;
    const relZ = plane.z - ring.z;
    const along = relX * nx + relZ * nz;
    const lateral = Math.abs(relX * nz - relZ * nx);
    const state = ring.approach ?? (ring.approach = { mode: 'gate', side: along >= 0 ? 1 : -1 });
    if (state.mode === 'gate') {
      target = { x: ring.x + nx * state.side * 780, z: ring.z + nz * state.side * 780 };
      targetSpeed = 68;
      if (Math.abs(along) < 700 && lateral < 130) state.mode = 'run';
    } else {
      target = { x: ring.x, z: ring.z };
      targetSpeed = 52;
      if (Math.sign(along) !== 0 && state.prevAlong !== undefined && Math.sign(along) !== state.prevAlong) {
        state.mode = 'gate';
        state.side = Math.sign(along);
      }
    }
    state.prevAlong = Math.sign(along);
    targetAltitude = ring.y;
  } else if (mission.phase === PHASE.LANDING || mission.phase === PHASE.DONE) {
    if (plane.onGround) {
      if (mission.phase === PHASE.DONE) {
        controls.brake = plane.speed > 6;
        controls.throttleDelta = plane.speed > 6 ? -1 : 0;
      } else {
        // Down but not home — a field, not the strip. Take her round
        // again: full throttle and rotate when she is ready.
        controls.throttleDelta = 1;
        if (plane.speed > PLANE.rotateSpeed + 3) controls.pitch = 0.7;
        if (mission.landingApproach) mission.landingApproach.mode = 'gate';
      }
      return controls;
    }
    // Land like a pilot: out to a rejoin point well south of the strip,
    // turn back and track the centreline north with a lookahead point,
    // and only when lined up on it descend the glide slope to a point
    // just inside the threshold. Overshoot or drift wide: go around.
    const state = mission.landingApproach ?? (mission.landingApproach = { mode: 'gate' });
    const tz = RUNWAY.zSouth - 40;
    const s = plane.z - tz; // metres of strip-line still ahead of the nose
    const lateral = Math.abs(plane.x - RUNWAY.centerX);
    if (state.mode === 'gate') {
      target = { x: RUNWAY.centerX, z: tz + 1500 };
      targetAltitude = RUNWAY.elevation + 130;
      targetSpeed = 62;
      if (plane.z > tz + 1000 && lateral < 260) state.mode = 'join';
    } else if (state.mode === 'join') {
      target = { x: RUNWAY.centerX, z: Math.max(plane.z - 650, tz - 100) };
      // Already on the glide slope here, so the final is a continuation,
      // not a dive: height above the strip shrinks with the distance out.
      targetAltitude = RUNWAY.elevation + PLANE.gearHeight + Math.max(0, s) * 0.085;
      targetSpeed = 58;
      if (s < 850 && s > 120 && lateral < 110 && Math.abs(wrapAngle(plane.heading)) < 0.6) state.mode = 'final';
      if (s < -200) state.mode = 'gate';
    } else {
      if (s < -650 || lateral > 280) state.mode = 'gate';
      target = s > 300
        ? { x: RUNWAY.centerX, z: plane.z - 500 }
        : { x: RUNWAY.centerX, z: tz - 200 };
      // The slope is flown through the ground line, not levelled at it:
      // past the threshold the target keeps sinking, so she settles.
      targetAltitude = RUNWAY.elevation + PLANE.gearHeight + s * 0.075;
      targetSpeed = 44;
    }
  } else {
    targetAltitude = 130;
  }

  if (target) {
    const desired = Math.atan2(target.x - plane.x, -(target.z - plane.z));
    const error = wrapAngle(desired - plane.heading);
    controls.roll = clamp(error * 1.6, -0.88, 0.88);
  }
  const altitudeError = targetAltitude - plane.y;
  controls.pitch = clamp(altitudeError * 0.012 - plane.pitch * 0.4, -0.55, 0.6);
  if (plane.speed < targetSpeed - 3) controls.throttleDelta = 0.8;
  else if (plane.speed > targetSpeed + 3) controls.throttleDelta = -0.8;
  return controls;
}

function posePlane(plane, { x, y, z, heading, pitch, roll, speed, throttle, fuel, gearDown }) {
  plane.x = x;
  plane.y = y;
  plane.z = z;
  plane.heading = heading;
  plane.pitch = pitch;
  plane.roll = roll;
  plane.speed = speed;
  plane.throttle = throttle;
  plane.fuel = fuel;
  plane.gearDown = gearDown;
  plane.onGround = false;
  plane.verticalSpeed = Math.sin(pitch) * speed;
  return plane;
}

/**
 * Pose the game for screenshot `shot` (1..4): returns { plane, mission }
 * in a real mid-sortie state. The frame is then rendered by the ordinary
 * loop with physics paused, propeller turning.
 */
export function stageShot(shot) {
  const plane = placeOnRunway(createPlane());
  const mission = startMission(createMission(), 0);
  mission.elapsed = 96;

  if (shot === 2) {
    // Act III: low over the river, a ring ahead, panel working hard.
    mission.phase = PHASE.RIVER;
    mission.rings = [];
    mission.score = 1600;
    mission.ringsPassed = 6;
    posePlane(plane, {
      x: riverX(-610) - 30,
      y: 74,
      z: -610,
      heading: Math.PI + 0.06,
      pitch: -0.02,
      roll: -0.16,
      speed: 71,
      throttle: 0.78,
      fuel: 58,
      gearDown: false,
    });
    mission.rings = riverShotRings();
    mission.ringIndex = 1;
    return { plane, mission };
  }

  if (shot === 3) {
    // Act IV: on final for the strip, gear down, runway dead ahead.
    mission.phase = PHASE.LANDING;
    mission.rings = [];
    mission.score = 2600;
    mission.ringsPassed = 10;
    posePlane(plane, {
      x: RUNWAY.centerX + 26,
      y: 92,
      z: RUNWAY.zSouth + 820,
      heading: 0.045,
      pitch: -0.07,
      roll: 0.05,
      speed: 46,
      throttle: 0.3,
      fuel: 31,
      gearDown: true,
    });
    return { plane, mission };
  }

  if (shot === 4) {
    // Act II, late: lined up on the last valley ring's own axis, the
    // coast ahead and the town dropping away behind the wing.
    mission.phase = PHASE.VALLEY;
    mission.score = 1350;
    mission.ringsPassed = 5;
    posePlane(plane, {
      x: 1747,
      y: 240,
      z: -911,
      heading: -0.41,
      pitch: 0.02,
      roll: 0.34,
      speed: 74,
      throttle: 0.84,
      fuel: 66,
      gearDown: false,
    });
    mission.rings = valleyShotRings();
    mission.ringIndex = 5;
    return { plane, mission };
  }

  // Shot 1, the cover: Act II over the coast, banked toward the next
  // ring with the sea, the fields and the river all in frame.
  mission.phase = PHASE.VALLEY;
  mission.score = 350;
  mission.ringsPassed = 1;
  posePlane(plane, {
    x: -30,
    y: 178,
    z: -520,
    heading: -0.36,
    pitch: 0.02,
    roll: 0.3,
    speed: 68,
    throttle: 0.8,
    fuel: 79,
    gearDown: false,
  });
  mission.rings = valleyShotRings();
  mission.ringIndex = 1;
  return { plane, mission };
}

// The staged rings are the mission's own rings, rebuilt here so a pose can
// name its index without running the acts before it.
function valleyShotRings() {
  const ring = (x, y, z, heading, radius = 20) => ({ x, y, z, heading, radius, passed: false, missed: false });
  const rings = [
    ring(500, 170, -350, Math.PI / 2),
    ring(-80, 205, -950, Math.PI * 0.78),
    ring(-420, 235, -1750, Math.PI * 0.95),
    ring(250, 260, -2350, Math.PI * 1.25),
    ring(1050, 300, -2050, Math.PI * 1.55),
    ring(1500, 265, -1250, Math.PI * 1.8),
  ];
  rings[0].passed = true;
  return rings;
}

function riverShotRings() {
  const rings = [];
  for (let i = 0; i < 4; i += 1) {
    const z = -700 + i * 430;
    rings.push({ x: riverX(z), y: 62 + (i % 2) * 16, z, heading: Math.PI, radius: 17, passed: i === 0, missed: false });
  }
  return rings;
}
