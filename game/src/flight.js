// The aeroplane: its state and the step that flies it. An arcade model
// with honest bones — throttle against drag and gravity, a wing that
// stalls, a coordinated turn out of bank, fuel that burns and a hull that
// remembers hard arrivals. The step reports what happened (rotation,
// touchdown, terrain strike) so the missions can judge it.

import { PLANE } from './config.js';
import { approach, clamp } from './util.js';
import { onRunway, terrainHeight } from './terrain.js';

export function createPlane() {
  return {
    x: 0,
    y: 0,
    z: 0,
    heading: 0, // radians, 0 = north, growing clockwise (east is +pi/2)
    pitch: 0,
    roll: 0,
    speed: 0, // m/s along the flight path
    verticalSpeed: 0,
    throttle: 0,
    fuel: PLANE.fuelCapacity,
    hull: 100,
    gearDown: true,
    onGround: true,
    stalled: false,
    crashed: false,
    propAngle: 0,
  };
}

/** Place the plane on the strip's south end, facing north, engine off. */
export function placeOnRunway(plane) {
  plane.x = 1072;
  plane.z = 392;
  plane.y = 12 + PLANE.gearHeight;
  plane.heading = 0;
  plane.pitch = 0;
  plane.roll = 0;
  plane.speed = 0;
  plane.verticalSpeed = 0;
  plane.throttle = 0;
  plane.onGround = true;
  return plane;
}

/** The unit vector the nose points along, from heading and pitch. */
export function forwardVector(plane) {
  const cosPitch = Math.cos(plane.pitch);
  return {
    x: Math.sin(plane.heading) * cosPitch,
    y: Math.sin(plane.pitch),
    z: -Math.cos(plane.heading) * cosPitch,
  };
}

/**
 * Advance the plane by dt seconds under `input`
 * ({ pitch: -1..1, roll: -1..1, throttleDelta: -1..1, brake: boolean }).
 * Returns an events object; a touchdown event carries the arrival's
 * numbers so the caller can grade the landing.
 */
export function stepPlane(plane, input, dt) {
  const events = { rotated: false, touchdown: null, struck: false };
  if (plane.crashed) return events;

  // Throttle and fuel: an empty tank means a glider, like it or not.
  if (plane.fuel > 0) {
    plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);
    plane.fuel = Math.max(0, plane.fuel - plane.throttle * PLANE.fuelBurnPerSecond * dt);
  } else {
    plane.throttle = approach(plane.throttle, 0, dt * 0.8);
  }

  // Control surfaces ease toward what the pilot asks for.
  const rollTarget = input.roll * PLANE.maxRoll;
  plane.roll = approach(plane.roll, rollTarget, dt * 2.4);
  const pitchTarget = input.pitch > 0 ? input.pitch * PLANE.maxPitchUp : input.pitch * -PLANE.maxPitchDown;
  if (!plane.onGround) {
    plane.pitch = approach(plane.pitch, pitchTarget, dt * 1.7);
  }

  // A coordinated turn: bank and speed together set the turn rate. The
  // Kestrel's rudder is generous, so she turns a third tighter than the
  // textbook figure — an arcade kindness that keeps the valley flyable.
  if (!plane.onGround) {
    const turnRate = ((9.81 * Math.tan(plane.roll)) / Math.max(plane.speed, 18)) * 1.35;
    plane.heading += turnRate * dt;
  } else if (plane.speed > 4) {
    plane.heading += input.roll * dt * 0.35 * (plane.speed / 30);
  }

  // Thrust against drag, with gravity helping or hindering along the path.
  const drag = 0.0016 * plane.speed * plane.speed + (plane.gearDown ? 1.1 : 0.25);
  let accel = plane.throttle * 16.5 - drag - Math.sin(plane.pitch) * 8.6;
  if (plane.onGround) {
    accel -= input.brake ? 7.5 : 0.6;
    if (plane.speed < 2 && plane.throttle === 0) accel = Math.min(accel, 0);
  }
  plane.speed = Math.max(0, plane.speed + accel * dt);
  if (!plane.onGround && plane.speed > PLANE.maxSpeed + 22) {
    plane.speed = Math.max(PLANE.maxSpeed + 22, plane.speed - 20 * dt);
  }

  // The stall: too slow and the nose drops away whatever the pilot wants.
  plane.stalled = !plane.onGround && plane.speed < PLANE.stallSpeed;
  if (plane.stalled) {
    plane.pitch = approach(plane.pitch, -0.38, dt * 0.9);
  }

  // Move along the flight path.
  const forward = forwardVector(plane);
  plane.x += forward.x * plane.speed * dt;
  plane.z += forward.z * plane.speed * dt;
  let vy = forward.y * plane.speed;
  if (plane.stalled) vy -= 7;
  plane.verticalSpeed = plane.onGround ? 0 : vy;
  plane.y += vy * dt;
  plane.propAngle += dt * (4 + plane.throttle * 55 + plane.speed * 0.22);

  // The ground: arriving, rolling on it, or hitting it.
  const groundY = terrainHeight(plane.x, plane.z) + PLANE.gearHeight;
  if (plane.y <= groundY) {
    if (plane.onGround) {
      plane.y = groundY;
      // Rotation: fast enough, nose up, and the Kestrel leaves the strip.
      if (plane.speed >= PLANE.rotateSpeed && input.pitch > 0.25) {
        plane.onGround = false;
        plane.pitch = Math.max(plane.pitch, 0.1);
        events.rotated = true;
      }
    } else {
      const arrival = {
        verticalSpeed: vy,
        speed: plane.speed,
        onRunway: onRunway(plane.x, plane.z),
        gearDown: plane.gearDown,
        headingError: 0,
      };
      plane.y = groundY;
      events.touchdown = arrival;
      const hard = vy < -8.5 || !plane.gearDown;
      const wreck = vy < -13 || (!arrival.onRunway && vy < -10);
      if (wreck) {
        plane.crashed = true;
        plane.hull = 0;
        events.struck = true;
      } else {
        if (hard) plane.hull = Math.max(0, plane.hull - (plane.gearDown ? 18 : 42));
        if (!arrival.onRunway) plane.hull = Math.max(0, plane.hull - 10);
        if (plane.hull <= 0) {
          plane.crashed = true;
          events.struck = true;
        }
        plane.onGround = true;
        plane.pitch = 0;
        plane.verticalSpeed = 0;
      }
    }
  } else if (plane.onGround && plane.y > groundY + 0.5) {
    plane.onGround = false;
  }
  return events;
}
