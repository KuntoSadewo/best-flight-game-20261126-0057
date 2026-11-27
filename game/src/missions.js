// The sortie: one flight in four acts. Take off from Kestrel Bay strip,
// thread the valley rings, run the river low, then come home and land.
// This file owns the phases, the rings and their pass detection, the
// score, and the judgement of the landing — the flight model flies the
// plane, this decides what the flight was worth.

import { SCORING } from './config.js';
import { riverX, RUNWAY } from './terrain.js';
import { wrapAngle } from './util.js';

export const PHASE = {
  TAKEOFF: 'takeoff',
  VALLEY: 'valley',
  RIVER: 'river',
  LANDING: 'landing',
  DONE: 'done',
};

export const PHASE_TITLES = {
  takeoff: 'Act I — Take off',
  valley: 'Act II — Valley rings',
  river: 'Act III — River run',
  landing: 'Act IV — Come home',
  done: 'Sortie complete',
};

/** A ring the plane must thread: centre, radius, and the way it faces. */
function makeRing(x, y, z, heading, radius = 20) {
  return { x, y, z, heading, radius, passed: false, missed: false };
}

/** The six valley rings: out over the fields, along the coast, home again. */
function valleyRings() {
  return [
    makeRing(500, 170, -350, Math.PI / 2),
    makeRing(-80, 205, -950, Math.PI * 0.78),
    makeRing(-420, 235, -1750, Math.PI * 0.95),
    makeRing(250, 260, -2350, Math.PI * 1.25),
    makeRing(1050, 300, -2050, Math.PI * 1.55),
    makeRing(1500, 265, -1250, Math.PI * 1.8),
  ];
}

/** The four river rings: low, close together, following the water south. */
function riverRings() {
  const rings = [];
  for (let i = 0; i < 4; i += 1) {
    const z = -700 + i * 430;
    rings.push(makeRing(riverX(z), 62 + (i % 2) * 16, z, Math.PI, 17));
  }
  return rings;
}

export function createMission() {
  return {
    phase: PHASE.TAKEOFF,
    rings: [],
    ringIndex: 0,
    ringsPassed: 0,
    ringsTotal: 0,
    score: 0,
    startedAt: 0,
    elapsed: 0,
    landing: null,
    message: '',
    messageUntil: 0,
  };
}

/** Begin the sortie's clock and load the first act. */
export function startMission(mission, now) {
  mission.startedAt = now;
  mission.phase = PHASE.TAKEOFF;
  mission.score = 0;
  mission.ringsPassed = 0;
  setPhase(mission, PHASE.TAKEOFF);
  return mission;
}

function setPhase(mission, phase) {
  mission.phase = phase;
  mission.ringIndex = 0;
  if (phase === PHASE.VALLEY) mission.rings = valleyRings();
  else if (phase === PHASE.RIVER) mission.rings = riverRings();
  else mission.rings = [];
  if (phase === PHASE.VALLEY || phase === PHASE.RIVER) {
    mission.ringsTotal += mission.rings.length;
  }
}

/** The ring the pilot should aim at now, or null between ring acts. */
export function activeRing(mission) {
  if (mission.phase !== PHASE.VALLEY && mission.phase !== PHASE.RIVER) return null;
  return mission.rings[mission.ringIndex] ?? null;
}

/** The words the HUD shows for the current act. */
export function objectiveText(mission, plane) {
  switch (mission.phase) {
    case PHASE.TAKEOFF:
      return plane.onGround
        ? 'Full throttle (W), then pull up (↑) past 60 kt'
        : 'Climb to 400 ft';
    case PHASE.VALLEY:
      return `Thread the amber ring — ${mission.ringIndex + 1} of ${mission.rings.length}`;
    case PHASE.RIVER:
      return `Stay low over the river — ring ${mission.ringIndex + 1} of ${mission.rings.length}`;
    case PHASE.LANDING:
      return 'Land on the strip and slow to a stop';
    default:
      return 'Sortie complete';
  }
}

function flash(mission, text, now, seconds = 3.2) {
  mission.message = text;
  mission.messageUntil = now + seconds;
}

/**
 * Watch the plane against the active ring: a crossing of the ring's plane
 * inside its radius scores; outside it the ring stays live and the pilot
 * must come around again.
 */
function checkRing(mission, plane, prev, now) {
  const ring = activeRing(mission);
  if (!ring || plane.onGround) return;
  const nx = Math.sin(ring.heading);
  const nz = -Math.cos(ring.heading);
  const before = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const after = (plane.x - ring.x) * nx + (plane.z - ring.z) * nz;
  if (before === 0 || before * after > 0) return; // no crossing this step
  const t = before / (before - after);
  const crossX = prev.x + (plane.x - prev.x) * t;
  const crossY = prev.y + (plane.y - prev.y) * t;
  const crossZ = prev.z + (plane.z - prev.z) * t;
  const radial = Math.hypot(crossX - ring.x, crossY - ring.y, crossZ - ring.z);
  if (radial <= ring.radius) {
    ring.passed = true;
    mission.ringsPassed += 1;
    mission.score += SCORING.ringPoints;
    flash(mission, `Ring threaded — +${SCORING.ringPoints}`, now);
    mission.ringIndex += 1;
    if (mission.ringIndex >= mission.rings.length) {
      setPhase(mission, mission.phase === PHASE.VALLEY ? PHASE.RIVER : PHASE.LANDING);
      flash(mission, mission.phase === PHASE.RIVER ? 'Valley done — down to the river' : 'Rings done — bring her home', now, 4);
    }
  } else {
    ring.missed = true;
    flash(mission, 'Missed the ring — come around again', now, 2.2);
  }
}

/** Grade a touchdown on the strip: alignment, sink and speed all count. */
export function gradeLanding(mission, plane, arrival) {
  const headingError = Math.abs(wrapAngle(plane.heading)) < Math.PI / 2
    ? Math.abs(wrapAngle(plane.heading))
    : Math.abs(wrapAngle(plane.heading - Math.PI));
  const sink = Math.abs(arrival.verticalSpeed);
  let points = SCORING.landingBasePoints;
  const notes = [];
  if (sink <= 2.2) {
    points += SCORING.landingPerfectBonus;
    notes.push('greased it');
  } else if (sink <= 4.5) {
    points += 180;
    notes.push('firm arrival');
  } else {
    notes.push('heavy arrival');
  }
  if (headingError > 0.35) {
    points -= 200;
    notes.push('crooked');
  }
  if (!arrival.gearDown) {
    points -= 250;
    notes.push('belly landing');
  }
  if (plane.speed > 55) {
    points -= 150;
    notes.push('came in hot');
  }
  mission.landing = { points: Math.max(60, points), notes, headingError, sink };
  return mission.landing;
}

/**
 * Advance the mission by one flight step. `prev` is the plane's position
 * before the step, `events` what stepPlane reported, `now` seconds since
 * the sortie began (display clock).
 */
export function updateMission(mission, plane, prev, events, now) {
  mission.elapsed = now;
  checkRing(mission, plane, prev, now);

  if (mission.phase === PHASE.TAKEOFF && !plane.onGround && plane.y >= 122) {
    mission.score += SCORING.takeoffPoints;
    setPhase(mission, PHASE.VALLEY);
    flash(mission, `Airborne and climbing — +${SCORING.takeoffPoints}`, now, 4);
    return;
  }

  if (mission.phase === PHASE.LANDING && events.touchdown) {
    if (events.touchdown.onRunway && !plane.crashed) {
      const grade = gradeLanding(mission, plane, events.touchdown);
      mission.score += grade.points;
      setPhase(mission, PHASE.DONE);
      flash(mission, `Down and safe — +${grade.points}`, now, 5);
    }
  }
}

/** Whether the sortie is over: landed home, or wrecked anywhere. */
export function sortieOutcome(mission, plane) {
  if (plane.crashed) return 'crashed';
  if (mission.phase === PHASE.DONE && plane.onGround) return 'landed';
  return null;
}

/** Metres from the plane to the thing it should aim at, for the HUD. */
export function targetDistance(mission, plane) {
  const ring = activeRing(mission);
  if (ring) return Math.hypot(ring.x - plane.x, ring.z - plane.z);
  if (mission.phase === PHASE.LANDING || mission.phase === PHASE.DONE) {
    return Math.hypot(RUNWAY.centerX - plane.x, 0 - plane.z);
  }
  return null;
}
