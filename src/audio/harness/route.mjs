// Full-route timeline for the offline harness: the engine's sound calls in route order,
// with timings taken from QA's real-time playthrough (~83 s to dinner) and the engine's
// own beat constants (dinner bowl 0.05 s, chopsticks 0.8 s, blow 1.3 s after sitting;
// footsteps every 22 px at walk speed ≈ 0.45 s; door 2.6/s open, 0.9/s close).
//   node src/audio/harness/route.mjs [--automation] > /tmp/route.json
const ev = [];
const at = (t, m, ...a) => ev.push({ t: +t.toFixed(4), m, a });
const steps = (t0, t1, surface, every = 0.45) => { for (let t = t0; t < t1; t += every) at(t, 'playFootstep', surface); };
const ramp = (t0, t1, m, v0, v1) => { const n = Math.max(1, Math.round((t1 - t0) * 30)); for (let i = 0; i <= n; i++) at(t0 + i / 30, m, v0 + ((v1 - v0) * i) / n); };

at(0, 'setScene', 'title');
// Subway platform
at(4, 'setScene', 'subway_platform');
at(4.6, 'playTrainDepart');
steps(6.0, 10.5, 'tile');
at(11.2, 'playRatSqueak');
steps(12.0, 16.5, 'tile');
// Street
at(17.5, 'setScene', 'street');
steps(18.2, 22.0, 'snow');
at(22.4, 'playCatPurr');
steps(24.0, 26.0, 'snow');
at(27.5, 'playWalkChime');
steps(28.0, 30.2, 'pavement');
steps(30.2, 32.5, 'snow');
// SantaCon block (making room)
at(33.0, 'setScene', 'last_block');
at(33.0, 'setLastBlockMix', 0.5);
steps(33.6, 38.0, 'snow');
at(38.4, 'playSoftPop');
at(38.5, 'setLastBlockMix', 1);
steps(39.0, 45.0, 'snow');
// Building: stoop, hold the outer door, vestibule
at(46.0, 'setScene', 'building');
at(46.0, 'setDoorOpenness', 0);
steps(46.5, 49.0, 'pavement');
at(49.2, 'playDoorLatch');
ramp(49.2, 49.6, 'setDoorOpenness', 0, 1);
at(53.6, 'playFootstep', 'tile');
ramp(54.0, 55.1, 'setDoorOpenness', 1, 0.02);
at(55.1, 'playDoorLatch');
at(55.13, 'setDoorOpenness', 0);
steps(55.6, 57.0, 'tile');
at(57.3, 'playSwitchClick');
steps(57.8, 60.5, 'tile');
// Apartment: threshold and greeting
at(61.5, 'setScene', 'apartment');
at(61.5, 'setIndoorMuffled', false);
at(61.5, 'setDoorOpenness', 0);
at(62.0, 'playKeysReach');
at(62.5, 'playDoorGreeting');
ramp(62.5, 63.0, 'setDoorOpenness', 0, 1);
at(64.0, 'playPaperRustle');
at(64.6, 'playSoftPop');
at(65.4, 'playSnowBrush');
steps(66.5, 68.5, 'wood');
at(68.9, 'playPaperRustle');
at(70.0, 'playSoftPop');
steps(70.6, 71.5, 'slipper');
ramp(71.5, 72.27, 'setDoorOpenness', 1, 0);
at(72.27, 'setIndoorMuffled', true);
steps(72.6, 75.5, 'slipper');
at(76.0, 'playChairMove');
// Dinner beats (engine: dinnerT)
const d0 = 77.2;
at(d0 + 0.05, 'playCeramicBowl');
at(d0 + 0.8, 'playChopsticks');
at(d0 + 1.3, 'playSoftBlow');
ramp(d0, d0 + 2.9, 'setDinnerWarmth', 0, 0.9);
const duration = 96;
// --automation: beds + every state/automation call, no one-shots, plus pause and mute toggles.
// Nothing in it is a deliberate transient, so any discontinuity found in it is a real click.
let events = ev;
if (process.argv.includes('--automation')) {
  events = ev.filter((e) => e.m.startsWith('set'));
  for (const [t, m, v] of [[20, 'setPaused', true], [23, 'setPaused', false], [50, 'setMuted', true], [52, 'setMuted', false], [80, 'setPaused', true], [80.2, 'setPaused', false]]) {
    events.push({ t, m, a: [v] });
  }
  events.sort((a, b) => a.t - b.t);
}
process.stdout.write(JSON.stringify({ duration, seed: 7, beds: true, scene: 'title', events, marks: {
  title: 0, subway_platform: 4, street: 17.5, last_block: 33, building: 46, apartment: 61.5, door_shut: 72.27, dinner: d0,
} }));
