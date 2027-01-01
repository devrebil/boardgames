/* Load catalog.js before this script. One player per browser page. */
(() => {
  'use strict';
  const base = new URL('audio/', document.currentScript.src);
  const { tracks, games } = window.BoardgameBgmCatalog;
  const storeKey = 'yc.bgm.v1';
  const audio = new Audio();
  audio.preload = 'none';
  let preference = { enabled: true, volume: .27, mode: 'cycle' };
  try {
    const stored = JSON.parse(localStorage.getItem(storeKey) || 'null');
    if (stored) {
      preference = {
        enabled: stored.enabled !== false,
        volume: Number.isFinite(stored.volume) ? Math.min(1, Math.max(0, stored.volume)) : .27,
        mode: stored.mode === 'single' ? 'single' : 'cycle'
      };
    } else {
      // Preserve the old master mute on upgrade until music is set separately.
      preference.enabled = localStorage.getItem(document.currentScript.dataset.effectsKey) !== 'false';
      save();
    }
  } catch {}
  let currentGame = null;
  let index = 0;
  let loadedTrack = '';
  let request = 0;
  let context;
  let gain;
  let ducked = false;
  let blocked = false;
  let error = '';
  let message = '';
  const events = new EventTarget();

  const playlist = () => games[currentGame]?.tracks ?? [];
  const track = () => playlist()[index];
  const snapshot = () => ({
    ...preference,
    game: currentGame,
    track: track(),
    trackIndex: index,
    playing: !audio.paused && !audio.ended,
    blocked,
    error,
    message
  });
  function report() {
    events.dispatchEvent(new CustomEvent('change', { detail: snapshot() }));
  }

  function save() {
    try { localStorage.setItem(storeKey, JSON.stringify(preference)); } catch {}
  }

  function applyVolume() {
    const value = preference.volume * (ducked ? .24 : 1);
    if (gain) gain.gain.setTargetAtTime(value, context.currentTime, .035);
    else audio.volume = value;
  }

  function unlockAudio() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!context && AudioContext) {
      try {
        context = new AudioContext();
        const source = context.createMediaElementSource(audio);
        gain = context.createGain();
        source.connect(gain).connect(context.destination);
        gain.gain.value = 0;
        audio.volume = 1;
      } catch {
        if (!gain) context = undefined;
      }
    }
    applyVolume();
    if (context?.state !== 'running') return context?.resume();
  }

  async function play(resume) {
    const token = ++request;
    const id = track();
    if (!preference.enabled || !id || blocked || document.hidden) {
      audio.pause();
      if (resume) void resume.catch(() => {});
      report();
      return;
    }
    error = '';
    message = '';
    if (id !== loadedTrack) {
      audio.src = new URL(id + '.mp3', base).href;
      loadedTrack = id;
    }
    audio.loop = preference.mode === 'single' || playlist().length === 1;
    try {
      const pending = audio.play();
      await Promise.all([pending, resume]);
      if (token !== request) return;
    } catch (problem) {
      if (token !== request) return;
      audio.pause();
      if (problem.name === 'NotAllowedError') message = '재생 버튼을 한 번 눌러 주세요.';
      else if (problem.name !== 'AbortError') error = '음악 파일을 재생하지 못했어요.';
    }
    report();
  }

  function silence(clearTrack = false) {
    request++;
    audio.pause();
    if (clearTrack && loadedTrack) {
      audio.removeAttribute('src');
      audio.load();
      loadedTrack = '';
    }
    if (clearTrack) {
      error = '';
      message = '';
    }
    report();
  }

  audio.addEventListener('ended', () => {
    if (preference.mode !== 'cycle' || !currentGame) return;
    index = (index + 1) % playlist().length;
    void play();
    report();
  });
  for (const name of ['playing', 'pause']) audio.addEventListener(name, report);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) silence();
    else if (preference.enabled && currentGame && !blocked) void play();
  });

  window.BoardgameBgm = {
    tracks, games, events, snapshot,
    selectGame(id) {
      const next = typeof id === 'string' && Object.hasOwn(games, id) ? id : null;
      if (currentGame === next) return;
      currentGame = next;
      index = 0;
      if (!next || !preference.enabled) {
        silence(true);
        return;
      }
      // Shared tracks still restart when the user changes games.
      silence(true);
      void play(unlockAudio());
      report();
    },
    setBlocked(value) {
      if (blocked === value) return;
      blocked = value;
      if (blocked) silence();
      else if (currentGame && preference.enabled) void play(unlockAudio());
    },
    activate() {
      if (preference.enabled && !blocked) return play(unlockAudio());
    },
    setEnabled(enabled) {
      preference.enabled = Boolean(enabled);
      save();
      if (!preference.enabled) {
        silence();
        return;
      }
      if (!blocked) return play(unlockAudio());
      report();
    },
    setMode(mode) {
      preference.mode = mode === 'single' ? 'single' : 'cycle';
      audio.loop = preference.mode === 'single' || playlist().length === 1;
      save();
      report();
    },
    setVolume(volume) {
      if (!Number.isFinite(volume)) return;
      preference.volume = Math.min(1, Math.max(0, volume));
      applyVolume();
      save();
      report();
    },
    duck(active) {
      ducked = Boolean(active);
      applyVolume();
    },
    next() {
      if (playlist().length < 2) return;
      index = (index + 1) % playlist().length;
      if (preference.enabled) void play(unlockAudio());
      report();
    },
    stop() {
      if (currentGame === null && !loadedTrack) return;
      currentGame = null;
      index = 0;
      ducked = false;
      applyVolume();
      silence(true);
    }
  };
})();
