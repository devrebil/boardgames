/* Rainbow table: host-owned rules, with a separate public view. */
const Rainbow = (() => {
  const title = '열여섯 테이블';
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
  const canRaise = (g, i) => !g.raised && g.chips[i] > owed(g, i) &&
    seq(g.chips.length).some(j => j !== i && canBet(g, j) && g.street[j] + g.chips[j] > g.high);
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
      else if (type === 'raise' && canRaise(g, p)) {
        pay(g, p, owed(g, p) + 2);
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
    if (mine.gap <= 3 && canRaise(g, i) && Math.random() < .48) return action('raise');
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
  function avatar(index, me = false) {
    const i = (index + 6) % 6;
    return `<span class="rb-avatar rb-cut${i}" style="--skin:${tones[i]};--coat:${clothes[i]}" aria-hidden="true"><i class="rb-shoulders"></i><i class="rb-neck"></i><i class="rb-face"><i class="rb-hair"></i><i class="rb-eyes"></i><i class="rb-nose"></i><i class="rb-mouth"></i>${i===1||i===4?'<i class="rb-glasses"></i>':''}</i><i class="rb-chair"></i></span>`;
  }
  function seatPositions(count) {
    const x = {
      1:[[50,18]],2:[[27,23],[73,23]],3:[[15,36],[50,16],[85,36]],
      4:[[12,45],[32,16],[68,16],[88,45]],5:[[11,53],[23,22],[50,13],[77,22],[89,53]]
    };
    return x[count] || [];
  }
  function button(k, title, step, extra = '') {
    return `<button class="${extra}" data-a="${k}" data-step="${step}">${title}</button>`;
  }
  const rules = () => `<h3>목표는 16</h3>
    <p>개인 카드 3장 중 2장, 공용 카드 중 1장으로 조합을 만들어요. 같은 숫자를 함께 쓰면 한 번만 더해요. 합이 16에 가까울수록 이기고, 거리가 같으면 낮은 합이 앞서요.</p>
    <p>예를 들어 7 · 7 · 9는 7을 한 번만 더해 16이에요. 같은 결과라면 칩을 나눠 가져요.</p>
    <h3>판 진행</h3><p>각자 게임 칩 30개로 시작해요. 매 판에 기본 칩 1개를 내고 공용 카드 3장을 차례로 열어요. 한 장이 열릴 때마다 확인하거나 따라가고, 한 차례만 2칩을 더 올릴 수 있어요. 올린 금액을 따라가지 않으면 그 판을 접어요.</p>
    <p>손패 고정 방은 처음 받은 카드를 끝까지 써요. 한 번 교체 방에서는 두 번째 공용 카드가 열린 직후 한 장을 바꾸거나 유지해요. 최대 5판이고, 마지막에 칩이 가장 많은 사람이 이겨요. 재화 구매나 환전은 없어요.</p>`;

  const game = {
    name:title, line:'숫자를 겹치고 목표 16에 가까운 조합을 만들어요', max:6, bd:650,
    opts:[
      {k:'mode', n:'손패 규칙', v:[[0,'손패 고정'],[1,'한 번 교체']],d:0},
      TIME(30,[20,30,45,60])
    ],
    init, act, view, clean, bot, timeout:safe, rules,
    turn:g=>g.player, over:g=>g.phase==='done',
    tkey:g=>g.player>=0?`rb${g.step}`:null,
    sys:g=>g.phase==='show'?{ms:3600,p:-1,a:{k:'next',step:g.step}}:null,
    title:g=>`${g.hand}/${maxHands}판 · ${g.mode?'한 번 교체':'손패 고정'}`,
    chip:(g,i)=>`${g.chips[i]}칩`,
    result:g=>g.chips.map((t,i)=>({i,t,x:`${t}칩`})),
    mount(){
      const node = $('stage');
      node.innerHTML = '<section id="rb-root"><div id="rb-table"></div><div id="rb-dock"></div></section>';
      this.layout = store.get('rainbow.view') === 'flat' ? 'flat' : 'depth';
      this.lastBody = this.lastDock = '';
      $('rb-root').onclick = e => {
        const b = e.target.closest('button');
        const s = R.cur;
        if (!b || !s || s.game !== 'rainbow') return;
        if (b.dataset.view) {
          this.layout = b.dataset.view;
          store.set('rainbow.view',this.layout);
          this.render(s,R.me,R.busy);
          return;
        }
        if (!b.dataset.a || s.phase !== 'play' || s.pz || R.busy) return;
        if (Number(b.dataset.step)!==s.g.step || s.g.player!==R.me) return;
        R.send({k:b.dataset.a,step:s.g.step,...(b.dataset.i ? {i:+b.dataset.i} : {})});
      };
    },
    render(s, me, busy) {
      const g = s.g, root = $('rb-root');
      if (!root || !g.hands[me]) return;
      const n = s.players.length, handOver = ['show','done'].includes(g.phase);
      root.dataset.view = this.layout;
      root.dataset.people = n;
      const positions = seatPositions(n-1);
      const rivals = seq(n-1).map((k) => {
        const i = (me+k+1)%n,[x,y] = positions[k], p = s.players[i];
        return `<div class="rb-seat${g.player===i?' rb-turn':''}${g.fold[i]?' rb-fold':''}" style="--x:${x}%;--y:${y}%">${avatar(i)}
          <div class="rb-name">${escape(p.name)}${p.on||p.bot?'':' · 끊김'}</div>
          <div class="rb-seat-info">${g.chips[i]}칩${handOver&&g.paid[i]?` · +${g.paid[i]}`:g.fold[i]?' · 접음':''}</div>
          <div class="rb-mini">${g.hands[i].map(c=>cardHTML(c)).join('')}</div></div>`;
      }).join('');
      const pot = sum(g.invested);
      const modeName = g.mode ? '한 번 교체' : '손패 고정';
      const table = `<header class="rb-header"><div><strong>${title}</strong><span>${g.hand}/${maxHands}판 · ${modeName}</span></div>
        <div class="rb-view" role="group" aria-label="테이블 시점"><button data-view="depth" aria-pressed="${this.layout==='depth'}">3D</button><button data-view="flat" aria-pressed="${this.layout==='flat'}">2.5D</button></div></header>
        <div class="rb-arena"><div class="rb-perspective"><div class="rb-felt"></div></div>${rivals}
        <div class="rb-center"><div class="rb-pot"><i aria-hidden="true"></i> 판돈 <b>${pot}칩</b></div>
        <div class="rb-board">${seq(3).map(i=>cardHTML(g.board[i]??hidden,'공용 카드 ')).join('')}</div></div></div>`;
      if (table !== this.lastBody) {$('rb-table').innerHTML = table;this.lastBody=table;}
      const mine = best(g.hands[me],g.board);
      const acting = s.phase==='play' && !s.pz && !busy && g.player===me;
      let prompt = handOver ? (g.paid[me]?`${g.paid[me]}칩 받았어요`:'정산이 끝났어요') :
        acting ? g.phase==='swap'?'바꿀 카드 한 장을 골라요':'내 차례예요' :
        g.player>=0?`${escape(s.players[g.player].name)}님의 차례`:'잠시 기다려 주세요';
      if (s.pz) prompt = '일시정지 중';
      const hs = g.hands[me].map((c,i)=>acting&&g.phase==='swap'?
        `<button class="rb-swap" data-a="swap" data-i="${i}" data-step="${g.step}" aria-label="${rank(c)} 카드 교체">${cardHTML(c)}</button>`:cardHTML(c,'내 카드 ')).join('');
      const amount = Math.min(g.chips[me], owed(g,me));
      const actions = !acting ? '' : g.phase==='swap' ? button('keep','그대로 두기',g.step,'rb-primary') :
        [owed(g,me)?button('fold','접기',g.step):'',button('call',amount?`따라가기 ${amount}`:'확인',g.step,'rb-primary'),
          canRaise(g,me)?button('raise',`더 걸기 +${Math.min(2,g.chips[me]-amount)}`,g.step):''].join('');
      const dock = `<div class="rb-me">${avatar(me,true)}<div><b>내 칩 ${g.chips[me]}</b><span>${mine.gap<99&&!g.fold[me]?`현재 조합 ${mine.total} · 목표 ${target}`:''}</span></div></div>
      <div class="rb-hand">${hs}</div><p class="rb-status" role="status">${prompt}</p><div class="rb-actions">${actions}</div>`;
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
