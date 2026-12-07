// Players: who they are, where they stand, how they run and tire, and how the
// computer plays them. One player has one job each frame: chase the ball, hold the
// team's shape, or press the carrier. The human (or the screenshot autopilot) drives
// one of them; the rest are decided here.
import {
  AWAY_TEAM, BALL_RADIUS, FORMATION, HOME_TEAM, PITCH, PITCH_CENTER_X, PITCH_CENTER_Y,
  PLAYER_ACCEL, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_SPEED, SHIRT_NUMBERS,
  STAMINA_MAX, STAMINA_REGEN, STAMINA_SPRINT_DRAIN, STAMINA_TIRED_BELOW,
  TIRED_SPEED_FACTOR,
} from './config.js';
import { attackDirection, attackGoal, clamp, defendGoal, distance, penaltyBox } from './pitch.js';

/** Build one player on a formation spot. `u` runs from the team's own goal line. */
export function createPlayer(team, index) {
  const spot = FORMATION[index];
  const u = spot.u * PITCH.w;
  const x = team.attacksRight ? PITCH.x + u : PITCH.x + PITCH.w - u;
  const y = PITCH.y + spot.v * PITCH.h;
  return {
    team,
    index,
    role: spot.role,
    number: SHIRT_NUMBERS[index],
    x,
    y,
    vx: 0,
    vy: 0,
    facing: team.attacksRight ? 0 : Math.PI,
    homeX: x,
    homeY: y,
    stamina: STAMINA_MAX,
    sprinting: false,
    tackleCooldown: 0,
    isControlled: false,
  };
}

export function createTeams() {
  const home = Array.from({ length: FORMATION.length }, (_, i) => createPlayer(HOME_TEAM, i));
  const away = Array.from({ length: FORMATION.length }, (_, i) => createPlayer(AWAY_TEAM, i));
  return { home, away };
}

export function allPlayers(match) {
  return [...match.teams.home, ...match.teams.away];
}

export function teammatesOf(match, player) {
  return player.team === HOME_TEAM ? match.teams.home : match.teams.away;
}

export function opponentsOf(match, player) {
  return player.team === HOME_TEAM ? match.teams.away : match.teams.home;
}

/** The player of a team nearest to a point. */
export function nearestPlayer(players, x, y) {
  let best = players[0];
  let bestDistance = Infinity;
  for (const player of players) {
    const d = distance(player.x, player.y, x, y);
    if (d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  return best;
}

/**
 * Move a player toward a direction for one step. Sprinting drains stamina and only
 * works while the player still has some; a tired player runs slower. Returns nothing;
 * the player's position and velocity are updated in place.
 */
export function movePlayer(player, dt, moveX, moveY, wantSprint) {
  const length = Math.hypot(moveX, moveY);
  const sprinting = wantSprint && length > 0.1 && player.stamina > 1;
  player.sprinting = sprinting;
  let topSpeed = sprinting ? PLAYER_SPRINT_SPEED : PLAYER_MAX_SPEED;
  if (player.stamina < STAMINA_TIRED_BELOW) topSpeed *= TIRED_SPEED_FACTOR;
  if (length > 0.01) {
    const nx = moveX / length;
    const ny = moveY / length;
    player.vx += nx * PLAYER_ACCEL * dt;
    player.vy += ny * PLAYER_ACCEL * dt;
    const speed = Math.hypot(player.vx, player.vy);
    if (speed > topSpeed) {
      player.vx = (player.vx / speed) * topSpeed;
      player.vy = (player.vy / speed) * topSpeed;
    }
    player.facing = Math.atan2(ny, nx);
  } else {
    // No input: friction stops the player quickly.
    const damp = Math.max(0, 1 - 8 * dt);
    player.vx *= damp;
    player.vy *= damp;
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  // Players stay on the pitch (goalkeepers may step a little behind their line).
  player.x = clamp(player.x, PITCH.x - 24, PITCH.x + PITCH.w + 24);
  player.y = clamp(player.y, PITCH.y - 8, PITCH.y + PITCH.h + 8);
  if (player.tackleCooldown > 0) player.tackleCooldown -= dt;
  if (sprinting) player.stamina = Math.max(0, player.stamina - STAMINA_SPRINT_DRAIN * dt);
  else player.stamina = Math.min(STAMINA_MAX, player.stamina + STAMINA_REGEN * dt);
}

/**
 * Where a player should stand when their team does not have the ball: their
 * formation spot, pulled toward their own goal when the ball is deep in their half.
 */
export function defensiveSpot(player, ball) {
  const goal = defendGoal(player.team);
  const pull = 0.35;
  const x = player.homeX + (goal.x - player.homeX) * pull * (player.role === 'GK' ? 0 : 0.5);
  const y = player.homeY + (ball.y - player.homeY) * 0.18;
  return { x, y };
}

/**
 * Where a supporting player should stand when their team has the ball: pushed
 * upfield toward the goal they attack, spread wide of the carrier.
 */
export function attackingSpot(player, ball, carrier) {
  const dir = attackDirection(player.team);
  const push = 60;
  const wide = player.index % 2 === 0 ? -70 : 70;
  return {
    x: clamp(player.homeX + dir * push, PITCH.x + 30, PITCH.x + PITCH.w - 30),
    y: clamp(ball.y + wide * 0.6 + (player.homeY - PITCH_CENTER_Y) * 0.3, PITCH.y + 30, PITCH.y + PITCH.h - 30),
  };
}

/** A unit move toward a target point, or zero when already there. */
export function moveToward(player, targetX, targetY, arriveRadius = 6) {
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const d = Math.hypot(dx, dy);
  if (d < arriveRadius) return { mx: 0, my: 0 };
  return { mx: dx / d, my: dy / d };
}

/**
 * The computer's move for one player. The ball's owner is never decided here (the
 * human or the screenshot autopilot drives them); everyone else chases, presses or
 * holds shape, and the goalkeeper patrols the line between the ball and their goal.
 */
export function aiMove(match, player) {
  const { ball } = match;
  const goal = defendGoal(player.team);
  const box = penaltyBox(player.team);

  if (player.role === 'GK') {
    // Patrol the mouth: stand on the line from the ball to the goal's centre,
    // a few steps out, and rush a slow ball that drops into the box.
    const ballNear = ball.x > box.x - 40 && ball.x < box.x + box.w + 40 && ball.y > box.y - 20 && ball.y < box.y + box.h + 20;
    const ballSlow = Math.hypot(ball.vx, ball.vy) < 260;
    if (ball.owner === null && ballNear && ballSlow && ball.z < 30) {
      return { ...moveToward(player, ball.x, ball.y), sprint: false };
    }
    const t = 0.22;
    const guardX = goal.x + (PITCH_CENTER_X - goal.x) * t * 0.16;
    const guardY = PITCH_CENTER_Y + (ball.y - PITCH_CENTER_Y) * 0.3;
    return { ...moveToward(player, guardX, guardY, 4), sprint: false };
  }

  if (ball.owner === null) {
    // A loose ball: the nearest outfielder of each team chases it, the rest hold shape.
    const mates = teammatesOf(match, player).filter((p) => p.role !== 'GK');
    if (nearestPlayer(mates, ball.x, ball.y) === player) {
      return { ...moveToward(player, ball.x, ball.y), sprint: distance(player.x, player.y, ball.x, ball.y) > 180 };
    }
    const spot = defensiveSpot(player, ball);
    return { ...moveToward(player, spot.x, spot.y, 10), sprint: false };
  }

  if (ball.owner.team === player.team) {
    // Our ball: support the carrier, one of us making a run past them.
    const carrier = ball.owner;
    if (carrier === player) return { mx: 0, my: 0, sprint: false };
    const mates = teammatesOf(match, player).filter((p) => p !== carrier && p.role !== 'GK');
    const runner = mates.reduce((a, b) => (a.homeX * attackDirection(player.team) > b.homeX * attackDirection(player.team) ? a : b));
    if (player === runner) {
      const goalTarget = attackGoal(player.team);
      const runX = goalTarget.x + (player.team.attacksRight ? -170 : 170);
      const runY = PITCH_CENTER_Y + (player.homeY < PITCH_CENTER_Y ? -110 : 110);
      return { ...moveToward(player, runX, runY), sprint: true };
    }
    const spot = attackingSpot(player, ball, carrier);
    return { ...moveToward(player, spot.x, spot.y, 10), sprint: false };
  }

  // Their ball: the nearest outfielder presses the carrier, the rest fall back.
  const mates = teammatesOf(match, player).filter((p) => p.role !== 'GK');
  if (nearestPlayer(mates, ball.owner.x, ball.owner.y) === player) {
    const carrier = ball.owner;
    return { ...moveToward(player, carrier.x, carrier.y), sprint: distance(player.x, player.y, carrier.x, carrier.y) > 120 };
  }
  const spot = defensiveSpot(player, ball);
  return { ...moveToward(player, spot.x, spot.y, 10), sprint: false };
}

/**
 * What a computer-controlled ball carrier does with the ball: shoot when close to
 * the goal with a lane, pass when pressed or when a teammate is clearly better
 * placed, otherwise keep dribbling. Returns 'shoot', 'pass' or null.
 */
export function aiBallDecision(match, player, random) {
  const goal = attackGoal(player.team);
  const distGoal = distance(player.x, player.y, goal.x, PITCH_CENTER_Y);
  const pressed = opponentsOf(match, player).some((o) => distance(o.x, o.y, player.x, player.y) < 55);
  if (distGoal < 240 && random() < 0.35) return 'shoot';
  if (pressed && random() < 0.6) return 'pass';
  if (distGoal < 420 && random() < 0.03) return 'shoot';
  return null;
}

/** The best teammate to pass to from a player, given an aim direction. */
export function pickPassTarget(match, player, aimX, aimY) {
  const mates = teammatesOf(match, player).filter((p) => p !== player);
  let best = null;
  let bestScore = -Infinity;
  const aimLength = Math.hypot(aimX, aimY) || 1;
  const ax = aimX / aimLength;
  const ay = aimY / aimLength;
  for (const mate of mates) {
    const dx = mate.x - player.x;
    const dy = mate.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 30) continue;
    const alignment = (dx * ax + dy * ay) / d;
    const forward = (mate.x - player.x) * attackDirection(player.team);
    const score = alignment * 2 + Math.min(forward, 200) / 200 - d / 900;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}
