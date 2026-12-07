// The ball: rolling, flying, being struck and being caught. A ball has a place on
// the pitch, a height above it, and optionally an owner who is dribbling it. The
// match asks this file what happened to the ball each step: a goal, a line crossed,
// or nothing.
import {
  BALL_AIR_DRAG, BALL_BOUNCE, BALL_GRAVITY, BALL_RADIUS, BALL_ROLL_FRICTION,
  CATCH_MAX_SPEED, CATCH_RADIUS, DRIBBLE_OFFSET, GOAL_HALF_HEIGHT, PASS_SPEED,
  PITCH, PITCH_CENTER_Y, SHOT_LIFT, SHOT_SPEED,
} from './config.js';
import { clamp, crossedBoundary, distance, insideGoalMouth } from './pitch.js';

export const BALL_FREE = 0;
export const BALL_GOAL_HOME = 1;
export const BALL_GOAL_AWAY = 2;
export const BALL_OUT = 3;

export function createBall() {
  return {
    x: PITCH.x + PITCH.w / 2,
    y: PITCH_CENTER_Y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: null,
    lastTouch: null,
    trail: [],
  };
}

/** Put the ball at a spot, still, owned by no one. */
export function placeBall(ball, x, y) {
  ball.x = x;
  ball.y = y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.owner = null;
  ball.trail.length = 0;
}

/**
 * Strike the ball from a player toward a point: a pass rolls along the ground, a
 * shot leaves it with lift so it rises and dips. The ball's owner lets go.
 */
export function kickBall(ball, from, targetX, targetY, kind) {
  const dx = targetX - from.x;
  const dy = targetY - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = kind === 'shoot' ? SHOT_SPEED : PASS_SPEED;
  ball.owner = null;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = kind === 'shoot' ? SHOT_LIFT : 0;
  ball.z = Math.max(ball.z, 2);
  ball.lastTouch = from;
}

/** Give the ball to a player standing over it: they start dribbling. */
export function giveBall(ball, player) {
  ball.owner = player;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.z = 0;
  ball.lastTouch = player;
}

/**
 * Advance the ball one step. A dribbled ball rides just ahead of its owner; a free
 * ball rolls, slows, rises and falls, and bounces off the posts. Returns a BALL_*
 * code saying what the step ended in.
 */
export function updateBall(ball, dt) {
  if (ball.owner) {
    const owner = ball.owner;
    ball.x = owner.x + Math.cos(owner.facing) * DRIBBLE_OFFSET;
    ball.y = owner.y + Math.sin(owner.facing) * DRIBBLE_OFFSET;
    ball.z = 0;
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.trail.length = 0;
    return BALL_FREE;
  }

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const roll = Math.exp(-BALL_ROLL_FRICTION * dt);
  ball.vx *= roll;
  ball.vy *= roll;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz * dt;
    ball.vz -= BALL_GRAVITY * dt;
    ball.vx *= Math.exp(-BALL_AIR_DRAG * dt);
    ball.vy *= Math.exp(-BALL_AIR_DRAG * dt);
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) > 90 ? -ball.vz * BALL_BOUNCE : 0;
    }
  }
  if (Math.hypot(ball.vx, ball.vy) < 4 && ball.z === 0) {
    ball.vx = 0;
    ball.vy = 0;
  }

  // A short trail so a fast ball still reads at speed.
  ball.trail.unshift({ x: ball.x, y: ball.y });
  if (ball.trail.length > 7) ball.trail.pop();

  // Goal posts: a ball hitting a post bounces back into play.
  const postTop = PITCH_CENTER_Y - GOAL_HALF_HEIGHT;
  const postBottom = PITCH_CENTER_Y + GOAL_HALF_HEIGHT;
  const nearPostY = Math.abs(ball.y - postTop) < BALL_RADIUS + 3 || Math.abs(ball.y - postBottom) < BALL_RADIUS + 3;
  if (nearPostY && ball.z < 40) {
    if (ball.x < PITCH.x + BALL_RADIUS && ball.vx < 0) {
      ball.x = PITCH.x + BALL_RADIUS;
      ball.vx = Math.abs(ball.vx) * 0.55;
    } else if (ball.x > PITCH.x + PITCH.w - BALL_RADIUS && ball.vx > 0) {
      ball.x = PITCH.x + PITCH.w - BALL_RADIUS;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
  }

  // A ball in a goal mouth, under the bar, that crossed the line is a goal.
  if (ball.x < PITCH.x && insideGoalMouth(ball.x, ball.y, ball.z)) return BALL_GOAL_AWAY;
  if (ball.x > PITCH.x + PITCH.w && insideGoalMouth(ball.x, ball.y, ball.z)) return BALL_GOAL_HOME;
  if (crossedBoundary(ball.x, ball.y)) return BALL_OUT;
  return BALL_FREE;
}

/**
 * Let nearby players collect a slow free ball: the nearest player inside the catch
 * radius takes it. Goalkeepers may claim a faster ball inside their own box.
 */
export function tryCollect(ball, players) {
  if (ball.owner || ball.z > 26) return null;
  const speed = Math.hypot(ball.vx, ball.vy);
  let best = null;
  let bestDistance = Infinity;
  for (const player of players) {
    const d = distance(player.x, player.y, ball.x, ball.y);
    const reach = player.role === 'GK' ? CATCH_RADIUS + 14 : CATCH_RADIUS;
    // A goalkeeper can claim even a full-power shot — but only if it comes within
    // their reach, so a shot picked into a corner still beats them.
    const maxSpeed = player.role === 'GK' ? 980 : CATCH_MAX_SPEED;
    if (d < reach && speed < maxSpeed && d < bestDistance) {
      best = player;
      bestDistance = d;
    }
  }
  if (best) giveBall(ball, best);
  return best;
}

/** Keep a rolling ball inside the pitch when play says it must not leave. */
export function clampBallToPitch(ball) {
  ball.x = clamp(ball.x, PITCH.x, PITCH.x + PITCH.w);
  ball.y = clamp(ball.y, PITCH.y, PITCH.y + PITCH.h);
}
