// Ember Ridge Rally — shared constants. All speeds are in world units per
// second on a 1280x720 track; the speedometer shows speed * KMH_PER_UNIT.
export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const STEP = 1 / 60;
export const TOTAL_LAPS = 3;
export const TRACK_WIDTH = 104;
export const CAR_LENGTH = 30;
export const CAR_WIDTH = 16;
export const KMH_PER_UNIT = 0.72;
export const BEST_KEY = 'ember-ridge-rally-best-lap-ms';

// The circuit's control points, in order around the loop. A hairpin bites
// into the west side (points 12-14) and a chicane kinks the north straight
// (points 7-9), so the track is recognisable from a single screenshot.
export const CONTROL_POINTS = [
  [170, 540], [380, 615], [640, 625], [900, 595], [1085, 515],
  [1150, 390], [1080, 270], [930, 185], [800, 230], [660, 155],
  [480, 175], [330, 250], [240, 340], [165, 430], [235, 505],
];

// The six-car field: the player is car 0 (teal). Each rival has its own
// colour, number and skill, so the field stays close for a whole race.
export const DRIVERS = [
  { name: 'YOU', color: '#00e5c0', dark: '#009e86', number: '7', skill: 1.0, player: true },
  { name: 'ASH', color: '#ff4d5e', dark: '#b32a38', number: '3', skill: 0.97 },
  { name: 'EMBER', color: '#ffb020', dark: '#b97a00', number: '11', skill: 0.95 },
  { name: 'MIST', color: '#9b7bff', dark: '#5f43c4', number: '21', skill: 0.93 },
  { name: 'FERN', color: '#7ee081', dark: '#3f9e4d', number: '44', skill: 0.91 },
  { name: 'ROSE', color: '#ff7ad9', dark: '#c44a9e', number: '88', skill: 0.89 },
];
