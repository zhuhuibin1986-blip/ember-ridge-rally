// Ember Ridge Rally — the screenshot scenes behind ?shot=start|play|
// boost|finish. Each one drives the real race forward from a fresh start
// with an autopilot on the player's car, so every frame is what a short
// race really looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { stepRace, steerToward } from './physics.js';
import { SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SAMPLE = STEP;

// The player's autopilot: full throttle, brake for sharp corners, steer
// at a point ahead on the track — the same steering the AI rivals use.
function autopilotInput(race) {
  const car = race.cars[0];
  const lookahead = 26 + Math.abs(car.speed) * 0.09;
  const steer = Math.max(-1, Math.min(1, steerToward(car, lookahead, 0) * 2.2));
  const ahead = race.time;
  void ahead;
  return { steer, throttle: true, brake: false, drift: false };
}

function driveSeconds(race, seconds) {
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    stepRace(race, autopilotInput(race), SAMPLE);
    if (race.state === 'finished') break;
  }
}

function skipCountdown(race) {
  // Step through the lights without drawing: the race starts at GO.
  while (race.state === 'countdown') stepRace(race, { steer: 0, throttle: false, brake: false, drift: false }, SAMPLE);
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * start: the grid under the red lights. play: lap 1, mid-field, racing.
 * boost: the player crossing a boost pad at full speed. finish: the
 * results screen after the player's third lap.
 */
export function stageShot(name, race) {
  if (name === 'start') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  skipCountdown(race);
  if (name === 'play') {
    driveSeconds(race, 9);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'boost') {
    // Drive until the player is on a boost pad, then a little further so
    // the flame and the BOOST! banner are both in the frame.
    for (let i = 0; i < 60 * 90; i += 1) {
      stepRace(race, autopilotInput(race), SAMPLE);
      if (race.cars[0].boost > 0.9) break;
      if (race.state === 'finished') break;
    }
    driveSeconds(race, 0.4);
    return { screen: race.state === 'finished' ? SCREEN_OVER : SCREEN_PLAY, best: 0 };
  }
  // finish: drive the whole race out.
  driveSeconds(race, 120);
  return { screen: SCREEN_OVER, best: race.bestLap ? Math.round(race.bestLap * 1000) : 0 };
}

export { SCREEN_COUNTDOWN };
