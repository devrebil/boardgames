/* Local music preferences and the shared game screen. */
(() => {
  'use strict';
  const player = window.BoardgameBgm;
  if (!player) return;
  let updateSettings;
  player.events.addEventListener('change', () => updateSettings?.());

  function sync(state) {
    if (!state || state.phase === 'lobby') {
      player.stop();
      player.setBlocked(false);
      return;
    }
    const paused = Boolean(state.pz && state.phase === 'play');
    if (paused) player.setBlocked(true);
    player.selectGame(state.game);
    if (!paused) player.setBlocked(false);
  }

  function settings(sheet, back, effects) {
    sheet(`<div id="bgm-settings" class="stk">
      <h2>배경음악 · 효과음</h2>
      <label><input type="checkbox" id="bgm-enabled"> 배경음악 켜기</label>
      <label><input type="checkbox" id="bgm-effects"> 효과음 켜기</label>
      <label for="bgm-repeat">재생 방식</label>
      <select id="bgm-repeat"><option value="cycle">여러 곡 순환</option><option value="single">한 곡 반복</option></select>
      <label for="bgm-volume">음량 <output id="bgm-level"></output></label>
      <input id="bgm-volume" type="range" min="0" max="100">
      <p id="bgm-status" role="status"></p>
      <div class="row"><button type="button" id="bgm-next">다음 곡</button><button type="button" id="bgm-activate" hidden>재생</button><button type="button" class="go" id="bgm-close">닫기</button></div>
      </div>`, 'cfg');
    const panel = document.getElementById('bgm-settings');
    const dialog = panel.closest('dialog');
    const find = name => panel.querySelector('#bgm-' + name);

    function render() {
      if (!panel.isConnected || !dialog.open) {
        updateSettings = undefined;
        return;
      }
      const status = player.snapshot();
      find('enabled').checked = status.enabled;
      find('effects').checked = effects.enabled();
      find('repeat').value = status.mode;
      const level = Math.round(status.volume * 100);
      find('volume').value = level;
      find('level').value = level + '%';
      find('next').disabled = !status.game || !status.enabled || status.blocked;
      find('activate').hidden = !(status.game && status.enabled && !status.blocked && !status.playing);
      const title = player.tracks[status.track]?.title;
      find('status').textContent = status.error || status.message || (
        !status.enabled ? '배경음악이 꺼져 있어요.' :
        !status.game ? '게임을 시작하면 음악이 재생돼요.' :
        status.blocked ? '게임이 일시정지 중이에요.' :
        title || ''
      );
    }

    find('enabled').onchange = event => player.setEnabled(event.target.checked);
    find('effects').onchange = event => effects.setEnabled(event.target.checked);
    find('repeat').onchange = event => player.setMode(event.target.value);
    find('volume').oninput = event => player.setVolume(Number(event.target.value) / 100);
    find('next').onclick = () => player.next();
    find('activate').onclick = () => player.activate();
    find('close').onclick = () => {
      dialog.close();
      if (back) back();
    };
    updateSettings = render;
    render();
  }

  document.addEventListener('click', event => {
    if (!event.isTrusted || !event.target.closest || event.target.closest('#bgm-settings,[data-audio]')) return;
    const state = player.snapshot();
    // Some browsers require a new gesture after an asynchronous room join.
    if (state.game && state.message && !state.blocked) player.activate();
    else if (!state.game && event.target.closest('#g1,#hwGo,#bResume')) player.activate();
  }, { capture: true });

  window.BoardgameMusic = { sync, settings, duck: active => player.duck(active) };
})();
