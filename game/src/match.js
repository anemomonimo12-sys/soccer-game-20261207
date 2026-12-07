// The match: the clock, the score, kickoffs, goals, dead balls and full time.
// One step advances the world a fixed 1/60 s: the controlled player moves on the
// human's input, everyone else on the computer's, the ball on physics, and the
// match on the events the ball reports.
import {
  AWAY_TEAM, GOAL_CELEBRATION_SECONDS, HOME_TEAM, MATCH_SECONDS, PITCH, PITCH_CENTER_Y,
  RESTART_PAUSE_SECONDS, STEP, TACKLE_COOLDOWN, TACKLE_RADIUS, WINNING_GOALS,
} from './config.js';
import { createRandom } from './random.js';
import { BALL_FREE, BALL_GOAL_AWAY, BALL_GOAL_HOME, BALL_OUT, createBall, giveBall, kickBall, placeBall, tryCollect, updateBall } from './ball.js';
import { aiBallDecision, aiMove, allPlayers, createTeams, movePlayer, nearestPlayer, opponentsOf, pickPassTarget, teammatesOf } from './players.js';
import { attackGoal, cornerSpot, crossedBoundary, goalKickSpot, kickoffSpot, throwInSpot } from './pitch.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL = 1;
export const EVENT_FULL_TIME = 2;
export const EVENT_OUT = 4;
export const EVENT_KICKOFF = 8;

export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_RESTART = 'restart';
export const PHASE_FULL_TIME = 'fulltime';

/** A fresh match, teams in formation, ball on the centre spot with the home forward. */
export function createMatch(seed) {
  const random = createRandom(seed);
  const match = {
    random,
    seed,
    teams: createTeams(),
    ball: createBall(),
    scoreHome: 0,
    scoreAway: 0,
    clock: 0,
    phase: PHASE_PLAY,
    phaseTime: 0,
    lastGoalTeam: null,
    goalScorerName: '',
    controlled: null,
    switchCooldown: 0,
    message: '',
    excitement: 0,
  };
  resetPositions(match);
  const forward = match.teams.home[4];
  giveBall(match.ball, forward);
  match.controlled = forward;
  forward.isControlled = true;
  return match;
}

/** Everyone back to formation; the ball stays where the caller put it. */
export function resetPositions(match) {
  const fresh = createTeams();
  for (const team of ['home', 'away']) {
    for (let i = 0; i < fresh[team].length; i += 1) {
      const into = match.teams[team][i];
      const from = fresh[team][i];
      into.x = from.x;
      into.y = from.y;
      into.homeX = from.homeX;
      into.homeY = from.homeY;
      into.vx = 0;
      into.vy = 0;
      into.facing = from.facing;
      into.stamina = 100;
      into.tackleCooldown = 0;
      into.isControlled = false;
    }
  }
}

/** Kick off: formation reset, ball centred, given to the named team's forward. */
export function kickoff(match, team) {
  resetPositions(match);
  const spot = kickoffSpot();
  placeBall(match.ball, spot.x, spot.y);
  const forward = team === HOME_TEAM ? match.teams.home[4] : match.teams.away[4];
  giveBall(match.ball, forward);
  setControlled(match, forward);
  match.phase = PHASE_PLAY;
  match.phaseTime = 0;
  match.message = '';
  return EVENT_KICKOFF;
}

/** The controlled player is the home player nearest the ball (with hysteresis). */
export function setControlled(match, player) {
  if (match.controlled) match.controlled.isControlled = false;
  match.controlled = player;
  player.isControlled = true;
  match.switchCooldown = 0.45;
}

/** Switch control to the home player best placed to play the ball. */
export function updateControl(match, dt) {
  match.switchCooldown -= dt;
  if (match.switchCooldown > 0 || match.ball.owner === match.controlled) return;
  const home = match.teams.home;
  const best = nearestPlayer(home, match.ball.x, match.ball.y);
  const current = match.controlled;
  if (best !== current) {
    const dBest = Math.hypot(best.x - match.ball.x, best.y - match.ball.y);
    const dCurrent = Math.hypot(current.x - match.ball.x, current.y - match.ball.y);
    if (dBest + 26 < dCurrent) setControlled(match, best);
  }
}

/**
 * The controlled player passes: toward the pointer when one is given, else toward
 * the best-placed teammate. Returns the teammate picked, or null.
 */
export function doPass(match, player, aimX, aimY) {
  const target = pickPassTarget(match, player, aimX, aimY);
  if (!target) return null;
  // Lead the runner: aim where they will be, not where they stand.
  const lead = 0.28;
  kickBall(match.ball, player, target.x + target.vx * lead, target.y + target.vy * lead, 'pass');
  return target;
}

/**
 * The controlled player shoots: at the goal they attack, aimed a little toward the
 * pointer (or a seeded spot in the mouth) so a shot can pick a corner.
 */
export function doShoot(match, player, aimX, aimY) {
  const goal = attackGoal(player.team);
  let targetY = PITCH_CENTER_Y;
  if (Number.isFinite(aimY)) targetY = PITCH_CENTER_Y + Math.max(-1, Math.min(1, (aimY - PITCH_CENTER_Y) / 200)) * 52;
  else targetY = PITCH_CENTER_Y + (match.random() * 2 - 1) * 44;
  // A long shot is less accurate: the aim wanders with distance, so shaping a
  // move to get close is worth more than shooting from halfway.
  const distGoal = Math.hypot(goal.x - player.x, PITCH_CENTER_Y - player.y);
  targetY += (match.random() * 2 - 1) * distGoal * 0.06;
  kickBall(match.ball, player, goal.x, targetY, 'shoot');
}

/**
 * A defender close to the carrier tries a tackle: a seeded chance to win the ball
 * outright, else a nudge that slows the carrier's dribble.
 */
export function tryTackle(match, defender, carrier) {
  if (defender.tackleCooldown > 0) return false;
  const d = Math.hypot(defender.x - carrier.x, defender.y - carrier.y);
  if (d > TACKLE_RADIUS) return false;
  defender.tackleCooldown = TACKLE_COOLDOWN;
  const tired = carrier.stamina < 30;
  if (match.random() < (tired ? 0.5 : 0.34)) {
    giveBall(match.ball, defender);
    match.ball.vx = defender.vx * 0.5;
    match.ball.vy = defender.vy * 0.5;
    return true;
  }
  carrier.vx *= 0.55;
  carrier.vy *= 0.55;
  return false;
}

/** Handle a ball that left the pitch: throw-in, corner or goal kick. */
function handleOutOfBounds(match) {
  const ball = match.ball;
  const side = crossedBoundary(ball.x, ball.y);
  if (!side) return EVENT_NONE;
  const lastTouch = ball.lastTouch;
  const touchedHome = lastTouch ? lastTouch.team === HOME_TEAM : true;
  // The team that did not touch it last restarts.
  const awarded = touchedHome ? match.teams.away : match.teams.home;
  const conceding = touchedHome ? match.teams.home : match.teams.away;
  let spot;
  let note;
  if (side === 'top' || side === 'bottom') {
    spot = throwInSpot(ball.x, ball.y);
    note = 'Throw-in';
  } else if ((side === 'left') === (lastTouch && lastTouch.team === HOME_TEAM)) {
    // The ball crossed a goal line off a defender: a corner for the attackers.
    spot = cornerSpot(awarded[0].team, ball.y);
    note = 'Corner';
  } else {
    spot = goalKickSpot(conceding[0].team);
    note = 'Goal kick';
  }
  match.message = note;
  match.phase = PHASE_RESTART;
  match.phaseTime = 0;
  placeBall(ball, spot.x, spot.y);
  const taker = nearestPlayer(awarded, spot.x, spot.y);
  taker.x = spot.x;
  taker.y = spot.y;
  taker.vx = 0;
  taker.vy = 0;
  giveBall(ball, taker);
  if (taker.team === HOME_TEAM) setControlled(match, taker);
  return EVENT_OUT;
}

/** A goal was scored: celebrate, then kick off to the team that conceded. */
function handleGoal(match, scoringTeam) {
  if (scoringTeam === HOME_TEAM) match.scoreHome += 1;
  else match.scoreAway += 1;
  match.lastGoalTeam = scoringTeam;
  match.phase = PHASE_GOAL;
  match.phaseTime = 0;
  match.excitement = 1;
  match.message = 'GOAL!';
  return EVENT_GOAL;
}

/**
 * Advance the match one fixed step. `input` drives the controlled player
 * ({mx, my, sprint, pass, shoot, aimX, aimY}); every other player is the
 * computer's. Returns an EVENT_* bitmask.
 */
export function stepMatch(match, dt, input) {
  match.excitement = Math.max(0, match.excitement - dt * 0.25);
  if (match.phase === PHASE_FULL_TIME) return EVENT_NONE;

  if (match.phase === PHASE_GOAL) {
    match.phaseTime += dt;
    for (const player of allPlayers(match)) {
      // Players jog back toward their spots while the crowd celebrates.
      const move = aiMove(match, player);
      movePlayer(player, dt, move.mx, move.my, false);
    }
    if (match.phaseTime >= GOAL_CELEBRATION_SECONDS) {
      if (match.scoreHome >= WINNING_GOALS || match.scoreAway >= WINNING_GOALS) return endMatch(match);
      return kickoff(match, match.lastGoalTeam === HOME_TEAM ? AWAY_TEAM : HOME_TEAM);
    }
    return EVENT_NONE;
  }

  if (match.phase === PHASE_RESTART) {
    match.phaseTime += dt;
    if (match.phaseTime >= RESTART_PAUSE_SECONDS) {
      match.phase = PHASE_PLAY;
      match.phaseTime = 0;
      match.message = '';
    }
    return EVENT_NONE;
  }

  // PHASE_PLAY: the clock runs.
  match.clock += dt;
  if (match.clock >= MATCH_SECONDS) return endMatch(match);

  const ball = match.ball;
  const controlled = match.controlled;

  // The controlled player moves on the human's input.
  movePlayer(controlled, dt, input.mx, input.my, input.sprint);

  // Everyone else moves on the computer's decisions.
  for (const player of allPlayers(match)) {
    if (player === controlled) continue;
    const move = aiMove(match, player);
    movePlayer(player, dt, move.mx, move.my, move.sprint);
    if (ball.owner === player) {
      const decision = aiBallDecision(match, player, match.random);
      if (decision === 'shoot') doShoot(match, player);
      else if (decision === 'pass') {
        const goal = attackGoal(player.team);
        doPass(match, player, goal.x - player.x, PITCH_CENTER_Y - player.y);
      }
    }
  }

  // The controlled player's pass and shot.
  if (ball.owner === controlled) {
    if (input.pass) {
      const aimX = Number.isFinite(input.aimX) ? input.aimX - controlled.x : attackGoal(controlled.team).x - controlled.x;
      const aimY = Number.isFinite(input.aimY) ? input.aimY - controlled.y : PITCH_CENTER_Y - controlled.y;
      doPass(match, controlled, aimX, aimY);
    } else if (input.shoot) {
      doShoot(match, controlled, input.aimX, input.aimY);
    }
  }

  // Tackles: defenders near the carrier try to win it.
  if (ball.owner) {
    const carrier = ball.owner;
    for (const defender of opponentsOf(match, carrier)) {
      if (tryTackle(match, defender, carrier)) break;
    }
  }

  // The ball moves; a goal or a dead ball changes the phase.
  const result = updateBall(ball, dt);
  if (result === BALL_GOAL_HOME) return handleGoal(match, HOME_TEAM);
  if (result === BALL_GOAL_AWAY) return handleGoal(match, AWAY_TEAM);
  if (result === BALL_OUT) return handleOutOfBounds(match);
  if (ball.owner === null) tryCollect(ball, allPlayers(match));

  // The crowd gets loud when the ball is near either goal.
  const nearGoal = Math.min(Math.abs(ball.x - PITCH.x), Math.abs(ball.x - (PITCH.x + PITCH.w)));
  if (nearGoal < 220 && ball.owner) match.excitement = Math.max(match.excitement, 0.45);

  updateControl(match, dt);
  return EVENT_NONE;
}

/** The whistle: the match is over, the result stands. */
export function endMatch(match) {
  match.phase = PHASE_FULL_TIME;
  match.phaseTime = 0;
  match.message = 'FULL TIME';
  match.excitement = match.scoreHome === match.scoreAway ? 0.3 : 0.8;
  return EVENT_FULL_TIME;
}

/** The result line for the full-time screen. */
export function resultLine(match) {
  if (match.scoreHome > match.scoreAway) return 'Harbor Rovers win the Harbor Cup!';
  if (match.scoreAway > match.scoreHome) return 'Ember Comets win the Harbor Cup!';
  return 'Honours even — a draw at the Harbor Cup.';
}

/** Clock text, MM:SS, counting up to 02:00. */
export function clockText(match) {
  const total = Math.min(Math.floor(match.clock), MATCH_SECONDS);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
