// Ember Ridge Rally — everything the eye sees: the volcano island, the
// circuit, the six cars, and a HUD that stays off the road. All drawing is
// plain canvas 2D, system fonts only, no images and no network.
import { CAR_LENGTH, CAR_WIDTH, TOTAL_LAPS, WORLD_HEIGHT, WORLD_WIDTH } from './config.js';
import { TRACK } from './track.js';
import { formatTime, playerPosition } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_COUNTDOWN = 'countdown';

// Trees and rocks scattered off the track, fixed by a seeded shuffle so
// every render of the same seed looks the same.
function scatter(seed, count, minX, maxX, minY, maxY) {
  let a = seed;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    a = (a * 1664525 + 1013904223) >>> 0;
    const x = minX + (a / 4294967296) * (maxX - minX);
    a = (a * 1664525 + 1013904223) >>> 0;
    const y = minY + (a / 4294967296) * (maxY - minY);
    out.push([x, y, 10 + (a % 14)]);
  }
  return out;
}
const TREES = scatter(1234, 46, 40, 1240, 40, 680);
const ROCKS = scatter(987, 22, 40, 1240, 40, 680);

function onTrack(x, y) {
  for (let i = 0; i < TRACK.count; i += 12) {
    const p = TRACK.points[i];
    if (Math.hypot(p[0] - x, p[1] - y) < TRACK.halfWidth + 26) return true;
  }
  return false;
}
const TREES_OFF = TREES.filter(([x, y]) => !onTrack(x, y));
const ROCKS_OFF = ROCKS.filter(([x, y]) => !onTrack(x, y));

function tracePath(ctx, points, close = true) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  if (close) ctx.closePath();
}

function drawTrack(ctx) {
  // Grass.
  ctx.fillStyle = '#2e6b34';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  // Lava lake in the infield, with a glowing rim.
  ctx.fillStyle = '#ff5a1f';
  ctx.beginPath(); ctx.ellipse(640, 380, 210, 110, -0.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffb020';
  ctx.beginPath(); ctx.ellipse(640, 380, 170, 84, -0.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff7a2f';
  ctx.beginPath(); ctx.ellipse(610, 365, 90, 42, 0.2, 0, Math.PI * 2); ctx.fill();
  // Trees and rocks.
  for (const [x, y, r] of TREES_OFF) {
    ctx.fillStyle = '#1d4d24'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f9e4d'; ctx.beginPath(); ctx.arc(x - 3, y - 3, r * 0.62, 0, Math.PI * 2); ctx.fill();
  }
  for (const [x, y, r] of ROCKS_OFF) {
    ctx.fillStyle = '#8a8f98'; ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  // Asphalt: wide dark stroke, then a narrower inner stroke.
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  tracePath(ctx, TRACK.points);
  ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = TRACK.halfWidth * 2 + 10; ctx.stroke();
  tracePath(ctx, TRACK.points);
  ctx.strokeStyle = '#2b2f38'; ctx.lineWidth = TRACK.halfWidth * 2; ctx.stroke();
  // Red-white edge dashes.
  ctx.setLineDash([26, 26]);
  tracePath(ctx, TRACK.points);
  ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 5; ctx.stroke();
  ctx.setLineDash([]);
  // Centre dashed line.
  ctx.setLineDash([18, 22]);
  tracePath(ctx, TRACK.points);
  ctx.strokeStyle = '#f5d90a'; ctx.lineWidth = 3; ctx.stroke();
  ctx.setLineDash([]);
  // Boost pads: orange chevrons across the asphalt.
  for (const idx of TRACK.boostPads) {
    const p = TRACK.points[idx];
    const h = TRACK.headings[idx];
    ctx.save();
    ctx.translate(p[0], p[1]); ctx.rotate(h);
    ctx.fillStyle = '#ff7a00';
    for (let k = -1; k <= 1; k += 1) {
      ctx.beginPath();
      ctx.moveTo(-14 + k * 14, -TRACK.halfWidth + 8);
      ctx.lineTo(-2 + k * 14, 0);
      ctx.lineTo(-14 + k * 14, TRACK.halfWidth - 8);
      ctx.lineTo(-6 + k * 14, TRACK.halfWidth - 8);
      ctx.lineTo(6 + k * 14, 0);
      ctx.lineTo(-6 + k * 14, -TRACK.halfWidth + 8);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // Start / finish checker line.
  const s = TRACK.points[TRACK.startIndex];
  const sh = TRACK.headings[TRACK.startIndex];
  ctx.save();
  ctx.translate(s[0], s[1]); ctx.rotate(sh);
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(-8 + row * 8, -TRACK.halfWidth + col * (TRACK.halfWidth * 2 / 8), 8, TRACK.halfWidth * 2 / 8);
    }
  }
  ctx.restore();
}

function drawCar(ctx, car, isPlayer) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(2, 3, CAR_LENGTH * 0.62, CAR_WIDTH * 0.62, 0, 0, Math.PI * 2); ctx.fill();
  // Body: a wedge with a pointed nose, told apart by colour and number.
  ctx.fillStyle = car.driver.dark;
  ctx.beginPath();
  ctx.moveTo(CAR_LENGTH / 2, 0);
  ctx.lineTo(CAR_LENGTH * 0.1, -CAR_WIDTH / 2);
  ctx.lineTo(-CAR_LENGTH / 2, -CAR_WIDTH * 0.42);
  ctx.lineTo(-CAR_LENGTH / 2, CAR_WIDTH * 0.42);
  ctx.lineTo(CAR_LENGTH * 0.1, CAR_WIDTH / 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = car.driver.color;
  ctx.beginPath();
  ctx.moveTo(CAR_LENGTH / 2 - 2, 0);
  ctx.lineTo(CAR_LENGTH * 0.05, -CAR_WIDTH / 2 + 2);
  ctx.lineTo(-CAR_LENGTH / 2 + 3, -CAR_WIDTH * 0.36);
  ctx.lineTo(-CAR_LENGTH / 2 + 3, CAR_WIDTH * 0.36);
  ctx.lineTo(CAR_LENGTH * 0.05, CAR_WIDTH / 2 - 2);
  ctx.closePath(); ctx.fill();
  // Cockpit and rear wing.
  ctx.fillStyle = '#101418';
  ctx.beginPath(); ctx.ellipse(-2, 0, 7, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = car.driver.dark;
  ctx.fillRect(-CAR_LENGTH / 2 - 1, -CAR_WIDTH / 2 - 1, 4, CAR_WIDTH + 2);
  // Headlights.
  ctx.fillStyle = '#fff8c0';
  ctx.fillRect(CAR_LENGTH / 2 - 3, -CAR_WIDTH / 2 + 3, 3, 3);
  ctx.fillRect(CAR_LENGTH / 2 - 3, CAR_WIDTH / 2 - 6, 3, 3);
  // Number on the nose.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(car.driver.number, 2, 0);
  if (isPlayer) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, CAR_LENGTH * 0.75, 0, Math.PI * 2); ctx.stroke();
  }
  // Boost flame.
  if (car.boost > 0) {
    ctx.fillStyle = '#ff9d00';
    ctx.beginPath();
    ctx.moveTo(-CAR_LENGTH / 2, -6);
    ctx.lineTo(-CAR_LENGTH / 2 - 16 - Math.random() * 10, 0);
    ctx.lineTo(-CAR_LENGTH / 2, 6);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawHud(ctx, race) {
  const player = race.cars[0];
  ctx.fillStyle = 'rgba(10,14,20,0.82)';
  ctx.fillRect(0, 0, WORLD_WIDTH, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 18, 30);
  ctx.fillStyle = '#00e5c0';
  ctx.fillText(`POS ${playerPosition(race)}/6`, 150, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(`TIME ${formatTime(race.time)}`, 300, 30);
  ctx.fillText(`BEST ${formatTime(race.bestLap)}`, 480, 30);
  ctx.fillStyle = '#ffb020';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(Math.abs(player.speed) * 0.72)} km/h`, WORLD_WIDTH - 18, 30);
  ctx.textAlign = 'left';
  // Speed bar under the top bar.
  const frac = Math.min(1, Math.abs(player.speed) / 420);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(18, 48, 220, 5);
  ctx.fillStyle = player.boost > 0 ? '#ff7a00' : '#00e5c0';
  ctx.fillRect(18, 48, 220 * frac, 5);
  if (race.messageTime > 0) {
    ctx.fillStyle = '#ff7a00';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(race.message, WORLD_WIDTH / 2, 110);
    ctx.textAlign = 'left';
  }
}

function overlay(ctx, title, lines, accent = '#ffffff') {
  ctx.fillStyle = 'rgba(8,12,18,0.72)';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  ctx.fillStyle = accent;
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(title, WORLD_WIDTH / 2, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = '22px system-ui, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, WORLD_WIDTH / 2, 280 + i * 34));
  ctx.textAlign = 'left';
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  function draw(race, screen, bestLapMs) {
    ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    drawTrack(ctx);
    // Skid marks, fading.
    for (const s of race.skidMarks) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.5, s.life / 2.2 * 0.5);
      ctx.translate(s.x, s.y); ctx.rotate(s.angle);
      ctx.fillStyle = '#111111';
      ctx.fillRect(-10, -7, 20, 3); ctx.fillRect(-10, 4, 20, 3);
      ctx.restore();
    }
    // Particles.
    for (const p of race.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.kind === 'flame' ? '#ff9d00' : p.kind === 'dust' ? '#c9a86a' : '#dddddd';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.life / p.max + 0.4), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Cars, slowest first so the leader paints last.
    const order = [...race.cars].sort((a, b) => a.progress - b.progress);
    for (const car of order) drawCar(ctx, car, car.driver.player);
    drawHud(ctx, race);

    if (screen === SCREEN_TITLE) {
      overlay(ctx, 'EMBER RIDGE RALLY', [
        'A 3-lap race around a volcano island — hairpin, chicane, boost pads.',
        '6 cars. Brake early for the corners, drift with SPACE, hit the orange pads.',
        '',
        '↑ / W accelerate    ↓ / S brake    ← → / A D steer    SPACE drift',
        'P pause    R restart    ENTER start',
        bestLapMs ? `Best lap: ${formatTime(bestLapMs / 1000)}` : 'No best lap yet — set one!',
      ], '#ffb020');
      // Countdown lights on the title screen.
      for (let i = 0; i < 3; i += 1) {
        ctx.fillStyle = '#ff3b30';
        ctx.beginPath(); ctx.arc(WORLD_WIDTH / 2 - 52 + i * 52, 480, 20, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PRESS ENTER TO RACE', WORLD_WIDTH / 2, 540);
      ctx.textAlign = 'left';
    } else if (screen === SCREEN_COUNTDOWN) {
      const lit = race.countdown > 3 ? 0 : race.countdown > 2 ? 1 : race.countdown > 1 ? 2 : 3;
      for (let i = 0; i < 3; i += 1) {
        ctx.fillStyle = i < lit ? '#ff3b30' : '#3a1512';
        ctx.beginPath(); ctx.arc(WORLD_WIDTH / 2 - 52 + i * 52, 150, 26, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lit >= 3 ? 'GO!' : `${Math.ceil(race.countdown)}`, WORLD_WIDTH / 2, 230);
      ctx.textAlign = 'left';
    } else if (screen === SCREEN_PAUSED) {
      overlay(ctx, 'PAUSED', ['P or ENTER to keep racing', 'R to restart the race']);
    } else if (screen === SCREEN_OVER) {
      const order = race.finishOrder ?? [...race.cars].sort((a, b) => b.progress - a.progress);
      const lines = order.map((c, i) => {
        const t = c.finished ? formatTime(c.finishTime) : `Lap ${Math.min(c.lap, TOTAL_LAPS)}`;
        return `${i + 1}.  ${c.driver.name}  #${c.driver.number}   ${t}`;
      });
      overlay(ctx, race.winner?.driver.player ? 'YOU WIN!' : `${race.winner?.driver.name ?? ''} WINS`, [
        ...lines,
        '',
        `Your best lap: ${formatTime(race.bestLap)}   •   Press R to race again`,
      ], race.winner?.driver.player ? '#00e5c0' : '#ffb020');
    }
  }
  return { draw };
}
