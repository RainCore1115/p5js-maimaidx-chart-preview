var userHiSpeed = HI_SPEED_DEFAULT;

var config = {
  get hiSpeed() { return userHiSpeed * HI_SPEED_CONVERSION_FACTOR; },
  set hiSpeed(v) { userHiSpeed = v; },
  alwaysKeepHiSpeed: false,
  playbackSpeed: 1.0,
  mirrorMode: 'none',
  highlightExNotes: false,
  normalColorBreakSlide: false,
  pinkSlideStart: false,
  slideRotation: true,
  judgmentLineDesign: 'simple',
  showBpm: true,
  showNoteTotal: true,
  showBreakCount: true,
  showBreakIndex: false,
  rainbowBpm: false,
  ddrColorMode: false,
  ddrColorExtended: false,
  soundEnabled: true,
  soundVolume: 0.5,
  soundOffset: 0,
  musicVolume: 0.8,
  musicOffset: 0,
  musicUrl: '',
};

var state = {
  chartData: null,
  isPlaying: false,
  playbackSpeed: 1.0,
  preciseTime: 0,
  currentMeasure: 0,
  currentPosition: 0,
  totalMeasures: 1,
  playbackStartTime: 0,
  playbackStartPositionMs: 0,
  rawSimaiText: '',
  selectedDifficulty: null,
  pendingPlay: false,
  restartPosition: { measure: 0, position: 0 },
  isFullscreen: false,
  fps: 0,
  frameTimes: [],
  lastFrameTime: 0,
  prevBpm: 0,
  bpmChangeType: null,
  bpmChangeTime: 0,
  lastAudioSyncTime: 0,
};

function saveSettings() {
  try {
    localStorage.setItem('mcp_hiSpeed', userHiSpeed);
    localStorage.setItem('mcp_alwaysKeepHiSpeed', config.alwaysKeepHiSpeed);
    localStorage.setItem('mcp_slideRotation', config.slideRotation);
    localStorage.setItem('mcp_mirrorMode', config.mirrorMode);
    localStorage.setItem('mcp_judgmentLineDesign', config.judgmentLineDesign);
    localStorage.setItem('mcp_pinkSlideStart', config.pinkSlideStart);
    localStorage.setItem('mcp_highlightExNotes', config.highlightExNotes);
    localStorage.setItem('mcp_normalColorBreakSlide', config.normalColorBreakSlide);
    localStorage.setItem('mcp_showBreakIndex', config.showBreakIndex);
    localStorage.setItem('mcp_rainbowBpm', config.rainbowBpm);
    localStorage.setItem('mcp_ddrColorMode', config.ddrColorMode);
    localStorage.setItem('mcp_ddrColorExtended', config.ddrColorExtended);
    localStorage.setItem('mcp_soundEnabled', config.soundEnabled);
    localStorage.setItem('mcp_soundVolume', config.soundVolume);
    localStorage.setItem('mcp_soundOffset', config.soundOffset);
    localStorage.setItem('mcp_musicVolume', config.musicVolume);
    localStorage.setItem('mcp_musicOffset', config.musicOffset);
  } catch(e) {}
}

(function loadSettings() {
  try {
    var h = parseFloat(localStorage.getItem('mcp_hiSpeed'));
    if (!isNaN(h) && h >= 3 && h <= 9) userHiSpeed = h;
    var v = localStorage.getItem('mcp_alwaysKeepHiSpeed');
    if (v !== null) config.alwaysKeepHiSpeed = v === 'true';
    v = localStorage.getItem('mcp_slideRotation');
    if (v !== null) config.slideRotation = v === 'true';
    v = localStorage.getItem('mcp_mirrorMode');
    if (v) config.mirrorMode = v;
    v = localStorage.getItem('mcp_judgmentLineDesign');
    if (v) config.judgmentLineDesign = v;
    v = localStorage.getItem('mcp_pinkSlideStart');
    if (v !== null) config.pinkSlideStart = v === 'true';
    v = localStorage.getItem('mcp_highlightExNotes');
    if (v !== null) config.highlightExNotes = v === 'true';
    v = localStorage.getItem('mcp_normalColorBreakSlide');
    if (v !== null) config.normalColorBreakSlide = v === 'true';
    v = localStorage.getItem('mcp_showBreakIndex');
    if (v !== null) config.showBreakIndex = v === 'true';
    v = localStorage.getItem('mcp_rainbowBpm');
    if (v !== null) config.rainbowBpm = v === 'true';
    v = localStorage.getItem('mcp_ddrColorMode');
    if (v !== null) config.ddrColorMode = v === 'true';
    v = localStorage.getItem('mcp_ddrColorExtended');
    if (v !== null) config.ddrColorExtended = v === 'true';
    v = localStorage.getItem('mcp_soundEnabled');
    if (v !== null) config.soundEnabled = v === 'true';
    v = localStorage.getItem('mcp_soundVolume');
    if (v !== null) config.soundVolume = parseFloat(v);
    v = localStorage.getItem('mcp_soundOffset');
    if (v !== null) config.soundOffset = parseFloat(v);
    v = localStorage.getItem('mcp_musicVolume');
    if (v !== null) config.musicVolume = parseFloat(v);
    v = localStorage.getItem('mcp_musicOffset');
    if (v !== null) config.musicOffset = parseFloat(v);
  } catch(e) {}
})();

let centerX = 400;
let centerY = 400;
let centerRadius = 360;

function setup() {
  const container = document.getElementById('chart-container');
  const size = container ? Math.min(container.offsetWidth, container.offsetHeight) || 600 : 600;
  const canvas = createCanvas(size, size);
  if (container) canvas.parent(container);

  centerX = width / 2;
  centerY = height / 2;
  centerRadius = width * 0.45;

  noStroke();
  fill(0);

  window._dc = canvas.elt.getContext('2d');
  if (typeof window.drawingContext === 'undefined') {
    window.drawingContext = window._dc;
  }

  Audio.initAnswerSound();
  Audio.setAnswerEnabled(config.soundEnabled);
  Audio.setAnswerVolume(config.soundVolume);
}

function draw() {
  centerX = width / 2;
  centerY = height / 2;
  centerRadius = width * 0.45;

  renderFrame();
}

function renderFrame() {
  try {
    background(0);

    var chart = state.chartData;
    if (!chart) {
      drawJudgmentLine();
      return;
    }

    if (state.pendingPlay && Audio.isMusicLoaded()) {
      state.pendingPlay = false;
      togglePlayback();
      return;
    }

    var currentBeats = getCurrentBeats();
    const currentMs = beatsToMs(currentBeats, chart.bpmEvents, chart.bpm);

    NoteCountGraph && NoteCountGraph.updatePlayhead && NoteCountGraph.updatePlayhead(currentBeats);

    const bpMeasure = 4;
    const measure = Math.floor(currentBeats / bpMeasure);
    const beatInMeasure = currentBeats - measure * bpMeasure;
    state.currentMeasure = Math.max(0, Math.min(measure, state.totalMeasures - 1));
    state.currentPosition = Math.floor((beatInMeasure / bpMeasure) * 512);
    state.preciseTime = currentBeats;

    if (state.isPlaying && Audio.isMusicSourcePlaying()) {
      const now = performance.now();
      if (now - state.lastAudioSyncTime > 200) {
        state.lastAudioSyncTime = now;
        const expectedMusicTime = Audio.calculateMusicTime(
          currentBeats, chart.bpmEvents, chart.bpm
        );
        const actualMusicTime = Audio.getCurrentMusicTime();
        const drift = Math.abs(actualMusicTime - expectedMusicTime);
        if (drift > 0.3) {
          Audio.playMusicFromPosition(expectedMusicTime);
        }
      }
    }

    let divisor = 4;
    if (chart.divisorEvents) {
      for (const event of chart.divisorEvents) {
        if (event.timing <= currentBeats) divisor = event.divisor;
        else break;
      }
    }

    const beat = Math.floor(beatInMeasure) + 1;
    const fraction = beatInMeasure - Math.floor(beatInMeasure);

    drawJudgmentLine();

    try {
      renderAllNotes(chart.notes, currentBeats, currentMs);
    } catch(e) {
      console.warn('renderAllNotes error:', e);
    }

    renderBpmOverlay(currentBeats, chart.bpmEvents, beat, fraction, divisor);
    renderNoteCountsOverlay(chart.notes, currentMs);

    if (state.isPlaying && config.soundEnabled) {
      try {
        Audio.scheduleAnswerSounds(chart.notes, currentMs, config.playbackSpeed);
      } catch(e) {}
    }

    const totalBeats = state.totalMeasures * bpMeasure;
    const totalMs = beatsToMs(totalBeats, chart.bpmEvents, chart.bpm);
    if (currentMs >= totalMs + 500) {
      Audio.stopMusicSource();
      Audio.resetAnswerSounds(undefined, true);
      state.isPlaying = false;
      state.preciseTime = totalBeats;
      updatePlayButtonState();
    }
  } catch(e) {
    console.warn('renderFrame error:', e);
  }
}

function getCurrentBeats() {
  const chart = state.chartData;
  if (!chart) return 0;

  if (state.isPlaying && Audio.isMusicSourcePlaying()) {
    const musicTime = Audio.getCurrentMusicTime();
    const leadInMs = (60000 * 4) / (chart.bpm || 120);
    const chartTimeMs = musicTime * 1000 + leadInMs + config.musicOffset;
    return msToBeats(chartTimeMs, chart.bpmEvents, chart.bpm);
  }

  if (state.isPlaying) {
    const elapsed = (performance.now() - state.playbackStartTime) * config.playbackSpeed;
    const currentMs = state.playbackStartPositionMs + elapsed;
    return msToBeats(currentMs, chart.bpmEvents, chart.bpm);
  }
  return state.preciseTime;
}

function drawJudgmentLine() {
  if (config.judgmentLineDesign === 'blind') return;

  push();
  stroke(COLORS.WHITE);
  strokeWeight(JUDGMENT_LINE_WIDTH_RATIO * centerRadius);
  noFill();
  circle(centerX, centerY, centerRadius * 2);
  pop();

  const markerSize = BUTTON_MARKER_RATIO * centerRadius;
  for (let pos = 1; pos <= 8; pos++) {
    const angle = BASE_ANGLE + BUTTON_ANGLE_OFFSET + (pos - 1) * BUTTON_ANGLE_STEP;
    const x = centerX + Math.cos(angle) * centerRadius;
    const y = centerY + Math.sin(angle) * centerRadius;
    push();
    fill(COLORS.WHITE);
    noStroke();
    circle(x, y, markerSize * 2);
    pop();
  }
}

function renderAllNotes(notes, currentBeats, currentMs) {
  calculateSimultaneousCounts(notes);
  assignBreakIndices(notes);

  const slides = [];
  const touches = [];
  const holds = [];
  const taps = [];

  for (let i = notes.length - 1; i >= 0; i--) {
    const note = notes[i];
    if (isSlideNote(note)) slides.push(note);
    else if (isTouchNote(note) || isTouchHoldStartNote(note)) touches.push(note);
    else if (isHoldStartNote(note)) holds.push(note);
    else if (isTapNote(note) && !isHoldEndNote(note)) taps.push(note);
  }

  for (const slide of slides) {
    renderSlidePaths(slide, currentBeats, currentMs, false);
  }
  for (const slide of slides) {
    renderSlidePaths(slide, currentBeats, currentMs, true);
  }

  renderApproachIndicators(notes, holds, slides, currentBeats, currentMs);
  renderHoldNotes(holds, notes, currentBeats, currentMs);
  renderTouchBorders(touches, currentMs);
  for (const touch of touches) {
    renderTouchNote(touch, currentBeats, currentMs);
  }
  renderSlideStarts(slides, currentBeats, currentMs);
  renderTapNotes(taps, currentBeats, currentMs);
}

function renderSlidePaths(slide, currentBeats, currentMs, renderStars) {
  const segmentsList = slide.allSlideSegments || [slide.slideSegments];
  for (let i = 0; i < segmentsList.length; i++) {
    Renderer.renderSlidePath(
      slide, currentMs, segmentsList[i], i, renderStars,
      centerX, centerY, centerRadius, config
    );
  }
}

function renderApproachIndicators(allNotes, holds, slides, currentBeats, currentMs) {
  const byTiming = new Map();

  for (const hold of holds) {
    const pos = Renderer.calculateNotePosition(hold, currentMs, centerX, centerY, centerRadius, config);
    if (!pos.visible) continue;
    const timeDiff = hold.timing - currentBeats;
    if (timeDiff > 0) {
      const isSim = (hold.simultaneousNoteCount || 0) >= 2;
      const color = hold.isBreakHold ? COLORS.BREAK_ORANGE :
        isSim ? COLORS.SIMULTANEOUS_GOLD : COLORS.TAP_PINK;
      Renderer.renderApproachArc(hold.position, pos.x, pos.y, color, centerX, centerY, centerRadius, config.mirrorMode);

      const key = hold.timingMs.toFixed(3);
      if (!byTiming.has(key)) byTiming.set(key, []);
      byTiming.get(key).push({ note: hold, position: pos, type: 'hold' });
    }
  }

  for (const slide of slides) {
    const pos = Renderer.calculateSlideStartPosition(slide, currentMs, centerX, centerY, centerRadius, config);
    if (!pos.visible) continue;
    const timeDiff = slide.timing - currentBeats;
    if (timeDiff > 0) {
      const isSim = (slide.simultaneousNoteCount || 0) >= 2;
      const color = slide.isStartBreak ? COLORS.BREAK_ORANGE :
        isSim ? COLORS.SIMULTANEOUS_GOLD : COLORS.SLIDE_CYAN;
      Renderer.renderApproachArc(slide.position, pos.x, pos.y, color, centerX, centerY, centerRadius, config.mirrorMode);

      const key = slide.timingMs.toFixed(3);
      if (!byTiming.has(key)) byTiming.set(key, []);
      byTiming.get(key).push({ note: slide, position: pos, type: 'slide' });
    }
  }

  for (const [, group] of byTiming) {
    if (group.length >= 2) {
      const distance = Math.sqrt(
        Math.pow(group[0].position.x - centerX, 2) +
        Math.pow(group[0].position.y - centerY, 2)
      );
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          Renderer.renderSimultaneousConnector(
            group[i].note.position, group[j].note.position,
            distance, COLORS.SIMULTANEOUS_GOLD,
            centerX, centerY, centerRadius, config.mirrorMode
          );
        }
      }
    }
  }
}

function renderHoldNotes(holds, allNotes, currentBeats, currentMs) {
  for (const hold of holds) {
    const startPos = Renderer.calculateNotePosition(hold, currentMs, centerX, centerY, centerRadius, config);
    if (!startPos.visible) continue;

    const holdEnd = allNotes.find(function(n) {
      return isHoldEndNote(n) && n.position === hold.position && n.holdStartTiming === hold.timing;
    });
    if (!holdEnd) continue;

    const endPos = Renderer.calculateNotePosition(holdEnd, currentMs, centerX, centerY, centerRadius, config);
    const isSim = (hold.simultaneousNoteCount || 0) >= 2;
    const ddrColor = Renderer.getDdrColor(hold.timing, config);
    const color = ddrColor || (hold.isBreakHold ? COLORS.BREAK_ORANGE :
      isSim ? COLORS.SIMULTANEOUS_GOLD : COLORS.TAP_PINK);

    Renderer.renderHold(
      startPos, endPos, hold.position, color,
      hold.isEx, hold.isBreakHold, isSim,
      config.highlightExNotes ? 1.2 : 1,
      config, centerX, centerY, centerRadius,
      hold, holdEnd, currentMs
    );

    if (config.showBreakIndex && hold.isBreakHold && hold.noExBreakIndex && !hold.isEx && startPos.visible) {
      Renderer.renderBreakIndex(startPos.x, startPos.y, startPos.scale, hold.noExBreakIndex, centerRadius);
    }
  }
}

function renderTouchBorders(touches, currentMs) {
  const approachTime = Renderer.getApproachTimeMs(config);
  const visibleByPos = new Map();
  for (const touch of touches) {
    if (touch.type === 'touch-hold-start') continue;
    const timeDiff = touch.timingMs - currentMs;
    if (timeDiff <= approachTime && timeDiff >= -50) {
      const pos = touch.position;
      visibleByPos.set(pos, (visibleByPos.get(pos) || 0) + 1);
    }
  }
  for (const touch of touches) {
    touch.visibleTouchCount = visibleByPos.get(touch.position) || 0;
  }
  for (const touch of touches) {
    const isSim = (touch.simultaneousNoteCount || 0) >= 2;
    Renderer.renderTouchBorder(touch, touch.position, isSim, centerRadius);
  }
}

function renderTouchNote(touch, currentBeats, currentMs) {
  Renderer.renderTouch(touch, currentMs, centerX, centerY, centerRadius, config);
}

function renderSlideStarts(slides, currentBeats, currentMs) {
  for (const slide of slides) {
    const pos = Renderer.calculateSlideStartPosition(slide, currentMs, centerX, centerY, centerRadius, config);
    if (!pos.visible) continue;

    const isSim = (slide.simultaneousNoteCount || 0) >= 2;
    const noteSize = centerRadius / 12.5 * pos.scale * 1.15 * 1.25;

    if (slide.timing - currentBeats > 0) {
      const color = slide.isStartBreak && !config.normalColorBreakSlide ? COLORS.BREAK_ORANGE :
        isSim ? COLORS.SIMULTANEOUS_GOLD : COLORS.SLIDE_CYAN;
      Renderer.renderApproachArc(slide.position, pos.x, pos.y, color, centerX, centerY, centerRadius, config.mirrorMode);
    }

    if (slide.isEx) {
      const exScale = config.highlightExNotes ? 1.2 : 1;
      if (slide.isSplitSlide) {
        Renderer.renderExSplitStarRing(pos.x, pos.y, noteSize, slide.isStartBreak, isSim, exScale, config);
      } else {
        Renderer.renderExStarRing(pos.x, pos.y, noteSize, slide.isStartBreak, isSim, exScale, config);
      }
    }

    const ddrColor = Renderer.getDdrColor(slide.timing, config);
    const color = ddrColor || (slide.isStartBreak && !config.normalColorBreakSlide ? COLORS.BREAK_ORANGE :
      isSim ? COLORS.SLIDE_SIMULTANEOUS :
      config.pinkSlideStart ? COLORS.SLIDE_PINK : COLORS.SLIDE_CYAN);

    const rotation = config.slideRotation
      ? getSlideStarRotation(slide, currentMs)
      : 0;

    if (slide.isSplitSlide) {
      Renderer.renderSplitSlideStar(pos.x, pos.y, noteSize, color, rotation, centerRadius);
    } else {
      Renderer.drawStar(pos.x, pos.y, noteSize, color, rotation, centerRadius);
    }

    if (config.showBreakIndex && slide.isStartBreak && slide.noExBreakIndex && !slide.isEx) {
      Renderer.renderBreakIndex(pos.x, pos.y, pos.scale, slide.noExBreakIndex, centerRadius);
    }
  }
}

function renderTapNotes(taps, currentBeats, currentMs) {
  for (const tap of taps) {
    const pos = Renderer.calculateNotePosition(tap, currentMs, centerX, centerY, centerRadius, config);
    if (!pos.visible) continue;

    const isSim = (tap.simultaneousNoteCount || 0) >= 2;
    const timeDiff = tap.timing - currentBeats;

    if (timeDiff > 0) {
      const color = tap.type === 'break' ? COLORS.BREAK_ORANGE :
        isSim ? COLORS.SIMULTANEOUS_GOLD : COLORS.TAP_PINK;
      Renderer.renderApproachArc(tap.position, pos.x, pos.y, color, centerX, centerY, centerRadius, config.mirrorMode);
    }

    Renderer.renderTapNote(
      pos.x, pos.y, pos.scale,
      tap.type === 'break', isSim,
      tap.isEx || false, tap.timing,
      config.highlightExNotes ? 1.2 : 1,
      centerX, centerY, centerRadius, config
    );

    if (tap.type === 'break' && config.showBreakIndex && tap.noExBreakIndex && !tap.isEx) {
      Renderer.renderBreakIndex(pos.x, pos.y, pos.scale, tap.noExBreakIndex, centerRadius);
    }
  }
}

function getSlideStarRotation(slide, currentMs) {
  const durationMs = slide.allDurationMs ? slide.allDurationMs[0] : slide.durationMs;
  const segments = slide.allSlideSegments ? slide.allSlideSegments[0] : slide.slideSegments;
  if (!segments || segments.length === 0 || !durationMs || durationMs === 0) return 0;

  let totalLengthPixels = 0;
  for (const seg of segments) {
    totalLengthPixels += Renderer.getSegmentLength(seg, centerX, centerY, centerRadius, config.mirrorMode);
  }
  const normalizedLength = totalLengthPixels * (300 / centerRadius);
  const rotationSpeedDegPerMs = (normalizedLength / Math.PI / durationMs) * 15 * 0.06;
  const MAX_ROTATION_DEG_PER_MS = 1.08;
  const capped = Math.min(rotationSpeedDegPerMs, MAX_ROTATION_DEG_PER_MS);
  const rotationSpeedRadPerMs = -capped * (Math.PI / 180);

  const approachTime = Renderer.getApproachTimeMs(config);
  const visibilityStart = slide.timingMs - approachTime;
  if (currentMs < visibilityStart) return 0;
  return rotationSpeedRadPerMs * (currentMs - visibilityStart);
}

function renderBpmOverlay(currentBeats, bpmEvents, beat, fraction, divisor) {
  const currentBpm = getBpmAtTiming(currentBeats, bpmEvents, state.chartData ? state.chartData.bpm : 120);
  const fontSize = Math.round(22 * centerRadius / 300);
  const smallFontSize = Math.round(16 * centerRadius / 300);
  const padding = Math.round(20 * centerRadius / 300);
  const lineGap = Math.round(4 * centerRadius / 300);
  const shadowBlur = 4 * centerRadius / 300;
  const shadowOffset = 2 * centerRadius / 300;

  push();
  textAlign(LEFT, TOP);

  drawingContext.shadowColor = 'rgba(0, 0, 0, 0.5)';
  drawingContext.shadowBlur = shadowBlur;
  drawingContext.shadowOffsetX = shadowOffset;
  drawingContext.shadowOffsetY = shadowOffset;

  var bpmText = 'BPM: ' + Math.floor(currentBpm);

  if (state.prevBpm !== currentBpm) {
    if (state.isPlaying) {
      state.bpmChangeTime = performance.now();
      state.bpmChangeType = currentBpm > state.prevBpm ? 'up' : 'down';
    }
    state.prevBpm = currentBpm;
  }

  if (!state.isPlaying) {
    state.bpmChangeType = null;
    state.bpmChangeTime = 0;
  }

  var bpmColor = COLORS.WHITE;
  if (state.isPlaying && state.bpmChangeTime > 0 && state.bpmChangeType) {
    var timeSinceChange = performance.now() - state.bpmChangeTime;
    var INSTANT_DURATION = 50, FADE_DURATION = 500;
    if (timeSinceChange < FADE_DURATION) {
      if (state.bpmChangeType === 'up') {
        var fadeProgress = Math.max(0, (timeSinceChange - INSTANT_DURATION) / (FADE_DURATION - INSTANT_DURATION));
        var green = Math.round(255 * fadeProgress);
        var blue = Math.round(255 * fadeProgress);
        bpmColor = 'rgb(255, ' + green + ', ' + blue + ')';
      } else {
        var fadeProgress2 = Math.max(0, (timeSinceChange - INSTANT_DURATION) / (FADE_DURATION - INSTANT_DURATION));
        var red = Math.round(255 * fadeProgress2);
        var blue2 = Math.round(255 * fadeProgress2);
        bpmColor = 'rgb(' + red + ', 255, ' + blue2 + ')';
      }
    }
  }

  textFont('sans-serif');
  textStyle(BOLD);
  textSize(fontSize);

  var isRoundBpm = Math.floor(currentBpm) > 0 && 3600 % Math.floor(currentBpm) === 0;

  if (config.rainbowBpm && isRoundBpm) {
    var bpmMetrics = drawingContext.measureText(bpmText);
    var hue = (performance.now() / 1000 * 36) % 360;
    var grad = drawingContext.createLinearGradient(padding, 0, padding + bpmMetrics.width, 0);
    for (var i = 0; i <= 6; i++) {
      var h = (hue + i * 51) % 360;
      grad.addColorStop(i / 6, 'hsl(' + h + ', 100%, 60%)');
    }
    drawingContext.fillStyle = grad;
  } else {
    fill(bpmColor);
  }

  text(bpmText, padding, padding);

  drawingContext.shadowColor = 'rgba(0, 0, 0, 0)';
  drawingContext.shadowBlur = 0;
  drawingContext.shadowOffsetX = 0;
  drawingContext.shadowOffsetY = 0;

  var currentY = padding + fontSize + lineGap;

  textSize(smallFontSize);
  var fractionStr = Math.floor(fraction * 100).toString().padStart(2, '0');
  var beatText = measureStr(currentBeats) + ' [' + divisorStr(divisor) + ']';
  fill('#94a3b8');
  text(beatText, padding, currentY);
  currentY += smallFontSize + lineGap * 2;

  updateFps();
  if (state.fps > 0) {
    textSize(smallFontSize);
    var fpsColor = state.fps >= 55 ? '#22c55e' : state.fps >= 30 ? '#eab308' : '#ef4444';
    fill(fpsColor);
    text('FPS: ' + state.fps, padding, currentY);
  }

  pop();
}

function measureStr(beats) {
  const m = Math.floor(beats / 4);
  const b = Math.floor(beats % 4) + 1;
  const f = Math.floor((beats % 1) * 100).toString().padStart(2, '0');
  return m + ':' + b + '.' + f;
}

function divisorStr(d) {
  const num = Math.round(d);
  return '1/' + num;
}

function renderNoteCountsOverlay(notes, currentMs) {
  let totalNotes = 0, completedNotes = 0;
  let totalBreaks = 0, completedBreaks = 0;
  let totalBreaksNoEx = 0, completedBreaksNoEx = 0;

  for (const note of notes) {
    const isCompleted = note.timingMs <= currentMs;

    if (isTapNote(note) || isHoldEndNote(note) || isSlideNote(note) ||
        isTouchNote(note) || note.type === 'touch-hold-end') {
      totalNotes++;
      if (isCompleted) completedNotes++;
    }

    if (isSlideNote(note)) {
      const pathCount = note.allSlideSegments ? note.allSlideSegments.length : 1;
      totalNotes += pathCount;
      for (let i = 0; i < pathCount; i++) {
        const pathDelayMs = note.allDelayMs ? note.allDelayMs[i] : (note.delayMs || 0);
        const pathDurationMs = note.allDurationMs ? note.allDurationMs[i] : (note.durationMs || 0);
        if (currentMs >= note.timingMs + pathDelayMs + pathDurationMs) completedNotes++;
      }
    }

    const isBreak = note.type === 'break' ||
      (isSlideNote(note) && note.isStartBreak) ||
      (isHoldStartNote(note) && note.isBreakHold);

    if (isBreak) {
      totalBreaks++;
      if (isCompleted) completedBreaks++;
      if (!(note.isEx)) {
        totalBreaksNoEx++;
        if (isCompleted) completedBreaksNoEx++;
      }
    }

    if (isSlideNote(note) && note.allSlideBreaks) {
      for (let i = 0; i < note.allSlideBreaks.length; i++) {
        if (note.allSlideBreaks[i]) {
          totalBreaks++;
          const pathDelayMs = note.allDelayMs ? note.allDelayMs[i] : (note.delayMs || 0);
          const pathDurationMs = note.allDurationMs ? note.allDurationMs[i] : (note.durationMs || 0);
          if (currentMs >= note.timingMs + pathDelayMs + pathDurationMs) completedBreaks++;
        }
      }
    }
  }

  const fontSize = Math.round(22 * centerRadius / 300);
  const smallFontSize = Math.round(18 * centerRadius / 300);
  const padding = Math.round(20 * centerRadius / 300);
  const lineGap = Math.round(4 * centerRadius / 300);
  const shadowBlur = 4 * centerRadius / 300;
  const shadowOffset = 2 * centerRadius / 300;

  push();
  textFont('sans-serif');
  textStyle(BOLD);

  drawingContext.shadowColor = 'rgba(0, 0, 0, 0.5)';
  drawingContext.shadowBlur = shadowBlur;
  drawingContext.shadowOffsetX = shadowOffset;
  drawingContext.shadowOffsetY = shadowOffset;

  if (config.showNoteTotal) {
    textAlign(RIGHT, TOP);
    textSize(fontSize);
    fill(COLORS.WHITE);
    text('连击: ' + completedNotes + ' / ' + totalNotes, width - padding, padding);
  }

  if (config.showBreakCount) {
    textAlign(LEFT, BOTTOM);
    textSize(fontSize);
    fill(COLORS.BREAK_ORANGE);
    text('BREAK: ' + completedBreaks + ' / ' + totalBreaks, padding, height - padding);

    textAlign(RIGHT, BOTTOM);
    textSize(fontSize);
    fill('#FFA500');
    const bottomY = height - padding;
    text('BREAK: ' + completedBreaksNoEx + ' / ' + totalBreaksNoEx, width - padding, bottomY);
    textSize(smallFontSize);
    text('无保护', width - padding, bottomY - fontSize - lineGap);
  }

  drawingContext.shadowColor = 'rgba(0, 0, 0, 0)';
  drawingContext.shadowBlur = 0;
  drawingContext.shadowOffsetX = 0;
  drawingContext.shadowOffsetY = 0;

  pop();
}

function updateFps() {
  if (!state.isPlaying) return;
  const now = performance.now();
  if (state.lastFrameTime > 0) {
    const delta = now - state.lastFrameTime;
    state.frameTimes.push(delta);
    if (state.frameTimes.length > 60) state.frameTimes.shift();
    const avgDelta = state.frameTimes.reduce(function(a, b) { return a + b; }, 0) / state.frameTimes.length;
    state.fps = Math.round(1000 / avgDelta);
  }
  state.lastFrameTime = now;
}

function calculateSimultaneousCounts(notes) {
  const byTiming = new Map();

  for (const note of notes) {
    if (isHoldEndNote(note) || note.hasDelayMarker) continue;
    const key = note.timingMs.toFixed(3);
    if (!byTiming.has(key)) byTiming.set(key, []);
    byTiming.get(key).push(note);
  }

  for (const [, group] of byTiming) {
    const tapCount = group.filter(function(n) { return !isTapNote(n) || n.type !== 'break'; }).length;
    const breakCount = group.filter(function(n) {
      return n.type === 'break' || (isSlideNote(n) && n.isStartBreak) || (isHoldStartNote(n) && n.isBreakHold);
    }).length;
    const slideCount = group.filter(function(n) { return isSlideNote(n); }).length;
    const nonTouchCount = group.filter(function(n) {
      return !isTouchNote(n) && !isTouchHoldStartNote(n) && n.type !== 'break';
    }).length;

    const touchByPos = new Map();
    for (const note of group) {
      if (isTouchNote(note) || isTouchHoldStartNote(note)) {
        touchByPos.set(note.position, (touchByPos.get(note.position) || 0) + 1);
      }
    }

    for (const note of group) {
      const isSim = tapCount >= 2 || (breakCount >= 1 && tapCount >= 1);
      note.simultaneousNoteCount = isSim ? Math.max(2, tapCount) : tapCount;
      note.simultaneousSlideCount = slideCount;
      note.simultaneousNonTouchCount = nonTouchCount;
      if (isTouchNote(note) || isTouchHoldStartNote(note)) {
        note.simultaneousTouchCount = touchByPos.get(note.position) || 1;
      }
    }
  }
}

function assignBreakIndices(notes) {
  const breakNotes = notes.filter(function(n) {
    return (n.type === 'break' || (isSlideNote(n) && n.isStartBreak) || (isHoldStartNote(n) && n.isBreakHold)) && !n.isEx;
  }).sort(function(a, b) { return a.timingMs - b.timingMs; });

  let index = 1;
  for (const note of breakNotes) {
    note.noExBreakIndex = index++;
  }
}

function keyPressed() {
  var tag = document.activeElement ? document.activeElement.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  switch (key) {
    case ' ':
      togglePlayback();
      break;
    case 'r':
    case 'R':
      restartPlayback();
      break;
    case 'ArrowLeft':
      if (keyIsDown(SHIFT)) stepMeasure(-1);
      else stepPosition(-1);
      break;
    case 'ArrowRight':
      if (keyIsDown(SHIFT)) stepMeasure(1);
      else stepPosition(1);
      break;
    case 'ArrowUp':
      userHiSpeed = Math.min(9, userHiSpeed + 0.25);
      syncHiSpeedToDom();
      saveSettings();
      break;
    case 'ArrowDown':
      userHiSpeed = Math.max(3, userHiSpeed - 0.25);
      syncHiSpeedToDom();
      saveSettings();
      break;
    case 'f':
    case 'F':
      toggleFullscreen();
      break;
  }
  return false;
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(function(){});
    state.isFullscreen = true;
  } else {
    document.exitFullscreen().catch(function(){});
    state.isFullscreen = false;
  }
}

function windowResized() {
  const container = document.getElementById('chart-container');
  if (!container) return;
  const size = Math.min(container.offsetWidth, container.offsetHeight) || 600;
  resizeCanvas(size, size);
  centerX = width / 2;
  centerY = height / 2;
  centerRadius = width * 0.45;
}

function togglePlayback() {
  if (!state.chartData) {
    updatePlayButtonState();
    return;
  }

  try {
    var totalBeats = state.totalMeasures * 4;

    if (state.isPlaying) {
      Audio.stopMusicSource();
      Audio.resetAnswerSounds(undefined, true);
      state.isPlaying = false;
      state.pendingPlay = false;
      NoteCountGraph && NoteCountGraph.stopPlayheadAnimation && NoteCountGraph.stopPlayheadAnimation();
      var atEnd = state.preciseTime >= totalBeats - 0.01;
      if (atEnd) {
        state.preciseTime = totalBeats;
      }
      updatePlayButtonState();
      return;
    }

    if (config.musicUrl && !Audio.isMusicLoaded()) {
      state.pendingPlay = true;
      updatePlayButtonState();
      return;
    }

    var atEnd2 = state.preciseTime >= totalBeats - 0.01;
    if (atEnd2) {
      state.preciseTime = 0;
      state.currentMeasure = 0;
      state.currentPosition = 0;
    }

    var currentMs = beatsToMs(state.preciseTime, state.chartData.bpmEvents, state.chartData.bpm);

    Audio.resumeAnswerContext();
    Audio.resetAnswerSounds(currentMs);

    if (Audio.isMusicLoaded()) {
      var musicTime = Audio.calculateMusicTime(
        state.preciseTime, state.chartData.bpmEvents, state.chartData.bpm
      );
      Audio.playMusicFromPosition(musicTime);
    }

    state.isPlaying = true;
    state.pendingPlay = false;
    state.playbackStartTime = performance.now();
    state.playbackStartPositionMs = currentMs;
    state.restartPosition = {
      measure: state.currentMeasure,
      position: state.currentPosition
    };
    state.fps = 0;
    state.frameTimes = [];
    state.lastFrameTime = 0;
    updatePlayButtonState();
    NoteCountGraph && NoteCountGraph.startPlayheadAnimation && NoteCountGraph.startPlayheadAnimation();
  } catch (e) {
    state.isPlaying = false;
    state.pendingPlay = false;
    updatePlayButtonState();
  }
}

function updatePlayButtonState() {
  var btn = document.getElementById('play-btn');
  if (btn) {
    btn.textContent = state.isPlaying ? '\u23F8' : '\u25B6';
  }
}

function restartPlayback() {
  if (!state.chartData) return;
  Audio.stopMusicSource();
  Audio.resetAnswerSounds(undefined, true);
  state.isPlaying = false;
  state.preciseTime = state.restartPosition.measure * 4 +
    (state.restartPosition.position / 512) * 4;
  state.currentMeasure = state.restartPosition.measure;
  state.currentPosition = state.restartPosition.position;
  updatePlayButtonState();
  setTimeout(function() { togglePlayback(); }, 0);
}

function stepPosition(steps) {
  if (!state.chartData) return;
  const bpMeasure = 4;
  const divisor = getDivisorAt(state.preciseTime);
  const newTime = steps > 0
    ? Math.min(state.preciseTime + bpMeasure / divisor, state.totalMeasures * bpMeasure)
    : Math.max(0, state.preciseTime - bpMeasure / divisor);
  state.preciseTime = newTime;
  state.currentMeasure = Math.floor(newTime / bpMeasure);
  state.currentPosition = Math.floor(((newTime % bpMeasure) / bpMeasure) * 512);

  if (state.isPlaying) {
    const currentMs = beatsToMs(newTime, state.chartData.bpmEvents, state.chartData.bpm);
    state.playbackStartTime = performance.now();
    state.playbackStartPositionMs = currentMs;
    Audio.resetAnswerSounds(currentMs);
    if (Audio.isMusicLoaded()) {
      const musicTime = Audio.calculateMusicTime(newTime, state.chartData.bpmEvents, state.chartData.bpm);
      Audio.playMusicFromPosition(musicTime);
    }
  }
}

function stepMeasure(steps) {
  const newMeasure = state.currentMeasure + steps;
  state.preciseTime = newMeasure * 4;
  state.currentMeasure = newMeasure;
  state.currentPosition = 0;

  if (state.isPlaying) {
    const currentMs = beatsToMs(state.preciseTime, state.chartData.bpmEvents, state.chartData.bpm);
    state.playbackStartTime = performance.now();
    state.playbackStartPositionMs = currentMs;
    Audio.resetAnswerSounds(currentMs);
    if (Audio.isMusicLoaded()) {
      const musicTime = Audio.calculateMusicTime(state.preciseTime, state.chartData.bpmEvents, state.chartData.bpm);
      Audio.playMusicFromPosition(musicTime);
    }
  }
}

function getDivisorAt(time) {
  if (!state.chartData || !state.chartData.divisorEvents || state.chartData.divisorEvents.length === 0) return 4;
  const events = state.chartData.divisorEvents;
  let left = 0, right = events.length - 1, result = -1;
  while (left <= right) {
    const mid = (left + right) >> 1;
    if (events[mid].timing <= time) { result = mid; left = mid + 1; }
    else right = mid - 1;
  }
  return Math.min(result >= 0 ? events[result].divisor : 4, 32);
}

function loadChart(simaiText, difficulty) {
  if (!simaiText || simaiText.trim() === '') return;

  Audio.stopMusicSource();
  Audio.resetAnswerSounds(undefined, true);
  state.isPlaying = false;

  try {
    const available = getAvailableDifficulties(simaiText);
    let diffToUse = difficulty;
    if (!available[diffToUse]) {
      const availableList = Object.keys(available).map(Number).sort(function(a, b) { return b - a; });
      diffToUse = availableList[0] || difficulty;
    }
    state.selectedDifficulty = diffToUse;

    const chart = parseSimaiChart(simaiText, diffToUse);
    state.chartData = chart;
    state.rawSimaiText = simaiText;
    state.totalMeasures = chart.measures;
    state.preciseTime = 0;
    state.currentMeasure = 0;
    state.currentPosition = 0;
    config.playbackSpeed = state.playbackSpeed;
    Audio.setMusicPlaybackSpeed(state.playbackSpeed);

    updateInfoDisplay(chart, available);
    if (typeof NoteCountGraph !== 'undefined' && NoteCountGraph.buildGraph) {
      NoteCountGraph.buildGraph(chart, state.totalMeasures, 4);
    }
    return { success: true, available: available, difficulty: diffToUse };
  } catch (e) {
    state.chartData = null;
    return { success: false, error: e.message };
  }
}

function loadMusic(url) {
  config.musicUrl = url || '';
  Audio.loadMusic(url);
}

function setMusicVolume(vol) {
  Audio.setMusicVolume(vol);
}

function syncHiSpeedToDom() {
  const el = document.getElementById('hi-speed-value');
  if (el) el.textContent = userHiSpeed.toFixed(2);
}

function updateInfoDisplay(chart, available) {
  const info = document.getElementById('chart-info');
  if (!info) return;
  const diffName = DIFFICULTY_NAMES[chart.difficulty] || '';
  const diffColor = DIFFICULTY_COLORS[chart.difficulty] || '#fff';
  info.innerHTML =
    '<strong>' + escapeHtml(chart.title) + '</strong>' +
    (chart.artist ? ' · ' + escapeHtml(chart.artist) : '') +
    (chart.designer ? ' · 设计: ' + escapeHtml(chart.designer) : '') +
    ' <span style="color:' + diffColor + '">[' + diffName + ']</span>' +
    ' · Notes: ' + countDisplayNotes(chart.notes) +
    ' · Measures: ' + chart.measures;

  const diffSelect = document.getElementById('difficulty-select');
  if (diffSelect) {
    diffSelect.innerHTML = '';
    const diffs = Object.keys(available).map(Number).sort(function(a, b) { return b - a; });
    for (const d of diffs) {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = DIFFICULTY_NAMES[d] || d;
      if (d === chart.difficulty) opt.selected = true;
      diffSelect.appendChild(opt);
    }
    diffSelect.disabled = diffs.length <= 1;
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function getCurrentPreciseTime() {
  return getCurrentBeats();
}

function isPlaying() {
  return state.isPlaying;
}

function pausePlayback() {
  if (!state.isPlaying) return;
  Audio.stopMusicSource();
  Audio.resetAnswerSounds(undefined, true);
  state.isPlaying = false;
  state.pendingPlay = false;
  NoteCountGraph && NoteCountGraph.stopPlayheadAnimation && NoteCountGraph.stopPlayheadAnimation();
  updatePlayButtonState();
}

function resumePlayback() {
  if (state.isPlaying) return;
  if (!state.chartData) return;
  if (config.musicUrl && !Audio.isMusicLoaded()) return;

  var totalBeats = state.totalMeasures * 4;
  if (state.preciseTime >= totalBeats - 0.01) {
    state.preciseTime = 0;
  }

  var currentMs = beatsToMs(state.preciseTime, state.chartData.bpmEvents, state.chartData.bpm);
  Audio.resumeAnswerContext();
  Audio.resetAnswerSounds(currentMs);

  if (Audio.isMusicLoaded()) {
    var musicTime = Audio.calculateMusicTime(
      state.preciseTime, state.chartData.bpmEvents, state.chartData.bpm
    );
    Audio.playMusicFromPosition(musicTime);
  }

  state.isPlaying = true;
  state.pendingPlay = false;
  state.playbackStartTime = performance.now();
  state.playbackStartPositionMs = currentMs;
  state.lastFrameTime = 0;
  NoteCountGraph && NoteCountGraph.startPlayheadAnimation && NoteCountGraph.startPlayheadAnimation();
  updatePlayButtonState();
}

function seekToBeat(beats, immediate) {
  if (!state.chartData) return;
  var chart = state.chartData;
  var clamped = Math.max(0, Math.min(state.totalMeasures * 4, beats));
  state.preciseTime = clamped;
  state.currentMeasure = Math.floor(clamped / 4);
  state.currentPosition = state.preciseTime - (state.currentMeasure * 4);

  Audio.resetAnswerSounds(
    beatsToMs(clamped, chart.bpmEvents, chart.bpm)
  );

  if (state.isPlaying) {
    Audio.stopMusicSource();
    var ms = beatsToMs(clamped, chart.bpmEvents, chart.bpm);
    state.playbackStartTime = performance.now();
    state.playbackStartPositionMs = ms;

    if (Audio.isMusicLoaded()) {
      var musicTime = Audio.calculateMusicTime(clamped, chart.bpmEvents, chart.bpm);
      Audio.playMusicFromPosition(musicTime);
    }
  }
}