'use strict';

// Regression coverage for standard gamepad action separation. Face buttons
// must never open the pause menu, including during the race countdown.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const listeners = {};
let audioUnlockCalls = 0;
const fakePad = {
  connected: true,
  id: 'standard-test-pad',
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
};
const context = vm.createContext({
  console, Math, Set,
  performance: { now: () => 0 },
  navigator: { getGamepads: () => [fakePad] },
  window: { addEventListener: (name, fn) => { listeners[name] = fn; } },
  CHARS: Array.from({ length: 18 }, (_, index) => ({ name: `RACER ${index}` })),
  U: { clamp: (value, min, max) => Math.max(min, Math.min(max, value)) },
  AUDIO: {
    init() { audioUnlockCalls++; }, resume() { audioUnlockCalls++; }, playFile() {}, sfx() {}, engineSet() {},
    engineStop() {}, playMusic() {}, toggleMute() { return false; }
  }
});

vm.runInContext(fs.readFileSync('js/game.js', 'utf8'), context, { filename: 'js/game.js' });
vm.runInContext('this.API = { INPUT, Game };', context);
const { INPUT, Game } = context.API;
INPUT.init();
INPUT.poll();
INPUT.clear();

function releaseAll() {
  for (const button of fakePad.buttons) { button.pressed = false; button.value = 0; }
  INPUT.poll();
  INPUT.clear();
}

function press(index, value = 1) {
  releaseAll();
  fakePad.buttons[index].pressed = true;
  fakePad.buttons[index].value = value;
  const state = INPUT.poll();
  return { state, edges: new Set(INPUT.pressedSet) };
}

let sample = press(0);
assert(sample.state.up, 'A must accelerate');
assert(sample.edges.has('confirm'), 'A must confirm menus');
assert(!sample.edges.has('pause') && !sample.edges.has('start'), 'A must never pause');
assert(audioUnlockCalls >= 2, 'a gamepad button edge must initialise and resume queued audio');

for (const index of [2, 3]) {
  sample = press(index);
  assert(sample.state.item && sample.edges.has('item'), `item button ${index} must use items`);
  assert(!sample.edges.has('pause') && !sample.edges.has('confirm') && !sample.edges.has('start'),
    `item button ${index} must not control menus`);
}

for (const index of [4, 5]) {
  sample = press(index);
  assert(sample.state.drift, `shoulder button ${index} must drift`);
  assert(!sample.edges.has('pause'), `shoulder button ${index} must not pause`);
}

sample = press(8);
assert(sample.edges.has('pause'), 'Back/Minus must pause');
assert(!sample.edges.has('confirm') && !sample.edges.has('item'), 'Back/Minus must be menu-only');

sample = press(9);
assert(sample.edges.has('start') && !sample.edges.has('pause'), 'Start/Plus must use the dedicated start action');
assert(!sample.edges.has('item'), 'Start/Plus must not use an item');

// Plus confirms forward through menus; Minus goes back. They no longer share
// one ambiguous edge that could reverse the intended navigation.
releaseAll();
Game.state = 'chars';
Game._prevState = 'chars';
Game.mode = 'vs';
fakePad.buttons[9].pressed = true;
fakePad.buttons[9].value = 1;
Game.update(1 / 60);
assert.strictEqual(Game.state, 'track', 'Start/Plus must confirm character selection');

releaseAll();
Game._prevState = 'track';
fakePad.buttons[8].pressed = true;
fakePad.buttons[8].value = 1;
Game.update(1 / 60);
assert.strictEqual(Game.state, 'chars', 'Back/Minus must return from track selection');

// Exercise the actual state machine: X/Y during countdown stays in the race;
// Start/Plus opens pause without advancing the countdown simulation.
releaseAll();
let raceSteps = 0;
Game.state = 'race';
Game._prevState = 'race';
Game.race = { state: 'countdown', done: false, step() { raceSteps++; } };
fakePad.buttons[2].pressed = true;
fakePad.buttons[2].value = 1;
Game.update(1 / 60);
assert.strictEqual(Game.state, 'race', 'X/Y must not pause during countdown');
assert.strictEqual(raceSteps, 1, 'countdown must continue after an item-button press');

releaseAll();
fakePad.buttons[9].pressed = true;
fakePad.buttons[9].value = 1;
Game.update(1 / 60);
assert.strictEqual(Game.state, 'pause', 'Start/Plus must pause during countdown');
assert.strictEqual(raceSteps, 1, 'countdown must not advance on the pause frame');

console.log('PASS controller actions are isolated and countdown pause is dedicated');
