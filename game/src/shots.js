// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real
// rules forward from a fresh match for a fixed number of steps, steered by a simple
// autopilot that drives the controlled player the way a human would (chase the ball,
// dribble at goal, pass when pressed, shoot when close), so the frame is what a
// real match looks like and the same seed always gives the same frame.
import { PITCH_CENTER_Y, STEP } from './config.js';
import { kickBall } from './ball.js';
import { EVENT_FULL_TIME, EVENT_GOAL, PHASE_FULL_TIME, PHASE_GOAL, stepMatch } from './match.js';
import { aiBallDecision, aiMove } from './players.js';
import { attackDirection, attackGoal } from './pitch.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_SECONDS = 38;
const GOAL_LIMIT_SECONDS = 110;
const END_LIMIT_SECONDS = 400;
const SCRIPTED_SHOT_SECONDS = 4;

/**
 * The autopilot's input for the controlled player: chase a loose ball, dribble at
 * the goal with the ball, support a teammate who has it, or press the carrier.
 */
export function autopilotInput(match) {
  const player = match.controlled;
  const ball = match.ball;
  const goal = attackGoal(player.team);
  if (ball.owner === player) {
    const decision = aiBallDecision(match, player, match.random);
    const dribble = { mx: attackDirection(player.team), my: (PITCH_CENTER_Y - player.y) / 300 };
    const length = Math.hypot(dribble.mx, dribble.my) || 1;
    return {
      mx: dribble.mx / length,
      my: dribble.my / length,
      sprint: false,
      pass: decision === 'pass',
      shoot: decision === 'shoot',
      aimX: goal.x,
      aimY: PITCH_CENTER_Y + (match.random() * 2 - 1) * 44,
    };
  }
  const move = aiMove(match, player);
  return { mx: move.mx, my: move.my, sprint: move.sprint, pass: false, shoot: false, aimX: NaN, aimY: NaN };
}

/** Step the match with the autopilot driving until `stop` says so, or time runs out. */
function simulate(match, seconds, stop) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = stepMatch(match, STEP, autopilotInput(match));
    if (stop && stop(events)) return events;
    if (match.phase === PHASE_FULL_TIME) return EVENT_FULL_TIME;
  }
  return 0;
}

/**
 * A scripted scoring chance: the home forward takes the ball just outside the
 * away box and shoots at the far corner. A full-power shot is too fast for the
 * keeper to claim, and the corner is beyond their reach, so this ends in a goal
 * unless it clips a post.
 */
function scriptedGoalAttempt(match, attempt) {
  const forward = match.teams.home[4];
  const goal = attackGoal(match.teams.home[0]);
  const side = attempt % 2 === 0 ? 1 : -1;
  forward.x = goal.x - 170;
  forward.y = PITCH_CENTER_Y - side * 42;
  forward.vx = 0;
  forward.vy = 0;
  match.ball.owner = null;
  match.ball.x = forward.x + 18;
  match.ball.y = forward.y;
  match.ball.z = 0;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.lastTouch = forward;
  // A precise strike at the far corner: no aim error on a scripted chance.
  kickBall(match.ball, forward, goal.x, PITCH_CENTER_Y + side * 48, 'shoot');
  for (let i = 0; i < SCRIPTED_SHOT_SECONDS / STEP; i += 1) {
    const events = stepMatch(match, STEP, { mx: 0, my: 0, sprint: false, pass: false, shoot: false, aimX: NaN, aimY: NaN });
    if (events & EVENT_GOAL) return true;
    if (match.phase === PHASE_GOAL) return true;
  }
  return false;
}

/**
 * Set `match` to the named scene (start, play, goal or end; any other name is
 * start) and return the screen to draw over it.
 */
export function stageShot(name, match) {
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    // Kickoff, untouched: both teams in formation, the ball on the centre spot.
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    simulate(match, PLAY_SECONDS, null);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    const events = simulate(match, GOAL_LIMIT_SECONDS, (e) => (e & EVENT_GOAL) !== 0);
    if (events & EVENT_GOAL || match.phase === PHASE_GOAL) return { screen: SCREEN_PLAY };
    for (let attempt = 0; attempt < 8; attempt += 1) {
      if (scriptedGoalAttempt(match, attempt)) return { screen: SCREEN_PLAY };
      if (match.phase === PHASE_FULL_TIME) break;
    }
    return { screen: SCREEN_PLAY };
  }
  // end: a whole match, played out by the autopilot.
  simulate(match, END_LIMIT_SECONDS, (e) => (e & EVENT_FULL_TIME) !== 0);
  return { screen: SCREEN_OVER };
}
