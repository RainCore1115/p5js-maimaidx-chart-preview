var ChartSource = (function () {
  'use strict';

  var SONG_LIST_URL = 'https://maimai.lxns.net/api/v0/maimai/song/list';
  var ALIAS_LIST_URL = 'https://maimai.lxns.net/api/v0/maimai/alias/list';
  var CHART_BASE = 'https://assets2.lxns.net/maimai/chart/';
  var MUSIC_BASE = 'https://assets2.lxns.net/maimai/music/';
  var JACKET_BASE = 'https://assets.lxns.net/maimai/jacket/';

  var MAX_RESULTS = 60;
  var songs = [];
  var aliasById = {};
  var loaded = false;
  var loading = false;
  var loadError = null;
  var versionTitles = {};

  var DIFFICULTY_NAMES = {
    2: 'BASIC', 3: 'ADVANCED', 4: 'EXPERT', 5: 'MASTER', 6: 'Re:MASTER'
  };

  function chartFileIdForSong(songId, kind) {
    if (kind === 'utage') return songId;
    if (kind === 'dx' && songId < 100000) return songId + 10000;
    return songId;
  }

  function musicAssetId(chartFileId) {
    return chartFileId % 10000;
  }

  function buildPicks(song) {
    var picks = [];
    var std = song.difficulties && song.difficulties.standard ? song.difficulties.standard : [];
    var dx = song.difficulties && song.difficulties.dx ? song.difficulties.dx : [];
    var utage = song.difficulties && song.difficulties.utage ? song.difficulties.utage : [];

    for (var i = 0; i < std.length; i++) {
      var row = std[i];
      var cd = row.difficulty + 2;
      var kind = 'standard';
      picks.push({
        song: song,
        kind: kind,
        chartFileId: chartFileIdForSong(song.id, kind),
        chartDifficulty: cd,
        level: row.level,
        levelValue: row.level_value,
        noteDesigner: row.note_designer || '',
        kanji: row.kanji || '',
        label: '\u6807\u51c6 \u00b7 ' + (DIFFICULTY_NAMES[cd] || '') + ' ' + row.level
      });
    }

    for (var j = 0; j < dx.length; j++) {
      var drow = dx[j];
      var dcd = drow.difficulty + 2;
      var dkind = 'dx';
      picks.push({
        song: song,
        kind: dkind,
        chartFileId: chartFileIdForSong(song.id, dkind),
        chartDifficulty: dcd,
        level: drow.level,
        levelValue: drow.level_value,
        noteDesigner: drow.note_designer || '',
        kanji: drow.kanji || '',
        label: 'DX \u00b7 ' + (DIFFICULTY_NAMES[dcd] || '') + ' ' + drow.level
      });
    }

    for (var k = 0; k < utage.length; k++) {
      var urow = utage[k];
      var ucd = urow.difficulty + 2;
      var ukind = 'utage';
      var tag = urow.kanji ? '\u300c' + urow.kanji + '\u300d' : '\u5bb4\u4f1a\u573a';
      picks.push({
        song: song,
        kind: ukind,
        chartFileId: chartFileIdForSong(song.id, ukind),
        chartDifficulty: ucd,
        level: urow.level,
        levelValue: urow.level_value,
        noteDesigner: urow.note_designer || '',
        kanji: urow.kanji || '',
        label: '\u5bb4\u4f1a ' + tag + ' ' + urow.level
      });
    }

    return picks;
  }

  function summaryLine(song) {
    var parts = [];
    if (song.genre) parts.push(song.genre);
    if (song.bpm > 0) parts.push('BPM ' + song.bpm);
    var verTitle = versionTitles[song.version];
    if (verTitle) parts.push(verTitle); else parts.push('\u7248\u672c\u53f7 ' + song.version);
    return parts.join(' \u00b7 ');
  }

  var cache = {};

  function fetchChartText(chartFileId) {
    if (cache[chartFileId]) return Promise.resolve(cache[chartFileId]);
    return fetch(CHART_BASE + chartFileId + '.txt')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (text) {
        var keys = Object.keys(cache);
        if (keys.length >= 64) delete cache[keys[0]];
        cache[chartFileId] = text;
        return text;
      });
  }

  function getMusicUrl(chartFileId) {
    return MUSIC_BASE + musicAssetId(chartFileId) + '.mp3';
  }

  function getJacketUrl(songId) {
    return JACKET_BASE + songId + '.png!webp';
  }

  function loadCatalog() {
    if (loaded) return Promise.resolve();
    if (loading) return Promise.resolve();
    loading = true;

    return Promise.all([
      fetch(SONG_LIST_URL).then(function (r) { return r.json(); }),
      fetch(ALIAS_LIST_URL).then(function (r) { return r.json(); })
    ]).then(function (results) {
      var songJson = results[0];
      var aliasJson = results[1];

      var aliasMap = {};
      if (aliasJson && aliasJson.aliases) {
        for (var i = 0; i < aliasJson.aliases.length; i++) {
          aliasMap[aliasJson.aliases[i].song_id] = aliasJson.aliases[i].aliases;
        }
      }
      aliasById = aliasMap;

      if (songJson && songJson.songs) {
        songs = songJson.songs;
      }

      if (songJson && songJson.versions) {
        for (var j = 0; j < songJson.versions.length; j++) {
          versionTitles[songJson.versions[j].version] = songJson.versions[j].title;
        }
      }

      loaded = true;
      loading = false;
      loadError = null;
    }).catch(function (err) {
      loading = false;
      loadError = '\u65e0\u6cd5\u52a0\u8f7d\u66f2\u76ee\u6570\u636e\uff0c\u8bf7\u68c0\u67e5\u7f51\u7edc\u540e\u5237\u65b0\u9875\u9762\u3002';
      throw err;
    });
  }

  function searchSongs(query) {
    var q = query.trim().toLowerCase();
    if (!q) return [];

    if (/^\d+$/.test(q)) {
      var id = parseInt(q, 10);
      for (var i = 0; i < songs.length; i++) {
        if (songs[i].id === id) return [songs[i]];
      }
    }

    var out = [];
    for (var j = 0; j < songs.length; j++) {
      var song = songs[j];
      var aliases = aliasById[song.id] || [];
      var haystack = [String(song.id), song.title, song.artist].concat(aliases).join(' ').toLowerCase();
      if (haystack.indexOf(q) !== -1) {
        out.push(song);
        if (out.length >= MAX_RESULTS) break;
      }
    }
    return out;
  }

  function getSongs() { return songs; }
  function isLoaded() { return loaded; }
  function isLoading() { return loading; }
  function getLoadError() { return loadError; }
  function getAliases(songId) { return aliasById[songId] || []; }
  function getVersionTitle(version) { return versionTitles[version] || ''; }

  return {
    loadCatalog: loadCatalog,
    searchSongs: searchSongs,
    buildPicks: buildPicks,
    summaryLine: summaryLine,
    fetchChartText: fetchChartText,
    getMusicUrl: getMusicUrl,
    getJacketUrl: getJacketUrl,
    chartFileIdForSong: chartFileIdForSong,
    getSongs: getSongs,
    isLoaded: isLoaded,
    isLoading: isLoading,
    getLoadError: getLoadError,
    getAliases: getAliases,
    getVersionTitle: getVersionTitle
  };
})();