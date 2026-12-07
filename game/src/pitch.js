// Pitch geometry: the rectangle, the lines on it, the two goals and the places a
// dead ball is restarted from. Everything here is pure position math; the renderer
// draws the same numbers, so what you see is what the rules enforce.
import { CROSSBAR_Z, GOAL_DEPTH, GOAL_HALF_HEIGHT, PITCH, PITCH_CENTER_X, PITCH_CENTER_Y } from './config.js';

export const GOAL_LEFT = { x: PITCH.x, centerY: PITCH_CENTER_Y, halfHeight: GOAL_HALF_HEIGHT, depth: GOAL_DEPTH };
export const GOAL_RIGHT = { x: PITCH.x + PITCH.w, centerY: PITCH_CENTER_Y, halfHeight: GOAL_HALF_HEIGHT, depth: GOAL_DEPTH };

/** The goal a team attacks: home attacks the right-hand goal, away the left. */
export function attackGoal(team) {
  return team.attacksRight ? GOAL_RIGHT : GOAL_LEFT;
}

/** The goal a team defends. */
export function defendGoal(team) {
  return team.attacksRight ? GOAL_LEFT : GOAL_RIGHT;
}

/** +1 when a team attacks to the right, -1 when it attacks to the left. */
export function attackDirection(team) {
  return team.attacksRight ? 1 : -1;
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/** Is a point inside the pitch rectangle (goals excluded)? */
export function insidePitch(x, y) {
  return x >= PITCH.x && x <= PITCH.x + PITCH.w && y >= PITCH.y && y <= PITCH.y + PITCH.h;
}

/** Is a point inside a goal mouth, at a height under the crossbar? */
export function insideGoalMouth(x, y, z) {
  if (z >= CROSSBAR_Z) return false;
  if (x < PITCH.x - GOAL_DEPTH || x > PITCH.x + PITCH.w + GOAL_DEPTH) return false;
  return Math.abs(y - PITCH_CENTER_Y) <= GOAL_HALF_HEIGHT;
}

/**
 * Which boundary the ball crossed, if any: 'left' | 'right' for the goal lines,
 * 'top' | 'bottom' for the touchlines, or null while it is still in play.
 */
export function crossedBoundary(x, y) {
  if (x < PITCH.x) return 'left';
  if (x > PITCH.x + PITCH.w) return 'right';
  if (y < PITCH.y) return 'top';
  if (y > PITCH.y + PITCH.h) return 'bottom';
  return null;
}

/** The spot a throw-in is taken from: the touchline where the ball went out. */
export function throwInSpot(x, y) {
  return { x: clamp(x, PITCH.x + 20, PITCH.x + PITCH.w - 20), y: y < PITCH.y ? PITCH.y : PITCH.y + PITCH.h };
}

/** The spot a goal kick is taken from: inside the defending team's six-yard box. */
export function goalKickSpot(team) {
  const goal = defendGoal(team);
  const inward = team.attacksRight ? 70 : -70;
  return { x: goal.x + inward, y: PITCH_CENTER_Y };
}

/** The corner flag a corner kick is taken from. */
export function cornerSpot(attackingTeam, ballY) {
  const goal = attackGoal(attackingTeam);
  const top = ballY < PITCH_CENTER_Y;
  return {
    x: goal.x + (attackingTeam.attacksRight ? -14 : 14),
    y: top ? PITCH.y + 14 : PITCH.y + PITCH.h - 14,
  };
}

/** The kickoff spot: the centre spot. */
export function kickoffSpot() {
  return { x: PITCH_CENTER_X, y: PITCH_CENTER_Y };
}

/**
 * The penalty-box corners, for the renderer and for the goalkeeper's patrol: each box
 * is 150 px deep and 300 px tall, centred on the goal.
 */
export function penaltyBox(team) {
  const goal = defendGoal(team);
  const depth = 150;
  const halfHeight = 150;
  const x0 = team.attacksRight ? PITCH.x : PITCH.x + PITCH.w - depth;
  return {
    x: x0,
    y: PITCH_CENTER_Y - halfHeight,
    w: depth,
    h: halfHeight * 2,
    goalLineX: goal.x,
  };
}
