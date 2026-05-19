const Renderer = (function() {

function mirrorPosition(position, mirrorMode) {
  if (mirrorMode === 'none') return position;
  const mirrorH = [0, 8, 7, 6, 5, 4, 3, 2, 1];
  const mirrorV = [0, 4, 3, 2, 1, 8, 7, 6, 5];
  const rotate180 = [0, 5, 6, 7, 8, 1, 2, 3, 4];
  switch (mirrorMode) {
    case 'horizontal': return mirrorH[position];
    case 'vertical': return mirrorV[position];
    case 'rotate180': return rotate180[position];
    default: return position;
  }
}

function mirrorPathType(pathType, mirrorMode) {
  if (mirrorMode === 'none' || mirrorMode === 'rotate180') return pathType;
  switch (pathType) {
    case '>': return '<';
    case '<': return '>';
    case 'p': return 'q';
    case 'q': return 'p';
    case 'pp': return 'qq';
    case 'qq': return 'pp';
    default: return pathType;
  }
}

function mirrorTouchPosition(touchPosition, mirrorMode) {
  if (mirrorMode === 'none') return touchPosition;
  const region = touchPosition[0];
  const sensorNum = touchPosition.length > 1 ? parseInt(touchPosition[1]) : 0;
  if (region === 'C') return touchPosition;
  const maps = {
    horizontal: { AB: [0,8,7,6,5,4,3,2,1], DE: [0,1,8,7,6,5,4,3,2] },
    vertical: { AB: [0,4,3,2,1,8,7,6,5], DE: [0,5,4,3,2,1,8,7,6] },
    rotate180: { ABDE: [0,5,6,7,8,1,2,3,4] },
  };
  const map = maps[mirrorMode];
  if (!map) return touchPosition;
  let key;
  if (mirrorMode === 'rotate180') key = 'ABDE';
  else key = (region === 'A' || region === 'B') ? 'AB' : 'DE';
  const mapping = map[key];
  if (!mapping) return touchPosition;
  return region + mapping[sensorNum];
}

function getButtonAngle(position, mirrorMode) {
  const pos = mirrorPosition(position, mirrorMode);
  return BASE_ANGLE + BUTTON_ANGLE_OFFSET + (pos - 1) * BUTTON_ANGLE_STEP;
}

function getButtonPosition(position, centerX, centerY, radius, mirrorMode) {
  const angle = getButtonAngle(position, mirrorMode);
  return { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius };
}

function getApproachTimeMs(config) {
  if (config.alwaysKeepHiSpeed) {
    return BASE_APPROACH_TIME_MS / (config.hiSpeed / config.playbackSpeed);
  }
  return BASE_APPROACH_TIME_MS / config.hiSpeed;
}

function distanceToCenter(x, y, centerX, centerY) {
  return Math.sqrt(Math.pow(x - centerX, 2) + Math.pow(y - centerY, 2));
}

function getDdrColor(timing, config) {
  if (!config.ddrColorMode) return null;
  const epsilon = 0.001;
  const frac = Math.abs(timing % 1);
  if (frac < epsilon || frac > 1 - epsilon) return COLORS.DDR_RED;
  if (Math.abs(timing % 0.5) < epsilon) return COLORS.DDR_BLUE;
  if (Math.abs(timing % 0.25) < epsilon) return COLORS.DDR_YELLOW;
  if (config.ddrColorExtended) {
    if (Math.abs(timing % 0.125) < epsilon) return COLORS.DDR_ORANGE;
    if (Math.abs(timing % (1/6)) < epsilon) return COLORS.DDR_CYAN;
  }
  return COLORS.DDR_GREEN;
}

const p = window;

function calculateNotePosition(note, currentTimeMs, centerX, centerY, radius, config) {
  const position = note.position;
  const angle = getButtonAngle(position, config.mirrorMode);
  const timeDiff = note.timingMs - currentTimeMs;
  const approachTime = getApproachTimeMs(config);
  let holdWindow = NOTE_VISIBILITY_AFTER_MS;
  if ('isHoldStart' in note && note.isHoldStart && 'duration' in note) {
    holdWindow = (60000 * note.duration) / note.bpm;
  }
  if (timeDiff > approachTime || timeDiff < -holdWindow) {
    return { x: 0, y: 0, scale: 0, visible: false };
  }
  const halfApproach = approachTime / 2;
  let distance, scale;
  if (timeDiff > halfApproach) {
    distance = APPROACH_START_SCALE * radius;
    scale = 1 - (timeDiff - halfApproach) / halfApproach;
  } else if (timeDiff >= 0) {
    const progress = 1 - timeDiff / halfApproach;
    distance = radius * (APPROACH_START_SCALE + 0.75 * progress);
    scale = 1;
  } else if ('isHoldStart' in note && note.isHoldStart) {
    distance = radius;
    scale = 1;
  } else {
    const fadeProgress = 1 + -timeDiff / halfApproach;
    distance = radius * (APPROACH_START_SCALE + 0.75 * fadeProgress);
    scale = 1;
  }
  return {
    x: centerX + Math.cos(angle) * distance,
    y: centerY + Math.sin(angle) * distance,
    scale, visible: true,
  };
}

function renderApproachArc(position, noteX, noteY, color, centerX, centerY, radius, mirrorMode) {
  const angle = getButtonAngle(position, mirrorMode);
  const dist = distanceToCenter(noteX, noteY, centerX, centerY);
  const trailStep = Math.PI / 8 / 4;
  const lineWidth = radius * NOTE_STROKE_WIDTH_RATIO;

  p.push();
  p.strokeWeight(lineWidth);

  for (let i = 4; i >= 0; i--) {
    const alpha = i === 0 ? 0.4 : 0.4 * (1 - i / 5);
    p.stroke(p.color(color)._getRed(), p.color(color)._getGreen(), p.color(color)._getBlue(), alpha * 255);
    p.noFill();
    p.beginShape();
    if (i === 0) {
      for (let a = angle - Math.PI / 8; a <= angle + Math.PI / 8; a += trailStep) {
        p.vertex(centerX + Math.cos(a) * dist, centerY + Math.sin(a) * dist);
      }
    } else {
      for (let a = angle - Math.PI / 8 - i * trailStep; a <= angle - Math.PI / 8 - (i - 1) * trailStep; a += trailStep / 2) {
        p.vertex(centerX + Math.cos(a) * dist, centerY + Math.sin(a) * dist);
      }
      for (let a = angle + Math.PI / 8 + (i - 1) * trailStep; a <= angle + Math.PI / 8 + i * trailStep; a += trailStep / 2) {
        p.vertex(centerX + Math.cos(a) * dist, centerY + Math.sin(a) * dist);
      }
    }
    p.endShape();
  }
  p.pop();
}

function renderSimultaneousConnector(startPos, endPos, distance, color, centerX, centerY, radius, mirrorMode) {
  const startAngle = getButtonAngle(startPos, mirrorMode);
  const endAngle = getButtonAngle(endPos, mirrorMode);
  let angleDiff = endPos - startPos;
  while (angleDiff > 4) angleDiff -= 8;
  while (angleDiff < -4) angleDiff += 8;
  const isFullCircle = Math.abs(angleDiff) === 4;

  p.push();
  p.stroke(color);
  p.strokeWeight(radius * NOTE_STROKE_WIDTH_RATIO);
  p.noFill();

  if (isFullCircle) {
    p.circle(centerX, centerY, distance * 2);
  } else {
    const arcStart = angleDiff > 0 ? startAngle : endAngle;
    const arcEnd = angleDiff > 0 ? endAngle : startAngle;
    p.arc(centerX, centerY, distance * 2, distance * 2, arcStart, arcEnd);
  }
  p.pop();
}

function renderExRing(x, y, noteSize, noteType, isSimultaneous, highlightExScale, config) {
  const innerRadius = noteSize;
  const outerRadius = noteSize * 1.19 * (highlightExScale || 1);
  let color;
  if (noteType === 'break') color = COLORS.EX_OVERLAY_BREAK;
  else if (isSimultaneous) color = COLORS.EX_OVERLAY_SIMULTANEOUS;
  else color = COLORS.EX_OVERLAY_NORMAL;

  p.push();
  p.fill(color);
  p.noStroke();
  p.beginShape();
  for (let a = 0; a < p.TWO_PI; a += 0.01) {
    p.vertex(x + Math.cos(a) * outerRadius, y + Math.sin(a) * outerRadius);
  }
  for (let a = p.TWO_PI; a > 0; a -= 0.01) {
    p.vertex(x + Math.cos(a) * innerRadius, y + Math.sin(a) * innerRadius);
  }
  p.endShape(p.CLOSE);
  p.pop();
}

function renderBreakTriangle(x, y, size, position, centerX, centerY, radius, mirrorMode) {
  const angle = getButtonAngle(position, mirrorMode);
  const triangleSize = size * 1.4;
  const tipAngle = angle;
  const leftAngle = angle + Math.PI - Math.PI / 3;
  const rightAngle = angle + Math.PI + Math.PI / 3;
  const tipX = x + Math.cos(tipAngle) * triangleSize;
  const tipY = y + Math.sin(tipAngle) * triangleSize;
  const leftX = x + Math.cos(leftAngle) * triangleSize;
  const leftY = y + Math.sin(leftAngle) * triangleSize;
  const rightX = x + Math.cos(rightAngle) * triangleSize;
  const rightY = y + Math.sin(rightAngle) * triangleSize;

  p.push();
  p.stroke('rgba(255, 255, 255, 0.8)');
  p.strokeWeight(radius * 4 / 300);
  p.noFill();
  p.triangle(tipX, tipY, leftX, leftY, rightX, rightY);
  p.pop();
}

function renderTapNote(x, y, noteScale, isBreak, isSimultaneous, isEx, timing, highlightExScale, centerX, centerY, radius, config) {
  const baseSize = radius * NOTE_SIZE_RATIO * noteScale * 1.36;
  const outerRadius = baseSize;
  const innerRadius = baseSize * TAP_INNER_RING_RATIO;

  p.push();

  if (isEx) {
    renderExRing(x, y, outerRadius, isBreak ? 'break' : 'tap', isSimultaneous, highlightExScale, config);
  }

  const ddrColor = getDdrColor(timing, config);

  if (isBreak) {
    var grad = p.drawingContext.createRadialGradient(x, y, innerRadius, x, y, outerRadius);
    grad.addColorStop(0, COLORS.BREAK_GRADIENT_START);
    grad.addColorStop(0.5, COLORS.BREAK_GRADIENT_MID);
    grad.addColorStop(1, COLORS.BREAK_GRADIENT_END);
    p.drawingContext.fillStyle = grad;
  } else {
    var fillColor;
    if (ddrColor) fillColor = ddrColor;
    else fillColor = isSimultaneous ? COLORS.SIMULTANEOUS_GOLD : COLORS.TAP_PINK;
    p.fill(fillColor);
  }

  p.noStroke();
  p.beginShape();
  for (var a = 0; a <= p.TWO_PI; a += 0.01) {
    p.vertex(x + Math.cos(a) * outerRadius, y + Math.sin(a) * outerRadius);
  }
  for (var a = p.TWO_PI; a >= 0; a -= 0.01) {
    p.vertex(x + Math.cos(a) * innerRadius, y + Math.sin(a) * innerRadius);
  }
  p.endShape(p.CLOSE);

  p.stroke(COLORS.WHITE);
  p.strokeWeight(radius * NOTE_STROKE_WIDTH_RATIO);
  p.noFill();
  p.circle(x, y, outerRadius * 2);
  p.circle(x, y, innerRadius * 2);

  var centerSize = outerRadius * 0.15;
  p.noStroke();
  if (isBreak) {
    p.fill(isSimultaneous ? COLORS.SIMULTANEOUS_GOLD : COLORS.BREAK_ORANGE);
  } else {
    p.fill(ddrColor || (isSimultaneous ? COLORS.SIMULTANEOUS_GOLD : COLORS.TAP_PINK));
  }
  p.circle(x, y, centerSize * 2);

  p.pop();
}

function renderBreakIndex(x, y, scaleVal, index, radius) {
  const fontSize = Math.round(30 * radius / 300 * scaleVal);
  p.push();
  p.fill(COLORS.WHITE);
  p.noStroke();
  p.textSize(fontSize);
  p.textAlign(p.CENTER, p.CENTER);
  p.text(String(index), x, y);
  p.pop();
}

function drawStar(x, y, size, color, rotation, radius) {
  p.push();
  p.translate(x, y);
  if (rotation !== 0) p.rotate(rotation);
  p.translate(-x, -y);

  const outerR = size, innerR = size * 0.5;
  const outerHoleR = outerR * 0.55, innerHoleR = innerR * 0.55;

  p.beginShape();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  for (let i = 9; i >= 0; i--) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? outerHoleR : innerHoleR;
    p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  p.fill(color);
  p.noStroke();
  p.endShape(p.CLOSE);

  p.stroke(COLORS.WHITE);
  p.strokeWeight(radius * NOTE_STROKE_WIDTH_RATIO);
  p.noFill();

  p.beginShape();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  p.endShape(p.CLOSE);

  const centerSize = size * 0.15;
  p.fill(color);
  p.noStroke();
  p.circle(x, y, centerSize * 2);

  p.pop();
}

function renderExStarRing(x, y, size, isBreak, isSimultaneous, scaleFactor, config) {
  p.push();
  const scale = 1.19 * (scaleFactor || 1);
  const outerR = size * scale, outerInner = size * 0.5 * scale;
  const innerR = size, innerInner = size * 0.5;
  let color;
  if (isBreak && !config.normalColorBreakSlide) color = 'rgba(255, 200, 120, 0.8)';
  else if (isSimultaneous) color = 'rgba(255, 245, 150, 0.8)';
  else if (config.pinkSlideStart) color = 'rgba(255, 180, 210, 0.8)';
  else color = 'rgba(100, 230, 230, 0.8)';

  p.beginShape();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI / 5) - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : outerInner;
    p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  for (let i = 9; i >= 0; i--) {
    const angle = (i * Math.PI / 5) - Math.PI / 2;
    const r = i % 2 === 0 ? innerR : innerInner;
    p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  p.fill(color);
  p.noStroke();
  p.endShape(p.CLOSE);
  p.pop();
}

function renderExSplitStarRing(x, y, size, isBreak, isSimultaneous, scaleFactor, config) {
  p.push();
  const scale = 1.19 * (scaleFactor || 1);
  const outerR = size * scale, outerInner = size * 0.5 * scale;
  const innerR = size, innerInner = size * 0.5;
  let color;
  if (isBreak && !config.normalColorBreakSlide) color = 'rgba(255, 200, 120, 0.8)';
  else if (isSimultaneous) color = 'rgba(255, 245, 150, 0.8)';
  else if (config.pinkSlideStart) color = 'rgba(255, 180, 210, 0.8)';
  else color = 'rgba(100, 230, 230, 0.8)';

  for (let baseAng = -1; baseAng <= 1; baseAng += 2) {
    p.beginShape();
    for (let i = 0; i < 10; i++) {
      const angle = (i * Math.PI / 5) + baseAng * Math.PI / 2;
      const r = i % 2 === 0 ? outerR : outerInner;
      p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    }
    for (let i = 9; i >= 0; i--) {
      const angle = (i * Math.PI / 5) + baseAng * Math.PI / 2;
      const r = i % 2 === 0 ? innerR : innerInner;
      p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    }
    p.fill(color);
    p.noStroke();
    p.endShape(p.CLOSE);
  }
  p.pop();
}

function getSegmentLength(segment, centerX, centerY, radius, mirrorMode) {
  if (segment.cachedLength !== undefined) return segment.cachedLength;
  let length = 0;
  const pathFn = function(t) { return getPointOnSegment(segment, t, centerX, centerY, radius, mirrorMode); };
  let prev = pathFn(0);
  for (let i = 1; i <= 50; i++) {
    const curr = pathFn(i / 50);
    length += Math.sqrt(Math.pow(curr.x - prev.x, 2) + Math.pow(curr.y - prev.y, 2));
    prev = curr;
  }
  segment.cachedLength = length;
  return length;
}

function getPointOnSegment(segment, t, centerX, centerY, radius, mirrorMode) {
  const start = getButtonPosition(segment.startPos, centerX, centerY, radius, mirrorMode);
  const end = getButtonPosition(segment.endPos, centerX, centerY, radius, mirrorMode);
  const mirroredType = mirrorPathType(segment.type, mirrorMode);

  switch (mirroredType) {
    case '-':
      return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };

    case '>': case '<': case '^': {
      const startAngle = getButtonAngle(segment.startPos, mirrorMode);
      const endAngle = getButtonAngle(segment.endPos, mirrorMode);
      let angleDiff = endAngle - startAngle;
      while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
      while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
      if (mirroredType === '>') {
        const isLeft = [1,2,7,8].includes(segment.startPos);
        if (isLeft ? angleDiff <= 0 : angleDiff >= 0) angleDiff += (isLeft ? 1 : -1) * 2 * Math.PI;
      } else if (mirroredType === '<') {
        const isLeft = [1,2,7,8].includes(segment.startPos);
        if (isLeft ? angleDiff >= 0 : angleDiff <= 0) angleDiff += (isLeft ? -1 : 1) * 2 * Math.PI;
      }
      const angle = startAngle + angleDiff * t;
      return { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius };
    }

    case 'v': {
      const msp = mirrorPosition(segment.startPos, mirrorMode);
      const mep = mirrorPosition(segment.endPos, mirrorMode);
      if (Math.abs(mep - msp) === 4) return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
      if (t < 0.5) {
        const st = t * 2;
        return { x: start.x + (centerX - start.x) * st, y: start.y + (centerY - start.y) * st };
      } else {
        const st = (t - 0.5) * 2;
        return { x: centerX + (end.x - centerX) * st, y: centerY + (end.y - centerY) * st };
      }
    }

    case 's': case 'z': {
      const dx = end.x - start.x, dy = end.y - start.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      const ux = dx / len, uy = dy / len;
      const perpX = -uy, perpY = ux;
      const offset = 0.4 * radius;
      let c1x, c1y, c2x, c2y;
      if (mirroredType === 's') {
        c1x = start.x + ux * len * 0.49 + perpX * offset;
        c1y = start.y + uy * len * 0.49 + perpY * offset;
        c2x = start.x + ux * len * 0.51 - perpX * offset;
        c2y = start.y + uy * len * 0.51 - perpY * offset;
      } else {
        c1x = start.x + ux * len * 0.49 + perpX * offset;
        c1y = start.y + uy * len * 0.49 + perpY * offset;
        c2x = start.x + ux * len * 0.51 - perpX * offset;
        c2y = start.y + uy * len * 0.51 - perpY * offset;
      }
      const len1 = Math.sqrt((c1x - start.x)**2 + (c1y - start.y)**2);
      const len2 = Math.sqrt((c2x - c1x)**2 + (c2y - c1y)**2);
      const len3 = Math.sqrt((end.x - c2x)**2 + (end.y - c2y)**2);
      const total = len1 + len2 + len3;
      const r1 = len1 / total, r2 = len2 / total;
      if (t < r1) { const st = t / r1; return { x: start.x + (c1x - start.x) * st, y: start.y + (c1y - start.y) * st }; }
      else if (t < r1 + r2) { const st = (t - r1) / r2; return { x: c1x + (c2x - c1x) * st, y: c1y + (c2y - c1y) * st }; }
      else { const st = (t - r1 - r2) / (1 - r1 - r2); return { x: c2x + (end.x - c2x) * st, y: c2y + (end.y - c2y) * st }; }
    }

    default:
      return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
  }
}

function getPointAlongPath(progress, segments, centerX, centerY, radius, mirrorMode) {
  if (!segments || segments.length === 0) return { x: centerX, y: centerY };
  const lengths = segments.map(function(s) { return getSegmentLength(s, centerX, centerY, radius, mirrorMode); });
  const totalLength = lengths.reduce(function(a, b) { return a + b; }, 0);
  if (totalLength === 0) return getButtonPosition(segments[0].startPos, centerX, centerY, radius, mirrorMode);
  const targetDist = progress * totalLength;
  let cumulative = 0;
  for (let i = 0; i < segments.length; i++) {
    if (cumulative + lengths[i] >= targetDist) {
      const t = lengths[i] > 0 ? (targetDist - cumulative) / lengths[i] : 0;
      return getPointOnSegment(segments[i], t, centerX, centerY, radius, mirrorMode);
    }
    cumulative += lengths[i];
  }
  return getButtonPosition(segments[segments.length - 1].endPos, centerX, centerY, radius, mirrorMode);
}

function getPathTangentAngle(progress, segments, centerX, centerY, radius, mirrorMode) {
  if (!segments || segments.length === 0) return 0;
  const lengths = segments.map(function(s) { return getSegmentLength(s, centerX, centerY, radius, mirrorMode); });
  const totalLength = lengths.reduce(function(a, b) { return a + b; }, 0);
  if (totalLength === 0) return 0;
  const targetDist = progress * totalLength;
  let cumulative = 0;
  for (let i = 0; i < segments.length; i++) {
    if (cumulative + lengths[i] >= targetDist) {
      const t = lengths[i] > 0 ? (targetDist - cumulative) / lengths[i] : 0;
      const delta = 0.01;
      const t1 = Math.max(0, t - delta), t2 = Math.min(1, t + delta);
      const p1 = getPointOnSegment(segments[i], t1, centerX, centerY, radius, mirrorMode);
      const p2 = getPointOnSegment(segments[i], t2, centerX, centerY, radius, mirrorMode);
      return Math.atan2(p2.y - p1.y, p2.x - p1.x);
    }
    cumulative += lengths[i];
  }
  return 0;
}

function renderSlidePath(note, currentTimeMs, segments, pathIndex, renderStars, centerX, centerY, radius, config) {
  const approachTime = getApproachTimeMs(config);
  const approachHalf = approachTime / 2;
  const visibilityStart = note.timingMs - approachHalf;
  const durationMs = note.allDurationMs ? note.allDurationMs[pathIndex] : note.durationMs;
  const delayMs = note.allDelayMs ? note.allDelayMs[pathIndex] : (note.delayMs || 60000 / note.bpm);
  const slideStart = note.timingMs + delayMs;

  if (currentTimeMs < visibilityStart || currentTimeMs > slideStart + durationMs) return;

  let alpha = 1;
  if (currentTimeMs < note.timingMs) {
    const fadeProgress = (currentTimeMs - visibilityStart) / approachHalf;
    alpha = Math.max(0, Math.min(1, fadeProgress));
  }

  p.push();
  p.drawingContext.globalAlpha = alpha;

  let progress = 0;
  if (currentTimeMs >= slideStart) {
    const elapsed = currentTimeMs - slideStart;
    progress = Math.min(1, elapsed / durationMs);
  }

  const isSimultaneous = (note.simultaneousSlideCount || 0) >= 2 || (note.isSplitSlide || false);
  const isBreak = (note.allSlideBreaks && note.allSlideBreaks[pathIndex]) || false;

  const segmentLengths = segments.map(function(s) { return getSegmentLength(s, centerX, centerY, radius, config.mirrorMode); });
  const totalLength = segmentLengths.reduce(function(a, b) { return a + b; }, 0);
  const segmentRanges = [];
  let cumulative = 0;
  for (let i = 0; i < segments.length; i++) {
    const start = cumulative / totalLength;
    cumulative += segmentLengths[i];
    segmentRanges.push({ start: start, end: cumulative / totalLength });
  }

  for (let i = segments.length - 1; i >= 0; i--) {
    const segment = segments[i];
    const range = segmentRanges[i];
    let segProgress = 0;
    if (progress > range.start) {
      segProgress = progress >= range.end ? 1 : (progress - range.start) / (range.end - range.start);
    }
    renderSlideSegment(segment, isBreak, segProgress, isSimultaneous, config, centerX, centerY, radius);
  }

  if (renderStars && currentTimeMs >= note.timingMs) {
    renderSlideStar(note, progress, segments, pathIndex, currentTimeMs, isSimultaneous, centerX, centerY, radius, config);
  }

  p.pop();
}

function renderSlideSegment(segment, isBreak, progress, isSimultaneous, config, centerX, centerY, radius) {
  const startPos = getButtonPosition(segment.startPos, centerX, centerY, radius, config.mirrorMode);
  const endPos = getButtonPosition(segment.endPos, centerX, centerY, radius, config.mirrorMode);
  const mirroredType = mirrorPathType(segment.type, config.mirrorMode);

  p.push();
  p.strokeWeight(radius * SLIDE_ARROW_WIDTH_RATIO);
  if (isBreak && !config.normalColorBreakSlide) p.stroke(COLORS.BREAK_ORANGE);
  else if (isSimultaneous) p.stroke(COLORS.SLIDE_SIMULTANEOUS);
  else p.stroke(COLORS.SLIDE_CYAN);
  p.noFill();

  switch (mirroredType) {
    case '-': renderStraightPath(startPos, endPos, progress, centerX, centerY, radius, config); break;
    case '>': renderClockwiseArc(segment.startPos, segment.endPos, progress, centerX, centerY, radius, config); break;
    case '<': renderCounterClockwiseArc(segment.startPos, segment.endPos, progress, centerX, centerY, radius, config); break;
    case '^': renderShortArc(segment.startPos, segment.endPos, progress, centerX, centerY, radius, config); break;
    case 'v': renderVPath(segment.startPos, segment.endPos, progress, centerX, centerY, radius, config); break;
    case 's': renderSPath(startPos, endPos, progress, centerX, centerY, radius, config); break;
    case 'z': renderZPath(startPos, endPos, progress, centerX, centerY, radius, config); break;
    case 'w': renderWifiPath(segment.startPos, segment.endPos, progress, centerX, centerY, radius, config); break;
    default: renderStraightPath(startPos, endPos, progress, centerX, centerY, radius, config); break;
  }
  p.pop();
}

function renderStraightPath(start, end, progress, centerX, centerY, radius, config) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  iterateArrowsAlongPath(function(t) { return { x: start.x + dx * t, y: start.y + dy * t }; }, length, progress, radius);
}

function renderClockwiseArc(startPos, endPos, progress, centerX, centerY, radius, config) {
  const startAngle = getButtonAngle(startPos, config.mirrorMode);
  let endAngle = getButtonAngle(endPos, config.mirrorMode);
  let angleDiff = endAngle - startAngle;
  while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
  while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
  const isLeftSide = [1,2,7,8].includes(startPos);
  if (isLeftSide) { if (angleDiff <= 0) angleDiff += 2 * Math.PI; }
  else { if (angleDiff >= 0) angleDiff -= 2 * Math.PI; }
  endAngle = startAngle + angleDiff;
  const arcLength = Math.abs(angleDiff) * radius;
  const _s = startAngle, _d = angleDiff;
  iterateArrowsAlongPath(function(t) {
    const angle = _s + _d * t;
    return { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius };
  }, arcLength, progress, radius);
}

function renderCounterClockwiseArc(startPos, endPos, progress, centerX, centerY, radius, config) {
  const startAngle = getButtonAngle(startPos, config.mirrorMode);
  let endAngle = getButtonAngle(endPos, config.mirrorMode);
  let angleDiff = endAngle - startAngle;
  while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
  while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
  const isLeftSide = [1,2,7,8].includes(startPos);
  if (isLeftSide) { if (angleDiff >= 0) angleDiff -= 2 * Math.PI; }
  else { if (angleDiff <= 0) angleDiff += 2 * Math.PI; }
  endAngle = startAngle + angleDiff;
  const arcLength = Math.abs(angleDiff) * radius;
  const _s = startAngle, _d = angleDiff;
  iterateArrowsAlongPath(function(t) {
    const angle = _s + _d * t;
    return { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius };
  }, arcLength, progress, radius);
}

function renderShortArc(startPos, endPos, progress, centerX, centerY, radius, config) {
  const startAngle = getButtonAngle(startPos, config.mirrorMode);
  let endAngle = getButtonAngle(endPos, config.mirrorMode);
  let angleDiff = endAngle - startAngle;
  while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
  while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
  if (Math.abs(angleDiff) === Math.PI) return;
  endAngle = startAngle + angleDiff;
  const arcLength = Math.abs(angleDiff) * radius;
  const _s = startAngle, _d = angleDiff;
  iterateArrowsAlongPath(function(t) {
    const angle = _s + _d * t;
    return { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius };
  }, arcLength, progress, radius);
}

function renderVPath(startPos, endPos, progress, centerX, centerY, radius, config) {
  if (Math.abs(endPos - startPos) === 4) return;
  const start = getButtonPosition(startPos, centerX, centerY, radius, config.mirrorMode);
  const end = getButtonPosition(endPos, centerX, centerY, radius, config.mirrorMode);
  const d1 = distanceToCenter(start.x, start.y, centerX, centerY);
  const d2 = distanceToCenter(end.x, end.y, centerX, centerY);
  const total = d1 + d2;
  iterateArrowsAlongPath(function(t) {
    if (t < d1 / total) {
      const st = t / (d1 / total);
      return { x: start.x + (centerX - start.x) * st, y: start.y + (centerY - start.y) * st };
    } else {
      const st = (t - d1 / total) / (d2 / total);
      return { x: centerX + (end.x - centerX) * st, y: centerY + (end.y - centerY) * st };
    }
  }, total, progress, radius);
}

function renderSPath(start, end, progress, centerX, centerY, radius, config) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const nx = dx / length, ny = dy / length, px = -ny, py = nx;
  const offset = radius * SLIDE_CURVE_OFFSET_RATIO;
  const m1 = { x: start.x + nx * length * 0.49 + px * offset, y: start.y + ny * length * 0.49 + py * offset };
  const m2 = { x: start.x + nx * length * 0.51 - px * offset, y: start.y + ny * length * 0.51 - py * offset };
  const l1 = Math.sqrt((m1.x - start.x)**2 + (m1.y - start.y)**2);
  const l2 = Math.sqrt((m2.x - m1.x)**2 + (m2.y - m1.y)**2);
  const l3 = Math.sqrt((end.x - m2.x)**2 + (end.y - m2.y)**2);
  const tl = l1 + l2 + l3, r1 = l1 / tl, r2 = l2 / tl;
  iterateArrowsAlongPath(function(t) {
    if (t < r1) { const st = t / r1; return { x: start.x + (m1.x - start.x) * st, y: start.y + (m1.y - start.y) * st }; }
    else if (t < r1 + r2) { const st = (t - r1) / r2; return { x: m1.x + (m2.x - m1.x) * st, y: m1.y + (m2.y - m1.y) * st }; }
    else { const st = (t - r1 - r2) / (1 - r1 - r2); return { x: m2.x + (end.x - m2.x) * st, y: m2.y + (end.y - m2.y) * st }; }
  }, tl, progress, radius);
}

function renderZPath(start, end, progress, centerX, centerY, radius, config) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const nx = dx / length, ny = dy / length, px = -ny, py = nx;
  const offset = radius * SLIDE_CURVE_OFFSET_RATIO;
  const m1 = { x: start.x + nx * length * 0.49 - px * offset, y: start.y + ny * length * 0.49 - py * offset };
  const m2 = { x: start.x + nx * length * 0.51 + px * offset, y: start.y + ny * length * 0.51 + py * offset };
  const l1 = Math.sqrt((m1.x - start.x)**2 + (m1.y - start.y)**2);
  const l2 = Math.sqrt((m2.x - m1.x)**2 + (m2.y - m1.y)**2);
  const l3 = Math.sqrt((end.x - m2.x)**2 + (end.y - m2.y)**2);
  const tl = l1 + l2 + l3, r1 = l1 / tl, r2 = l2 / tl;
  iterateArrowsAlongPath(function(t) {
    if (t < r1) { const st = t / r1; return { x: start.x + (m1.x - start.x) * st, y: start.y + (m1.y - start.y) * st }; }
    else if (t < r1 + r2) { const st = (t - r1) / r2; return { x: m1.x + (m2.x - m1.x) * st, y: m1.y + (m2.y - m1.y) * st }; }
    else { const st = (t - r1 - r2) / (1 - r1 - r2); return { x: m2.x + (end.x - m2.x) * st, y: m2.y + (end.y - m2.y) * st }; }
  }, tl, progress, radius);
}

function renderWifiPath(startPos, endPos, progress, centerX, centerY, radius, config) {
  const start = getButtonPosition(startPos, centerX, centerY, radius, config.mirrorMode);
  const end = getButtonPosition(endPos, centerX, centerY, radius, config.mirrorMode);
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);
  const spacing = WIFI_ARROW_SPACING * radius / 300;
  const count = Math.floor(length / spacing);
  if (count === 0) return;
  const FAN_SPREAD = 1.0, START_RATIO = 0.07, END_ASPECT = 5.5, START_ASPECT = 3.0;
  const adjacentDistance = radius * Math.PI / 4;
  const endHeight = adjacentDistance * 2 * FAN_SPREAD;
  const endWidth = endHeight / END_ASPECT;
  const startHeight = endHeight * START_RATIO;
  const startWidth = startHeight / START_ASPECT;

  const arrows = [];
  for (let i = count - 2; i >= 0; i--) {
    const t = (i + 0.5) / count;
    if (t < progress) continue;
    arrows.push({
      x: start.x + dx * t, y: start.y + dy * t,
      height: startHeight + (endHeight - startHeight) * t,
      width: startWidth + (endWidth - startWidth) * t,
    });
  }
  if (arrows.length === 0) return;
  drawWifiArrowsBatch(arrows, angle, radius);
}

function iterateArrowsAlongPath(pathFn, totalLength, progress, radius) {
  const spacing = SLIDE_ARROW_SPACING * radius / 300;
  const arrowCount = Math.floor(totalLength / spacing);
  if (arrowCount === 0) return;
  const arrows = [];
  for (let i = arrowCount - 1; i >= 0; i--) {
    const t = (i + 0.5) / arrowCount;
    if (t < progress) continue;
    const pos = pathFn(t);
    const nextPos = pathFn(Math.min(t + 0.01, 1));
    const angle = Math.atan2(nextPos.y - pos.y, nextPos.x - pos.x);
    arrows.push({ x: pos.x, y: pos.y, angle: angle });
  }
  if (arrows.length === 0) return;
  drawSlideArrowsBatch(arrows, radius);
}

function drawSlideArrowsBatch(arrows, radius) {
  const arrowHeight = 32 * radius / 300;
  const arrowWidth = 6 * 1.6 * radius / 300;
  const lineWidth = radius * SLIDE_ARROW_WIDTH_RATIO;
  const radiusScale = radius / 300;

  p.strokeCap(p.ROUND);
  p.strokeJoin(p.MITER);

  const shadows = [{ offset: 5, alpha: 0.2, extra: 6 }, { offset: 3, alpha: 0.5, extra: 3 }];
  for (const shadow of shadows) {
    p.push();
    p.noFill();
    p.strokeWeight(lineWidth + shadow.extra);
    p.stroke(0, 0, 0, shadow.alpha * 255);
    for (const arrow of arrows) {
      const cos = Math.cos(arrow.angle), sin = Math.sin(arrow.angle);
      const ox = -shadow.offset * radiusScale;
      const notchD = arrowWidth * 0.6;
      p.beginShape();
      p.vertex(arrow.x + cos * (-arrowWidth / 2 + ox) - sin * (-arrowHeight / 2), arrow.y + sin * (-arrowWidth / 2 + ox) + cos * (-arrowHeight / 2));
      p.vertex(arrow.x + cos * (arrowWidth / 2 + ox), arrow.y + sin * (arrowWidth / 2 + ox));
      p.vertex(arrow.x + cos * (-arrowWidth / 2 + ox) - sin * (arrowHeight / 2), arrow.y + sin * (-arrowWidth / 2 + ox) + cos * (arrowHeight / 2));
      p.vertex(arrow.x + cos * (-arrowWidth / 2 + ox + notchD), arrow.y + sin * (-arrowWidth / 2 + ox + notchD));
      p.endShape(p.CLOSE);
    }
    p.pop();
  }

  p.push();
  const savedStroke = p.drawingContext.strokeStyle;

  p.strokeWeight(lineWidth + 2);
  p.stroke(0);
  p.noFill();
  for (const arrow of arrows) {
    const cos = Math.cos(arrow.angle), sin = Math.sin(arrow.angle);
    const notchD = arrowWidth * 0.6;
    p.beginShape();
    p.vertex(arrow.x + cos * (-arrowWidth / 2) - sin * (-arrowHeight / 2), arrow.y + sin * (-arrowWidth / 2) + cos * (-arrowHeight / 2));
    p.vertex(arrow.x + cos * (arrowWidth / 2), arrow.y + sin * (arrowWidth / 2));
    p.vertex(arrow.x + cos * (-arrowWidth / 2) - sin * (arrowHeight / 2), arrow.y + sin * (-arrowWidth / 2) + cos * (arrowHeight / 2));
    p.vertex(arrow.x + cos * (-arrowWidth / 2 + notchD), arrow.y + sin * (-arrowWidth / 2 + notchD));
    p.endShape(p.CLOSE);
  }

  p.stroke(savedStroke);
  p.strokeWeight(lineWidth);
  p.noFill();
  for (const arrow of arrows) {
    const cos = Math.cos(arrow.angle), sin = Math.sin(arrow.angle);
    const notchD = arrowWidth * 0.6;
    p.beginShape();
    p.vertex(arrow.x + cos * (-arrowWidth / 2) - sin * (-arrowHeight / 2), arrow.y + sin * (-arrowWidth / 2) + cos * (-arrowHeight / 2));
    p.vertex(arrow.x + cos * (arrowWidth / 2), arrow.y + sin * (arrowWidth / 2));
    p.vertex(arrow.x + cos * (-arrowWidth / 2) - sin * (arrowHeight / 2), arrow.y + sin * (-arrowWidth / 2) + cos * (arrowHeight / 2));
    p.vertex(arrow.x + cos * (-arrowWidth / 2 + notchD), arrow.y + sin * (-arrowWidth / 2 + notchD));
    p.endShape(p.CLOSE);
  }
  p.pop();
}

function drawWifiArrowsBatch(arrows, angle, radius) {
  const lineWidth = 19.2 * radius / 300;
  const radiusScale = radius / 300;
  const cos = Math.cos(angle), sin = Math.sin(angle);

  p.strokeCap(p.ROUND);
  p.strokeJoin(p.MITER);

  const shadows = [{ offset: 5, alpha: 0.15, extra: 6 }, { offset: 3, alpha: 0.4, extra: 3 }];
  for (const shadow of shadows) {
    p.push();
    p.noFill();
    p.strokeWeight(lineWidth + shadow.extra);
    p.stroke(0, 0, 0, shadow.alpha * 255);
    for (const arrow of arrows) {
      const ox = -shadow.offset * radiusScale;
      const notchW = arrow.width * 0.6;
      p.beginShape();
      p.vertex(arrow.x + cos * (-arrow.width / 2 + ox) - sin * (-arrow.height / 2), arrow.y + sin * (-arrow.width / 2 + ox) + cos * (-arrow.height / 2));
      p.vertex(arrow.x + cos * (arrow.width / 2 + ox), arrow.y + sin * (arrow.width / 2 + ox));
      p.vertex(arrow.x + cos * (-arrow.width / 2 + ox) - sin * (arrow.height / 2), arrow.y + sin * (-arrow.width / 2 + ox) + cos * (arrow.height / 2));
      p.vertex(arrow.x + cos * (-arrow.width / 2 + ox + notchW), arrow.y + sin * (-arrow.width / 2 + ox + notchW));
      p.endShape(p.CLOSE);
    }
    p.pop();
  }

  p.push();
  const savedStroke = p.drawingContext.strokeStyle;

  p.strokeWeight(lineWidth + 2);
  p.stroke(0);
  p.noFill();
  for (const arrow of arrows) {
    const notchW = arrow.width * 0.6;
    p.beginShape();
    p.vertex(arrow.x + cos * (-arrow.width / 2) - sin * (-arrow.height / 2), arrow.y + sin * (-arrow.width / 2) + cos * (-arrow.height / 2));
    p.vertex(arrow.x + cos * (arrow.width / 2), arrow.y + sin * (arrow.width / 2));
    p.vertex(arrow.x + cos * (-arrow.width / 2) - sin * (arrow.height / 2), arrow.y + sin * (-arrow.width / 2) + cos * (arrow.height / 2));
    p.vertex(arrow.x + cos * (-arrow.width / 2 + notchW), arrow.y + sin * (-arrow.width / 2 + notchW));
    p.endShape(p.CLOSE);
  }

  p.stroke(savedStroke);
  p.strokeWeight(lineWidth);
  p.noFill();
  for (const arrow of arrows) {
    const notchW = arrow.width * 0.6;
    p.beginShape();
    p.vertex(arrow.x + cos * (-arrow.width / 2) - sin * (-arrow.height / 2), arrow.y + sin * (-arrow.width / 2) + cos * (-arrow.height / 2));
    p.vertex(arrow.x + cos * (arrow.width / 2), arrow.y + sin * (arrow.width / 2));
    p.vertex(arrow.x + cos * (-arrow.width / 2) - sin * (arrow.height / 2), arrow.y + sin * (-arrow.width / 2) + cos * (arrow.height / 2));
    p.vertex(arrow.x + cos * (-arrow.width / 2 + notchW), arrow.y + sin * (-arrow.width / 2 + notchW));
    p.endShape(p.CLOSE);
  }
  p.pop();
}

function renderSlideStar(note, progress, segments, pathIndex, currentTimeMs, isSimultaneous, centerX, centerY, radius, config) {
  if (segments.length > 0 && segments[0].type === 'w') {
    renderWifiStars(note, progress, segments, currentTimeMs, isSimultaneous, pathIndex, centerX, centerY, radius, config);
    return;
  }

  const delayMs = note.delayMs || 60000 / note.bpm;
  const slideStart = note.timingMs + delayMs;
  let starPos, starScale = 1, rotation = 0;
  const isSliding = currentTimeMs >= slideStart;

  if (!isSliding) {
    starPos = getButtonPosition(segments[0].startPos, centerX, centerY, radius, config.mirrorMode);
    const elapsed = currentTimeMs - note.timingMs;
    starScale = Math.min(1, elapsed / delayMs);
    if (config.slideRotation) rotation = calculateStarRotation(note, currentTimeMs, centerX, centerY, radius, config);
  } else {
    starPos = getPointAlongPath(progress, segments, centerX, centerY, radius, config.mirrorMode);
    starScale = 1;
    if (config.slideRotation) rotation = getPathTangentAngle(progress, segments, centerX, centerY, radius, config.mirrorMode) + Math.PI / 2;
  }
  if (!starPos) return;

  p.push();
  p.drawingContext.globalAlpha = 1;
  const size = radius / 10.42 * starScale * 1.2;
  const isBreak = (note.allSlideBreaks && note.allSlideBreaks[pathIndex] && !config.normalColorBreakSlide);
  let color;
  if (isBreak) color = COLORS.BREAK_ORANGE;
  else if (isSimultaneous) color = COLORS.SLIDE_SIMULTANEOUS;
  else color = config.pinkSlideStart ? COLORS.SLIDE_PINK : COLORS.SLIDE_CYAN;
  drawStar(starPos.x, starPos.y, size, color, rotation, radius);
  p.pop();
}

function renderWifiStars(note, progress, segments, currentTimeMs, isSimultaneous, pathIndex, centerX, centerY, radius, config) {
  const delayMs = note.delayMs || 60000 / note.bpm;
  const slideStart = note.timingMs + delayMs;
  const sPos = segments[0].startPos, ePos = segments[0].endPos;
  const fanPositions = [
    { startPos: sPos, endPos: ePos },
    { startPos: sPos, endPos: ((ePos - 2 + 8) % 8 + 1) },
    { startPos: sPos, endPos: ((ePos) % 8 + 1) },
  ];

  p.push();
  p.drawingContext.globalAlpha = 1;
  const isBreak = (note.allSlideBreaks && note.allSlideBreaks[pathIndex] && !config.normalColorBreakSlide);
  let color;
  if (isBreak) color = COLORS.BREAK_ORANGE;
  else if (isSimultaneous) color = COLORS.SLIDE_SIMULTANEOUS;
  else color = config.pinkSlideStart ? COLORS.SLIDE_PINK : COLORS.SLIDE_CYAN;

  for (const fan of fanPositions) {
    let starPos, starScale = 1;
    if (currentTimeMs < slideStart) {
      starPos = getButtonPosition(fan.startPos, centerX, centerY, radius, config.mirrorMode);
      starScale = Math.min(1, (currentTimeMs - note.timingMs) / delayMs);
    } else {
      const start = getButtonPosition(fan.startPos, centerX, centerY, radius, config.mirrorMode);
      const end = getButtonPosition(fan.endPos, centerX, centerY, radius, config.mirrorMode);
      starPos = { x: start.x + (end.x - start.x) * progress, y: start.y + (end.y - start.y) * progress };
    }
    if (starPos) {
      drawStar(starPos.x, starPos.y, radius / 10.42 * starScale * 1.2, color, 0, radius);
    }
  }
  p.pop();
}

function calculateStarRotation(note, currentTimeMs, centerX, centerY, radius, config) {
  const durationMs = note.allDurationMs ? note.allDurationMs[0] : note.durationMs;
  const segments = note.allSlideSegments ? note.allSlideSegments[0] : note.slideSegments;
  if (!segments || segments.length === 0 || !durationMs || durationMs === 0) return 0;

  let totalLengthPixels = 0;
  for (const seg of segments) totalLengthPixels += getSegmentLength(seg, centerX, centerY, radius, config.mirrorMode);
  const normalizedLength = totalLengthPixels * (300 / radius);
  const rotationSpeedDegPerMs = (normalizedLength / Math.PI / durationMs) * 15 * 0.06;
  const MAX_ROTATION_DEG_PER_MS = 1.08;
  const capped = Math.min(rotationSpeedDegPerMs, MAX_ROTATION_DEG_PER_MS);
  const rotationSpeedRadPerMs = -capped * (Math.PI / 180);

  const approachTime = getApproachTimeMs(config);
  const visibilityStart = note.timingMs - approachTime;
  if (currentTimeMs < visibilityStart) return 0;
  return rotationSpeedRadPerMs * (currentTimeMs - visibilityStart);
}

function renderHold(startPos, endPos, buttonPos, color, isEx, isBreakHold, isSimultaneous, exScaleFactor, config, centerX, centerY, radius, startNote, endNote, currentTimeMs) {
  const angle = getButtonAngle(buttonPos, config.mirrorMode);
  const baseSize = radius * NOTE_SIZE_RATIO * HOLD_WIDTH_RATIO;
  const holdWidth = baseSize * startPos.scale;
  const startX = startPos.x, startY = startPos.y;
  let endX, endY;
  if (endPos.visible) { endX = endPos.x; endY = endPos.y; }
  else {
    const approachDist = 0.25 * radius;
    endX = centerX + Math.cos(angle) * approachDist;
    endY = centerY + Math.sin(angle) * approachDist;
  }

  let endScale = 1;
  if (startNote && endNote && currentTimeMs) {
    const approachTime = getApproachTimeMs(config);
    const approachHalf = approachTime / 2;
    const timeDiff = startNote.timingMs - currentTimeMs;
    if (timeDiff > approachHalf) {
      endScale = 1 - (timeDiff - approachHalf) / approachHalf;
    }
  }

  const endWidth = baseSize * endScale;
  const tipAngle = angle;
  const leftAngle = angle + Math.PI / 3, rightAngle = angle - Math.PI / 3;
  const backAngle = angle + Math.PI;
  const backLeftAngle = angle + Math.PI - Math.PI / 3, backRightAngle = angle + Math.PI + Math.PI / 3;

  const startTip = { x: startX + Math.cos(tipAngle) * holdWidth, y: startY + Math.sin(tipAngle) * holdWidth };
  const startLeft = { x: startX + Math.cos(leftAngle) * holdWidth, y: startY + Math.sin(leftAngle) * holdWidth };
  const startRight = { x: startX + Math.cos(rightAngle) * holdWidth, y: startY + Math.sin(rightAngle) * holdWidth };
  const endBack = { x: endX + Math.cos(backAngle) * endWidth, y: endY + Math.sin(backAngle) * endWidth };
  const endBackLeft = { x: endX + Math.cos(backLeftAngle) * endWidth, y: endY + Math.sin(backLeftAngle) * endWidth };
  const endBackRight = { x: endX + Math.cos(backRightAngle) * endWidth, y: endY + Math.sin(backRightAngle) * endWidth };

  const innerRatio = HOLD_INNER_RATIO;
  const innerStartTip = { x: startX + Math.cos(tipAngle) * holdWidth * innerRatio, y: startY + Math.sin(tipAngle) * holdWidth * innerRatio };
  const innerStartLeft = { x: startX + Math.cos(leftAngle) * holdWidth * innerRatio, y: startY + Math.sin(leftAngle) * holdWidth * innerRatio };
  const innerStartRight = { x: startX + Math.cos(rightAngle) * holdWidth * innerRatio, y: startY + Math.sin(rightAngle) * holdWidth * innerRatio };
  const innerEndBack = { x: endX + Math.cos(backAngle) * endWidth * innerRatio, y: endY + Math.sin(backAngle) * endWidth * innerRatio };
  const innerEndBackLeft = { x: endX + Math.cos(backLeftAngle) * endWidth * innerRatio, y: endY + Math.sin(backLeftAngle) * endWidth * innerRatio };
  const innerEndBackRight = { x: endX + Math.cos(backRightAngle) * endWidth * innerRatio, y: endY + Math.sin(backRightAngle) * endWidth * innerRatio };

  p.push();

  if (isEx) {
    const exScale = 1.19 * exScaleFactor;
    let exColor;
    if (isBreakHold) exColor = COLORS.EX_OVERLAY_BREAK;
    else if (isSimultaneous) exColor = COLORS.EX_OVERLAY_SIMULTANEOUS;
    else exColor = COLORS.EX_OVERLAY_NORMAL;

    p.beginShape();
    const exST = { x: startX + (startTip.x - startX) * exScale, y: startY + (startTip.y - startY) * exScale };
    const exSL = { x: startX + (startLeft.x - startX) * exScale, y: startY + (startLeft.y - startY) * exScale };
    const exSR = { x: startX + (startRight.x - startX) * exScale, y: startY + (startRight.y - startY) * exScale };
    const exEB = { x: endX + (endBack.x - endX) * exScale, y: endY + (endBack.y - endY) * exScale };
    const exEBL = { x: endX + (endBackLeft.x - endX) * exScale, y: endY + (endBackLeft.y - endY) * exScale };
    const exEBR = { x: endX + (endBackRight.x - endX) * exScale, y: endY + (endBackRight.y - endY) * exScale };
    p.vertex(exST.x, exST.y); p.vertex(exSL.x, exSL.y);
    p.vertex(exEBL.x, exEBL.y); p.vertex(exEB.x, exEB.y);
    p.vertex(exEBR.x, exEBR.y); p.vertex(exSR.x, exSR.y);
    p.beginContour();
    p.vertex(startTip.x, startTip.y); p.vertex(startRight.x, startRight.y);
    p.vertex(endBackRight.x, endBackRight.y); p.vertex(endBack.x, endBack.y);
    p.vertex(endBackLeft.x, endBackLeft.y); p.vertex(startLeft.x, startLeft.y);
    p.endContour();
    p.fill(exColor);
    p.noStroke();
    p.endShape(p.CLOSE);
  }

  p.beginShape();
  p.vertex(startTip.x, startTip.y); p.vertex(startLeft.x, startLeft.y);
  p.vertex(endBackLeft.x, endBackLeft.y); p.vertex(endBack.x, endBack.y);
  p.vertex(endBackRight.x, endBackRight.y); p.vertex(startRight.x, startRight.y);
  p.beginContour();
  p.vertex(innerStartTip.x, innerStartTip.y); p.vertex(innerStartRight.x, innerStartRight.y);
  p.vertex(innerEndBackRight.x, innerEndBackRight.y); p.vertex(innerEndBack.x, innerEndBack.y);
  p.vertex(innerEndBackLeft.x, innerEndBackLeft.y); p.vertex(innerStartLeft.x, innerStartLeft.y);
  p.endContour();
  p.fill(color);
  p.noStroke();
  p.endShape(p.CLOSE);

  p.stroke(COLORS.WHITE);
  p.strokeWeight(radius * NOTE_STROKE_WIDTH_RATIO);
  p.noFill();
  p.beginShape();
  p.vertex(startTip.x, startTip.y); p.vertex(startLeft.x, startLeft.y);
  p.vertex(endBackLeft.x, endBackLeft.y); p.vertex(endBack.x, endBack.y);
  p.vertex(endBackRight.x, endBackRight.y); p.vertex(startRight.x, startRight.y);
  p.endShape(p.CLOSE);

  p.beginShape();
  p.vertex(innerStartTip.x, innerStartTip.y); p.vertex(innerStartLeft.x, innerStartLeft.y);
  p.vertex(innerEndBackLeft.x, innerEndBackLeft.y); p.vertex(innerEndBack.x, innerEndBack.y);
  p.vertex(innerEndBackRight.x, innerEndBackRight.y); p.vertex(innerStartRight.x, innerStartRight.y);
  p.endShape(p.CLOSE);

  const centerSize = holdWidth * 0.15;
  p.fill(color);
  p.noStroke();
  p.circle(startX, startY, centerSize * 2);

  if (endPos.visible && endNote && currentTimeMs) {
    const approachTime2 = getApproachTimeMs(config);
    const approachHalf2 = approachTime2 / 2;
    const endTimeDiff = endNote.timingMs - currentTimeMs;
    if (endTimeDiff <= approachHalf2) {
      const endCenterSize = endWidth * 0.15;
      p.circle(endX, endY, endCenterSize * 2);
    }
  }

  p.pop();
}

function getTouchPosition(touchPosition, centerX, centerY, radius, mirrorMode) {
  const mirrored = mirrorTouchPosition(touchPosition, mirrorMode);
  const region = mirrored[0];
  const sensorNum = mirrored.length > 1 ? parseInt(mirrored[1]) : 0;
  const radiusRatio = TOUCH_SENSOR_RADII[region] || 0;
  const distance = radius * radiusRatio;
  if (region === 'C') return { x: centerX, y: centerY };
  let angle;
  if (region === 'D' || region === 'E') {
    angle = BASE_ANGLE + (sensorNum - 1) * BUTTON_ANGLE_STEP;
  } else {
    angle = BASE_ANGLE + BUTTON_ANGLE_OFFSET + (sensorNum - 1) * BUTTON_ANGLE_STEP;
  }
  return { x: centerX + Math.cos(angle) * distance, y: centerY + Math.sin(angle) * distance };
}

function renderTouch(note, currentTimeMs, centerX, centerY, radius, config) {
  const isHold = note.type === 'touch-hold-start';
  const timeDiff = note.timingMs - currentTimeMs;
  const approachTime = getApproachTimeMs(config) * TOUCH_APPROACH_MULTIPLIER;
  let visibilityWindow = 50;
  if (isHold && 'durationMs' in note && note.durationMs !== undefined) {
    visibilityWindow = note.durationMs + 50;
  }
  if (timeDiff > approachTime || timeDiff < -visibilityWindow) return;

  let alpha = 1;
  if (timeDiff > approachTime * 0.95) {
    alpha = 1 - (timeDiff - approachTime * 0.95) / (approachTime * 0.05);
  }
  let petalAlpha = 1;
  if (timeDiff > 0 && timeDiff < approachTime) {
    const remaining = approachTime - timeDiff;
    if (remaining < 150) petalAlpha = remaining / 150;
  }

  const openDist = radius * TOUCH_PETAL_OPEN_RATIO * 1.1;
  const closedDist = radius * TOUCH_PETAL_CLOSED_RATIO * 1.3;
  let petalDist = openDist;
  if (timeDiff > 0 && timeDiff <= approachTime) {
    const progress = 1 - timeDiff / approachTime;
    petalDist = openDist - (openDist - closedDist) * progress * progress * progress * progress;
  } else if (timeDiff <= 0) {
    petalDist = closedDist;
  }

  const position = getTouchPosition(note.position, centerX, centerY, radius, config.mirrorMode);
  const isSimultaneous = (note.simultaneousNoteCount || 0) >= 2;
  const isHoldActive = isHold && timeDiff < 0;
  const ddrColor = getDdrColor(note.timing, config);
  const petalBaseAngles = [-Math.PI / 4, Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4];
  const angleOffsetVal = isHold ? 0 : -Math.PI / 4;
  const petalColors = [COLORS.TOUCH_HOLD_RED, COLORS.TOUCH_HOLD_YELLOW, COLORS.TOUCH_HOLD_GREEN, COLORS.TOUCH_HOLD_BLUE];

  const cornerRadius = radius * 8 / 300;
  const innerCornerRadius = cornerRadius * 0.4;
  const strokeWidth = radius * NOTE_STROKE_WIDTH_RATIO;
  const combinedAlpha = alpha * petalAlpha;

  const petals = [];
  for (var i = 0; i < 4; i++) {
    const petalAngle = petalBaseAngles[i] + angleOffsetVal;
    const petalX = position.x + Math.cos(petalAngle) * petalDist;
    const petalY = position.y + Math.sin(petalAngle) * petalDist;
    const tipAngle = petalAngle + Math.PI;
    const leftAngle = petalAngle + Math.PI / 2;
    const rightAngle = petalAngle - Math.PI / 2;
    const petalSize = closedDist;

    const tipX = petalX + Math.cos(tipAngle) * petalSize;
    const tipY = petalY + Math.sin(tipAngle) * petalSize;
    const leftX = petalX + Math.cos(leftAngle) * petalSize;
    const leftY = petalY + Math.sin(leftAngle) * petalSize;
    const rightX = petalX + Math.cos(rightAngle) * petalSize;
    const rightY = petalY + Math.sin(rightAngle) * petalSize;

    const petal = { tipX: tipX, tipY: tipY, leftX: leftX, leftY: leftY, rightX: rightX, rightY: rightY, petalX: petalX, petalY: petalY };

    if (!isHold) {
      const innerRatio = 0.4;
      const cx = (tipX + leftX + rightX) / 3;
      const cy = (tipY + leftY + rightY) / 3;
      petal.innerTipX = cx + (tipX - cx) * innerRatio;
      petal.innerTipY = cy + (tipY - cy) * innerRatio;
      petal.innerLeftX = cx + (leftX - cx) * innerRatio;
      petal.innerLeftY = cy + (leftY - cy) * innerRatio;
      petal.innerRightX = cx + (rightX - cx) * innerRatio;
      petal.innerRightY = cy + (rightY - cy) * innerRatio;
    }

    petals.push(petal);
  }

  p.push();
  p.drawingContext.globalAlpha = alpha;

  if (isHoldActive && 'durationMs' in note && note.durationMs !== undefined) {
    const elapsed = -timeDiff;
    const progress = Math.min(elapsed / note.durationMs, 1);

    const progressScale = 1.35;
    const progressRadius = closedDist * progressScale * 1.8;
    const squareSize = closedDist * progressScale * 1.5;
    const r = Math.min(radius * 25 / 300, squareSize * 0.707);
    const endAngle = -Math.PI / 2 + progress * Math.PI * 2;

    p.drawingContext.save();

    const offset = r * 0.707;
    p.drawingContext.beginPath();
    p.drawingContext.moveTo(position.x - offset, position.y - squareSize + offset);
    p.drawingContext.quadraticCurveTo(position.x, position.y - squareSize, position.x + offset, position.y - squareSize + offset);
    p.drawingContext.lineTo(position.x + squareSize - offset, position.y - offset);
    p.drawingContext.quadraticCurveTo(position.x + squareSize, position.y, position.x + squareSize - offset, position.y + offset);
    p.drawingContext.lineTo(position.x + offset, position.y + squareSize - offset);
    p.drawingContext.quadraticCurveTo(position.x, position.y + squareSize, position.x - offset, position.y + squareSize - offset);
    p.drawingContext.lineTo(position.x - squareSize + offset, position.y + offset);
    p.drawingContext.quadraticCurveTo(position.x - squareSize, position.y, position.x - squareSize + offset, position.y - offset);
    p.drawingContext.closePath();
    p.drawingContext.clip();

    p.drawingContext.beginPath();
    p.drawingContext.moveTo(position.x, position.y);
    p.drawingContext.arc(position.x, position.y, progressRadius, -Math.PI / 2, endAngle, false);
    p.drawingContext.closePath();
    p.drawingContext.clip();

    for (var pi = 0; pi < 4; pi++) {
      var pp = petals[pi];
      p.drawingContext.beginPath();
      p.drawingContext.moveTo(position.x + (pp.tipX - position.x) * progressScale, position.y + (pp.tipY - position.y) * progressScale);
      p.drawingContext.lineTo(position.x + (pp.leftX - position.x) * progressScale, position.y + (pp.leftY - position.y) * progressScale);
      p.drawingContext.lineTo(position.x + (pp.rightX - position.x) * progressScale, position.y + (pp.rightY - position.y) * progressScale);
      p.drawingContext.closePath();
      p.drawingContext.fillStyle = petalColors[pi];
      p.drawingContext.fill();
    }

    p.drawingContext.restore();
  }

  p.drawingContext.globalAlpha = combinedAlpha;

  p.drawingContext.shadowColor = 'rgba(0, 0, 0, 0.5)';
  p.drawingContext.shadowBlur = radius * 8 / 300;
  p.drawingContext.shadowOffsetX = radius * 2 / 300;
  p.drawingContext.shadowOffsetY = radius * 2 / 300;
  p.drawingContext.fillStyle = 'rgba(0, 0, 0, 0.01)';

  p.drawingContext.beginPath();
  for (var si = 0; si < 4; si++) {
    var sp = petals[si];
    drawRoundedTriangle(sp.tipX, sp.tipY, sp.leftX, sp.leftY, sp.rightX, sp.rightY, cornerRadius);
  }
  p.drawingContext.fill();

  p.drawingContext.shadowColor = 'transparent';
  p.drawingContext.shadowBlur = 0;
  p.drawingContext.shadowOffsetX = 0;
  p.drawingContext.shadowOffsetY = 0;

  for (var fi = 0; fi < 4; fi++) {
    var fp = petals[fi];
    var fillStyle;

    if (ddrColor) {
      fillStyle = ddrColor;
    } else if (isHold) {
      fillStyle = petalColors[fi];
    } else if (isSimultaneous) {
      var grad = p.drawingContext.createLinearGradient(fp.petalX, fp.petalY, fp.tipX, fp.tipY);
      grad.addColorStop(0, '#FFFF00');
      grad.addColorStop(1, '#FFD700');
      fillStyle = grad;
    } else {
      var grad2 = p.drawingContext.createLinearGradient(fp.petalX, fp.petalY, fp.tipX, fp.tipY);
      grad2.addColorStop(0, '#00FFFF');
      grad2.addColorStop(1, '#0080FF');
      fillStyle = grad2;
    }

    p.drawingContext.beginPath();
    if (isHold) {
      drawRoundedTriangle(fp.tipX, fp.tipY, fp.leftX, fp.leftY, fp.rightX, fp.rightY, cornerRadius);
    } else {
      drawRoundedTriangle(fp.tipX, fp.tipY, fp.leftX, fp.leftY, fp.rightX, fp.rightY, cornerRadius);
      drawRoundedTriangle(fp.innerTipX, fp.innerTipY, fp.innerRightX, fp.innerRightY, fp.innerLeftX, fp.innerLeftY, innerCornerRadius);
    }
    p.drawingContext.fillStyle = fillStyle;
    p.drawingContext.fill();
  }

  p.drawingContext.strokeStyle = COLORS.WHITE;
  p.drawingContext.lineWidth = strokeWidth;
  p.drawingContext.beginPath();

  for (var oi = 0; oi < 4; oi++) {
    var op = petals[oi];
    drawRoundedTriangle(op.tipX, op.tipY, op.leftX, op.leftY, op.rightX, op.rightY, cornerRadius);
    if (!isHold) {
      drawRoundedTriangle(op.innerTipX, op.innerTipY, op.innerLeftX, op.innerLeftY, op.innerRightX, op.innerRightY, innerCornerRadius);
    }
  }
  p.drawingContext.stroke();

  p.drawingContext.globalAlpha = alpha;
  const centerSize = radius * TOUCH_CENTER_DOT_RATIO * 0.8;
  p.drawingContext.beginPath();
  p.drawingContext.arc(position.x, position.y, centerSize, 0, Math.PI * 2);
  p.drawingContext.fillStyle = isSimultaneous ? '#FFFF00' : '#00BFFF';
  p.drawingContext.fill();
  p.drawingContext.strokeStyle = COLORS.WHITE;
  p.drawingContext.lineWidth = strokeWidth;
  p.drawingContext.stroke();

  if (note.hasFirework) {
    p.drawingContext.globalAlpha = alpha;
    p.fill(COLORS.SIMULTANEOUS_GOLD);
    p.textSize(radius * 20 / 300);
    p.textAlign(p.CENTER, p.CENTER);
    p.text('\u2605', position.x, position.y);
  }

  p.pop();
}

function renderTouchBorder(note, position, isSimultaneous, radius) {
  if (!note.visibleTouchCount || note.visibleTouchCount < 2) return;
  const boxSize = radius / 4.46 * 1.1 * 1.2;
  const color = isSimultaneous ? COLORS.SIMULTANEOUS_GOLD : COLORS.TOUCH_CYAN;
  if (note.visibleTouchCount >= 3) drawTouchBorderBox(position.x, position.y, boxSize * 1.2, color, radius);
  drawTouchBorderBox(position.x, position.y, boxSize, color, radius);
}

function drawTouchBorderBox(x, y, size, color, radius) {
  const half = size / 2, gap = size * 0.3;
  const lw = 3 * radius / 300;
  const cornerRadius = radius * NOTE_SIZE_RATIO;
  const left = x - half, top = y - half;

  p.push();
  p.stroke(color);
  p.strokeWeight(lw);
  p.noFill();

  p.drawingContext.beginPath();
  p.drawingContext.moveTo(left + cornerRadius, top);
  p.drawingContext.lineTo(left + size / 2 - gap / 2, top);
  p.drawingContext.moveTo(left + size / 2 + gap / 2, top);
  p.drawingContext.lineTo(left + size - cornerRadius, top);
  p.drawingContext.arcTo(left + size, top, left + size, top + cornerRadius, cornerRadius);
  p.drawingContext.lineTo(left + size, top + size / 2 - gap / 2);
  p.drawingContext.moveTo(left + size, top + size / 2 + gap / 2);
  p.drawingContext.lineTo(left + size, top + size - cornerRadius);
  p.drawingContext.arcTo(left + size, top + size, left + size - cornerRadius, top + size, cornerRadius);
  p.drawingContext.lineTo(left + size / 2 + gap / 2, top + size);
  p.drawingContext.moveTo(left + size / 2 - gap / 2, top + size);
  p.drawingContext.lineTo(left + cornerRadius, top + size);
  p.drawingContext.arcTo(left, top + size, left, top + size - cornerRadius, cornerRadius);
  p.drawingContext.lineTo(left, top + size / 2 + gap / 2);
  p.drawingContext.moveTo(left, top + size / 2 - gap / 2);
  p.drawingContext.lineTo(left, top + cornerRadius);
  p.drawingContext.arcTo(left, top, left + cornerRadius, top, cornerRadius);
  p.drawingContext.stroke();
  p.pop();
}

function drawRoundedTriangle(x1, y1, x2, y2, x3, y3, cornerRadius) {
  if (cornerRadius <= 0) {
    p.drawingContext.moveTo(x1, y1);
    p.drawingContext.lineTo(x2, y2);
    p.drawingContext.lineTo(x3, y3);
    p.drawingContext.closePath();
    return;
  }

  var vertices = [
    { from: { x: x1, y: y1 }, to: { x: x2, y: y2 } },
    { from: { x: x2, y: y2 }, to: { x: x3, y: y3 } },
    { from: { x: x3, y: y3 }, to: { x: x1, y: y1 } },
  ];

  for (var i = 0; i < 3; i++) {
    var prevEdge = vertices[(i + 2) % 3];
    var currEdge = vertices[i];
    var corner = currEdge.from;

    var dx1 = corner.x - prevEdge.from.x;
    var dy1 = corner.y - prevEdge.from.y;
    var len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);

    var dx2 = currEdge.to.x - corner.x;
    var dy2 = currEdge.to.y - corner.y;
    var len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);

    var nx1 = dx1 / len1;
    var ny1 = dy1 / len1;
    var nx2 = dx2 / len2;
    var ny2 = dy2 / len2;

    var r = Math.min(cornerRadius, len1 / 2, len2 / 2);

    var beforeX = corner.x - nx1 * r;
    var beforeY = corner.y - ny1 * r;
    var afterX = corner.x + nx2 * r;
    var afterY = corner.y + ny2 * r;

    if (i === 0) {
      p.drawingContext.moveTo(beforeX, beforeY);
    } else {
      p.drawingContext.lineTo(beforeX, beforeY);
    }

    p.drawingContext.quadraticCurveTo(corner.x, corner.y, afterX, afterY);
  }

  p.drawingContext.closePath();
}

function calculateSlideStartPosition(note, currentTimeMs, centerX, centerY, radius, config) {
  const angle = getButtonAngle(note.position, config.mirrorMode);
  const timeDiff = note.timingMs - currentTimeMs;
  const approachTime = getApproachTimeMs(config);
  if (timeDiff > approachTime || timeDiff < -NOTE_VISIBILITY_AFTER_MS) {
    return { x: 0, y: 0, scale: 0, visible: false };
  }
  const halfApproach = approachTime / 2;
  let distance, scale;
  if (timeDiff > halfApproach) {
    distance = APPROACH_START_SCALE * radius;
    scale = 1 - (timeDiff - halfApproach) / halfApproach;
  } else if (timeDiff >= 0) {
    distance = radius * (APPROACH_START_SCALE + 0.75 * (1 - timeDiff / halfApproach));
    scale = 1;
  } else {
    distance = radius * (APPROACH_START_SCALE + 0.75 * (1 + -timeDiff / halfApproach));
    scale = 1;
  }
  return { x: centerX + Math.cos(angle) * distance, y: centerY + Math.sin(angle) * distance, scale, visible: true };
}

function renderSplitSlideStar(x, y, size, color, rotation, radius) {
  p.push();
  if (rotation !== 0) { p.translate(x, y); p.rotate(rotation); p.translate(-x, -y); }

  for (let baseAng = -1; baseAng <= 1; baseAng += 2) {
    const outerR = size, innerR = size * 0.5;
    const outerHoleR = outerR * 0.55, innerHoleR = innerR * 0.55;
    p.beginShape();
    for (let i = 0; i < 10; i++) {
      const angle = (i * Math.PI / 5) + baseAng * Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    }
    for (let i = 9; i >= 0; i--) {
      const angle = (i * Math.PI / 5) + baseAng * Math.PI / 2;
      const r = i % 2 === 0 ? outerHoleR : innerHoleR;
      p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    }
    p.fill(color);
    p.noStroke();
    p.endShape(p.CLOSE);
  }

  p.stroke(COLORS.WHITE);
  p.strokeWeight(2 * radius / 300);
  p.noFill();
  for (let baseAng = -1; baseAng <= 1; baseAng += 2) {
    p.beginShape();
    for (let i = 0; i < 10; i++) {
      const angle = (i * Math.PI / 5) + baseAng * Math.PI / 2;
      const r = i % 2 === 0 ? size : size * 0.5;
      p.vertex(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    }
    p.endShape(p.CLOSE);
  }

  p.fill(color);
  p.noStroke();
  p.circle(x, y, size * 0.3);

  p.pop();
}

return {
  calculateNotePosition,
  renderApproachArc,
  renderSimultaneousConnector,
  renderTapNote,
  renderBreakTriangle,
  renderBreakIndex,
  renderExRing,
  renderExStarRing,
  renderExSplitStarRing,
  drawStar,
  renderSlidePath,
  renderHold,
  renderTouch,
  renderTouchBorder,
  calculateSlideStartPosition,
  renderSplitSlideStar,
  getButtonPosition,
  getButtonAngle,
  getApproachTimeMs,
  getPointAlongPath,
  getSegmentLength,
  mirrorPosition,
  mirrorPathType,
  mirrorTouchPosition,
  getDdrColor,
};

})();