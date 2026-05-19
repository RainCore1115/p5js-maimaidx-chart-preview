const Audio = (function() {
  const SCHEDULE_LOOKAHEAD_MS = 1500;
  const LEAD_IN_BEATS = 4;
  const DRIFT_THRESHOLD = 0.3;
  const SYNC_INTERVAL_MS = 200;
  const SOURCE_FADE_TIME_S = 0.015;
  const AUDIO_BUFFER_CACHE_MAX = 5;

  const audioBufferCacheByUrl = new Map();
  function touchAudioBufferCache(url, buffer) {
    audioBufferCacheByUrl.delete(url);
    audioBufferCacheByUrl.set(url, buffer);
    while (audioBufferCacheByUrl.size > AUDIO_BUFFER_CACHE_MAX) {
      const k = audioBufferCacheByUrl.keys().next().value;
      if (k !== undefined) audioBufferCacheByUrl.delete(k);
    }
  }

  let answerContext = null;
  let answerBuffer = null;
  let answerInitialized = false;
  let answerEnabled = false;
  let answerVolume = 0.5;
  let answerTimingOffsetMs = ANSWER_SOUND_BASE_OFFSET_MS;
  let answerHandledEvents = new Set();
  let answerScheduledSources = new Set();
  let answerLastScheduledTimeMs = -Infinity;

  let musicContext = null;
  let musicGainNode = null;
  let musicBuffer = null;
  let musicSourceNode = null;
  let musicSourceGainNode = null;
  let musicStartTime = 0;
  let musicStartOffset = 0;
  let musicIsSourcePlaying = false;
  let musicLastUrl = '';
  let musicVolume = 0.8;
  let musicOffset = 0;
  let musicPlaybackSpeed = 1;
  let musicLoaded = false;
  let musicLoading = false;
  let musicError = null;
  let loadingUrl = null;
  let abortController = null;

  function safeClose(ctx) {
    if (!ctx || ctx.state === 'closed') return;
    ctx.close().catch(function() {});
  }

  function createSyntheticAnswerBuffer(ctx) {
    const sampleRate = ctx.sampleRate;
    const frames = Math.max(1, Math.floor(sampleRate * 0.045));
    const buffer = ctx.createBuffer(1, frames, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      const t = i / sampleRate;
      data[i] = Math.exp(-t * 72) * Math.sin(2 * Math.PI * 920 * t) * 0.32;
    }
    return buffer;
  }

  async function initAnswerSound() {
    if (answerInitialized) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioContextClass();
    answerContext = ctx;
    const stillOwner = function() { return answerContext === ctx; };

    try {
      let decoded = null;
      try {
        const resp = await fetch('assets/maimai/chart/answer.wav');
        if (resp.ok && stillOwner()) {
          const ab = await resp.arrayBuffer();
          decoded = await ctx.decodeAudioData(ab);
        }
      } catch (e) { decoded = null; }
      if (!stillOwner()) { safeClose(ctx); return; }
      if (!decoded) decoded = createSyntheticAnswerBuffer(ctx);
      if (!stillOwner()) { safeClose(ctx); return; }
      answerBuffer = decoded;
      answerInitialized = true;
    } catch (e) {
      safeClose(ctx);
      if (stillOwner()) answerContext = null;
    }
  }

  function playAnswerSoundAt(when) {
    if (!answerEnabled || !answerBuffer || !answerContext) return;
    try {
      const source = answerContext.createBufferSource();
      const gainNode = answerContext.createGain();
      source.buffer = answerBuffer;
      gainNode.gain.value = answerVolume;
      source.connect(gainNode);
      gainNode.connect(answerContext.destination);
      const entry = { source, gainNode, startTime: when > 0 ? when : answerContext.currentTime };
      answerScheduledSources.add(entry);
      source.start(when);
      source.onended = function() {
        answerScheduledSources.delete(entry);
        try { source.disconnect(); } catch(e) {}
        try { gainNode.disconnect(); } catch(e) {}
      };
    } catch(e) {}
  }

  function shouldPlaySound(note) {
    switch (note.type) {
      case 'tap': case 'break': case 'simultaneous':
      case 'hold-start': case 'hold-start-simultaneous': case 'slide':
        return true;
      case 'touch': case 'touch-hold-start': return true;
      case 'touch-hold-end': case 'hold-end': case 'hold-end-simultaneous': return true;
      default: return false;
    }
  }

  function scheduleAnswerSounds(notes, currentTimeMs, playbackSpeed) {
    if (!answerEnabled || !notes || !answerContext || !answerBuffer) return;
    const speed = Math.max(playbackSpeed || 1, 0.001);
    const adjustedCurrent = currentTimeMs - answerTimingOffsetMs;
    const adjustedLast = answerLastScheduledTimeMs - answerTimingOffsetMs;
    const lookAhead = adjustedCurrent + SCHEDULE_LOOKAHEAD_MS;

    for (const note of notes) {
      if (!shouldPlaySound(note)) continue;
      const key = note.timingMs.toFixed(3);
      if (answerHandledEvents.has(key)) continue;
      const noteTime = note.timingMs;
      if (noteTime > lookAhead) continue;

      answerHandledEvents.add(key);
      if (noteTime <= adjustedCurrent) {
        if (noteTime > adjustedLast) playAnswerSoundAt(0);
        continue;
      }
      const delayMs = noteTime - adjustedCurrent;
      const when = answerContext.currentTime + delayMs / 1000 / speed;
      playAnswerSoundAt(when);
    }
    answerLastScheduledTimeMs = currentTimeMs;
  }

  function resetAnswerSounds(currentTimeMs, stopAll) {
    const now = answerContext ? answerContext.currentTime : 0;
    for (const entry of answerScheduledSources) {
      if (!stopAll && entry.startTime <= now) continue;
      try { entry.source.stop(); } catch(e) {}
      try { entry.source.disconnect(); } catch(e) {}
      try { entry.gainNode.disconnect(); } catch(e) {}
      answerScheduledSources.delete(entry);
    }
    answerHandledEvents.clear();
    answerLastScheduledTimeMs = currentTimeMs !== undefined ? currentTimeMs : -Infinity;
  }

  function setAnswerEnabled(enabled) {
    if (!enabled) resetAnswerSounds(undefined, true);
    answerEnabled = enabled;
  }

  function setAnswerVolume(vol) { answerVolume = Math.max(0, Math.min(1, vol)); }
  function setAnswerTimingOffset(offsetMs) { answerTimingOffsetMs = offsetMs; }
  async function resumeAnswerContext() {
    if (answerContext && answerContext.state === 'suspended') await answerContext.resume();
  }

  function disposeAnswerSound() {
    resetAnswerSounds(undefined, true);
    if (answerContext) { safeClose(answerContext); answerContext = null; }
    answerBuffer = null;
    answerInitialized = false;
    answerHandledEvents.clear();
  }

  function stopMusicSource(immediate) {
    const sn = musicSourceNode, sgn = musicSourceGainNode;
    musicSourceNode = null;
    musicSourceGainNode = null;
    musicIsSourcePlaying = false;
    if (!sn) return;
    const cleanup = function() {
      try { sn.disconnect(); } catch(e) {}
      try { sgn && sgn.disconnect(); } catch(e) {}
    };
    if (immediate || !musicContext || !sgn) {
      try { sn.stop(); } catch(e) {}
      cleanup();
      return;
    }
    const now = musicContext.currentTime;
    try {
      sgn.gain.cancelScheduledValues(now);
      sgn.gain.setValueAtTime(sgn.gain.value, now);
      sgn.gain.linearRampToValueAtTime(0, now + SOURCE_FADE_TIME_S);
      sn.stop(now + SOURCE_FADE_TIME_S);
    } catch(e) {
      try { sn.stop(); } catch(e2) {}
    }
    setTimeout(cleanup, SOURCE_FADE_TIME_S * 1000 + 50);
  }

  function getMusicCurrentTime() {
    if (!musicContext || !musicIsSourcePlaying) return musicStartOffset;
    const elapsed = (musicContext.currentTime - musicStartTime);
    return musicStartOffset + elapsed;
  }

  function ensureMusicContext() {
    if (!musicContext) {
      var AudioContextClass = window.AudioContext || window.webkitAudioContext;
      var ctx = new AudioContextClass();
      var gn = ctx.createGain();
      gn.gain.value = musicVolume;
      gn.connect(ctx.destination);
      musicContext = ctx;
      musicGainNode = gn;
    }
    if (musicContext && musicContext.state === 'suspended') {
      musicContext.resume().catch(function() {});
    }
    return musicContext && musicContext.state === 'running';
  }

  function playMusicFromPosition(position) {
    if (!musicBuffer || !musicGainNode) return;
    ensureMusicContext();
    if (!musicContext) return;

    if (musicContext.state !== 'running') {
      musicContext.resume().then(function() {
        startMusicSource(position);
      }).catch(function() {});
      return;
    }

    startMusicSource(position);
  }

  function startMusicSource(position) {
    if (!musicBuffer || !musicGainNode || !musicContext) return;
    stopMusicSource();

    var duration = musicBuffer.duration;
    var clampedPos = Math.max(0, Math.min(position, duration - 0.01));
    var sn = musicContext.createBufferSource();
    var sgn = musicContext.createGain();
    sn.buffer = musicBuffer;
    sn.playbackRate.value = musicPlaybackSpeed;
    sgn.gain.setValueAtTime(0, musicContext.currentTime);
    sgn.gain.linearRampToValueAtTime(1, musicContext.currentTime + SOURCE_FADE_TIME_S);
    sn.connect(sgn);
    sgn.connect(musicGainNode);

    sn.onended = function() {
      if (musicSourceNode === sn) {
        musicSourceNode = null;
        musicSourceGainNode = null;
        musicIsSourcePlaying = false;
      }
      try { sn.disconnect(); } catch(e) {}
      try { sgn.disconnect(); } catch(e) {}
    };

    musicSourceNode = sn;
    musicSourceGainNode = sgn;
    musicStartTime = musicContext.currentTime;
    musicStartOffset = clampedPos;
    musicIsSourcePlaying = true;
    sn.start(0, clampedPos);
  }

  async function loadMusic(url) {
    if (!url) {
      stopMusicSource(true);
      musicBuffer = null;
      musicLastUrl = '';
      loadingUrl = null;
      if (abortController) { abortController.abort(); abortController = null; }
      musicLoaded = false;
      musicLoading = false;
      musicError = null;
      return;
    }

    if (loadingUrl === url) return;
    if (musicBuffer && url === musicLastUrl) return;

    if (abortController) abortController.abort();
    if (url !== musicLastUrl) {
      stopMusicSource(true);
      musicBuffer = null;
      musicStartOffset = 0;
    }

    loadingUrl = url;
    const currentUrl = url;
    musicLoading = true;
    musicError = null;
    musicLoaded = false;

    const ac = new AbortController();
    abortController = ac;

    try {
      ensureMusicContext();

      const cached = audioBufferCacheByUrl.get(currentUrl);
      if (cached) {
        if (ac.signal.aborted) { if (loadingUrl === currentUrl) { loadingUrl = null; musicLoading = false; } return; }
        if (loadingUrl === currentUrl) {
          musicBuffer = cached;
          musicLastUrl = currentUrl;
          loadingUrl = null;
          musicLoaded = true;
          musicLoading = false;
          musicError = null;
        }
        return;
      }

      const resp = await fetch(currentUrl, { signal: ac.signal });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const arrBuf = await resp.arrayBuffer();
      if (ac.signal.aborted) { if (loadingUrl === currentUrl) { loadingUrl = null; musicLoading = false; } return; }

      const decoded = await musicContext.decodeAudioData(arrBuf);
      if (ac.signal.aborted) { if (loadingUrl === currentUrl) { loadingUrl = null; musicLoading = false; } return; }

      if (loadingUrl === currentUrl) {
        touchAudioBufferCache(currentUrl, decoded);
        musicBuffer = decoded;
        musicLastUrl = currentUrl;
        loadingUrl = null;
        musicLoaded = true;
        musicLoading = false;
        musicError = null;
      }
    } catch(e) {
      if (ac.signal.aborted) { if (loadingUrl === currentUrl) { loadingUrl = null; musicLoading = false; } return; }
      if (loadingUrl === currentUrl) {
        loadingUrl = null;
        musicLoaded = false;
        musicLoading = false;
        musicError = 'Failed to load audio';
      }
    }
  }

  function setMusicVolume(vol) {
    musicVolume = vol;
    if (musicGainNode) musicGainNode.gain.value = vol;
  }

  function calculateMusicTime(preciseTime, bpmEvents, bpm) {
    const chartTimeMs = beatsToMs(preciseTime, bpmEvents, bpm);
    const leadInMs = (60000 * LEAD_IN_BEATS) / bpm;
    return (chartTimeMs - leadInMs - musicOffset) / 1000;
  }

  function disposeMusic() {
    stopMusicSource(true);
    if (abortController) { abortController.abort(); abortController = null; }
    if (musicContext) { safeClose(musicContext); musicContext = null; musicGainNode = null; musicSourceGainNode = null; }
    musicBuffer = null;
    musicLoaded = false;
    musicLoading = false;
  }

function getCurrentMusicTime() {
    if (!musicContext || !musicIsSourcePlaying) return musicStartOffset;
    const elapsed = (musicContext.currentTime - musicStartTime) * musicPlaybackSpeed;
    return musicStartOffset + elapsed;
  }

  function isMusicSourcePlaying() { return musicIsSourcePlaying; }
  function setMusicPlaybackSpeed(speed) { musicPlaybackSpeed = speed; }

  return {
    initAnswerSound,
    scheduleAnswerSounds,
    resetAnswerSounds: resetAnswerSounds,
    resumeAnswerContext: resumeAnswerContext,
    setAnswerEnabled: setAnswerEnabled,
    setAnswerVolume: function(v) { answerVolume = v; },
    setAnswerOffset: function(o) { answerTimingOffsetMs = o; },
    loadMusic,
    playMusicFromPosition,
    stopMusicSource,
    calculateMusicTime,
    disposeMusic,
    isMusicLoaded: function() { return musicLoaded; },
    isMusicLoading: function() { return musicLoading; },
    getMusicError: function() { return musicError; },
    setMusicOffset: function(off) { musicOffset = off; },
    getMusicBuffer: function() { return musicBuffer; },
    isMusicSourcePlaying: isMusicSourcePlaying,
    getCurrentMusicTime: getCurrentMusicTime,
    setMusicPlaybackSpeed: setMusicPlaybackSpeed,
    getMusicStartTime: function() { return musicStartTime; },
    getMusicStartOffset: function() { return musicStartOffset; },
  };
})();