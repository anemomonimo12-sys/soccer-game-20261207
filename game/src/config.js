// Tuning and identity for Rovers vs Comets, a 5-a-side arcade soccer match.
// All sizes are canvas pixels; the pitch is drawn inside a 1280x720 canvas.
export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

// The pitch rectangle, with stands and a scoreboard strip around it.
export const PITCH = { x: 150, y: 104, w: 980, h: 512 };
export const PITCH_CENTER_X = PITCH.x + PITCH.w / 2;
export const PITCH_CENTER_Y = PITCH.y + PITCH.h / 2;

// Goal mouths: centred on each end line. The crossbar is 42 px of ball height.
export const GOAL_HALF_HEIGHT = 56;
export const GOAL_DEPTH = 26;
export const CROSSBAR_Z = 42;

// Match shape: a 2-minute match, or first to 3 goals.
export const MATCH_SECONDS = 120;
export const WINNING_GOALS = 3;
export const GOAL_CELEBRATION_SECONDS = 2.6;
export const RESTART_PAUSE_SECONDS = 0.9;

// Players: 5 a side, goalkeeper plus four outfielders.
export const TEAM_SIZE = 5;
export const PLAYER_RADIUS = 13;
export const PLAYER_MAX_SPEED = 235;
export const PLAYER_SPRINT_SPEED = 305;
export const PLAYER_ACCEL = 1700;
export const STAMINA_MAX = 100;
export const STAMINA_SPRINT_DRAIN = 24;
export const STAMINA_REGEN = 13;
export const STAMINA_TIRED_BELOW = 25;
export const TIRED_SPEED_FACTOR = 0.72;

// The ball: how it rolls, flies and is struck.
export const BALL_RADIUS = 9;
export const BALL_ROLL_FRICTION = 1.15;
export const BALL_AIR_DRAG = 0.12;
export const BALL_GRAVITY = 980;
export const BALL_BOUNCE = 0.42;
export const PASS_SPEED = 560;
export const SHOT_SPEED = 820;
export const SHOT_LIFT = 210;
export const DRIBBLE_OFFSET = 17;
export const CATCH_RADIUS = 22;
export const CATCH_MAX_SPEED = 430;
export const TACKLE_RADIUS = 24;
export const TACKLE_COOLDOWN = 0.7;

export const STEP = 1 / 60;

export const HOME_TEAM = {
  name: 'Harbor Rovers',
  short: 'ROV',
  shirt: '#2f9df0',
  shirtDark: '#1c6fb8',
  shorts: '#f4f6f8',
  sock: '#2f9df0',
  attacksRight: true,
};

export const AWAY_TEAM = {
  name: 'Ember Comets',
  short: 'COM',
  shirt: '#ff8a2a',
  shirtDark: '#c85f0e',
  shorts: '#23272e',
  sock: '#ff8a2a',
  attacksRight: false,
};

// Formation spots, as fractions of the pitch measured from the team's own goal
// (u across, v down). Goalkeeper, defender, midfielder, two forwards.
export const FORMATION = [
  { role: 'GK', u: 0.045, v: 0.5 },
  { role: 'DF', u: 0.27, v: 0.5 },
  { role: 'MF', u: 0.47, v: 0.5 },
  { role: 'FW', u: 0.66, v: 0.3 },
  { role: 'FW', u: 0.66, v: 0.7 },
];

export const SHIRT_NUMBERS = [1, 4, 8, 9, 11];
