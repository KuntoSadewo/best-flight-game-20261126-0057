// Kestrel Run — the boot and the loop. Owns the screen state (title,
// flying, paused, down, home), wires input, flight, missions, renderer,
// cockpit and sound together once a frame, and reads the URL: ?demo=1
// hands the stick to the autopilot, ?shot=1..4 poses a staged frame for
// the screenshots, ?seed= is accepted and ignored (the valley is fixed).

import { createAudio, playRingChime, playStallWarning, playTouchdownThud, startAudio, updateAudio } from './audio.js';
import { drawCockpit } from './cockpit.js';
import { autopilotControls, stageShot } from './demo.js';
import { createPlane, placeOnRunway, stepPlane } from './flight.js';
import { attachInput, createInput, readControls } from './input.js';
import {
  createMission,
  objectiveText,
  sortieOutcome,
  startMission,
  updateMission,
} from './missions.js';
import { drawWorld } from './render.js';
import { buildScatter } from './terrain.js';

const SCREEN = { TITLE: 'title', FLYING: 'flying', DOWN: 'down', HOME: 'home' };

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const demoMode = params.get('demo') === '1';

const scatter = buildScatter();
const input = createInput();
attachInput(input, canvas);
const audio = createAudio();

let plane = placeOnRunway(createPlane());
let mission = createMission();
let screen = SCREEN.TITLE;
let paused = false;
let sortieClock = 0;
let lastTimestamp = 0;
let ringsSeen = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function beginSortie() {
  plane = placeOnRunway(createPlane());
  mission = startMission(createMission(), sortieClock);
  ringsSeen = 0;
  screen = SCREEN.FLYING;
  paused = false;
}

if (shotParam !== null) {
  const staged = stageShot(Number(shotParam) || 1);
  plane = staged.plane;
  mission = staged.mission;
  screen = SCREEN.FLYING;
} else if (demoMode) {
  beginSortie();
}

function drawTitle(width, height) {
  ctx.fillStyle = 'rgba(8, 14, 20, 0.52)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76a';
  ctx.font = '800 54px system-ui, sans-serif';
  ctx.fillText('KESTREL RUN', width / 2, height * 0.3);
  ctx.fillStyle = '#eaf3fa';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('One valley, ten rings, and just enough fuel to come home.', width / 2, height * 0.3 + 34);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#bcd2e2';
  const lines = [
    'W / S — throttle · ↑ ↓ — pitch · ← → or A / D — bank · mouse steers too',
    'G — landing gear · B — brake · P — pause · M — mute',
    'Take off, thread the valley rings, run the river low, land on the strip.',
    'Watch the fuel: an empty tank makes a glider of her.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, width / 2, height * 0.42 + i * 24));
  ctx.fillStyle = '#ffb02e';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to fly', width / 2, height * 0.42 + lines.length * 24 + 22);
  ctx.textAlign = 'left';
}

function drawEndCard(width, height, outcome) {
  ctx.fillStyle = 'rgba(8, 14, 20, 0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = outcome === 'landed' ? '#7fe08a' : '#ff7a5c';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText(outcome === 'landed' ? 'DOWN AND SAFE' : 'THE KESTREL IS DOWN', width / 2, height * 0.32);
  ctx.fillStyle = '#eaf3fa';
  ctx.font = '16px system-ui, sans-serif';
  if (outcome === 'landed' && mission.landing) {
    ctx.fillText(`Landing: ${mission.landing.notes.join(', ')} — +${mission.landing.points}`, width / 2, height * 0.32 + 32);
  } else {
    ctx.fillText('The valley keeps what it catches. The next Kestrel is already fuelled.', width / 2, height * 0.32 + 32);
  }
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText(`SCORE ${mission.score} · RINGS ${mission.ringsPassed} · HULL ${Math.round(plane.hull)}%`, width / 2, height * 0.32 + 68);
  ctx.fillStyle = '#ffb02e';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to fly again', width / 2, height * 0.32 + 108);
  ctx.textAlign = 'left';
}

function frame(timestamp) {
  requestAnimationFrame(frame);
  const width = window.innerWidth;
  const height = window.innerHeight;
  let dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000 || 0);
  lastTimestamp = timestamp;
  const now = timestamp / 1000;

  if (input.toggleGear) {
    input.toggleGear = false;
    if (!plane.onGround) plane.gearDown = !plane.gearDown;
  }
  if (input.togglePause) {
    input.togglePause = false;
    if (screen === SCREEN.FLYING) paused = !paused;
  }
  if (input.keys.has('KeyM')) audio.muted = true;

  const frozen = shotParam !== null;
  if (screen === SCREEN.FLYING && !paused && !frozen) {
    sortieClock += dt;
    const controls = demoMode ? autopilotControls(plane, mission) : readControls(input);
    if (demoMode && input.confirm) input.confirm = false;
    const prev = { x: plane.x, y: plane.y, z: plane.z };
    const events = stepPlane(plane, controls, dt);
    updateMission(mission, plane, prev, events, sortieClock);
    if (mission.ringsPassed > ringsSeen) {
      ringsSeen = mission.ringsPassed;
      playRingChime(audio);
    }
    if (events.touchdown) playTouchdownThud(audio, events.touchdown.verticalSpeed < -6);
    if (plane.stalled) playStallWarning(audio, now);
    const outcome = sortieOutcome(mission, plane);
    if (outcome) screen = outcome === 'landed' ? SCREEN.HOME : SCREEN.DOWN;
  } else if (frozen) {
    // A staged frame: physics rests, the propeller and the sea do not.
    plane.propAngle += dt * 30;
    mission.elapsed = 96;
  }

  mission.objective = objectiveText(mission, plane);
  drawWorld(ctx, plane, mission, scatter, width, height, now);
  if (screen !== SCREEN.TITLE) drawCockpit(ctx, plane, mission, width, height, sortieClock);
  if (screen === SCREEN.TITLE) drawTitle(width, height);
  if (screen === SCREEN.DOWN) drawEndCard(width, height, 'crashed');
  if (screen === SCREEN.HOME) drawEndCard(width, height, 'landed');
  if (paused && screen === SCREEN.FLYING) {
    ctx.fillStyle = 'rgba(8, 14, 20, 0.45)';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#eaf3fa';
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', width / 2, height * 0.4);
    ctx.textAlign = 'left';
  }

  if (input.confirm) {
    input.confirm = false;
    startAudio(audio);
    if (screen === SCREEN.TITLE || screen === SCREEN.DOWN || screen === SCREEN.HOME) beginSortie();
  }
  updateAudio(audio, plane);
  void dt;
}

requestAnimationFrame(frame);

// For the screenshot harness: the staged frame is ready once this is set.
if (shotParam !== null) window.__shotReady = true;
