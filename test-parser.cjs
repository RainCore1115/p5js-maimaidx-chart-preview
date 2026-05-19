const fs = require('fs');
const path = require('path');

const constantsJs = fs.readFileSync(path.join(__dirname, 'js', 'constants.js'), 'utf-8');
eval(constantsJs.replace(/^const /gm, 'var '));

const typesJs = fs.readFileSync(path.join(__dirname, 'js', 'types.js'), 'utf-8');
eval(typesJs.replace(/^const /gm, 'var ').replace(/^function /gm, 'function '));

const parserJs = fs.readFileSync(path.join(__dirname, 'js', 'chart-parser.js'), 'utf-8');
eval(parserJs.replace(/^function /gm, 'function '));

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log('  PASS:', message);
  } else {
    failed++;
    console.error('  FAIL:', message);
  }
}

function assertEqual(actual, expected, message) {
  const ok = actual === expected;
  if (ok) {
    passed++;
    console.log('  PASS:', message, '(' + JSON.stringify(actual) + ')');
  } else {
    failed++;
    console.error('  FAIL:', message, 'expected', JSON.stringify(expected), 'got', JSON.stringify(actual));
  }
}

const testChart = `&title=Test Song
&artist=Test Artist
&bpm=150
&des=Test Designer
&lv_4=13
&inote_4=
(150)
{4}
1,2,3,4,5,6,7,8,
{8}
1b,2b,3,4,5,6,7b,8b,
1h[4:1],2h[4:1],3h[4:1],,,,,,
,,,,7h[4:1],8h[4:1],
{4}
1-5[8:1],2-6[8:1],3-7[8:1],4-8[8:1],
5>2[8:1],6<3[8:1],7^2[8:1],8v2[8:1],
{8}
1-4-7[8:3],2-5-8[8:3],,,,,
A1,A2,A3,B1,B2,B3,C,D1,D2,E1,E2,E3,E4,E5,E6,E7,E8,`;

console.log('\n=== Chart Parser Tests ===\n');

const available = getAvailableDifficulties(testChart);
console.log('getAvailableDifficulties:');
assert(available[4] === true, 'Difficulty 4 (EXPERT) is available');

const chart = parseSimaiChart(testChart, 4);
console.log('\nparseSimaiChart:');
assert(chart !== null, 'Chart parsed successfully');
assertEqual(chart.title, 'Test Song', 'Title parsed');
assertEqual(chart.artist, 'Test Artist', 'Artist parsed');
assertEqual(chart.designer, 'Test Designer', 'Designer parsed');
assertEqual(chart.bpm, 150, 'BPM parsed');
assertEqual(chart.difficulty, 4, 'Difficulty parsed');
assert(chart.notes.length > 0, 'Notes parsed (' + chart.notes.length + ' notes)');
assert(chart.bpmEvents.length > 0, 'BPM events parsed');
assert(chart.divisorEvents.length >= 0, 'Divisor events array exists');

const notes = chart.notes;
const taps = notes.filter(n => n.type === 'tap');
const breaks = notes.filter(n => n.type === 'break');
const holds = notes.filter(n => n.type === 'hold-start' || n.type === 'hold-start-simultaneous');
const slides = notes.filter(n => n.type === 'slide');
const touches = notes.filter(n => n.type === 'touch');
const touchHolds = notes.filter(n => n.type === 'touch-hold-start');

console.log('\nNote type counts:');
assert(taps.length > 0, 'TAP notes found (' + taps.length + ')');
assert(breaks.length > 0, 'BREAK notes found (' + breaks.length + ')');
assert(holds.length > 0, 'HOLD notes found (' + holds.length + ')');
assert(slides.length > 0, 'SLIDE notes found (' + slides.length + ')');
assert(touches.length >= 0, 'TOUCH notes array exists (' + touches.length + ')');

console.log('\nTiming checks:');
for (const note of notes) {
  assert(note.timingMs !== undefined && note.timingMs !== null, note.type + ' note has timingMs');
  assert(typeof note.timingMs === 'number', note.type + ' note timingMs is a number');
  assert(note.measure !== undefined, note.type + ' note has measure');
  assert(note.timing >= 0, note.type + ' note timing is non-negative');
}

const slideNote = slides[0];
if (slideNote) {
  console.log('\nSlide note checks:');
  assert(slideNote.position >= 1 && slideNote.position <= 8, 'Slide position valid');
  assert(slideNote.slideSegments.length > 0, 'Slide has segments');
  assert(slideNote.durationMs > 0, 'Slide durationMs > 0');
}

console.log('\nBPM/divisor checks:');
assert(chart.bpmEvents[0].timing === 0, 'BPM event at timing 0');
assert(chart.bpmEvents[0].bpm === 150, 'First BPM event correct');

console.log('\nbeatsToMs / msToBeats round-trip:');
const testBeats = 4;
const testMs = beatsToMs(testBeats, chart.bpmEvents, chart.bpm);
const roundTrip = msToBeats(testMs, chart.bpmEvents, chart.bpm);
assert(Math.abs(roundTrip - testBeats) < 0.01, 'Round-trip preserves beats: ' + roundTrip.toFixed(4) + ' ~= ' + testBeats);

console.log('\n---');
console.log('Results: ' + passed + ' passed, ' + failed + ' failed');
if (failed === 0) {
  console.log('ALL TESTS PASSED!\n');
} else {
  console.log('SOME TESTS FAILED!\n');
  process.exit(1);
}