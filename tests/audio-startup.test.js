'use strict';

// Music requested before the browser permits audio must begin on the first
// user-driven resume, for both generated WebAudio themes and MP3 tracks.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

class FakeGain {
  constructor() {
    this.gain = {
      value: 0,
      setValueAtTime() {},
      setTargetAtTime() {},
      exponentialRampToValueAtTime() {}
    };
  }
  connect() {}
}

class FakeAudioContext {
  constructor() {
    this.state = 'suspended';
    this.currentTime = 0;
    this.sampleRate = 44100;
    this.destination = {};
  }
  createGain() { return new FakeGain(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
}

class FakeAudio {
  constructor() { this.paused = true; this.playCalls = 0; }
  play() { this.playCalls++; return Promise.reject(new Error('autoplay blocked')); }
  pause() { this.paused = true; }
}

const context = vm.createContext({
  console, Math, Promise, setInterval, clearInterval,
  window: { AudioContext: FakeAudioContext },
  Audio: FakeAudio
});
vm.runInContext(fs.readFileSync('js/audio.js', 'utf8'), context, { filename: 'js/audio.js' });
vm.runInContext('this.API = AUDIO;', context);
const AUDIO = context.API;

AUDIO.playMusic('cove');
assert.strictEqual(AUDIO._pending, 'cove', 'WebAudio music should queue before initialisation');
AUDIO.init();
AUDIO.resume();
assert(AUDIO.seq, 'queued WebAudio music should start after the context is resumed');
assert.strictEqual(AUDIO._pending, null);
AUDIO.stopMusic();

AUDIO.playFile('music/title.mp3');
const firstAttempt = AUDIO._fileEl.playCalls;
AUDIO.resume();
assert(AUDIO._fileEl.playCalls > firstAttempt, 'blocked MP3 music should retry on audio unlock');
AUDIO.stopMusic();

console.log('PASS queued music starts on the first audio unlock');
