function getAvailableDifficulties(simaiText) {
  const available = {};
  for (let i = 1; i <= 6; i++) {
    const pattern = new RegExp(`&inote_${i}=`, 'i');
    if (pattern.test(simaiText)) {
      available[i] = true;
    }
  }
  if (Object.keys(available).length === 0) {
    const hasChartContent = /[1-8]/.test(simaiText.replace(/&[^=]+=.*$/gm, ''));
    if (hasChartContent) {
      available[4] = true;
    }
  }
  return available;
}

function parseSimaiChart(simaiText, difficulty) {
  if (!simaiText || typeof simaiText !== 'string') {
    throw new Error('Invalid input: expected a non-empty string');
  }
  if (!/[0-9,\(\)\{\}\/\n&\-><^vpqszVwhb\[\]:\.=\s]/.test(simaiText)) {
    throw new Error('Invalid simai format');
  }

  const lines = simaiText.split('\n');
  const metadata = { bpm: 120, title: '', artist: '', designer: '', level: {}, designers: {}, availableDifficulties: {}, inotes: {} };

  let currentInote = null;
  let currentInoteContent = [];

  try {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmedLine = line.trim();
      const inoteMatch = trimmedLine.match(/^&inote_(\d)=(.*)$/i);
      if (inoteMatch) {
        if (currentInote !== null) {
          metadata.inotes[currentInote] = currentInoteContent.join('\n');
          metadata.availableDifficulties[currentInote] = true;
        }
        currentInote = parseInt(inoteMatch[1]);
        currentInoteContent = inoteMatch[2] ? [inoteMatch[2]] : [];
        continue;
      }
      if (currentInote !== null) {
        if (trimmedLine.startsWith('&') && !trimmedLine.startsWith('&inote')) {
          metadata.inotes[currentInote] = currentInoteContent.join('\n');
          metadata.availableDifficulties[currentInote] = true;
          currentInote = null;
          currentInoteContent = [];
          parseMetadataLine(trimmedLine, metadata);
        } else if (!trimmedLine.startsWith('&')) {
          currentInoteContent.push(line);
        }
        continue;
      }
      if (trimmedLine.startsWith('&')) {
        parseMetadataLine(trimmedLine, metadata);
      }
    }
    if (currentInote !== null) {
      metadata.inotes[currentInote] = currentInoteContent.join('\n');
      metadata.availableDifficulties[currentInote] = true;
    }

    let selectedDifficulty = difficulty;
    const availableDiffs = Object.keys(metadata.inotes).map(Number).sort((a, b) => b - a);
    if (!selectedDifficulty && availableDiffs.length > 0) {
      selectedDifficulty = availableDiffs[0];
    }

    let chartBody = '';
    if (selectedDifficulty && metadata.inotes[selectedDifficulty]) {
      chartBody = metadata.inotes[selectedDifficulty];
    } else if (availableDiffs.length === 0) {
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line === '' || line.startsWith('&')) continue;
        chartBody += line;
      }
      metadata.availableDifficulties[4] = true;
      selectedDifficulty = 4;
    } else {
      throw new Error(`Difficulty ${difficulty} not found. Available: ${availableDiffs.join(', ')}`);
    }

    const designerKey = `des_${selectedDifficulty}`;
    const selectedDesigner = metadata.designers[designerKey] || metadata.designer;

    const parseResult = parseNotes(chartBody, metadata.bpm);
    const notes = parseResult.notes;
    const bpmEvents = parseResult.bpmEvents;
    const divisorEvents = parseResult.divisorEvents;
    metadata.bpm = parseResult.firstBpm;

    let maxMeasure = 0;
    let maxTiming = 0;
    for (const note of notes) {
      if (note.measure > maxMeasure) maxMeasure = note.measure;
      let endTiming = note.timing;
      if ('isHoldStart' in note && note.isHoldStart && 'duration' in note) {
        endTiming = note.timing + note.duration;
      }
      if (note.type === 'slide') {
        if (note.allDurations && note.allDurations.length > 0) {
          endTiming = note.timing + 1 + Math.max(...note.allDurations);
        } else {
          endTiming = note.timing + 1 + note.duration;
        }
      }
      if (note.type === 'touch-hold-start' && note.duration !== undefined) {
        endTiming = note.timing + note.duration;
      }
      if (endTiming > maxTiming) maxTiming = endTiming;
    }
    const measuresFromTiming = Math.ceil(maxTiming / 4);
    maxMeasure = Math.max(maxMeasure, measuresFromTiming);

    const leadInMs = (60000 * 4) / parseResult.firstBpm;
    for (const note of notes) {
      note.measure += 1;
      note.timing += 4;
      note.timingMs += leadInMs;
      if ('holdStartTiming' in note && note.holdStartTiming !== undefined) {
        note.holdStartTiming += 4;
      }
    }
    for (const event of bpmEvents) event.timing += 4;
    bpmEvents.unshift({ timing: 0, bpm: parseResult.firstBpm });
    for (const event of divisorEvents) event.timing += 4;
    divisorEvents.unshift({ timing: 0, divisor: 4 });
    divisorEvents.sort((a, b) => a.timing - b.timing);

    return {
      bpm: parseResult.firstBpm,
      title: metadata.title,
      artist: metadata.artist,
      designer: selectedDesigner,
      level: metadata.level,
      designers: metadata.designers,
      difficulty: selectedDifficulty,
      availableDifficulties: metadata.availableDifficulties,
      measures: maxMeasure + 2,
      notes,
      bpmEvents,
      divisorEvents,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Parse error: ${message}`);
  }
}

function parseMetadataLine(line, metadata) {
  const eqIndex = line.indexOf('=');
  if (eqIndex === -1) return;
  const key = line.substring(1, eqIndex).trim();
  const value = line.substring(eqIndex + 1).trim();
  switch (key) {
    case 'title': metadata.title = value; break;
    case 'artist': metadata.artist = value; break;
    case 'des': metadata.designer = value; break;
    case 'des_1': case 'des_2': case 'des_3': case 'des_4': case 'des_5': case 'des_6':
      metadata.designers[key] = value; break;
    case 'lv_1': case 'lv_2': case 'lv_3': case 'lv_4': case 'lv_5': case 'lv_6':
      metadata.level[key] = value; break;
    case 'bpm': {
      const bpmVal = parseFloat(value);
      if (!isNaN(bpmVal)) metadata.bpm = bpmVal;
      break;
    }
  }
}

function parseNotes(chartBody, initialBpm) {
  const notes = [];
  const bpmEvents = [];
  const divisorEvents = [];
  let currentBpm = initialBpm;
  let firstBpm = null;
  let divisor = 4;
  let currentBeat = 0;
  let currentMs = 0;
  let pos = 0;

  const skipWhitespace = () => {
    while (pos < chartBody.length && /[\s\r\n]/.test(chartBody[pos])) pos++;
  };

  while (pos < chartBody.length) {
    skipWhitespace();
    if (pos >= chartBody.length) break;

    const bpmDivisorMatch = chartBody.substring(pos).match(/^\((\d+(?:\.\d+)?)\)\{(\d+(?:\.\d+)?)\}/);
    if (bpmDivisorMatch) {
      currentBpm = parseFloat(bpmDivisorMatch[1]);
      if (firstBpm === null) firstBpm = currentBpm;
      bpmEvents.push({ timing: currentBeat, bpm: currentBpm });
      const newDivisor = parseFloat(bpmDivisorMatch[2]);
      if (newDivisor !== divisor) {
        divisor = newDivisor;
        divisorEvents.push({ timing: currentBeat, divisor });
      }
      pos += bpmDivisorMatch[0].length;
      continue;
    }

    const bpmMatch = chartBody.substring(pos).match(/^\((\d+(?:\.\d+)?)\)/);
    if (bpmMatch) {
      currentBpm = parseFloat(bpmMatch[1]);
      if (firstBpm === null) firstBpm = currentBpm;
      bpmEvents.push({ timing: currentBeat, bpm: currentBpm });
      pos += bpmMatch[0].length;
      continue;
    }

    const divisorMatch = chartBody.substring(pos).match(/^\{(\d+(?:\.\d+)?)\}/);
    if (divisorMatch) {
      const newDivisor = parseFloat(divisorMatch[1]);
      if (newDivisor !== divisor) {
        divisor = newDivisor;
        divisorEvents.push({ timing: currentBeat, divisor });
      }
      pos += divisorMatch[0].length;
      continue;
    }

    let noteContent = '';
    const startPos = pos;
    while (pos < chartBody.length && chartBody[pos] !== ',') {
      const char = chartBody[pos];
      if (char === '(' || char === '{') break;
      if (/[\s\r\n]/.test(char)) { pos++; continue; }
      noteContent += char;
      pos++;
    }
    if (pos === startPos && pos < chartBody.length && chartBody[pos] !== ',') {
      pos++;
      continue;
    }

    const beatIncrement = 4 / divisor;
    if (noteContent.trim() !== '') {
      const measure = Math.floor(currentBeat / 4);
      const positionInMeasure = Math.floor((currentBeat % 4) / 4 * 512);
      const noteGroups = [];
      let currentGroup = '';
      for (let i = 0; i < noteContent.length; i++) {
        if (noteContent[i] === '`') {
          if (currentGroup.trim() !== '') noteGroups.push(currentGroup.trim());
          currentGroup = '`';
        } else if (noteContent[i] === '/') {
          if (currentGroup.trim() !== '') noteGroups.push(currentGroup.trim());
          currentGroup = '';
        } else {
          currentGroup += noteContent[i];
        }
      }
      if (currentGroup.trim() !== '') noteGroups.push(currentGroup.trim());
      const isSimultaneous = noteGroups.length > 1;

      for (const group of noteGroups) {
        let noteStr = group.trim();
        if (noteStr === '') continue;
        let hasDelayMarker = false;
        if (noteStr.startsWith('`')) {
          hasDelayMarker = true;
          noteStr = noteStr.substring(1);
        }
        const parsedNotes = parseNoteString(noteStr, currentBeat, currentMs, measure, positionInMeasure, currentBpm, isSimultaneous, hasDelayMarker);
        notes.push(...parsedNotes);
      }
    }
    currentBeat += beatIncrement;
    currentMs += (60000 * beatIncrement) / currentBpm;
    if (pos < chartBody.length && chartBody[pos] === ',') pos++;
  }

  return {
    notes,
    firstBpm: firstBpm !== null ? firstBpm : initialBpm,
    bpmEvents: bpmEvents.length > 0 ? bpmEvents : [{ timing: 0, bpm: initialBpm }],
    divisorEvents,
  };
}

function parseNoteString(noteStr, timing, timingMs, measure, positionInMeasure, bpm, isSimultaneous, hasDelayMarker) {
  const notes = [];
  const delayOffset = hasDelayMarker ? 1 : 0;

  const holdMatch = noteStr.match(/^(\d+)[hbx]{1,3}\[([\d.]+):([\d.]+)\][bx]*$/i);
  if (holdMatch) {
    const position = parseInt(holdMatch[1]);
    const holdDuration = (4 / parseFloat(holdMatch[2])) * parseFloat(holdMatch[3]);
    const isBreakHold = /b/i.test(noteStr);
    const isEx = /x/i.test(noteStr);
    if (position >= 1 && position <= 8) {
      const durationMs = (60000 * holdDuration) / bpm;
      const holdStart = {
        position, timing, timingMs: timingMs + delayOffset,
        type: isSimultaneous ? 'hold-start-simultaneous' : 'hold-start',
        measure, positionInMeasure, scale: 1, bpm,
        duration: holdDuration, isHoldStart: true, isEx, isBreakHold, hasDelayMarker,
      };
      notes.push(holdStart);
      const endTiming = timing + holdDuration;
      const endTimingMs = timingMs + durationMs + delayOffset;
      const endMeasure = Math.floor(endTiming / 4);
      const endPositionInMeasure = Math.floor((endTiming % 4) / 4 * 512);
      const holdEnd = {
        position, timing: endTiming, timingMs: endTimingMs,
        type: isSimultaneous ? 'hold-end-simultaneous' : 'hold-end',
        measure: endMeasure, positionInMeasure: endPositionInMeasure, scale: 1, bpm,
        holdStartTiming: timing, isHoldEnd: true, isEx, isBreakHold,
      };
      notes.push(holdEnd);
      return notes;
    }
  }

  const slideMatch = noteStr.match(/^(\d+)([bx]*[-><^vpqszVw*]+.*)$/i);
  if (slideMatch && /[-><^vpqszVw]/i.test(slideMatch[2])) {
    const startPosition = parseInt(slideMatch[1]);
    const slideNotation = slideMatch[2];
    const isStartBreak = !!noteStr.match(/^(\d+)[bx]*b[x]*[-><^vpqszVw]/i);
    const isEx = /x/i.test(noteStr);
    const slideParts = slideNotation.split('*');
    const allSlideSegments = [];
    const allDurations = [];
    const allDurationMs = [];
    const allDelayMs = [];
    const allCustomLengths = [];
    const allSlideBreaks = [];

    for (const part of slideParts) {
      const hasBreak = /[-><^vpqszVw]\d*b/i.test(part) || /\]b/i.test(part);
      allSlideBreaks.push(hasBreak);
      const hasMultipleTimings = (part.match(/\[[\d.:#+]+\]/g) || []).length > 1;
      if (hasMultipleTimings) {
        const parseResult = parseSlideSegmentsWithTiming(startPosition, part, bpm);
        allSlideSegments.push(parseResult.segments);
        allDurations.push(parseResult.totalDuration);
        allDurationMs.push(parseResult.totalDurationMs);
        allDelayMs.push(60000 / bpm);
        allCustomLengths.push(null);
      } else {
        let duration = 1;
        let customDelay = null;
        let customDurationSeconds = null;
        let customLengthSeconds = null;
        const secondsMatch = part.match(/\[([\d.]+)##([\d.]+)\]/);
        if (secondsMatch) {
          customDelay = parseFloat(secondsMatch[1]);
          customLengthSeconds = parseFloat(secondsMatch[2]);
          duration = customLengthSeconds;
        } else {
          const timingMatch = part.match(/\[(?:([\d.]+)#)?([\d.]+):([\d.]+)(?:##([\d.]+))?\]/);
          if (timingMatch) {
            if (timingMatch[1]) customDelay = parseFloat(timingMatch[1]);
            duration = (4 / parseFloat(timingMatch[2])) * parseFloat(timingMatch[3]);
            if (timingMatch[4]) customDurationSeconds = parseFloat(timingMatch[4]);
          }
        }
        let durationMsValue, delayMsValue;
        if (customLengthSeconds !== null) {
          durationMsValue = customLengthSeconds * 1000;
          delayMsValue = (customDelay !== null ? customDelay : 0) * 1000;
        } else {
          durationMsValue = customDurationSeconds === null ? (60000 * duration) / bpm : customDurationSeconds * 1000;
          delayMsValue = customDelay === null ? 60000 / bpm : 60000 / customDelay;
        }
        allDurations.push(duration);
        allDurationMs.push(durationMsValue);
        allDelayMs.push(delayMsValue);
        allCustomLengths.push(customDurationSeconds);
        const pathOnly = part.replace(/\[(?:(?:[\d.]+#)?[\d.]+:[\d.]+(?:##[\d.]+)?|[\d.]+##[\d.]+)\]/gi, '').replace(/[bx]/gi, '');
        const segments = parseSlideSegments(startPosition, pathOnly);
        allSlideSegments.push(segments);
      }
    }

    if (startPosition >= 1 && startPosition <= 8) {
      const slideNote = {
        position: startPosition, timing, timingMs: timingMs + delayOffset,
        type: 'slide', measure, positionInMeasure, scale: 1, bpm,
        isStartBreak, allSlideBreaks, isEx,
        duration: allDurations[0], durationMs: allDurationMs[0], delayMs: allDelayMs[0],
        slideSegments: allSlideSegments[0],
        allSlideSegments, allDurations, allDurationMs, allDelayMs, allCustomLengths,
        isSplitSlide: allSlideSegments.length > 1, customLength: allCustomLengths[0], hasDelayMarker,
      };
      notes.push(slideNote);
      return notes;
    }
  }

  if (/^\d{2,}$/.test(noteStr)) {
    const digits = noteStr.split('');
    let allValid = true;
    for (const digit of digits) {
      const pos = parseInt(digit);
      if (pos < 1 || pos > 8) { allValid = false; break; }
    }
    if (allValid) {
      for (const digit of digits) {
        notes.push({
          position: parseInt(digit), timing, timingMs: timingMs + delayOffset,
          type: 'simultaneous', measure, positionInMeasure, scale: 1, bpm, hasDelayMarker,
        });
      }
      return notes;
    }
  }

  const touchMatch = noteStr.match(/^([ABCDE])(\d*)([hbfx]*)(?:\[([\d.]+):([\d.]+)\])?$/i);
  if (touchMatch) {
    const region = touchMatch[1].toUpperCase();
    const sensorNum = touchMatch[2] ? parseInt(touchMatch[2]) : null;
    const modifiers = touchMatch[3] ? touchMatch[3].toLowerCase() : '';
    let isValidTouch = false;
    if (region === 'C') isValidTouch = !sensorNum || sensorNum === 1 || sensorNum === 2;
    else if (['A', 'B', 'D', 'E'].includes(region)) isValidTouch = sensorNum !== null && sensorNum >= 1 && sensorNum <= 8;
    if (isValidTouch) {
      const touchPosition = sensorNum ? `${region}${sensorNum}` : region;
      const isHold = modifiers.includes('h');
      const hasFirework = modifiers.includes('f');
      if (isHold && touchMatch[4] && touchMatch[5]) {
        const holdDuration = (4 / parseFloat(touchMatch[4])) * parseFloat(touchMatch[5]);
        const durationMs = (60000 * holdDuration) / bpm;
        notes.push({
          position: touchPosition, timing, timingMs: timingMs + delayOffset,
          type: 'touch-hold-start', measure, positionInMeasure, scale: 1, bpm,
          duration: holdDuration, durationMs, hasFirework, isHoldStart: true, hasDelayMarker,
        });
        const endTiming = timing + holdDuration;
        const endTimingMs = timingMs + durationMs + delayOffset;
        const endMeasure = Math.floor(endTiming / 4);
        const endPositionInMeasure = Math.floor((endTiming % 4) / 4 * 512);
        notes.push({
          position: touchPosition, timing: endTiming, timingMs: endTimingMs,
          type: 'touch-hold-end', measure: endMeasure, positionInMeasure: endPositionInMeasure, scale: 1, bpm,
          holdStartTiming: timing, hasFirework, isHoldEnd: true,
        });
      } else {
        notes.push({
          position: touchPosition, timing, timingMs: timingMs + delayOffset,
          type: 'touch', measure, positionInMeasure, scale: 1, bpm, hasFirework, hasDelayMarker,
        });
      }
      return notes;
    }
  }

  const isBreak = /b/i.test(noteStr);
  const isEx = /x/i.test(noteStr);
  const positionOnly = noteStr.replace(/[bx]/gi, '');
  const position = parseInt(positionOnly);
  if (position >= 1 && position <= 8) {
    notes.push({
      position, timing, timingMs: timingMs + delayOffset,
      type: isBreak ? 'break' : isSimultaneous ? 'simultaneous' : 'tap',
      measure, positionInMeasure, scale: 1, bpm, isEx, hasDelayMarker,
    });
  }
  return notes;
}

function parseSlideSegmentsWithTiming(startPosition, pathNotation, defaultBpm) {
  const segments = [];
  const segmentDurations = [];
  const segmentDurationMs = [];
  let currentPos = startPosition;
  let i = 0;

  while (i < pathNotation.length) {
    const char = pathNotation[i];
    let pathType = null;
    if (i + 1 < pathNotation.length && pathNotation[i + 1] === char && 'pq'.includes(char)) {
      pathType = char + char;
      i += 2;
    } else if ('-><^vpqszVw'.includes(char)) {
      pathType = char;
      i++;
    } else { i++; continue; }

    if (pathType === 'V') {
      let numStr = '';
      while (i < pathNotation.length && /\d/.test(pathNotation[i])) { numStr += pathNotation[i]; i++; }
      if (i < pathNotation.length && pathNotation[i] === '[') {
        const bracketEnd = pathNotation.indexOf(']', i);
        if (bracketEnd !== -1) i = bracketEnd + 1;
      }
      if (numStr.length >= 2) {
        const midPos = parseInt(numStr[0]);
        const endPos = parseInt(numStr.substring(1));
        segments.push({ type: '-', startPos: currentPos, endPos: midPos });
        segments.push({ type: '-', startPos: midPos, endPos: endPos });
        segmentDurations.push(0.5, 0.5);
        segmentDurationMs.push(60000 * 0.5 / defaultBpm, 60000 * 0.5 / defaultBpm);
        currentPos = endPos;
      }
    } else {
      let numStr = '';
      while (i < pathNotation.length && /\d/.test(pathNotation[i])) { numStr += pathNotation[i]; i++; }
      while (i < pathNotation.length && /[bx]/i.test(pathNotation[i])) i++;
      let segDuration = 1;
      let segDurationMs = 60000 / defaultBpm;
      if (i < pathNotation.length && pathNotation[i] === '[') {
        const bracketEnd = pathNotation.indexOf(']', i);
        if (bracketEnd !== -1) {
          const timingStr = pathNotation.substring(i + 1, bracketEnd);
          const secondsMatch = timingStr.match(/^([\d.]+)##([\d.]+)$/);
          if (secondsMatch) {
            segDuration = parseFloat(secondsMatch[2]);
            segDurationMs = segDuration * 1000;
          } else {
            const stdMatch = timingStr.match(/^(?:([\d.]+)#)?([\d.]+):([\d.]+)(?:##([\d.]+))?$/);
            if (stdMatch) {
              segDuration = (4 / parseFloat(stdMatch[2])) * parseFloat(stdMatch[3]);
              segDurationMs = stdMatch[4] ? parseFloat(stdMatch[4]) * 1000 : (60000 * segDuration) / defaultBpm;
            }
          }
          i = bracketEnd + 1;
          while (i < pathNotation.length && /[bx]/i.test(pathNotation[i])) i++;
        }
      }
      if (numStr) {
        const endPos = parseInt(numStr);
        segments.push({ type: pathType, startPos: currentPos, endPos: endPos });
        segmentDurations.push(segDuration);
        segmentDurationMs.push(segDurationMs);
        currentPos = endPos;
      }
    }
  }

  const totalDuration = segmentDurations.reduce((a, b) => a + b, 0);
  const totalDurationMs = segmentDurationMs.reduce((a, b) => a + b, 0);
  return { segments, segmentDurations, segmentDurationMs, totalDuration, totalDurationMs };
}

function parseSlideSegments(startPosition, pathNotation) {
  return parseSlideSegmentsWithTiming(startPosition, pathNotation, 120).segments;
}