// Ember Ridge Rally — boot and the one loop. Input is read every frame,
// the race advances in fixed 1/60 s steps, and the renderer paints what
// is there. Screens: title, countdown, play, paused, results.
//
// ?seed=N fixes the field. ?shot=start|play|boost|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRace, stepRace } from './physics.js';
import { boostSound, countBeep, finishFanfare, unlockAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261203;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(seed);
window.__race = race; // for play-testing: read lap, position, speed live.
const renderer = createRenderer(canvas);

function readBest() {
  try { return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; } catch { return 0; }
}
function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); } catch { /* private windows */ }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const keys = new Set();
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCountdownSecond = 4;
  let lastBoost = 0;

  function announce(message) { status.textContent = message; }
  function playerInput() {
    const up = keys.has('ArrowUp') || keys.has('KeyW');
    const down = keys.has('ArrowDown') || keys.has('KeyS');
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    return {
      steer: (left ? -1 : 0) + (right ? 1 : 0),
      throttle: up, brake: down,
      drift: keys.has('Space'),
    };
  }
  function startRace() {
    const fresh = createRace(seed);
    race.cars = fresh.cars; race.time = 0; race.countdown = 3.999;
    race.state = 'countdown'; race.lapTimes = []; race.bestLap = null;
    race.winner = null; race.skidMarks = []; race.particles = [];
    race.message = ''; race.messageTime = 0;
    lastCountdownSecond = 4; lastBoost = 0;
    screen = SCREEN_COUNTDOWN;
    announce('Lights out in 3, 2, 1...');
  }
  function finishRace() {
    screen = SCREEN_OVER;
    if (race.bestLap !== null) {
      const ms = Math.round(race.bestLap * 1000);
      if (ms < best || best === 0) { best = ms; saveBest(best); }
    }
    finishFanfare();
    announce(`Finished. ${race.winner?.driver.name ?? ''} wins. Best lap ${race.bestLap ?? 0}.`);
  }

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    unlockAudio();
    keys.add(event.code);
    if (event.code === 'Enter' || event.code === 'Space') {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startRace();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    } else if (event.code === 'KeyP') {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    } else if (event.code === 'KeyR') {
      startRace();
    } else if (event.code === 'KeyM') {
      // Mute is in audio.js; kept out of the HUD to keep the screen clean.
      import('./audio.js').then((m) => m.toggleMute());
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  canvas.addEventListener('click', () => {
    unlockAudio();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startRace();
  });

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      if (screen === SCREEN_COUNTDOWN) {
        const before = race.countdown;
        stepRace(race, playerInput(), STEP);
        const second = Math.ceil(race.countdown);
        if (second < lastCountdownSecond) { lastCountdownSecond = second; countBeep(second <= 0); }
        if (race.state === 'racing') { screen = SCREEN_PLAY; announce('Go!'); }
      } else if (screen === SCREEN_PLAY) {
        if (race.cars[0].boost > 0 && lastBoost <= 0) boostSound();
        lastBoost = race.cars[0].boost;
        stepRace(race, playerInput(), STEP);
        if (race.state === 'finished') finishRace();
      }
    }
    renderer.draw(race, screen, best);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
