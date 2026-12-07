// Boot and the one loop: input is read every frame, the match advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused
// and full time, with a goal celebration in between.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot. ?selftest=1 runs a scripted play-through and writes its
// result into the status line for headless checks.
import { STEP } from './config.js';
import { EVENT_FULL_TIME, EVENT_GOAL, PHASE_FULL_TIME, createMatch, kickoff, stepMatch } from './match.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const selftest = params.get('selftest') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const match = createMatch(seed);
// Exposed for headless checks (screenshots, self-tests): the live match state.
window.__match = match;
const renderer = createRenderer(canvas);
const audio = createAudio();

function announce(message) {
  status.textContent = message;
}

function runShot(name) {
  const scene = stageShot(name, match);
  let painted = 0;
  // A fixed clock for the blink, so the same seed always paints the same frame.
  const fixedTime = 1.2;
  function paint() {
    renderer.draw(match, scene.screen, fixedTime);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();

  function startMatch() {
    kickoff(match, match.teams.home[0].team);
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.whistle(1);
    audio.click();
    announce('Kick off. Harbor Rovers against Ember Comets.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    audio.whistle(3);
    announce(`Full time. Harbor Rovers ${match.scoreHome}, Ember Comets ${match.scoreAway}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startMatch();
      // Drain the pass flag the kick-off keypress also set, so the match does
      // not open with an accidental pass.
      input.read(match.controlled.x, match.controlled.y);
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(inputState) {
    if (screen === SCREEN_TITLE) {
      // The title screen idles: players hold formation, the ball sits on the spot.
      return;
    }
    const events = stepMatch(match, STEP, inputState);
    if (events & EVENT_GOAL) {
      audio.cheer();
      audio.goalHorn();
      audio.whistle(1);
      announce(`Goal! ${match.lastGoalTeam.name}. ${match.scoreHome} - ${match.scoreAway}.`);
    } else if (events & EVENT_FULL_TIME) {
      endGame();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step(input.read(match.controlled.x, match.controlled.y));
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(match, screen, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the match run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Harbor Cup. Rovers against Comets. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

/**
 * A scripted play-through for headless checks: starts the match, steers the
 * controlled player with the same autopilot the screenshots use, and reports the
 * clock, the score and any error into the status line.
 */
function runSelftest() {
  window.addEventListener('error', (event) => {
    status.textContent = `SELFTEST ERROR: ${event.message}`;
  });
  import('./shots.js').then(({ autopilotInput: pilot }) => {
    let screen = SCREEN_PLAY;
    let steps = 0;
    const maxSteps = 60 * 75;
    const timer = setInterval(() => {
      for (let i = 0; i < 6; i += 1) {
        const events = stepMatch(match, STEP, pilot(match));
        steps += 1;
        if (events & EVENT_FULL_TIME) screen = SCREEN_OVER;
      }
      renderer.draw(match, screen, steps / 60);
      if (steps >= maxSteps || match.phase === PHASE_FULL_TIME) {
        clearInterval(timer);
        status.textContent = `SELFTEST OK: clock=${match.clock.toFixed(1)} score=${match.scoreHome}-${match.scoreAway} phase=${match.phase} steps=${steps}`;
        window.__shotReady = true;
      }
    }, 16);
  }).catch((error) => {
    status.textContent = `SELFTEST ERROR: ${error.message}`;
  });
}

if (shot) runShot(shot);
else if (selftest) runSelftest();
else runGame();
