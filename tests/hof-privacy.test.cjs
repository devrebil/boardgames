// Run: node --test tests/hof-privacy.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const docs = ['index.html', 'kids.html'].map(x => fs.readFileSync(path.join(root,x),'utf8'));
const modules = docs.map(x => x.match(/<script id="hofJs">([\s\S]*?)<\/script>/)[1]);
function fixture(kid) {
  const calls=[], storage=new Map([['yc.nick','"AdultName"'],['yk.nick','"ChildName"'],['hof.autoNick','익명_9999'],['hof.nick','StoredName']]);
  let tick;
  const name={value:'TypedName'};
  function node(tag) {
    return {tag, children:[], textContent:'', id:'', disabled:false, isConnected:true, parentNode:null, events:{},
      classList:{contains:()=>false},
      appendChild(n){n.parentNode=this;this.children.push(n);return n},
      insertBefore(n,ref){n.parentNode=this;this.children.splice(this.children.indexOf(ref),0,n);return n},
      remove(){this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.isConnected=false},
      addEventListener(event,fn){this.events[event]=fn},setAttribute(){},
      click(){if(!this.disabled)this.events.click?.({preventDefault(){},stopPropagation(){}})},
      querySelector(sel){if(sel==='.row')return this.children.find(z=>z.tag==='row')??null;
        if(sel.startsWith('#')){const id=sel.slice(1);const dfs=z=>z.id===id?z:z.children.map(dfs).find(Boolean);return dfs(this)??null}
        return null},
      querySelectorAll(sel){return sel==='.row button[data-i]'?[{textContent:'이 게임 한 판 더 하기'}]:[]}
    };
  }
  const d=node('dialog'); d.open=true;d.appendChild(node('row'));
  const state={game:'yacht',rn:1,rid:'fakeRoom-A',phase:'end',g:{},players:[{}]};
  const win={__yc:{KID:kid,R:{cur:state,mode:'solo',me:0},GAMES:{yacht:{result:()=>[{i:0,t:120}]}}}};
  const doc={getElementById:id=>id==='dlg'?d:id==='nick'?name:null,createElement:node,addEventListener(){}};
  const ls={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
  const fakeFetch=(url,opts)=>{calls.push({url,method:opts?.method??'GET',body:opts?.body?JSON.parse(opts.body):null});return new Promise(()=>{})};
  new Function('window','document','localStorage','crypto','fetch','setInterval','MutationObserver',modules[kid===0?0:1])
    (win,doc,ls,{getRandomValues(a){a[0]=1234;return a}},fakeFetch,fn=>{tick=fn},undefined);
  assert.equal(typeof tick,'function');
  const panel=()=>d.querySelector('#hofKidChoice');
  function next(rn){d.children.filter(x=>x.tag==='section').forEach(x=>x.remove());win.__yc.R.cur={...state,rn,g:{}}}
  function click(label){const p=panel();assert.ok(p);const b=p.children[1].children.find(x=>x.textContent===label);assert.ok(b);b.click();return b}
  return {calls,tick,panel,next,click,win};
}
test('both scripts parse and the common ranking module is identical',()=>{
  assert.equal(modules[0],modules[1]);
  docs.forEach(doc=>new Function(doc.match(/<script>\n([\s\S]*?)<\/script>/)[1]));
  new Function(modules[0]);
});
test('kids: private by default, skip, anonymous opt-in, no duplicate, next round private',()=>{
  const c=fixture(1);c.tick();c.tick();assert.equal(c.calls.length,0);
  assert.match(c.panel().children[0].textContent,/익명_1234/);
  assert.doesNotMatch(c.panel().children[0].textContent,/TypedName|AdultName|ChildName|StoredName|익명_9999/);
  c.click('비공개로 두기');c.tick();assert.equal(c.calls.length,0);
  c.next(2);c.tick();const b=c.click('공개 랭킹에 올리기');b.click();c.tick();
  assert.equal(c.calls.length,1);assert.equal(c.calls[0].method,'POST');
  assert.deepEqual(c.calls[0].body,{game:'yacht',mode:'solo',metric:'score',nickname:'익명_1234',value:120});
  c.next(2);c.tick();assert.equal(c.panel(),null);assert.equal(c.calls.length,1);
  c.next(3);c.tick();assert.ok(c.panel());assert.equal(c.calls.length,1);
  c.next(4);c.win.__yc.R.cur.tm=true;c.tick();assert.equal(c.panel(),null);assert.equal(c.calls.length,1);
});
test('adult submission behavior remains unchanged',()=>{
  const a=fixture(0);a.tick();a.tick();assert.equal(a.calls.length,1);
  assert.equal(a.calls[0].body.nickname,'TypedName');assert.equal(a.panel(),null);
});
test('unknown edition fails closed',()=>{
  const u=fixture(undefined);u.tick();assert.equal(u.calls.length,0);assert.ok(u.panel());
});
