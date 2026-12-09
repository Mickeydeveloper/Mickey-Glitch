/**
 * 🎮 GAME HUB v2 - 6 Interactive HTML Games
 * Uses GenAIaeacdsnwHtmlPrimitive widgets
 * 
 * Games:
 * 1. Tic Tac Toe (AI)
 * 2. Memory Match (Kadi)
 * 3. Reaction Speed
 * 4. 2048 Puzzle
 * 5. Rock Paper Scissors
 * 6. Color Match
 */

const crypto = require('crypto');

// ═══════════════════════════════════════════════════════════
// SHARED CSS (Dark Theme)
// ═══════════════════════════════════════════════════════════
const SHARED_CSS = `
:root{
  --bg:transparent;--card-2:#2a3942;--ink:#e9edef;--ink-soft:#aebac1;
  --muted:#8696a0;--accent:#00a884;--accent-2:#008069;
  --line:#2a3942;--line-strong:#374248;--cell-bg:#111b21;
  --x:#e9edef;--o:#00a884;--danger:#f15c6d;--warning:#f0b429;
  --sys:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
}
*{margin:0;padding:0;box-sizing:border-box}
html,body{background:transparent;color:var(--ink);font-family:var(--sys);
  min-height:100vh;overflow-x:hidden;-webkit-font-smoothing:antialiased}
.stage{min-height:100vh;display:flex;flex-direction:column;
  align-items:center;justify-content:center;padding:24px 16px}
.card{width:100%;max-width:360px}
.header{display:flex;align-items:baseline;justify-content:space-between;
  margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--line);gap:8px}
.header__title{font-size:17px;font-weight:600;color:var(--ink);letter-spacing:-.005em}
.header__sub{font-size:12px;color:var(--muted)}
.status{display:flex;align-items:center;justify-content:space-between;
  margin-bottom:14px;font-size:13px;gap:8px}
.status__turn{display:flex;align-items:center;gap:8px;color:var(--ink-soft)}
.status__indicator{width:9px;height:9px;border-radius:50%;background:var(--x);
  position:relative;flex-shrink:0;transition:background .2s ease}
.status__indicator.is-o{background:var(--o)}
.status__indicator.is-thinking::after{content:'';position:absolute;inset:-3px;
  border-radius:50%;border:1.5px solid var(--o);animation:ring 1.1s ease-out infinite}
@keyframes ring{0%{transform:scale(.7);opacity:1}100%{transform:scale(2.2);opacity:0}}
.status__score{display:flex;gap:12px;font-variant-numeric:tabular-nums;
  color:var(--muted);font-size:12px}
.status__score b{color:var(--ink);font-weight:600;margin-left:3px}
.btn{background:none;border:none;color:var(--accent);font-family:inherit;
  font-size:13px;font-weight:500;cursor:pointer;padding:8px 16px;
  transition:color .15s ease;border-radius:8px}
.btn:hover{color:var(--ink)}
.btn:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.btn--primary{background:var(--accent);color:#0b141a;padding:12px 24px;
  border-radius:8px;font-weight:600;width:100%;margin-top:8px}
.btn--primary:hover{background:var(--accent-2);color:#fff}
.levels{margin-top:14px}
.levels__label{font-size:11px;color:var(--muted);margin-bottom:8px}
.levels__list{display:flex;flex-wrap:nowrap;gap:8px;overflow-x:auto;
  overflow-y:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:none;
  padding:2px 2px 6px;margin:0 -2px}
.levels__list::-webkit-scrollbar{display:none}
.level{background:transparent;border:1px solid var(--line-strong);border-radius:20px;
  padding:10px 18px;font-size:13px;font-weight:500;color:var(--ink-soft);
  cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0;
  transition:color .15s ease,border-color .15s ease,background .15s ease}
.level:hover{color:var(--ink);border-color:var(--ink-soft)}
.level.is-active{background:var(--accent);border-color:var(--accent);color:#0b141a}
.modal{position:fixed;inset:0;z-index:50;display:flex;align-items:center;
  justify-content:center;padding:24px;opacity:0;pointer-events:none;
  transition:opacity .3s ease}
.modal.is-open{opacity:1;pointer-events:auto}
.modal__backdrop{position:absolute;inset:0;background:transparent}
.modal__card{position:relative;background:var(--card-2);border-radius:12px;
  padding:24px 24px 0;text-align:center;max-width:320px;width:100%;
  box-shadow:0 24px 50px -12px rgba(0,0,0,0.6);
  transform:translateY(8px) scale(.96);
  transition:transform .35s cubic-bezier(.34,1.56,.64,1);overflow:hidden}
.modal.is-open .modal__card{transform:translateY(0) scale(1)}
.modal__title{font-size:20px;font-weight:700;color:var(--ink);margin-bottom:8px}
.modal__title.is-o{color:var(--o)}
.modal__title.is-win{color:var(--accent)}
.modal__sub{font-size:14px;color:var(--muted);margin-bottom:20px}
.modal__retry{background:transparent;border:none;color:var(--accent);
  font-family:inherit;font-size:16px;font-weight:600;cursor:pointer;
  padding:14px 24px;width:100%;border-top:1px solid var(--line-strong);
  transition:color .15s ease}
.modal__retry:hover{color:var(--ink)}
@media (max-width:380px){.stage{padding:16px 12px}}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation-duration:.01ms!important;
    animation-iteration-count:1!important;transition-duration:.01ms!important}
}
`;

// ═══════════════════════════════════════════════════════════
// 🎯 GAME 1: TIC TAC TOE (from your file)
// ═══════════════════════════════════════════════════════════
const TTT_HTML = `<!DOCTYPE html>
<html lang="sw"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>TicTacToe</title>
<style>${SHARED_CSS}
.board{width:100%;aspect-ratio:1;position:relative;display:grid;
  grid-template-columns:1fr 1fr 1fr;grid-template-rows:1fr 1fr 1fr;
  background:var(--cell-bg);border-radius:8px;overflow:hidden;
  border:1px solid var(--line)}
.cell{position:relative;background:transparent;border:none;cursor:pointer;
  padding:0;font-family:inherit;color:inherit}
.cell:disabled{cursor:default}
.cell::before{content:'';position:absolute;right:0;top:6%;bottom:6%;
  width:1px;background:var(--line-strong)}
.cell:nth-child(3n)::before{display:none}
.cell::after{content:'';position:absolute;bottom:0;left:6%;right:6%;
  height:1px;background:var(--line-strong)}
.cell:nth-last-child(-n+3)::after{display:none}
.cell.is-winning{background:rgba(0,168,132,0.14)}
.cell.is-winning-x{background:rgba(233,237,239,0.07)}
.mark{position:absolute;inset:22%;pointer-events:none}
.mark__svg{width:100%;height:100%;overflow:visible}
.mark__svg path,.mark__svg circle{fill:none;stroke:var(--x);stroke-width:9;
  stroke-linecap:round}
.mark--o .mark__svg path,.mark--o .mark__svg circle{stroke:var(--o)}
.mark__svg path{stroke-dasharray:120;stroke-dashoffset:120;
  animation:draw .3s ease-out forwards}
.mark__svg path:nth-child(2){animation-delay:.12s}
.mark__svg circle{stroke-dasharray:220;stroke-dashoffset:220;
  animation:draw .4s ease-out forwards}
@keyframes draw{to{stroke-dashoffset:0}}
.winning-line{position:absolute;height:4px;background:var(--o);
  transform-origin:left center;z-index:5;pointer-events:none;border-radius:2px}
.winning-line.is-x{background:var(--x)}
</style></head><body>
<main class="stage"><div class="card">
<div class="header"><div class="header__title">TicTacToe</div>
<div class="header__sub">Dhidi ya AI</div></div>
<div class="status" aria-live="polite">
<div class="status__turn"><span class="status__indicator" id="indicator"></span>
<span id="status-text">Zamu yako</span></div>
<div class="status__score"><span>Wewe<b id="score-x">0</b></span>
<span>Sare<b id="score-d">0</b></span><span>AI<b id="score-o">0</b></span></div>
</div>
<div class="board" id="board" role="grid"></div>
<div class="levels"><div class="levels__label">Kiwango cha AI</div>
<div class="levels__list" id="levels-list" role="radiogroup"></div></div>
<div class="footer" style="margin-top:12px;text-align:center">
<button class="btn" id="reset">Anzisha upya</button></div>
</div></main>
<div class="modal" id="modal" hidden>
<div class="modal__backdrop" id="modal-backdrop"></div>
<div class="modal__card" role="dialog">
<h2 class="modal__title" id="modal-title">Umeshinda</h2>
<p class="modal__sub" id="modal-sub">Hongera! Cheza tena?</p>
<button class="modal__retry" id="modal-retry">Cheza tena</button>
</div></div>
<script>
const state={board:Array(9).fill(null),human:'X',ai:'O',turn:'X',
over:false,winner:null,line:null,thinking:false,level:2,
scores:{X:0,O:0,D:0}};
const LEVELS=[{name:'Mwanzo'},{name:'Mzoefu'},{name:'Mtaalam'},{name:'Bingwa'}];
const WIN_LINES=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const $=id=>document.getElementById(id);
const boardEl=$('board'),statusText=$('status-text'),indicator=$('indicator');
const levelsList=$('levels-list');
const scoreX=$('score-x'),scoreO=$('score-o'),scoreD=$('score-d');
const modal=$('modal');
function buildBoard(){boardEl.innerHTML='';for(let i=0;i<9;i++){
const c=document.createElement('button');c.className='cell';
c.setAttribute('role','gridcell');c.dataset.idx=i;
c.addEventListener('click',()=>onCell(i));boardEl.appendChild(c)}}
function buildLevels(){levelsList.innerHTML='';LEVELS.forEach((lvl,i)=>{
const b=document.createElement('button');
b.className='level'+(i===state.level?' is-active':'');
b.setAttribute('role','radio');b.textContent=lvl.name;
b.addEventListener('click',()=>setLevel(i));levelsList.appendChild(b)})}
function setLevel(i){state.level=i;document.querySelectorAll('.level').forEach((el,idx)=>{
el.classList.toggle('is-active',idx===i)});resetBoard()}
function markSVG(v){if(v==='X'){return '<svg class="mark__svg" viewBox="0 0 100 100"><path d="M 22 22 L 78 78"/><path d="M 78 22 L 22 78"/></svg>'}
return '<svg class="mark__svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="30"/></svg>'}
function renderCell(i){const cell=boardEl.children[i];const v=state.board[i];
const existing=cell.querySelector('.mark');
if(v){if(!existing){const m=document.createElement('div');
m.className='mark mark--'+v.toLowerCase();m.innerHTML=markSVG(v);cell.appendChild(m)}
cell.disabled=true}else{if(existing)existing.remove();
cell.disabled=state.over||state.thinking||state.turn!==state.human}
const isWin=!!(state.line&&state.line.includes(i));
cell.classList.toggle('is-winning',isWin);
cell.classList.toggle('is-winning-x',isWin&&state.winner==='X')}
function render(){for(let i=0;i<9;i++)renderCell(i);
if(state.over){if(state.winner==='X'){statusText.textContent='Umeshinda';indicator.className='status__indicator'}
else if(state.winner==='O'){statusText.textContent='AI ameshinda';indicator.className='status__indicator is-o'}
else{statusText.textContent='Sare';indicator.className='status__indicator'}}
else if(state.thinking){statusText.textContent='AI anafikiri…';indicator.className='status__indicator is-o is-thinking'}
else{statusText.textContent=state.turn===state.human?'Zamu yako':'Zamu ya AI';
indicator.className='status__indicator'+(state.turn===state.ai?' is-o':'')}
scoreX.textContent=state.scores.X;scoreO.textContent=state.scores.O;scoreD.textContent=state.scores.D}
function onCell(i){if(state.over||state.thinking)return;if(state.board[i]!==null)return;
if(state.turn!==state.human)return;state.board[i]=state.human;renderCell(i);
const r=checkWinner(state.board);if(r){endGame(r);return}
state.turn=state.ai;state.thinking=true;render();
setTimeout(aiMove,380+Math.random()*340)}
function aiMove(){if(!state.thinking)return;const m=chooseAIMove();
if(m===null){state.thinking=false;render();return}
state.board[m]=state.ai;renderCell(m);state.thinking=false;
const r=checkWinner(state.board);if(r){endGame(r)}else{state.turn=state.human;render()}}
function chooseAIMove(){const empty=state.board.map((v,i)=>v===null?i:-1).filter(i=>i>=0);
if(!empty.length)return null;const L=state.level;
if(L===0)return empty[Math.floor(Math.random()*empty.length)];
if(L===1){const win=findImmediate(state.board,state.ai);if(win!==null)return win;
if(Math.random()>0.15){const block=findImmediate(state.board,state.human);
if(block!==null)return block}if(state.board[4]===null)return 4;
if(Math.random()>0.2){const corners=[0,2,6,8].filter(i=>state.board[i]===null);
if(corners.length)return corners[Math.floor(Math.random()*corners.length)]}
return empty[Math.floor(Math.random()*empty.length)]}
if(L===2){if(Math.random()<0.10)return empty[Math.floor(Math.random()*empty.length)];
return minimaxMove(state.board,state.ai,4)}
return minimaxMove(state.board,state.ai,9)}
function findImmediate(board,player){for(const line of WIN_LINES){
const cells=[board[line[0]],board[line[1]],board[line[2]]];
const c=cells.filter(v=>v===player).length;const e=cells.filter(v=>v===null).length;
if(c===2&&e===1)return line[cells.indexOf(null)]}return null}
function minimaxMove(board,player,maxDepth){let best=-Infinity,moves=[];
for(let i=0;i<9;i++){if(board[i]!==null)continue;board[i]=player;
const s=minimax(board,player==='O'?'X':'O',0,maxDepth,-Infinity,Infinity);
board[i]=null;if(s>best){best=s;moves=[i]}else if(s===best){moves.push(i)}}
return moves[Math.floor(Math.random()*moves.length)]}
function minimax(board,current,depth,maxDepth,alpha,beta){const r=checkWinner(board);
if(r){if(r.winner==='O')return 10-depth;if(r.winner==='X')return depth-10;return 0}
if(depth>=maxDepth)return 0;const isMax=current==='O';let best=isMax?-Infinity:Infinity;
for(let i=0;i<9;i++){if(board[i]!==null)continue;board[i]=current;
const s=minimax(board,current==='O'?'X':'O',depth+1,maxDepth,alpha,beta);board[i]=null;
if(isMax){best=Math.max(best,s);alpha=Math.max(alpha,s)}
else{best=Math.min(best,s);beta=Math.min(beta,s)}if(beta<=alpha)break}return best}
function checkWinner(board){for(const line of WIN_LINES){const [a,b,c]=line;
if(board[a]&&board[a]===board[b]&&board[a]===board[c])return{winner:board[a],line}}
if(board.every(v=>v!==null))return{winner:'D',line:null};return null}
function endGame(r){state.over=true;state.winner=r.winner;state.line=r.line;
if(r.winner==='X')state.scores.X++;else if(r.winner==='O')state.scores.O++;
else state.scores.D++;render();
if(r.line){setTimeout(()=>drawWinningLine(r.line,r.winner),220);
setTimeout(()=>showModal(r.winner),950)}else{setTimeout(()=>showModal(r.winner),400)}}
function showModal(winner){const title=$('modal-title');const sub=$('modal-sub');
if(winner==='X'){title.textContent='Umeshinda!';title.className='modal__title is-win';
sub.textContent='Hongera! Cheza tena?'}
else if(winner==='O'){title.textContent='AI ameshinda';title.className='modal__title is-o';
sub.textContent='Jaribu tena!'}else{title.textContent='Sare';
title.className='modal__title';sub.textContent='Mchezo umekwisha sare. Cheza tena?'}
modal.hidden=false;void modal.offsetWidth;modal.classList.add('is-open');
setTimeout(()=>$('modal-retry').focus(),80)}
function hideModal(){modal.classList.remove('is-open');
setTimeout(()=>{modal.hidden=true},350)}
function drawWinningLine(line,winner){const rect=boardEl.getBoundingClientRect();
const s=boardEl.children[line[0]].getBoundingClientRect();
const e=boardEl.children[line[2]].getBoundingClientRect();
const x1=s.left+s.width/2-rect.left;const y1=s.top+s.height/2-rect.top;
const x2=e.left+e.width/2-rect.left;const y2=e.top+e.height/2-rect.top;
const len=Math.hypot(x2-x1,y2-y1);const ang=Math.atan2(y2-y1,x2-x1);
const el=document.createElement('div');
el.className='winning-line'+(winner==='X'?' is-x':'');
el.style.left=x1+'px';el.style.top=y1+'px';el.style.width=len+'px';
el.style.transform='translateY(-50%) rotate('+ang+'rad) scaleX(0)';
el.style.transition='transform .55s cubic-bezier(0.65,0,0.35,1)';
boardEl.appendChild(el);
requestAnimationFrame(()=>requestAnimationFrame(()=>{
el.style.transform='translateY(-50%) rotate('+ang+'rad) scaleX(1)'}))}
function resetBoard(){hideModal();state.board=Array(9).fill(null);
state.turn=state.human;state.over=false;state.winner=null;state.line=null;
state.thinking=false;const wl=boardEl.querySelector('.winning-line');
if(wl)wl.remove();render()}
$('reset').addEventListener('click',resetBoard);
$('modal-retry').addEventListener('click',resetBoard);
$('modal-backdrop').addEventListener('click',resetBoard);
document.addEventListener('keydown',(e)=>{
if(!modal.classList.contains('is-open'))return;
if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();resetBoard()}});
buildBoard();buildLevels();render();
</script></body></html>`;

// ═══════════════════════════════════════════════════════════
// 🎴 GAME 2: MEMORY MATCH
// ═══════════════════════════════════════════════════════════
const MEMORY_HTML = `<!DOCTYPE html>
<html lang="sw"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Memory Match</title>
<style>${SHARED_CSS}
.board{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px}
.tile{aspect-ratio:1;position:relative;cursor:pointer;border:none;
  background:transparent;padding:0;perspective:600px;font-family:inherit}
.tile__inner{position:relative;width:100%;height:100%;
  transition:transform .45s cubic-bezier(.4,0,.2,1);transform-style:preserve-3d}
.tile.is-flipped .tile__inner,.tile.is-matched .tile__inner{transform:rotateY(180deg)}
.tile__face{position:absolute;inset:0;border-radius:8px;
  display:flex;align-items:center;justify-content:center;
  backface-visibility:hidden;-webkit-backface-visibility:hidden;
  font-size:32px;user-select:none}
.tile__back{background:var(--cell-bg);border:1px solid var(--line-strong);
  color:var(--muted);font-size:20px;font-weight:600}
.tile__front{background:var(--card-2);border:1px solid var(--accent-2);
  transform:rotateY(180deg)}
.tile.is-matched .tile__front{background:rgba(0,168,132,.15);
  border-color:var(--accent);animation:matchPop .4s ease}
@keyframes matchPop{0%{transform:rotateY(180deg) scale(1)}
  50%{transform:rotateY(180deg) scale(1.12)}100%{transform:rotateY(180deg) scale(1)}}
.tile:not(.is-matched):not(.is-flipped):hover .tile__back{
  border-color:var(--ink-soft);color:var(--ink-soft)}
.progress{width:100%;height:4px;background:var(--line);border-radius:2px;
  margin-bottom:16px;overflow:hidden}
.progress__fill{height:100%;width:0%;
  background:linear-gradient(90deg,var(--accent),var(--accent-2));
  transition:width .4s ease;border-radius:2px}
</style></head><body>
<main class="stage"><div class="card">
<div class="header"><div class="header__title">Memory Match</div>
<div class="header__sub">Kumbuka kadi</div></div>
<div class="status" aria-live="polite">
<div class="status__turn"><span class="status__indicator" id="indicator"></span>
<span id="status-text">Gusa kadi</span></div>
<div class="status__score"><span>Hatua<b id="stat-moves">0</b></span>
<span>Jozi<b id="stat-pairs">0/8</b></span></div></div>
<div class="progress"><div class="progress__fill" id="progress-fill"></div></div>
<div class="board" id="board" role="grid"></div>
<div style="text-align:center"><button class="btn" id="reset">Anzisha upya</button></div>
</div></main>
<div class="modal" id="modal" hidden>
<div class="modal__backdrop" id="modal-backdrop"></div>
<div class="modal__card" role="dialog">
<h2 class="modal__title is-win" id="modal-title">Hongera!</h2>
<p class="modal__sub" id="modal-sub">Umekamilisha mchezo.</p>
<button class="modal__retry" id="modal-retry">Cheza tena</button>
</div></div>
<script>
const state={deck:[],flipped:[],matched:0,moves:0,lock:false,
startedAt:0,elapsed:0,timerId:null,totalPairs:8};
const ICONS=['🍕','🍔','🍟','🌮','🍣','🍜','🍩','🍪','🍦','🍫','🍿','🥗','🍎','🍇','🥝','🍑'];
const $=id=>document.getElementById(id);
const boardEl=$('board'),statusText=$('status-text'),indicator=$('indicator');
const statMoves=$('stat-moves'),statPairs=$('stat-pairs');
const progressFill=$('progress-fill'),modal=$('modal');
function shuffle(arr){const a=arr.slice();
for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));
[a[i],a[j]]=[a[j],a[i]]}return a}
function buildDeck(){const pairs=ICONS.slice(0,state.totalPairs);
const deck=[];pairs.forEach((icon,i)=>{deck.push({id:i,icon,matched:false});
deck.push({id:i,icon,matched:false})});return shuffle(deck)}
function buildBoard(){boardEl.innerHTML='';state.deck.forEach((card,idx)=>{
const btn=document.createElement('button');btn.className='tile';
btn.dataset.idx=idx;btn.innerHTML='<div class="tile__inner">'+
'<div class="tile__face tile__back">?</div>'+
'<div class="tile__face tile__front">'+card.icon+'</div></div>';
btn.addEventListener('click',()=>onTileClick(idx));boardEl.appendChild(btn)})}
function onTileClick(idx){if(state.lock)return;if(state.deck[idx].matched)return;
if(state.flipped.includes(idx))return;if(state.flipped.length>=2)return;
const tile=boardEl.children[idx];tile.classList.add('is-flipped');
tile.disabled=true;state.flipped.push(idx);
if(state.flipped.length===2){state.moves++;statMoves.textContent=state.moves;
checkMatch()}}
function checkMatch(){const [a,b]=state.flipped;const cardA=state.deck[a];
const cardB=state.deck[b];
if(cardA.id===cardB.id){cardA.matched=true;cardB.matched=true;
state.matched++;statPairs.textContent=state.matched+'/'+state.totalPairs;
setTimeout(()=>{boardEl.children[a].classList.add('is-matched');
boardEl.children[b].classList.add('is-matched');
boardEl.children[a].classList.remove('is-flipped');
boardEl.children[b].classList.remove('is-flipped');state.flipped=[];
const progress=(state.matched/state.totalPairs)*100;
progressFill.style.width=progress+'%';
if(state.matched===state.totalPairs)endGame()},350)}
else{state.lock=true;setTimeout(()=>{
boardEl.children[a].classList.remove('is-flipped');
boardEl.children[b].classList.remove('is-flipped');
boardEl.children[a].disabled=false;boardEl.children[b].disabled=false;
state.flipped=[];state.lock=false},850)}}
function startTimer(){state.startedAt=Date.now();state.timerId=setInterval(()=>{
state.elapsed=Math.floor((Date.now()-state.startedAt)/1000)},1000)}
function stopTimer(){if(state.timerId){clearInterval(state.timerId);state.timerId=null}
state.elapsed=Math.floor((Date.now()-state.startedAt)/1000)}
function endGame(){stopTimer();state.lock=true;
statusText.textContent='Umekamilisha!';
indicator.className='status__indicator is-thinking';
let stars=1;if(state.moves<=14)stars=3;else if(state.moves<=20)stars=2;
$('modal-title').textContent='Hongera! ⭐'.repeat(stars);
$('modal-sub').textContent='Hatua: '+state.moves+' • Muda: '+state.elapsed+'s';
setTimeout(()=>showModal(),600)}
function showModal(){modal.hidden=false;void modal.offsetWidth;
modal.classList.add('is-open');setTimeout(()=>$('modal-retry').focus(),80)}
function hideModal(){modal.classList.remove('is-open');
setTimeout(()=>{modal.hidden=true},350)}
function resetGame(){hideModal();stopTimer();state.deck=buildDeck();
state.flipped=[];state.matched=0;state.moves=0;state.lock=false;state.elapsed=0;
statMoves.textContent='0';statPairs.textContent='0/'+state.totalPairs;
progressFill.style.width='0%';statusText.textContent='Gusa kadi';
indicator.className='status__indicator';buildBoard();startTimer()}
$('reset').addEventListener('click',resetGame);
$('modal-retry').addEventListener('click',resetGame);
$('modal-backdrop').addEventListener('click',hideModal);
resetGame();
</script></body></html>`;

// ═══════════════════════════════════════════════════════════
// ⚡ GAME 3: REACTION SPEED
// ═══════════════════════════════════════════════════════════
const REACTION_HTML = `<!DOCTYPE html>
<html lang="sw"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Reaction Speed</title>
<style>${SHARED_CSS}
.area{width:100%;aspect-ratio:1;background:var(--cell-bg);
  border:1px solid var(--line-strong);border-radius:12px;
  display:flex;align-items:center;justify-content:center;
  cursor:pointer;font-size:32px;font-weight:700;
  transition:background .15s ease;user-select:none;margin-bottom:16px;
  text-align:center;padding:20px}
.area.waiting{background:#8b1a1a;color:#fff}
.area.ready{background:var(--accent);color:#0b141a}
.area.result{background:var(--card-2);color:var(--accent)}
.area.result.good{color:var(--accent)}
.area.result.bad{color:var(--danger)}
.best{font-size:13px;color:var(--muted);text-align:center;margin-bottom:8px}
.best b{color:var(--accent);font-size:16px}
.stats-row{display:flex;justify-content:space-between;
  font-size:12px;color:var(--muted);margin-bottom:16px}
.stats-row b{color:var(--ink)}
</style></head><body>
<main class="stage"><div class="card">
<div class="header"><div class="header__title">Reaction Speed</div>
<div class="header__sub">Bofya rangi ikibadilika</div></div>
<div class="stats-row">
<span>Jaribio <b id="attempts">0</b></span>
<span>Bora <b id="best">—</b></span>
</div>
<div class="area waiting" id="area">Gusa Kuanza</div>
<div style="text-align:center"><button class="btn" id="reset">Anzisha upya</button></div>
</div></main>
<script>
const area=document.getElementById('area');
const bestEl=document.getElementById('best');
const attemptsEl=document.getElementById('attempts');
let state='idle',startTime=0,timer=null,best=null,attempts=0;
function start(){if(state==='waiting')return;state='waiting';
area.className='area waiting';area.textContent='Subiri...';
const delay=1500+Math.random()*3500;timer=setTimeout(()=>{
state='ready';area.className='area ready';area.textContent='GUSA!';
startTime=performance.now()},delay)}
function click(){if(state==='idle'||state==='result'){start();return}
if(state==='waiting'){clearTimeout(timer);state='result';
area.className='area result bad';area.textContent='Mapema sana! ⚠️';
attempts++;attemptsEl.textContent=attempts;return}
if(state==='ready'){const ms=Math.round(performance.now()-startTime);
state='result';area.className='area result good';
area.textContent=ms+' ms';attempts++;attemptsEl.textContent=attempts;
if(!best||ms<best){best=ms;bestEl.textContent=best+' ms'}}}
area.addEventListener('click',click);
document.getElementById('reset').addEventListener('click',()=>{
clearTimeout(timer);state='idle';area.className='area waiting';
area.textContent='Gusa Kuanza'});
</script></body></html>`;

// ═══════════════════════════════════════════════════════════
// 🔢 GAME 4: 2048 PUZZLE
// ═══════════════════════════════════════════════════════════
const G2048_HTML = `<!DOCTYPE html>
<html lang="sw"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>2048</title>
<style>${SHARED_CSS}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;
  background:var(--cell-bg);border-radius:8px;padding:8px;
  aspect-ratio:1;margin-bottom:16px}
.cell{background:var(--line-strong);border-radius:6px;
  display:flex;align-items:center;justify-content:center;
  font-size:24px;font-weight:700;color:var(--ink);
  transition:all .15s ease;user-select:none;min-width:0;min-height:0}
.cell[data-v="2"]{background:#3a4a52;color:#e9edef;font-size:26px}
.cell[data-v="4"]{background:#4a5a62;color:#e9edef;font-size:26px}
.cell[data-v="8"]{background:#00a884;color:#0b141a;font-size:24px}
.cell[data-v="16"]{background:#00b899;color:#0b141a;font-size:24px}
.cell[data-v="32"]{background:#00c8a8;color:#0b141a;font-size:22px}
.cell[data-v="64"]{background:#00d8b8;color:#0b141a;font-size:22px}
.cell[data-v="128"]{background:#f0b429;color:#0b141a;font-size:20px}
.cell[data-v="256"]{background:#f0b429;color:#0b141a;font-size:20px;
  box-shadow:0 0 20px rgba(240,180,41,.4)}
.cell[data-v="512"]{background:#f0b429;color:#0b141a;font-size:20px;
  box-shadow:0 0 30px rgba(240,180,41,.6)}
.cell[data-v="1024"]{background:#f15c6d;color:#fff;font-size:18px;
  box-shadow:0 0 30px rgba(241,92,109,.5)}
.cell[data-v="2048"]{background:#f15c6d;color:#fff;font-size:18px;
  box-shadow:0 0 40px rgba(241,92,109,.8)}
.controls{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;
  margin-bottom:16px;max-width:200px;margin-left:auto;margin-right:auto}
.ctrl{background:var(--cell-bg);border:1px solid var(--line-strong);
  border-radius:8px;padding:12px;color:var(--accent);font-size:20px;
  cursor:pointer;font-family:inherit;transition:all .15s ease}
.ctrl:hover{background:var(--line);border-color:var(--accent)}
.ctrl:active{transform:scale(.95)}
.score-row{display:flex;justify-content:space-between;margin-bottom:14px;
  font-size:12px;color:var(--muted)}
.score-row b{color:var(--ink);font-size:16px;display:block;margin-top:2px}
</style></head><body>
<main class="stage"><div class="card">
<div class="header"><div class="header__title">2048</div>
<div class="header__sub">Unganisha namba</div></div>
<div class="score-row">
<div>Alama<b id="score">0</b></div>
<div>Bora<b id="best">0</b></div>
</div>
<div class="grid" id="grid"></div>
<div class="controls">
<button class="ctrl" data-dir="up">▲</button>
<button class="ctrl" data-dir="left">◀</button>
<button class="ctrl" data-dir="down">▼</button>
<button class="ctrl" data-dir="right">▶</button>
<button class="ctrl" id="reset" style="grid-column:span 1">🔄</button>
</div>
</div></main>
<script>
const state={grid:[],score:0,best:0,over:false};
const gridEl=document.getElementById('grid');
const scoreEl=document.getElementById('score');
const bestEl=document.getElementById('best');
function init(){state.grid=Array(4).fill(null).map(()=>Array(4).fill(0));
state.score=0;state.over=false;addRandom();addRandom();render()}
function addRandom(){const empty=[];
for(let r=0;r<4;r++)for(let c=0;c<4;c++)
if(state.grid[r][c]===0)empty.push([r,c]);
if(!empty.length)return;const [r,c]=empty[Math.floor(Math.random()*empty.length)];
state.grid[r][c]=Math.random()<0.9?2:4}
function render(){gridEl.innerHTML='';
for(let r=0;r<4;r++)for(let c=0;c<4;c++){
const cell=document.createElement('div');cell.className='cell';
const v=state.grid[r][c];if(v)cell.dataset.v=v;cell.textContent=v||'';
gridEl.appendChild(cell)}
scoreEl.textContent=state.score;bestEl.textContent=state.best}
function slide(row){const filtered=row.filter(v=>v!==0);
const merged=[];let score=0;
for(let i=0;i<filtered.length;i++){if(filtered[i]===filtered[i+1]){
merged.push(filtered[i]*2);score+=filtered[i]*2;i++}else{merged.push(filtered[i])}}
while(merged.length<4)merged.push(0);return{row:merged,score}}
function move(dir){if(state.over)return;let moved=false;let totalScore=0;
const g=state.grid;
if(dir==='left'){for(let r=0;r<4;r++){
const {row,score}=slide(g[r]);if(JSON.stringify(row)!==JSON.stringify(g[r]))moved=true;
g[r]=row;totalScore+=score}}
else if(dir==='right'){for(let r=0;r<4;r++){
const {row,score}=slide(g[r].slice().reverse());const rev=row.reverse();
if(JSON.stringify(rev)!==JSON.stringify(g[r]))moved=true;
g[r]=rev;totalScore+=score}}
else if(dir==='up'){for(let c=0;c<4;c++){
const col=[g[0][c],g[1][c],g[2][c],g[3][c]];
const {row,score}=slide(col);
for(let r=0;r<4;r++){if(g[r][c]!==row[r])moved=true;g[r][c]=row[r]}
totalScore+=score}}
else if(dir==='down'){for(let c=0;c<4;c++){
const col=[g[3][c],g[2][c],g[1][c],g[0][c]];
const {row,score}=slide(col);const rev=row.reverse();
for(let r=0;r<4;r++){if(g[r][c]!==rev[r])moved=true;g[r][c]=rev[r]}
totalScore+=score}}
if(moved){state.score+=totalScore;addRandom();render();
if(!canMove()){state.over=true;
setTimeout(()=>{alert('Mchezo umekwisha! Alama: '+state.score)},300)}}}
function canMove(){for(let r=0;r<4;r++)for(let c=0;c<4;c++){
if(state.grid[r][c]===0)return true;
if(c<3&&state.grid[r][c]===state.grid[r][c+1])return true;
if(r<3&&state.grid[r][c]===state.grid[r+1][c])return true}return false}
document.querySelectorAll('.ctrl[data-dir]').forEach(btn=>{
btn.addEventListener('click',()=>move(btn.dataset.dir))});
document.getElementById('reset').addEventListener('click',init);
document.addEventListener('keydown',(e)=>{
const map={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'};
if(map[e.key]){e.preventDefault();move(map[e.key])}});
init();
</script></body></html>`;

// ═══════════════════════════════════════════════════════════
// ✊ GAME 5: ROCK PAPER SCISSORS
// ═══════════════════════════════════════════════════════════
const RPS_HTML = `<!DOCTYPE html>
<html lang="sw"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Rock Paper Scissors</title>
<style>${SHARED_CSS}
.arena{display:grid;grid-template-columns:1fr 1fr;gap:16px;
  margin-bottom:20px;align-items:center;justify-items:center}
.choice{font-size:72px;line-height:1;transition:all .3s ease;
  filter:drop-shadow(0 4px 12px rgba(0,168,132,.3))}
.choice.win{animation:winPop .6s ease}
@keyframes winPop{0%{transform:scale(1)}50%{transform:scale(1.3)}100%{transform:scale(1)}}
.vs{font-size:14px;color:var(--muted);text-transform:uppercase;
  letter-spacing:.1em;grid-column:span 2;text-align:center}
.result-box{background:var(--cell-bg);border:1px solid var(--line-strong);
  border-radius:12px;padding:20px;text-align:center;margin-bottom:16px}
.result-box.win{border-color:var(--accent);background:rgba(0,168,132,.1)}
.result-box.lose{border-color:var(--danger);background:rgba(241,92,109,.1)}
.result-box.draw{border-color:var(--warning);background:rgba(240,180,41,.1)}
.result-box__title{font-size:22px;font-weight:700;margin-bottom:4px}
.result-box.win .result-box__title{color:var(--accent)}
.result-box.lose .result-box__title{color:var(--danger)}
.result-box.draw .result-box__title{color:var(--warning)}
.result-box__sub{font-size:13px;color:var(--muted)}
.btns{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:16px}
.rps-btn{background:var(--cell-bg);border:1px solid var(--line-strong);
  border-radius:12px;padding:16px 8px;cursor:pointer;font-family:inherit;
  font-size:32px;transition:all .15s ease;color:var(--ink)}
.rps-btn:hover{border-color:var(--accent);background:var(--line)}
.rps-btn:active{transform:scale(.95)}
.scores{display:flex;justify-content:space-around;font-size:12px;
  color:var(--muted);margin-bottom:12px}
.scores b{color:var(--ink);font-size:16px;display:block;margin-top:2px;text-align:center}
</style></head><body>
<main class="stage"><div class="card">
<div class="header"><div class="header__title">Rock Paper Scissors</div>
<div class="header__sub">Dhidi ya AI</div></div>
<div class="scores">
<div>Wewe<b id="score-you">0</b></div>
<div>AI<b id="score-ai">0</b></div>
<div>Sare<b id="score-draw">0</b></div>
</div>
<div class="arena">
<div class="choice" id="choice-you">❔</div>
<div class="choice" id="choice-ai">❔</div>
<div class="vs">vs</div>
</div>
<div class="result-box" id="result-box">
<div class="result-box__title" id="result-title">Chagua move</div>
<div class="result-box__sub" id="result-sub">Bofya moja ya chaguo hapa chini</div>
</div>
<div class="btns">
<button class="rps-btn" data-choice="rock">🪨</button>
<button class="rps-btn" data-choice="paper">📄</button>
<button class="rps-btn" data-choice="scissors">✂️</button>
</div>
<div style="text-align:center"><button class="btn" id="reset">Anzisha upya</button></div>
</div></main>
<script>
const state={scores:{you:0,ai:0,draw:0},animating:false};
const $=id=>document.getElementById(id);
const emoji={rock:'🪨',paper:'📄',scissors:'✂️'};
function play(userChoice){if(state.animating)return;
state.animating=true;
const choices=['rock','paper','scissors'];
const ai=choices[Math.floor(Math.random()*3)];
const cy=$('choice-you'),ca=$('choice-ai');
cy.textContent=emoji[userChoice];ca.textContent=emoji[ai];
let result;
if(userChoice===ai)result='draw';
else if((userChoice==='rock'&&ai==='scissors')||
(userChoice==='paper'&&ai==='rock')||
(userChoice==='scissors'&&ai==='paper'))result='win';
else result='lose';
if(result==='win'){state.scores.you++;cy.classList.add('win')}
else if(result==='lose'){state.scores.ai++;ca.classList.add('win')}
else state.scores.draw++;
$('score-you').textContent=state.scores.you;
$('score-ai').textContent=state.scores.ai;
$('score-draw').textContent=state.scores.draw;
const box=$('result-box');
box.className='result-box '+result;
const titles={win:'🏆 Umeshinda!',lose:'😢 Umefungwa!',draw:'🤝 Sare!'};
$('result-title').textContent=titles[result];
$('result-sub').textContent='Wewe: '+userChoice+' • AI: '+ai;
setTimeout(()=>{cy.classList.remove('win');ca.classList.remove('win');
state.animating=false},700)}
document.querySelectorAll('.rps-btn').forEach(btn=>{
btn.addEventListener('click',()=>play(btn.dataset.choice))});
document.getElementById('reset').addEventListener('click',()=>{
state.scores={you:0,ai:0,draw:0};
$('score-you').textContent='0';$('score-ai').textContent='0';
$('score-draw').textContent='0';$('choice-you').textContent='❔';
$('choice-ai').textContent='❔';$('result-box').className='result-box';
$('result-title').textContent='Chagua move';
$('result-sub').textContent='Bofya moja ya chaguo hapa chini'});
</script></body></html>`;

// ═══════════════════════════════════════════════════════════
// 🎨 GAME 6: COLOR MATCH
// ═══════════════════════════════════════════════════════════
const COLOR_HTML = `<!DOCTYPE html>
<html lang="sw"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Color Match</title>
<style>${SHARED_CSS}
.color-display{width:100%;aspect-ratio:1.5;border-radius:16px;
  display:flex;align-items:center;justify-content:center;
  font-size:24px;font-weight:700;transition:background .3s ease;
  margin-bottom:16px;box-shadow:inset 0 -4px 0 rgba(0,0,0,.2)}
.color-name{font-size:12px;color:var(--muted);text-transform:uppercase;
  letter-spacing:.15em;margin-bottom:8px;text-align:center}
.options{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px}
.option{aspect-ratio:2;border-radius:10px;border:2px solid transparent;
  cursor:pointer;font-family:inherit;font-size:14px;font-weight:600;
  color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.5);
  transition:all .15s ease;text-transform:capitalize}
.option:hover{border-color:var(--ink);transform:scale(1.03)}
.option:active{transform:scale(.97)}
.option.correct{border-color:var(--accent);
  box-shadow:0 0 20px rgba(0,168,132,.8);animation:correctPulse .5s ease}
@keyframes correctPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
.option.wrong{border-color:var(--danger);opacity:.6;
  animation:wrongShake .4s ease}
@keyframes wrongShake{0%,100%{transform:translateX(0)}
  25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}
.stats-row{display:flex;justify-content:space-between;
  font-size:12px;color:var(--muted);margin-bottom:16px}
.stats-row b{color:var(--ink);font-size:16px;display:block;margin-top:2px}
.timer-bar{width:100%;height:4px;background:var(--line);border-radius:2px;
  overflow:hidden;margin-bottom:16px}
.timer-fill{height:100%;background:var(--accent);
  transition:width .1s linear;border-radius:2px}
</style></head><body>
<main class="stage"><div class="card">
<div class="header"><div class="header__title">Color Match</div>
<div class="header__sub">Chagua rangi sahihi</div></div>
<div class="stats-row">
<div>Alama<b id="score">0</b></div>
<div>Bora<b id="best">0</b></div>
<div>Muda<b id="time">—</b></div>
</div>
<div class="timer-bar"><div class="timer-fill" id="timer-fill"></div></div>
<div class="color-name" id="color-name">Chagua rangi hii</div>
<div class="color-display" id="color-display"></div>
<div class="options" id="options"></div>
<div style="text-align:center"><button class="btn" id="start">Anza</button></div>
</div></main>
<script>
const COLORS=[
{name:'nyekundu',hex:'#e74c3c',rgb:'#e74c3c'},
{name:'bluu',hex:'#3498db'},
{name:'kijani',hex:'#2ecc71'},
{name:'njano',hex:'#f1c40f'},
{name:'zambarau',hex:'#9b59b6'},
{name:'chungwa',hex:'#e67e22'},
{name:'pink',hex:'#fd79a8'},
{name:'turquoise',hex:'#1abc9c'},
{name:'kahawia',hex:'#8b4513'},
{name:'kijivu',hex:'#7f8c8d'},
{name:'dhahabu',hex:'#f39c12'},
{name:'azuri',hex:'#2980b9'}
];
const state={playing:false,score:0,best:0,timeLeft:60,
currentColor:null,timer:null,startTime:0};
const $=id=>document.getElementById(id);
function shuffle(arr){const a=arr.slice();
for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));
[a[i],a[j]]=[a[j],a[i]]}return a}
function newRound(){if(!state.playing)return;
const color=COLORS[Math.floor(Math.random()*COLORS.length)];
state.currentColor=color;
$('color-display').style.background=color.hex;
$('color-display').textContent='';
$('color-name').textContent='Chagua: '+color.name.toUpperCase();
const others=COLORS.filter(c=>c.name!==color.name);
const wrong=shuffle(others).slice(0,3);
const options=shuffle([color,...wrong]);
const optsEl=$('options');optsEl.innerHTML='';
options.forEach(opt=>{const btn=document.createElement('button');
btn.className='option';btn.textContent=opt.name;
btn.style.background=opt.hex;
btn.addEventListener('click',()=>onChoice(opt,btn));
optsEl.appendChild(btn)})}
function onChoice(opt,btn){if(!state.playing)return;
if(opt.name===state.currentColor.name){state.score+=10;
$('score').textContent=state.score;btn.classList.add('correct');
setTimeout(()=>newRound(),400)}
else{state.score=Math.max(0,state.score-5);
$('score').textContent=state.score;btn.classList.add('wrong');
setTimeout(()=>{btn.classList.remove('wrong')},400)}}
function startGame(){state.playing=true;state.score=0;state.timeLeft=60;
state.startTime=Date.now();$('score').textContent='0';
$('start').textContent='Inaendelea...';$('start').disabled=true;
newRound();
state.timer=setInterval(()=>{const elapsed=(Date.now()-state.startTime)/1000;
state.timeLeft=Math.max(0,60-elapsed);
$('time').textContent=Math.ceil(state.timeLeft)+'s';
const pct=(state.timeLeft/60)*100;
$('timer-fill').style.width=pct+'%';
if(state.timeLeft<=0)endGame()},100)}
function endGame(){state.playing=false;clearInterval(state.timer);
if(state.score>state.best){state.best=state.score;$('best').textContent=state.best}
$('color-display').style.background='var(--cell-bg)';
$('color-display').textContent='Mchezo umekwisha!';
$('color-name').textContent='Alama: '+state.score;
$('options').innerHTML='';
$('start').textContent='Cheza tena';$('start').disabled=false}
$('start').addEventListener('click',startGame);
</script></body></html>`;

// ═══════════════════════════════════════════════════════════
// 📦 REGISTRY - All games
// ═══════════════════════════════════════════════════════════
const GAMES_REGISTRY = {
    tictactoe: { name: '🎯 Tic Tac Toe', html: TTT_HTML, desc: 'AI inayofikiri' },
    memory: { name: '🎴 Memory Match', html: MEMORY_HTML, desc: 'Kumbuka kadi' },
    reaction: { name: '⚡ Reaction Speed', html: REACTION_HTML, desc: 'Pima kasi yako' },
    '2048': { name: '🔢 2048 Puzzle', html: G2048_HTML, desc: 'Unganisha namba' },
    rps: { name: '✊ Rock Paper Scissors', html: RPS_HTML, desc: 'Dhidi ya AI' },
    color: { name: '🎨 Color Match', html: COLOR_HTML, desc: 'Chagua rangi' },
};

// ═══════════════════════════════════════════════════════════
// 🚀 SEND RICH HTML WIDGET
// ═══════════════════════════════════════════════════════════
async function sendGameWidget(sock, chatId, message, gameKey) {
    const game = GAMES_REGISTRY[gameKey];
    if (!game) throw new Error(`Game "${gameKey}" haipo`);

    const data = {
        response_id: `Game${Date.now()}Nixel${crypto.randomBytes(4).toString('hex')}`,
        sections: [
            {
                __typename: "GenAIUnifiedResponseSection",
                view_model: {
                    __typename: "GenAISingleLayoutViewModel",
                    primitive: {
                        __typename: "GenAIBotProgressStatusPrimitive",
                        title: `${game.name}:*Click Me*`,
                        is_in_progress: true
                    }
                }
            }
        ],
        embedded_screens: [
            {
                title: game.name,
                content: [
                    {
                        __typename: "FOAIDNixelButtonSheets",
                        tabs: [
                            {
                                id: "tab_0",
                                tab_header: "Mchezo",
                                sections: [
                                    {
                                        __typename: "GenAIUnifiedResponseSection",
                                        view_model: {
                                            __typename: "GenAISingleLayoutViewModel",
                                            primitive: {
                                                __typename: "GenAIaeacdsnwHtmlPrimitive",
                                                payload: game.html,
                                                url: "https://example.com",
                                                trusted_sources: ["example.com"]
                                            }
                                        }
                                    }
                                ],
                                step_entries: []
                            }
                        ]
                    }
                ]
            }
        ]
    };

    await sock.relayMessage(
        chatId,
        {
            messageContextInfo: {
                deviceListMetadata: {},
                deviceListMetadataVersion: 2,
                botMetadata: {
                    messageDisclaimerText: "",
                    richResponseSourcesMetadata: {}
                }
            },
            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        messageType: 1,
                        unifiedResponse: {
                            data: Buffer.from(JSON.stringify(data)).toString('base64')
                        },
                        contextInfo: {
                            forwardingScore: 1,
                            isForwarded: true,
                            forwardedAiBotMessageInfo: { botJid: "0@bot" },
                            forwardOrigin: 4
                        }
                    }
                }
            }
        },
        {
            messageId: await sock.generateMessageTag()
        }
    );
}

// ═══════════════════════════════════════════════════════════
// 🎮 MAIN COMMAND
// ═══════════════════════════════════════════════════════════
async function gamesCommand(sock, chatId, message, args) {
    const parts = String(args || '').trim().split(/\s+/).filter(Boolean);
    const sub = parts[0]?.toLowerCase();

    try {
        // No sub → menu
        if (!sub || sub === 'menu' || sub === 'help') {
            const gameList = Object.entries(GAMES_REGISTRY)
                .map(([key, g], i) => `${i + 1}. ${g.name}\n   _${g.desc}_`)
                .join('\n\n');

            return sock.sendMessage(chatId, {
                text: `🎮 *GAME HUB* 🎮\n\n` +
                      `Chagua mchezo:\n\n${gameList}\n\n` +
                      `📌 *Matumizi:*\n` +
                      `• .game <jina>\n` +
                      `• .game menu\n\n` +
                      `Mfano:\n` +
                      `• .game tictactoe\n` +
                      `• .game memory\n` +
                      `• .game 2048`
            }, { quoted: message });
        }

        // Menu shortcuts
        const aliases = {
            'ttt': 'tictactoe', 'tictac': 'tictactoe', 'tic': 'tictactoe',
            'mem': 'memory', 'match': 'memory',
            'react': 'reaction', 'speed': 'reaction',
            '2048': '2048', 'number': '2048',
            'rps': 'rps', 'rock': 'rps', 'scissors': 'rps',
            'color': 'color', 'colormatch': 'color',
        };

        const gameKey = aliases[sub] || sub;

        if (!GAMES_REGISTRY[gameKey]) {
            return sock.sendMessage(chatId, {
                text: `❌ Game *${sub}* haipo.\n\nTumia *.game* kupata menu.`
            }, { quoted: message });
        }

        await sendGameWidget(sock, chatId, message, gameKey);

    } catch (err) {
        console.error('[games] Error:', err);
        return sock.sendMessage(chatId, {
            text: `❌ Hitilafu: ${err.message?.substring(0, 100)}`
        }, { quoted: message });
    }
}

// ═══════════════════════════════════════════════════════════
// EXPORTS
// ═══════════════════════════════════════════════════════════
module.exports = gamesCommand;
module.exports.name = 'game';
module.exports.aliases = ['games', 'mchezo', 'cheza'];
module.exports.category = 'fun';
module.exports.desc = '6 interactive HTML games';
module.exports.description = module.exports.desc;
module.exports.execute = gamesCommand;
module.exports.GAMES_REGISTRY = GAMES_REGISTRY;
module.exports.sendGameWidget = sendGameWidget;