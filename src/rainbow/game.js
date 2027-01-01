/* Rainbow table: host-owned rules, with a separate public view. */
const Rainbow = (() => {
  const title = '무지개 놀이';
  const hidden = -1, startChips = 30, maxHands = 5, target = 16;
  const validCard = c => Number.isInteger(c) && c >= 0 && c < 36;
  const rank = c => c % 9 + 1;
  const sum = values => values.reduce((a, b) => a + b, 0);
  const seq = n => Array.from({length:n}, (_, i) => i);
  const best = (hand, board) => {
    let choice = {gap:99, total:0, cards:[]};
    for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) {
      for (const card of board) {
        if (![hand[i], hand[j], card].every(validCard)) continue;
        const cards = [hand[i], hand[j], card];
        const total = sum([...new Set(cards.map(rank))]);
        const gap = Math.abs(total - target);
        if (gap < choice.gap || gap === choice.gap && total < choice.total) choice = {gap, total, cards};
      }
    }
    return choice;
  };
  const compare = (a, b) => a.gap - b.gap || a.total - b.total;
  const orderFrom = (g, player) => g.chips.map((_, i) => (player + i + 1) % g.chips.length);
  const active = g => seq(g.chips.length).filter(i => !g.fold[i]);
  const canBet = (g, i) => !g.fold[i] && g.chips[i] > 0;
  const owed = (g, i) => Math.max(0, g.high - g.street[i]);
  const need = (g, i) => canBet(g, i) && (!g.acted[i] || owed(g, i) > 0);
  function raiseLimit(g, player) {
    if (g.raised || !canBet(g, player)) return 0;
    const maxOpponent = Math.max(0, ...seq(g.chips.length)
      .filter(i => i !== player && canBet(g, i))
      .map(i => g.street[i] + g.chips[i] - g.high));
    return Math.max(0, Math.min(g.chips[player] - owed(g, player), maxOpponent));
  }
  const pay = (g, i, amount) => {
    const paid = Math.min(g.chips[i], amount);
    g.chips[i] -= paid;
    g.street[i] += paid;
    g.invested[i] += paid;
  };

  function settle(g) {
    const contestants = active(g);
    g.scores = g.chips.map((_, i) => contestants.includes(i) && contestants.length > 1 ? best(g.hands[i], g.board) : null);
    let previous = 0;
    for (const threshold of [...new Set(g.invested)].sort((a, b) => a - b)) {
      const paid = orderFrom(g, g.dealer).filter(i => g.invested[i] >= threshold);
      const amount = (threshold - previous) * paid.length;
      previous = threshold;
      if (!amount) continue;
      const eligible = paid.filter(i => contestants.includes(i));
      let winners = paid;
      if (eligible.length) {
        winners = eligible.length === 1 || contestants.length === 1 ? eligible :
          eligible.filter(i => eligible.every(j => compare(g.scores[i], g.scores[j]) <= 0));
      }
      winners.forEach((i, j) => {g.paid[i] += Math.floor(amount / winners.length) + (j < amount % winners.length ? 1 : 0)});
    }
    g.chips = g.chips.map((v, i) => v + g.paid[i]);
    g.reveal = contestants.length > 1;
    g.phase = 'show';
    g.player = -1;
  }
  function openBet(g) {
    g.phase = 'bet';
    g.street.fill(0);
    g.acted.fill(false);
    g.high = 0;
    g.raised = false;
    advance(g, g.dealer);
  }
  function nextStreet(g) {
    if (g.board.length === 3) return settle(g);
    g.board.push(g.deck.pop());
    if (g.board.length === 2 && g.mode === 1) {
      const next = orderFrom(g, g.dealer).find(i => !g.fold[i]);
      if (next !== undefined) {
        g.phase = 'swap';
        g.player = next;
        return;
      }
    }
    openBet(g);
  }
  function advance(g, after) {
    const players = active(g);
    if (players.length <= 1) return settle(g);
    const live = players.filter(i => canBet(g, i));
    const next = orderFrom(g, after).find(i => need(g, i) && (live.length > 1 || owed(g, i) > 0));
    if (next === undefined) return nextStreet(g);
    g.player = next;
  }
  function startHand(g) {
    g.hand += 1;
    g.deck = shuf(seq(36));
    g.hands = g.chips.map(v => v ? [g.deck.pop(), g.deck.pop(), g.deck.pop()] : []);
    g.fold = g.chips.map(v => v === 0);
    g.street = g.chips.map(() => 0);
    g.invested = g.chips.map(() => 0);
    g.paid = g.chips.map(() => 0);
    g.acted = g.chips.map(() => false);
    g.swapped = g.chips.map(() => false);
    g.scores = g.chips.map(() => null);
    g.reveal = false;
    active(g).forEach(i => pay(g, i, 1));
    g.board = [g.deck.pop()];
    openBet(g);
  }
  function init(n, options, first = 0) {
    const g = {mode:options.mode === 1 ? 1 : 0, chips:seq(n).map(() => startChips), dealer:first % n, hand:0, step:0};
    startHand(g);
    return g;
  }
  function act(g, p, action) {
    if (!action || action.step !== g.step) return false;
    const type = action.k;
    if (g.phase === 'show' && type === 'next' && p === -1) {
      if (g.hand >= maxHands || g.chips.filter(v => v > 0).length <= 1) {
        g.phase = 'done';
      } else {
        g.dealer = orderFrom(g, g.dealer).find(i => g.chips[i] > 0);
        startHand(g);
      }
    } else if (p !== g.player || p < 0) {
      return false;
    } else if (g.phase === 'swap') {
      if (type !== 'keep' && (type !== 'swap' || !Number.isInteger(action.i) || action.i < 0 || action.i > 2)) return false;
      if (type === 'swap') g.hands[p][action.i] = g.deck.pop();
      g.swapped[p] = true;
      const next = orderFrom(g, p).find(i => !g.fold[i] && !g.swapped[i]);
      if (next === undefined) openBet(g);
      else g.player = next;
    } else if (g.phase === 'bet') {
      if (type === 'fold' && owed(g, p) > 0) g.fold[p] = true;
      else if (type === 'call') pay(g, p, owed(g, p));
      else if (type === 'raise' && Number.isInteger(action.amount) &&
        action.amount > 0 && action.amount <= raiseLimit(g, p)) {
        pay(g, p, owed(g, p) + action.amount);
        g.high = g.street[p];
        g.raised = true;
      } else return false;
      g.acted[p] = true;
      advance(g, p);
    } else return false;
    g.step += 1;
    return true;
  }

  function view(g, me) {
    const {deck, ...visible} = g;
    const handOver = g.phase === 'show' || g.phase === 'done';
    return {...visible, hands:g.hands.map((h, i) =>
      i === me || handOver && g.reveal && !g.fold[i] ? h : h.map(() => hidden))};
  }
  function clean(g, n) {
    const int = (v, lo, hi) => Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : lo;
    const card = c => validCard(c) ? c : hidden;
    const values = (key, fn) => seq(n).map(i => fn(g[key]?.[i]));
    // Keep the same keys for saved host states, but never synthesize a hidden deck.
    return {
      mode:int(g.mode,0,1), hand:int(g.hand,1,maxHands), dealer:int(g.dealer,0,n-1),
      step:int(g.step,0,5000), player:int(g.player,-1,n-1),
      phase:['bet','swap','show','done'].includes(g.phase) ? g.phase : 'done',
      board:Array.isArray(g.board) ? g.board.slice(0,3).map(card) : [],
      ...(Array.isArray(g.deck) ? {deck:g.deck.filter(validCard).slice(0,36)} : {}),
      high:int(g.high,0,n*startChips), raised:!!g.raised, reveal:!!g.reveal,
      chips:values('chips',v=>int(v,0,n*startChips)),
      street:values('street',v=>int(v,0,n*startChips)),
      invested:values('invested',v=>int(v,0,n*startChips)),
      paid:values('paid',v=>int(v,0,n*startChips)),
      fold:values('fold',Boolean), acted:values('acted',Boolean), swapped:values('swapped',Boolean),
      hands:values('hands',v=>Array.isArray(v)?v.slice(0,3).map(card):[]),
      scores:values('scores',v=>v && Array.isArray(v.cards) ?
        {gap:int(v.gap,0,99),total:int(v.total,0,27),cards:v.cards.slice(0,3).map(card)} : null)
    };
  }
  function bot(g, i) {
    const action = k => ({k, step:g.step});
    const mine = best(g.hands[i], g.board);
    if (g.phase === 'swap') {
      const unused = g.hands[i].findIndex(c => !mine.cards.includes(c));
      return mine.gap > 1 && unused >= 0 ? {...action('swap'), i:unused} : action('keep');
    }
    const limit = raiseLimit(g, i);
    if (mine.gap <= 3 && limit && Math.random() < .48) return {...action('raise'), amount:Math.min(2,limit)};
    if (owed(g,i) && mine.gap > 6 && Math.random() < .43) return action('fold');
    return action('call');
  }
  const safe = (g,i) => ({k:g.phase === 'swap'?'keep':owed(g,i)?'fold':'call',step:g.step});

  const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const color = c => Math.floor(c/9);
  const symbols = ['●','◆','▲','✦'];
  const cardHTML = (c, label = '') => validCard(c) ?
    `<span class="rb-card rb-c${color(c)}" aria-label="${label}${rank(c)}"><small>${symbols[color(c)]}</small><b>${rank(c)}</b></span>` :
    `<span class="rb-card rb-back" aria-label="숨긴 카드">✦</span>`;
  const tones = ['#9a5338','#c77c55','#e4ae83','#835242','#c89267','#eac19c'];
  const clothes = ['#426f80','#906657','#647b4f','#7770a3','#ad7d48','#726072'];
  function avatar(index) {
    const i = (index + 6) % 6;
    return `<span class="rb-avatar rb-cut${i}" style="--skin:${tones[i]};--coat:${clothes[i]}" aria-hidden="true"><i class="rb-shoulders"></i><i class="rb-neck"></i><i class="rb-face"><i class="rb-hair"></i><i class="rb-eyes"></i><i class="rb-nose"></i><i class="rb-mouth"></i>${i===1||i===4?'<i class="rb-glasses"></i>':''}</i><i class="rb-chair"></i></span>`;
  }
  function button(k, title, step, className = '', disabled = false) {
    return `<button class="${className}" data-a="${k}" data-step="${step}"${disabled?' disabled':''}>${title}</button>`;
  }
  const examples = [
    ['7 · 7 · 9','7 + 9 = 16','목표 달성 · 같은 7은 한 번만 계산'],
    ['3 · 6 · 8','3 + 6 + 8 = 17','목표와 1 차이 · 동점이면 낮은 합 우선'],
    ['4 · 4 · 9','4 + 9 = 13','목표와 3 차이']
  ];
  const rules = () => `<h3>16에 가장 가까우면 이겨요</h3>
    <p>내 패 2장과 가운데 패 1장을 골라요. 같은 숫자는 한 번만 더해요. 16과의 차이가 같으면 합이 더 낮은 패가 앞서고, 합까지 같으면 칩을 나눠요. 내 최선의 조합은 화면 아래에 자동으로 표시돼요.</p>
    <ol class="rb-examples">${examples.map(([cards,calc,note])=>`<li><b>${cards}</b> → ${calc}<small>${note}</small></li>`).join('')}</ol>
    <h3>칩 걸기</h3><p>한 판에 기본 1칩을 내고, 공용 패가 새로 열릴 때마다 차례가 돌아와요. 1·2·5칩을 눌러 올릴 금액을 고른 뒤 확정해요. 앞사람이 건 칩만 내고 싶으면 따라가기를 눌러요. 공용 패 한 장당 한 번만 금액을 더 올릴 수 있어요.</p>
    <p>한 번 교체 방에서는 두 번째 가운데 패가 열린 뒤 내 패 한 장을 바꿀 수 있어요. 최대 5판 뒤 남은 칩으로 순위를 정해요.</p>`;
  function chipPiles(pot) {
    let remaining = pot;
    const stacks = [];
    for (const denomination of [5,2,1]) {
      const count = Math.floor(remaining / denomination);
      remaining %= denomination;
      for (let i=0; i<Math.min(count, 3); i++) {
        const depth = i===2 ? Math.min(6,count-2) : 1;
        stacks.push(`<span class="rb-stack rb-chip-${denomination}" style="--stack:${depth}"><i>${denomination}</i></span>`);
      }
    }
    return `<div class="rb-chip-piles" aria-hidden="true">${stacks.join('')}</div>`;
  }
  function combo(score, folded) {
    if (!score.cards.length) return '<p class="rb-no-combo">아직 조합을 만들 수 없어요.</p>';
    const seen = new Set();
    const cards = score.cards.map((c,i)=>{
      const v=rank(c), repeated=seen.has(v);
      seen.add(v);
      return `<span class="rb-combo-item${repeated?' rb-duplicate':''}">${cardHTML(c)}${repeated?'<em>중복</em>':''}<small>${i===2?'공용':'내 패'}</small></span>`;
    }).join('');
    const gap = score.gap ? `목표와 ${score.gap} 차이` : '목표 16 달성';
    return `<div class="rb-combo-cards">${cards}</div><div class="rb-combo-score"><span>${[...seen].join(' + ')} =</span><b>${score.total}</b><small>${folded?'접은 판':gap}</small></div>`;
  }

  const game = {
    name:title, line:'숫자를 겹치고 목표 16에 가까운 조합을 만들어요', max:6, bd:650,
    opts:[
      {k:'mode', n:'손패 규칙', v:[[0,'손패 고정'],[1,'한 번 교체']],d:0},
      TIME(30,[20,30,45,60])
    ],
    init, act, view, clean, bot, timeout:safe, rules,
    turn:g=>g.player, over:g=>g.phase==='done',
    tkey:g=>g.player>=0?`rb${g.step}`:null,
    sys:g=>g.phase==='show'?{ms:5600,p:-1,a:{k:'next',step:g.step}}:null,
    title:g=>`${g.hand}/${maxHands}판 · ${g.mode?'한 번 교체':'손패 고정'}`,
    chip:(g,i)=>`${g.chips[i]}칩`,
    result:g=>g.chips.map((t,i)=>({i,t,x:`${t}칩`})),
    board(s){return Board.each(s,i=>[`${s.g.chips[i]}칩`,Board.kv([['이 판에 건 칩',s.g.invested[i]],['이 판에 받은 칩',s.g.paid[i]]])])},
    mount(){
      $('stage').innerHTML = '<section id="rb-root" aria-label="무지개 놀이 테이블"><div id="rb-table"></div><div id="rb-dock"></div></section>';
      this.selection = {step:-1, amount:0};
      this.lastBody = this.lastDock = '';
      this.rotate = () => document.documentElement.classList.toggle('mrot', innerHeight>innerWidth);
      $('play').classList.add('rbland');
      this.rotate();
      addEventListener('resize',this.rotate);
      $('rb-root').onclick = e => {
        const b = e.target.closest('button');
        const s = R.cur;
        if (!b || !s || s.game !== 'rainbow') return;
        if (b.hasAttribute('data-guide')) {
          sheet('<h2>조합표</h2>'+rules()+'<div class="row"><button id="rb-guide-close">닫기</button></div>');
          $('rb-guide-close').onclick = e => e.target.closest('dialog').close();
          return;
        }
        if (b.dataset.seat !== undefined) return $('chips').querySelector(`[data-p="${b.dataset.seat}"]`)?.click();
        const g = s.g;
        if (s.phase !== 'play' || s.pz || R.busy || g.player!==R.me || Number(b.dataset.step)!==g.step) return;
        if (b.dataset.chip !== undefined || b.hasAttribute('data-clear')) {
          if (g.phase !== 'bet') return;
          const limit = raiseLimit(g,R.me);
          this.selection.amount = b.hasAttribute('data-clear') ? 0 :
            Math.min(limit,this.selection.amount+Number(b.dataset.chip));
          this.render(s,R.me,R.busy);
          const selector = b.hasAttribute('data-clear') ? '[data-clear]' : `[data-chip="${b.dataset.chip}"]`;
          $('rb-dock').querySelector(selector)?.focus({preventScroll:true});
          return;
        }
        if (!b.dataset.a) return;
        const action = {k:b.dataset.a,step:g.step};
        if (b.dataset.i !== undefined) action.i = Number(b.dataset.i);
        if (action.k === 'raise') {
          action.amount = this.selection.amount;
          if (action.amount<=0 || action.amount>raiseLimit(g,R.me)) return;
        }
        R.send(action);
      };
    },
    unmount(){
      removeEventListener('resize',this.rotate);
      $('play').classList.remove('rbland');
      document.documentElement.classList.remove('mrot');
    },
    render(s, me, busy) {
      const g = s.g, root = $('rb-root');
      if (!root || !g.hands[me]) return;
      if (this.selection.step!==g.step) this.selection = {step:g.step,amount:0};
      const n = s.players.length, handOver = ['show','done'].includes(g.phase);
      const rivals = seq(n-1).map(k=>{
        const i=(me+k+1)%n, p=s.players[i];
        const display = handOver&&g.paid[i]?`+${g.paid[i]}칩`:g.fold[i]?'접음':`${g.chips[i]}칩`;
        return `<button type="button" class="rb-seat${g.player===i?' rb-turn':''}${g.fold[i]?' rb-fold':''}" data-seat="${i}" aria-label="${escape(p.name)} 점수판">
          ${avatar(i)}<span class="rb-name">${escape(p.name)}${p.on||p.bot?'':' · 연결 끊김'}</span><span class="rb-seat-info">${display}</span></button>`;
      }).join('');
      const pot = sum(g.invested);
      const modeName = g.mode ? '한 번 교체' : '손패 고정';
      const table = `<header class="rb-header"><div><strong>${title}</strong><span>${g.hand}/${maxHands}판 · ${modeName}</span></div><button type="button" data-guide>조합표</button></header>
        <div class="rb-arena"><div class="rb-seats" style="--rb-seats:${n-1}">${rivals}</div>
        <div class="rb-center"><span class="rb-overline">공용 패</span><div class="rb-board">${seq(3).map(i=>cardHTML(g.board[i]??hidden,'공용 카드 ')).join('')}</div>
        <div class="rb-pot">${chipPiles(pot)}<span>가운데에 모인 칩</span> <b>${pot}</b></div></div></div>`;
      if (table !== this.lastBody) {$('rb-table').innerHTML = table;this.lastBody=table;}
      const mine = g.scores[me] || best(g.hands[me],g.board);
      const acting = s.phase==='play' && !s.pz && !busy && g.player===me;
      const selected = this.selection.amount;
      const limit = acting&&g.phase==='bet'?raiseLimit(g,me):0;
      const amount = Math.min(g.chips[me], owed(g,me));
      let prompt = handOver ? (g.paid[me]?`${g.paid[me]}칩 받았어요`:'칩 정산이 끝났어요') :
        acting ? g.phase==='swap'?'바꾸고 싶은 내 패를 한 장 눌러요':amount?`내 차례 · 따라가려면 ${amount}칩`:'내 차례 · 칩을 걸거나 넘겨요' :
        g.player>=0?`${escape(s.players[g.player].name)}님의 차례`:'잠시 기다려 주세요';
      if (s.pz) prompt = '일시정지 중';
      const hs = g.hands[me].map((c,i)=>acting&&g.phase==='swap'?
        `<button class="rb-swap" data-a="swap" data-i="${i}" data-step="${g.step}" aria-label="${rank(c)} 카드 교체">${cardHTML(c)}</button>`:cardHTML(c,'내 카드 ')).join('');
      const totals = handOver && g.reveal ? g.scores.map((score,i)=>score&&i!==me ?
        `<li><b>${escape(s.players[i].name)}</b><span>${score.cards.map(rank).join(' · ')}</span><strong>${score.total}점${g.paid[i]?` · +${g.paid[i]}칩`:''}</strong></li>`:'').join('') : '';
      const actions = !acting ? '' : g.phase==='swap' ? button('keep','그대로 두기',g.step,'rb-primary') :
        [owed(g,me)?button('fold','접기',g.step):'',button('call',amount?`따라가기 ${amount}칩`:'넘기기',g.step),
          limit ? button('raise',selected ? `${amount+selected}칩 걸기` : '칩 골라서 걸기',g.step,'rb-primary',!selected) : ''].join('');
      const picker = limit ? `<div class="rb-picker" role="group" aria-label="더 걸 칩 선택">
        ${[1,2,5].map(v=>`<button type="button" class="rb-pick-chip rb-chip-${v}" data-chip="${v}" data-step="${g.step}" aria-label="${v}칩 추가"${selected+v>limit?' disabled':''}>${v}</button>`).join('')}
        <div class="rb-selection" aria-live="polite"><span>${amount&&selected?`따라가기 ${amount} + 추가 ${selected}`:'추가로 걸 칩'}</span><b>${selected}칩</b></div>
        <button type="button" class="rb-reset" data-clear data-step="${g.step}"${!selected?' disabled':''}>지우기</button></div>` : '';
      const dock = `<div class="rb-my-area">
          <div class="rb-own"><div class="rb-block-label"><b>내 패</b><span>${g.chips[me]}칩 남음</span></div><div class="rb-hand">${hs||'<span>남은 패 없음</span>'}</div></div>
          <div class="rb-my-combo"><div class="rb-block-label"><b>${handOver?'최종 조합':'현재 최선 조합'}</b><span>목표 16</span></div><div class="rb-combo">${combo(mine,g.fold[me])}</div></div>
        </div>
        <aside class="rb-side"><div class="rb-status" role="status">${prompt}</div>
        ${totals?`<ul class="rb-revealed" aria-label="상대 공개 조합">${totals}</ul>`:''}
        ${picker}${actions?`<div class="rb-actions">${actions}</div>`:''}
        ${!acting&&!handOver?`<p class="rb-side-note">${g.phase==='swap'?'손패를 한 번 바꿀 수 있는 단계예요.':'가운데 패와 내 패로 조합을 살펴봐요.'}</p>`:''}</aside>`;
      if (dock!==this.lastDock) {$('rb-dock').innerHTML=dock;this.lastDock=dock;}
    },
    moving:()=>false, animate:async()=>{}
  };
  return {game, best};
})();
if (!KID) {
  GAMES.rainbow = Rainbow.game;
  XI.rainbow = () => '<img class="rb-thumbnail" src="pic/table16.webp" width="480" height="288" alt="">';
}
