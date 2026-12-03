// Ember Ridge Rally — cars and the race. One fixed-step update drives the
// player and the five AI rivals, counts laps through the checkpoints, and
// ranks the field by total progress so the position readout is always live.
import { CAR_LENGTH, CAR_WIDTH, DRIVERS, STEP, TOTAL_LAPS } from './config.js';
import { TRACK, nearestSample, pointAhead } from './track.js';

const ACCEL = 240;
const BRAKE = 420;
const REVERSE_MAX = 110;
const BASE_MAX = 300;
const BOOST_MAX = 420;
const BOOST_SECONDS = 1.2;
const OFFTRACK_MAX = 130;
const DRAG = 0.55;

// Seeded random, so a staged screenshot is the same every time.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function makeCar(driver, index, rng) {
  // Grid slots behind the start line, two abreast, in qualifying order.
  const row = Math.floor(index / 2);
  const side = index % 2 === 0 ? -24 : 24;
  const start = TRACK.points[TRACK.startIndex];
  const heading = TRACK.headings[TRACK.startIndex];
  const back = -row * 44 - 30;
  const x = start[0] + Math.cos(heading) * back + Math.cos(heading + Math.PI / 2) * side;
  const y = start[1] + Math.sin(heading) * back + Math.sin(heading + Math.PI / 2) * side;
  return {
    driver, x, y, angle: heading, speed: 0, sample: TRACK.startIndex,
    lap: 1, checkpoint: 0, finished: false, finishTime: null,
    progress: -row * 44, boost: 0, offTrack: false, drifting: false,
    lateral: (rng() - 0.5) * 44, skid: 0, boostFlash: 0,
  };
}

export function createRace(seed) {
  const rng = mulberry32(seed);
  const cars = DRIVERS.map((d, i) => makeCar(d, i, rng));
  return {
    cars, time: 0, countdown: 3.999, state: 'countdown', // 'countdown' | 'racing' | 'finished'
    lapTimes: [], bestLap: null, winner: null,
    skidMarks: [], particles: [], message: '',
    messageTime: 0, raceSeed: seed,
  };
}

// Steer a car toward a point ahead on the track: the player's autopilot
// and every AI rival use this, with their own lookahead and skill.
export function steerToward(car, lookahead, lateral) {
  const [tx, ty] = pointAhead(TRACK, car.sample, lookahead, lateral);
  const want = Math.atan2(ty - car.y, tx - car.x);
  return angleDiff(car.angle, want);
}

function targetSpeed(car, skill) {
  // Slow for the corner ahead: the sharper the turn, the slower.
  const ahead = TRACK.curvature[(car.sample + 55) % TRACK.count];
  const corner = Math.min(1, ahead / 1.1);
  return (BASE_MAX * (0.72 + 0.28 * (1 - corner))) * skill;
}

function stepCar(race, car, input, dt) {
  const onPad = TRACK.boostPads.some((p) => {
    const d = (p - car.sample + TRACK.count) % TRACK.count;
    return d < 6 || d > TRACK.count - 6;
  });
  if (onPad && car.boost <= 0) {
    car.boost = BOOST_SECONDS;
    car.boostFlash = 0.5;
    if (car.driver.player) { race.message = 'BOOST!'; race.messageTime = 1.0; }
  }
  if (car.boost > 0) car.boost -= dt;
  if (car.boostFlash > 0) car.boostFlash -= dt;

  const maxSpeed = car.boost > 0 ? BOOST_MAX : (car.offTrack ? OFFTRACK_MAX : BASE_MAX);
  const steer = input.steer;
  const grip = input.drift ? 0.45 : 1;
  // Steering bites harder the slower you go; drifting swings the tail out.
  const steerRate = (2.6 - Math.min(1.4, Math.abs(car.speed) / 320)) * (input.drift ? 1.7 : 1);
  car.angle += steer * steerRate * dt * Math.min(1, Math.abs(car.speed) / 90 + 0.25) * (car.speed < 0 ? -1 : 1);
  if (input.throttle) car.speed += ACCEL * dt;
  if (input.brake) car.speed -= (car.speed > 20 ? BRAKE : ACCEL * 0.55) * dt;
  if (!input.throttle && !input.brake) car.speed -= car.speed * DRAG * dt * 0.6;
  car.speed -= car.speed * DRAG * dt * (car.offTrack ? 1.6 : 1);
  if (car.speed > maxSpeed) car.speed = Math.max(maxSpeed, car.speed - 900 * dt);
  if (car.speed < -REVERSE_MAX) car.speed = -REVERSE_MAX;

  const vx = Math.cos(car.angle) * car.speed;
  const vy = Math.sin(car.angle) * car.speed;
  // Drift slides the car sideways a little, and leaves skid marks.
  const slide = input.drift && Math.abs(car.speed) > 180 ? 0.22 : 0.04;
  const latX = Math.cos(car.angle + Math.PI / 2);
  const latY = Math.sin(car.angle + Math.PI / 2);
  car.x += (vx + latX * car.speed * slide * steer * 0.4) * dt;
  car.y += (vy + latY * car.speed * slide * steer * 0.4) * dt;
  car.drifting = input.drift && Math.abs(car.speed) > 180 && steer !== 0;

  if (car.drifting || (car.boost > 0)) {
    race.particles.push({
      x: car.x - Math.cos(car.angle) * CAR_LENGTH * 0.6,
      y: car.y - Math.sin(car.angle) * CAR_LENGTH * 0.6,
      life: car.boost > 0 ? 0.35 : 0.5, max: 0.5,
      kind: car.boost > 0 ? 'flame' : 'smoke', size: car.boost > 0 ? 5 : 7,
    });
    if (car.drifting) {
      race.skidMarks.push({ x: car.x, y: car.y, angle: car.angle, life: 2.2 });
      if (race.skidMarks.length > 240) race.skidMarks.shift();
    }
  }
  if (car.offTrack && Math.abs(car.speed) > 60 && Math.random() < 0.3) {
    race.particles.push({ x: car.x, y: car.y, life: 0.4, max: 0.4, kind: 'dust', size: 6 });
  }

  // Progress: nearest sample, unwrapped across the start line.
  const near = nearestSample(TRACK, car.x, car.y, car.sample);
  // A car that has run far off the track is put back on it, slow, facing
  // the right way — otherwise a missed corner ends the race.
  if (near.distance > 170) {
    const p = TRACK.points[near.index];
    car.x = p[0]; car.y = p[1];
    car.angle = TRACK.headings[near.index];
    car.speed *= 0.4;
  }
  const prevSample = car.sample;
  const raw = near.index;
  let delta = raw - car.sample;
  if (delta > TRACK.count / 2) delta -= TRACK.count;
  if (delta < -TRACK.count / 2) delta += TRACK.count;
  car.sample = (car.sample + delta + TRACK.count) % TRACK.count;
  car.offTrack = near.distance > TRACK.halfWidth - 6;
  car.progress += delta * (TRACK.length / TRACK.count);

  // Checkpoints, then the start line, complete a lap. Crossing is tested
  // on the interval the car just travelled, so a sample that jumps across
  // the track's fold can never skip a checkpoint or the start line.
  const crossed = (target) => {
    if (car.sample >= prevSample) return target > prevSample && target <= car.sample;
    return target > prevSample || target <= car.sample;
  };
  while (car.checkpoint < 3 && crossed(TRACK.checkpoints[car.checkpoint])) car.checkpoint += 1;
  if (car.checkpoint >= 3 && crossed(0) && car.progress > TRACK.length * 0.6) {
    car.checkpoint = 0;
    if (!car.finished) {
      const lapTime = race.time - (car.lapStart ?? race.time);
      if (car.driver.player) {
        race.lapTimes.push(lapTime);
        if (race.bestLap === null || lapTime < race.bestLap) race.bestLap = lapTime;
      }
      car.lap += 1;
      car.lapStart = race.time;
      if (car.lap > TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = race.time;
        if (!race.winner) race.winner = car;
      }
    }
  }
}

function stepAI(race, car, dt) {
  const lookahead = 26 + Math.abs(car.speed) * 0.09;
  // Each rival holds its own line through the corners.
  car.lateral += (Math.sin(race.time * 0.4 + car.driver.number.charCodeAt(0)) * 26 - car.lateral) * dt * 0.5;
  const steer = Math.max(-1, Math.min(1, steerToward(car, lookahead, car.lateral) * 2.2));
  const want = targetSpeed(car, car.driver.skill);
  // Rubber-banding: the field stays close for a whole race.
  const player = race.cars[0];
  const gap = player.progress - car.progress;
  const banded = want * (gap > 300 ? 1.08 : gap < -300 ? 0.92 : 1);
  const throttle = car.speed < banded;
  const brake = car.speed > banded * 1.12;
  stepCar(race, car, { steer, throttle, brake, drift: false }, dt);
}

function collideCars(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = CAR_LENGTH * 0.85;
      if (dist > 0.01 && dist < min) {
        const push = (min - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg * 0.96; b.speed = avg * 0.96;
      }
    }
  }
}

export function stepRace(race, playerInput, dt = STEP) {
  if (race.state === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.state = 'racing';
      race.time = 0;
      race.cars.forEach((c) => { c.lapStart = 0; });
    }
    return;
  }
  if (race.state !== 'racing') return;
  race.time += dt;
  if (race.messageTime > 0) race.messageTime -= dt;
  race.particles = race.particles.filter((p) => (p.life -= dt) > 0);
  race.skidMarks = race.skidMarks.filter((s) => (s.life -= dt * 0.4) > 0);

  const player = race.cars[0];
  stepCar(race, player, playerInput, dt);
  for (let i = 1; i < race.cars.length; i += 1) stepAI(race, race.cars[i], dt);
  collideCars(race.cars);

  // Live positions, by total progress (finished cars first, by finish time).
  const ranked = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  ranked.forEach((c, i) => { c.position = i + 1; });
  if (player.finished) {
    race.state = 'finished';
    race.finishOrder = ranked;
  } else if (race.cars.every((c) => c.finished)) {
    race.state = 'finished';
    race.finishOrder = ranked;
  }
}

export function playerPosition(race) {
  return race.cars[0].position ?? 1;
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
