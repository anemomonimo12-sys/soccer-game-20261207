// The renderer: everything the eye sees, painted on one canvas. The stands and
// their crowd, the striped pitch with its marked areas, the two goals, the two
// teams in readable kits, the ball with its shadow and trail, the scoreboard and
// clock, and the title, pause, goal and full-time screens over the top.
import {
  AWAY_TEAM, BALL_RADIUS, CANVAS_HEIGHT, CANVAS_WIDTH, GOAL_DEPTH, GOAL_HALF_HEIGHT,
  HOME_TEAM, MATCH_SECONDS, PITCH, PITCH_CENTER_X, PITCH_CENTER_Y, PLAYER_RADIUS,
  STAMINA_MAX,
} from './config.js';
import { createRandom, randomRange } from './random.js';
import { penaltyBox } from './pitch.js';
import { PHASE_FULL_TIME, PHASE_GOAL, PHASE_RESTART, clockText, resultLine } from './match.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CROWD_COLORS = ['#e8d44d', '#e86a6a', '#7ec8e8', '#f4f6f8', '#f0a35e', '#9fd48a', '#c9a7e8', '#5e8fe8'];
const GRASS_A = '#3f9e4d';
const GRASS_B = '#379145';
const LINE_COLOR = 'rgba(255,255,255,0.9)';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');

  // The crowd: one fixed seating plan, seeded so every render agrees.
  const random = createRandom(20261207);
  const crowd = [];
  function addStand(x0, y0, x1, y1) {
    for (let y = y0; y < y1; y += 15) {
      for (let x = x0; x < x1; x += 13) {
        if (random() < 0.12) continue; // a few empty seats
        crowd.push({
          x: x + randomRange(random, -3, 3),
          y: y + randomRange(random, -3, 3),
          color: CROWD_COLORS[Math.floor(random() * CROWD_COLORS.length)],
          phase: random() * Math.PI * 2,
          size: randomRange(random, 3.2, 4.6),
        });
      }
    }
  }
  addStand(8, 14, 1272, 86); // north stand
  addStand(8, 664, 1272, 712); // south stand
  addStand(8, 100, 132, 620); // west stand
  addStand(1148, 100, 1272, 620); // east stand

  function drawCrowd(time, excitement) {
    for (const person of crowd) {
      const bounce = excitement > 0.05 ? Math.abs(Math.sin(time * 9 + person.phase)) * excitement * 7 : 0;
      ctx.fillStyle = person.color;
      ctx.beginPath();
      ctx.arc(person.x, person.y - bounce, person.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawStands(time, excitement) {
    ctx.fillStyle = '#20242c';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    // Stand tiers.
    ctx.fillStyle = '#2b303a';
    ctx.fillRect(0, 8, CANVAS_WIDTH, 84);
    ctx.fillRect(0, 660, CANVAS_WIDTH, 52);
    ctx.fillRect(0, 96, 136, 528);
    ctx.fillRect(1144, 96, 136, 528);
    // Advertising boards around the pitch.
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(PITCH.x - 8, PITCH.y - 8, PITCH.w + 16, 4);
    ctx.fillRect(PITCH.x - 8, PITCH.y + PITCH.h + 4, PITCH.w + 16, 4);
    ctx.fillStyle = '#8a93a3';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HARBOR CUP  •  ROVERS vs COMETS', PITCH_CENTER_X, PITCH.y + PITCH.h + 24);
    drawCrowd(time, excitement);
  }

  function drawPitch() {
    // Mown stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? GRASS_A : GRASS_B;
      ctx.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
    }
    ctx.strokeStyle = LINE_COLOR;
    ctx.lineWidth = 2;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH_CENTER_X, PITCH.y);
    ctx.lineTo(PITCH_CENTER_X, PITCH.y + PITCH.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH_CENTER_X, PITCH_CENTER_Y, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = LINE_COLOR;
    ctx.beginPath();
    ctx.arc(PITCH_CENTER_X, PITCH_CENTER_Y, 3, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, six-yard boxes and arcs, both ends.
    for (const team of [HOME_TEAM, AWAY_TEAM]) {
      const box = penaltyBox(team);
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      const sixDepth = 62;
      const sixHalf = 84;
      const sixX = team.attacksRight ? PITCH.x : PITCH.x + PITCH.w - sixDepth;
      ctx.strokeRect(sixX, PITCH_CENTER_Y - sixHalf, sixDepth, sixHalf * 2);
      ctx.beginPath();
      const arcX = team.attacksRight ? PITCH.x + box.w : PITCH.x + PITCH.w - box.w;
      ctx.arc(arcX, PITCH_CENTER_Y, 52, team.attacksRight ? -Math.PI / 3 : Math.PI - Math.PI / 3, team.attacksRight ? Math.PI / 3 : Math.PI + Math.PI / 3);
      ctx.stroke();
      // Penalty spot.
      ctx.beginPath();
      ctx.arc(team.attacksRight ? PITCH.x + 110 : PITCH.x + PITCH.w - 110, PITCH_CENTER_Y, 3, 0, Math.PI * 2);
      ctx.fill();
      // Corner arcs: a quarter circle inside the pitch at each corner.
      for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
        ctx.beginPath();
        const cx = team.attacksRight ? PITCH.x : PITCH.x + PITCH.w;
        const top = cy === PITCH.y;
        const left = team.attacksRight;
        const start = top ? (left ? 0 : Math.PI / 2) : (left ? -Math.PI / 2 : Math.PI);
        const end = start + Math.PI / 2;
        ctx.arc(cx, cy, 12, start, end);
        ctx.stroke();
      }
    }
  }

  function drawGoals() {
    for (const side of [-1, 1]) {
      const lineX = side < 0 ? PITCH.x : PITCH.x + PITCH.w;
      const x0 = side < 0 ? lineX - GOAL_DEPTH : lineX;
      // Net.
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x0, PITCH_CENTER_Y - GOAL_HALF_HEIGHT, GOAL_DEPTH, GOAL_HALF_HEIGHT * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      for (let gx = x0; gx <= x0 + GOAL_DEPTH; gx += 7) {
        ctx.beginPath();
        ctx.moveTo(gx, PITCH_CENTER_Y - GOAL_HALF_HEIGHT);
        ctx.lineTo(gx, PITCH_CENTER_Y + GOAL_HALF_HEIGHT);
        ctx.stroke();
      }
      for (let gy = PITCH_CENTER_Y - GOAL_HALF_HEIGHT; gy <= PITCH_CENTER_Y + GOAL_HALF_HEIGHT; gy += 7) {
        ctx.beginPath();
        ctx.moveTo(x0, gy);
        ctx.lineTo(x0 + GOAL_DEPTH, gy);
        ctx.stroke();
      }
      // Posts and crossbar.
      ctx.strokeStyle = '#f4f6f8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(lineX, PITCH_CENTER_Y - GOAL_HALF_HEIGHT);
      ctx.lineTo(x0 + (side < 0 ? 0 : GOAL_DEPTH), PITCH_CENTER_Y - GOAL_HALF_HEIGHT);
      ctx.lineTo(x0 + (side < 0 ? 0 : GOAL_DEPTH), PITCH_CENTER_Y + GOAL_HALF_HEIGHT);
      ctx.lineTo(lineX, PITCH_CENTER_Y + GOAL_HALF_HEIGHT);
      ctx.stroke();
    }
  }

  function drawPlayer(player, time) {
    const team = player.team;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + PLAYER_RADIUS - 2, PLAYER_RADIUS, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled player: a white ring and a marker above.
    if (player.isControlled) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, PLAYER_RADIUS + 4, 0, Math.PI * 2);
      ctx.stroke();
      const bob = Math.sin(time * 5) * 2;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(player.x, player.y - PLAYER_RADIUS - 14 + bob);
      ctx.lineTo(player.x - 6, player.y - PLAYER_RADIUS - 22 + bob);
      ctx.lineTo(player.x + 6, player.y - PLAYER_RADIUS - 22 + bob);
      ctx.closePath();
      ctx.fill();
    }
    // Body: shirt circle, shorts band, facing tick.
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(player.x, player.y, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.shirtDark;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = team.shorts;
    ctx.beginPath();
    ctx.arc(player.x, player.y + 6, PLAYER_RADIUS - 5, 0, Math.PI);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(player.x + Math.cos(player.facing) * (PLAYER_RADIUS - 2), player.y + Math.sin(player.facing) * (PLAYER_RADIUS - 2));
    ctx.stroke();
    // Shirt number.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(player.number), player.x, player.y - 1);
    // Stamina bar over the controlled player.
    if (player.isControlled) {
      const w = 40;
      const x = player.x - w / 2;
      const y = player.y + PLAYER_RADIUS + 8;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      roundRect(ctx, x - 1, y - 1, w + 2, 7, 3);
      ctx.fill();
      ctx.fillStyle = player.stamina < 25 ? '#ff5a4e' : '#7ee787';
      roundRect(ctx, x, y, w * (player.stamina / STAMINA_MAX), 5, 2);
      ctx.fill();
    }
  }

  function drawBall(ball) {
    // Motion trail so a fast ball still reads.
    for (let i = ball.trail.length - 1; i >= 0; i -= 1) {
      const point = ball.trail[i];
      const alpha = 0.22 * (1 - i / ball.trail.length);
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, BALL_RADIUS * (0.7 + 0.3 * (1 - i / ball.trail.length)), 0, Math.PI * 2);
      ctx.fill();
    }
    const lift = ball.z;
    const scale = 1 + lift / 420;
    // Ground shadow shrinks as the ball rises.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 3, BALL_RADIUS * (1 - Math.min(lift, 160) / 320), 4, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = ball.y - lift;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(ball.x, by, BALL_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Patches: a centre pentagon and seams.
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(ball.x, by, BALL_RADIUS * scale * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(ball.x + Math.cos(angle) * BALL_RADIUS * scale * 0.38, by + Math.sin(angle) * BALL_RADIUS * scale * 0.38);
      ctx.lineTo(ball.x + Math.cos(angle) * BALL_RADIUS * scale * 0.92, by + Math.sin(angle) * BALL_RADIUS * scale * 0.92);
      ctx.stroke();
    }
  }

  function drawScoreboard(match) {
    const w = 430;
    const h = 58;
    const x = PITCH_CENTER_X - w / 2;
    const y = 14;
    ctx.fillStyle = 'rgba(12,16,22,0.88)';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 10);
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Home side.
    ctx.fillStyle = HOME_TEAM.shirt;
    ctx.fillRect(x + 10, y + 10, 14, 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(HOME_TEAM.short, x + 30, y + 18);
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('Harbor Rovers', x + 30, y + 42);
    // Away side.
    ctx.fillStyle = AWAY_TEAM.shirt;
    ctx.fillRect(x + w - 24, y + 10, 14, 14);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(AWAY_TEAM.short, x + w - 30, y + 18);
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('Ember Comets', x + w - 30, y + 42);
    // Score and clock in the middle.
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`${match.scoreHome}  –  ${match.scoreAway}`, PITCH_CENTER_X, y + 19);
    ctx.font = 'bold 14px sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`${clockText(match)}  /  02:00`, PITCH_CENTER_X, y + 44);
  }

  function drawHints() {
    ctx.fillStyle = 'rgba(12,16,22,0.75)';
    roundRect(ctx, PITCH_CENTER_X - 330, CANVAS_HEIGHT - 34, 660, 24, 8);
    ctx.fill();
    ctx.fillStyle = '#e8ecf1';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Move: WASD / arrows or hold mouse  •  Pass: Space / click  •  Shoot: K / right-click  •  Sprint: Shift  •  Pause: P', PITCH_CENTER_X, CANVAS_HEIGHT - 22);
  }

  function overlay(text, subtext, accent) {
    ctx.fillStyle = 'rgba(8,10,14,0.62)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent || '#ffffff';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(text, PITCH_CENTER_X, PITCH_CENTER_Y - 40);
    if (subtext) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '22px sans-serif';
      ctx.fillText(subtext, PITCH_CENTER_X, PITCH_CENTER_Y + 12);
    }
  }

  function drawTitle(match, time) {
    overlay('HARBOR CUP', 'Harbor Rovers  vs  Ember Comets  •  5-a-side  •  2 minutes, first to 3', '#ffd166');
    ctx.fillStyle = '#ffffff';
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WASD / arrows or mouse to move  •  Space or click to pass  •  K or right-click to shoot  •  Shift to sprint', PITCH_CENTER_X, PITCH_CENTER_Y + 56);
    ctx.font = 'bold 24px sans-serif';
    ctx.fillStyle = '#7ee787';
    const blink = Math.floor(time * 2) % 2 === 0;
    if (blink) ctx.fillText('Press Space or click to kick off', PITCH_CENTER_X, PITCH_CENTER_Y + 104);
  }

  function drawGoalBanner(match) {
    const team = match.lastGoalTeam;
    ctx.fillStyle = 'rgba(8,10,14,0.45)';
    ctx.fillRect(0, PITCH_CENTER_Y - 92, CANVAS_WIDTH, 150);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 84px sans-serif';
    ctx.fillText('GOAL!', PITCH_CENTER_X, PITCH_CENTER_Y - 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = '26px sans-serif';
    ctx.fillText(`${team.name}  •  ${match.scoreHome} – ${match.scoreAway}`, PITCH_CENTER_X, PITCH_CENTER_Y + 40);
  }

  function drawFullTime(match, time) {
    overlay('FULL TIME', resultLine(match), '#ffd166');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Harbor Rovers ${match.scoreHome} – ${match.scoreAway} Ember Comets`, PITCH_CENTER_X, PITCH_CENTER_Y + 58);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#7ee787';
    const blink = Math.floor(time * 2) % 2 === 0;
    if (blink) ctx.fillText('Press Space or click to play again', PITCH_CENTER_X, PITCH_CENTER_Y + 104);
  }

  function drawPaused() {
    overlay('PAUSED', 'Press P or click to resume', '#ffffff');
  }

  return {
    draw(match, screen, time) {
      ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      drawStands(time, match.excitement);
      drawPitch();
      drawGoals();
      const players = [...match.teams.home, ...match.teams.away];
      // Draw the away team first so the controlled player stays on top.
      for (const player of players) if (player.team === AWAY_TEAM) drawPlayer(player, time);
      for (const player of players) if (player.team === HOME_TEAM) drawPlayer(player, time);
      drawBall(match.ball);
      drawScoreboard(match);
      if (screen === SCREEN_PLAY) drawHints();
      if (match.phase === PHASE_GOAL) drawGoalBanner(match);
      else if (match.message && match.phase === PHASE_RESTART) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 30px sans-serif';
        ctx.fillText(match.message, PITCH_CENTER_X, PITCH_CENTER_Y - 120);
      }
      if (screen === SCREEN_TITLE) drawTitle(match, time);
      else if (screen === SCREEN_PAUSED) drawPaused();
      else if (screen === SCREEN_OVER || match.phase === PHASE_FULL_TIME) drawFullTime(match, time);
    },
  };
}
