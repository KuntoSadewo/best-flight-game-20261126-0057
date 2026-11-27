// The cockpit: everything the pilot reads. A compass tape and the sortie
// state ride at the top of the screen; along the bottom sits the panel
// itself — attitude indicator, airspeed and altimeter dials with lit
// needles, digital altitude / speed / heading readouts, fuel and hull
// bars, the throttle quadrant and the warning lamps. All of it is drawn
// from the live flight state, so a screenshot shows a working panel.

import { PHASE_TITLES } from './missions.js';
import { clamp } from './util.js';

export const PANEL_HEIGHT = 168;

const MS_TO_FT = 3.28084;
const MS_TO_KT = 1.94384;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCompassTape(ctx, plane, width) {
  const headingDeg = ((plane.heading * 180) / Math.PI % 360 + 360) % 360;
  const tapeWidth = 340;
  const x0 = width / 2 - tapeWidth / 2;
  const y = 14;
  ctx.fillStyle = 'rgba(10, 16, 22, 0.55)';
  roundRect(ctx, x0, y, tapeWidth, 30, 6);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y, tapeWidth, 30);
  ctx.clip();
  ctx.fillStyle = '#dcebf5';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const pxPerDeg = 3.4;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    const deg = Math.round((headingDeg + d) / 5) * 5;
    const shown = ((deg % 360) + 360) % 360;
    const x = width / 2 + (deg - headingDeg) * pxPerDeg;
    if (names[shown] !== undefined) {
      ctx.fillText(names[shown], x, y + 20);
    } else if (shown % 15 === 0) {
      ctx.fillRect(x - 0.5, y + 18, 1, 6);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 6, y + 30);
  ctx.lineTo(width / 2 + 6, y + 30);
  ctx.lineTo(width / 2, y + 38);
  ctx.closePath();
  ctx.fill();
}

function drawSortieState(ctx, mission, plane, width) {
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(10, 16, 22, 0.55)';
  roundRect(ctx, 14, 14, 330, 64, 6);
  ctx.fill();
  ctx.fillStyle = '#ffb02e';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(PHASE_TITLES[mission.phase], 26, 37);
  ctx.fillStyle = '#eaf3fa';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(mission.objective ?? '', 26, 58);
  ctx.fillStyle = 'rgba(10, 16, 22, 0.55)';
  roundRect(ctx, width - 196, 14, 182, 64, 6);
  ctx.fill();
  ctx.fillStyle = '#eaf3fa';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`SCORE ${mission.score}`, width - 26, 37);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(`RINGS ${mission.ringsPassed} · FUEL ${Math.round(plane.fuel)}%`, width - 26, 58);
  ctx.textAlign = 'left';
}

function drawMessage(ctx, mission, now, width, height) {
  if (!mission.message || now > mission.messageUntil) return;
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const w = ctx.measureText(mission.message).width + 44;
  ctx.fillStyle = 'rgba(10, 16, 22, 0.6)';
  roundRect(ctx, width / 2 - w / 2, height * 0.2, w, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd76a';
  ctx.fillText(mission.message, width / 2, height * 0.2 + 28);
  ctx.textAlign = 'left';
}

function drawDial(ctx, cx, cy, r, label, fraction, digital, ticks) {
  const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.15, cx, cy, r);
  face.addColorStop(0, '#2b3540');
  face.addColorStop(1, '#12181f');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5a6672';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = '#aebfcc';
  ctx.fillStyle = '#aebfcc';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < ticks; i += 1) {
    const a = Math.PI * 0.75 + (i / ticks) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const needleAngle = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffb02e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleAngle) * r * 0.78, cy + Math.sin(needleAngle) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8fa5b5';
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r * 0.52);
  ctx.fillStyle = '#eaf3fa';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(digital, cx, cy + r * 0.78);
  ctx.textAlign = 'left';
}

function drawAttitude(ctx, plane, cx, cy, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchOffset = clamp(plane.pitch, -0.6, 0.6) * r * 1.1;
  ctx.fillStyle = '#3a7ca5';
  ctx.fillRect(-r, -r * 2 + pitchOffset, r * 2, r * 2);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r, pitchOffset, r * 2, r * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1;
  for (const step of [-0.3, -0.15, 0.15, 0.3]) {
    const y = pitchOffset + step * r * 1.1;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, y);
    ctx.lineTo(r * 0.3, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#5a6672';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // The fixed aeroplane symbol over the moving horizon.
  ctx.strokeStyle = '#ffb02e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy);
  ctx.lineTo(cx - r * 0.16, cy);
  ctx.lineTo(cx - r * 0.16, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.55, cy);
  ctx.lineTo(cx + r * 0.16, cy);
  ctx.lineTo(cx + r * 0.16, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#8fa5b5';
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', cx, cy + r + 12);
  ctx.textAlign = 'left';
}

function drawBar(ctx, x, y, w, label, fraction, color, text) {
  ctx.fillStyle = '#8fa5b5';
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.fillText(label, x, y - 4);
  ctx.fillStyle = '#12181f';
  roundRect(ctx, x, y, w, 10, 3);
  ctx.fill();
  ctx.fillStyle = color;
  if (fraction > 0.01) {
    roundRect(ctx, x, y, Math.max(6, w * clamp(fraction, 0, 1)), 10, 3);
    ctx.fill();
  }
  ctx.fillStyle = '#eaf3fa';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(text, x + w + 8, y + 10);
}

function drawLamp(ctx, x, y, label, lit, color) {
  ctx.fillStyle = lit ? color : '#232a31';
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fill();
  if (lit) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#8fa5b5';
  ctx.font = '600 8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + 20);
  ctx.textAlign = 'left';
}

/** The whole cockpit overlay for one frame: HUD top, panel bottom. */
export function drawCockpit(ctx, plane, mission, width, height, now) {
  drawCompassTape(ctx, plane, width);
  drawSortieState(ctx, mission, plane, width);
  drawMessage(ctx, mission, now, width, height);

  const panelY = height - PANEL_HEIGHT;
  const panel = ctx.createLinearGradient(0, panelY, 0, height);
  panel.addColorStop(0, '#1c232c');
  panel.addColorStop(0.12, '#232c36');
  panel.addColorStop(1, '#10151b');
  ctx.fillStyle = panel;
  ctx.fillRect(0, panelY, width, PANEL_HEIGHT);
  ctx.fillStyle = '#39434e';
  ctx.fillRect(0, panelY, width, 2);

  const cy = panelY + PANEL_HEIGHT / 2 + 4;
  const r = 52;
  drawAttitude(ctx, plane, 78, cy, r);
  drawDial(ctx, 196, cy, r, 'AIRSPEED KT', plane.speed / 100, `${Math.round(plane.speed * MS_TO_KT)}`, 10);
  drawDial(ctx, width - 196, cy, r, 'ALTIMETER FT', plane.y / 400, `${Math.round(plane.y * MS_TO_FT)}`, 10);
  drawDial(ctx, width - 78, cy, r, 'CLIMB FPM', (plane.verticalSpeed * MS_TO_FT * 60) / 4000 + 0.5, `${Math.round(plane.verticalSpeed * MS_TO_FT * 60)}`, 8);

  // Centre stack: the three big digital readouts and the warning lamps.
  const midX = width / 2;
  ctx.textAlign = 'center';
  const headingDeg = Math.round(((plane.heading * 180) / Math.PI % 360 + 360) % 360);
  const readouts = [
    ['ALT', `${Math.round(plane.y * MS_TO_FT)} FT`],
    ['SPD', `${Math.round(plane.speed * MS_TO_KT)} KT`],
    ['HDG', `${String(headingDeg).padStart(3, '0')}°`],
  ];
  readouts.forEach(([label, value], i) => {
    const x = midX + (i - 1) * 118;
    ctx.fillStyle = '#0b0f13';
    roundRect(ctx, x - 52, panelY + 18, 104, 44, 6);
    ctx.fill();
    ctx.strokeStyle = '#39434e';
    ctx.stroke();
    ctx.fillStyle = '#7fd4ff';
    ctx.font = '700 19px ui-monospace, monospace';
    ctx.fillText(value, x, panelY + 48);
    ctx.fillStyle = '#8fa5b5';
    ctx.font = '600 9px system-ui, sans-serif';
    ctx.fillText(label, x, panelY + 30);
  });
  ctx.textAlign = 'left';

  drawLamp(ctx, midX - 118, panelY + 92, 'STALL', plane.stalled, '#ff4b3e');
  drawLamp(ctx, midX - 40, panelY + 92, 'GEAR', plane.gearDown, '#3eff7a');
  drawLamp(ctx, midX + 40, panelY + 92, 'LOW FUEL', plane.fuel < 22, '#ffb02e');
  drawLamp(ctx, midX + 118, panelY + 92, 'GROUND', plane.onGround, '#7fd4ff');

  drawBar(ctx, midX - 168, panelY + 132, 120, 'FUEL', plane.fuel / 100, plane.fuel < 22 ? '#ff4b3e' : '#57b25e', `${Math.round(plane.fuel)}%`);
  drawBar(ctx, midX + 48, panelY + 132, 120, 'HULL', plane.hull / 100, plane.hull < 40 ? '#ff4b3e' : '#7fd4ff', `${Math.round(plane.hull)}%`);

  // The throttle quadrant, far right of the centre stack.
  const tx = width - 330;
  ctx.fillStyle = '#8fa5b5';
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.fillText('THROTTLE', tx, panelY + 76);
  ctx.fillStyle = '#12181f';
  roundRect(ctx, tx, panelY + 82, 12, 62, 4);
  ctx.fill();
  ctx.fillStyle = '#ffb02e';
  const knobY = panelY + 82 + (1 - plane.throttle) * 50;
  roundRect(ctx, tx - 4, knobY, 20, 12, 4);
  ctx.fill();
}
