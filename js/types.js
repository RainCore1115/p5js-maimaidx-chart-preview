const DIFFICULTY_NAMES = {
  1: 'EASY',
  2: 'BASIC',
  3: 'ADVANCED',
  4: 'EXPERT',
  5: 'MASTER',
  6: 'Re:MASTER',
};

const DIFFICULTY_COLORS = {
  1: '#1E3A8A',
  2: '#22C55E',
  3: '#EAB308',
  4: '#EF4444',
  5: '#A855F7',
  6: '#F8FAFC',
};

function isTapNote(note) {
  return note.type === 'tap' || note.type === 'break' || note.type === 'simultaneous';
}

function isHoldStartNote(note) {
  return note.type === 'hold-start' || note.type === 'hold-start-simultaneous';
}

function isHoldEndNote(note) {
  return note.type === 'hold-end' || note.type === 'hold-end-simultaneous';
}

function isSlideNote(note) {
  return note.type === 'slide';
}

function isTouchNote(note) {
  return note.type === 'touch';
}

function isTouchHoldStartNote(note) {
  return note.type === 'touch-hold-start';
}

function isTouchHoldEndNote(note) {
  return note.type === 'touch-hold-end';
}

function countDisplayNotes(notes) {
  let totalNotes = 0;
  for (const note of notes) {
    if (isTapNote(note) || isHoldEndNote(note) || isSlideNote(note) ||
        isTouchNote(note) || note.type === 'touch-hold-end') {
      totalNotes++;
    }
    if (isSlideNote(note)) {
      const pathCount = note.allSlideSegments ? note.allSlideSegments.length : 1;
      totalNotes += pathCount;
    }
  }
  return totalNotes;
}

function beatsToMs(beats, bpmEvents, defaultBpm) {
  if (!bpmEvents || bpmEvents.length === 0) {
    return (60000 * beats) / defaultBpm;
  }
  let totalMs = 0, lastBeat = 0, currentBpm = bpmEvents[0].bpm;
  for (const event of bpmEvents) {
    if (event.timing >= beats) break;
    totalMs += (60000 * (event.timing - lastBeat)) / currentBpm;
    lastBeat = event.timing;
    currentBpm = event.bpm;
  }
  totalMs += (60000 * (beats - lastBeat)) / currentBpm;
  return totalMs;
}

function msToBeats(ms, bpmEvents, defaultBpm) {
  if (!bpmEvents || bpmEvents.length === 0) {
    return (ms * defaultBpm) / 60000;
  }
  let remainingMs = ms, totalBeats = 0, lastBeat = 0, currentBpm = bpmEvents[0].bpm;
  for (const event of bpmEvents) {
    const segmentBeats = event.timing - lastBeat;
    const segmentMs = (60000 * segmentBeats) / currentBpm;
    if (remainingMs <= segmentMs) {
      totalBeats += (remainingMs * currentBpm) / 60000;
      return totalBeats;
    }
    remainingMs -= segmentMs;
    totalBeats += segmentBeats;
    lastBeat = event.timing;
    currentBpm = event.bpm;
  }
  totalBeats += (remainingMs * currentBpm) / 60000;
  return totalBeats;
}

function getBpmAtTiming(timing, bpmEvents, defaultBpm) {
  if (!bpmEvents || bpmEvents.length === 0) return defaultBpm;
  let currentBpm = defaultBpm;
  for (const event of bpmEvents) {
    if (event.timing > timing) break;
    currentBpm = event.bpm;
  }
  return currentBpm;
}