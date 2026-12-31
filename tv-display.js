/* Read-only standalone receiver. Local preview adapter for testing; a separate-device
   transport can deliver the same versioned snapshot packets without changing scoring. */
const tvParams=new URLSearchParams(location.search),tvCastMode=tvParams.get('cast')==='1';let tvPair=tvParams.get('pair')==='1'?1:0;
const tvKey='fmduckpin_tv_preview_v1_'+tvPair,tvEl=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let tvData=null,tvKeyLast='',tvLast=0,tvPage=0,tvRecapPage=0,tvRecapKey='',tvEventToken='',tvSound=false,tvDemoMode=false,tvWake=null,tvEventTimer=null,tvPlaySequence=0;
function tvLaneLabel(pair){return pair===0?'LANES 1 + 2':pair===1?'LANES 3 + 4':'LANES —'}
tvEl('tvPair').textContent=tvLaneLabel(tvCastMode?null:tvPair);if(tvCastMode){document.body.classList.add('cast-tv');tvEl('tvStatus').textContent='Waiting for Google Cast';tvEl('tvMain').innerHTML='<div class="tvWait"><h2>FORT McINTOSH</h2><p>Waiting for the scoring tablet to connect…</p></div>'}
function fmFlowWinner(s,g){const [a,b]=s.teams,tot=t=>g===0?t.total[0]+t.total[1]:t.total[g-1];if(g===0&&!s.teams.every(t=>t.done.every(Boolean))||g!==0&&!s.teams.every(t=>t.done[g-1]))return null;return tot(a)===tot(b)?-1:tot(a)>tot(b)?a.id:b.id}
function fmFlowWinnerText(s,g){const winner=fmFlowWinner(s,g);return winner===null?'Results pending':winner===-1?'Tie game':s.teams.find(t=>t.id===winner).name+' wins!'}
function tvResult(s,page){
 const g=s.game,win=fmFlowWinner(s,g);
 if(page===0)return '<div class="fmFlowWinner">'+esc(fmFlowWinnerText(s,g))+'</div><div class="fmFlowTeams">'+s.teams.map(t=>'<div class="fmFlowTeam '+(t.id===win?'fmWinner':'')+'"><div class="fmName">'+esc(t.name)+'</div><div class="fmTotal">'+t.total[g-1]+'</div><div class="fmCaption">Game '+g+' · Includes '+t.handicap+' handicap pins</div>'+(g===2?'<h3>Series: '+(t.total[0]+t.total[1])+'</h3><div class="fmCaption">Game 1: '+t.total[0]+' · Game 2: '+t.total[1]+'</div>':'')+'</div>').join('')+'</div>'+(g===2?'<div class="fmFlowWinner">Combined: '+esc(fmFlowWinnerText(s,0))+'</div><p>Game 1: '+esc(fmFlowWinnerText(s,1))+' · Game 2: '+esc(fmFlowWinnerText(s,2))+'</p>':'');
 const start=(page-1)*3;
 return '<div class="fmFlowList">'+s.teams.map(t=>'<div class="fmFlowTeam"><div class="fmName">'+esc(t.name)+'</div><table class="fmFlowTable"><thead><tr><th>Bowler</th><th>G1</th>'+(g===2?'<th>G2</th><th>Series*</th>':'')+'</tr></thead><tbody>'+[...t.players.slice(start,start+3),...(page===3&&t.guest?[t.guest]:[])].map(p=>{
 const score=x=>x.absent?x.score+' A':x.complete?x.score:'—';
 return '<tr><td>'+esc(p.name)+'</td><td>'+score(p.games[0])+'</td>'+(g===2?'<td>'+score(p.games[1])+'</td><td>'+ (p.games.every(x=>x.complete)?p.games[0].score+p.games[1].score:'—')+'</td>':'')+'</tr>'
 }).join('')+'</tbody></table></div>').join('')+'</div><p class="fmCaption">Bowlers '+(start+1)+'–'+(start+3)+' of 9 per team. A = absence credit, not personal pins. Guest scores do not count toward team totals.'+(g===2?' *Series includes credited absence scores where applicable.':'')+'</p>';
}
function tvRedraw(){
 if(!tvData)return;const s=tvData,g=s.game,players=s.teams.flatMap(t=>[...t.players,...(t.guest?[t.guest]:[])]),name=id=>players.find(p=>id!=null&&String(p.id)===String(id))?.name||'—';tvEl('tvMain').classList.toggle('tvLive',!s.recap);tvEl('tvDateGame').textContent=s.date+' · GAME '+g;
 if(s.recap){tvEl('tvMain').innerHTML='<div class="tvRecap"><div class="tvLabel">'+esc(s.date)+' · Game '+g+' results</div><h2>'+(g===1?'GAME 1 COMPLETE':'LEAGUE NIGHT COMPLETE')+'</h2><div class="fmFlowRows">'+tvResult(s,tvRecapPage)+'</div><div class="tvFooter">Results '+(tvRecapPage+1)+' / 4 · '+(g===1?'Waiting for Game 2':'Great bowling tonight!')+'</div></div>';return}
 const active=players.find(p=>s.active!=null&&String(p.id)===String(s.active)),diff=s.teams[0].total[g-1]-s.teams[1].total[g-1];
 const upNow=[s.active,s.next].filter((id,i,a)=>id!=null&&a.findIndex(other=>String(other)===String(id))===i).map(id=>players.find(p=>String(p.id)===String(id))).filter(Boolean);
 const activeDetail=upNow.map(p=>{
  const x=p.games[g-1];if(!x)return '';
  return '<section class="tvActive"><div class="tvActiveHeader"><b>'+esc(p.name)+'</b><span>AVG '+esc(p.average??'—')+' · GAME '+esc(x.score)+' · '+(x.complete?'COMPLETE':'FRAME '+esc(x.frame))+'</span></div>'+(Array.isArray(x.frames)?'<div class="tvFrameGrid">'+Array.from({length:10},(_,i)=>{const f=x.frames[i]||{};return '<div class="'+(!x.complete&&i+1===x.frame?'now':'')+'"><small>'+(i+1)+'</small><strong>'+esc(f.balls||'—')+'</strong><span>'+esc(f.total==null||f.total===''?'—':f.total)+'</span></div>'}).join('')+'</div>':'<div class="tvFrameUnavailable">Waiting for frame scores…</div>')+'</section>';
 }).join('');
 const notice=s.notice&&typeof s.notice.text==='string'&&Date.now()-s.notice.time<14000?'<div class="tvNotice">'+esc(s.notice.text)+'</div>':'';
 const standingsPage=!active&&tvPage===3&&Array.isArray(s.standings);
 const roster=standingsPage?'<div class="tvStandings"><h2>League standings · recorded results</h2><div>'+[...s.standings].sort((a,b)=>b.w-a.w||a.l-b.l).map(t=>'<p><b>'+esc(t.name)+'</b><span>'+esc(t.w)+' W · '+esc(t.l)+' L · '+esc(t.ties)+' T</span></p>').join('')+'</div></div>':'<div class="tvPlayers">'+s.teams.map(t=>'<section class="tvRoster"><h2>'+esc(t.name)+'</h2>'+t.players.slice((tvPage%3)*3,(tvPage%3)*3+3).map(p=>{let x=p.games[g-1];return '<div class="tvRow '+(upNow.some(a=>String(a.id)===String(p.id))?'active':'')+'"><strong>'+esc(p.name)+'</strong><small>'+(x.absent?'ABSENT':p.late?'LATE':x.complete?'FINAL':'F'+x.frame)+(p.average==null?'':' · AVG '+esc(p.average))+'</small><b>'+x.score+'</b></div>'}).join('')+'</section>').join('')+'</div>';
 tvEl('tvMain').innerHTML='<div class="tvTotals">'+s.teams.map((t,i)=>'<section class="'+((i===0?diff:-diff)>0?'tvLead':'')+'"><div class="tvTeam">'+esc(t.name)+'</div><div class="tvScore">'+t.total[g-1]+'</div><div class="tvMeta">Includes '+t.handicap+' handicap pins'+(g===2?' · Series '+(t.total[0]+t.total[1]):'')+'</div></section>').join('')+'</div><div class="tvLeadLine">'+(diff===0?'Tied game':esc(s.teams[diff>0?0:1].name)+' leads by '+Math.abs(diff))+'</div><div class="tvCurrent">'+[['UP NOW',s.active],['UP NOW',s.next],['ON DECK',s.deck]].map(([label,id],i)=>'<div class="'+(i<2&&id!=null?'tvNow':'')+'"><div class="tvLabel">'+label+'</div><b>'+esc(name(id))+'</b></div>').join('')+'</div>'+activeDetail+notice+roster+'<div class="tvFooter">'+(standingsPage?'Latest recorded standings on this tablet':'Bowlers '+((tvPage%3)*3+1)+'–'+((tvPage%3)*3+3)+' of 9 per team')+' · '+(tvDemoMode?'Demo scoreboard':(tvCastMode?'Live scoreboard':'Same-device live preview'))+'</div>';
}
const tvDirectAssets={cleaned:'tv-cleaned.mp4?v=64',littleHelp:'tv-littleHelp.mp4?v=64',muhaul:'tv-muhaul.mp4',loveGame:'tv-loveGame.mp4',vacuum:'tv-vacuum.mp4',diamondStrike:'tv-diamondStrike.mp4'};
const tvAssets={makingSplash:'01',strikeJuice:'02',pinSlayerIllustrated:'02',pissMissile:'03',powerSurge:'03',bourbonStrike:'03',pinpointDiagnosis:'04',ministerStrike:'04',buffySpare:'04',bourbonSpare:'05',threeBooms:'05',karateStrike:'05',catchOfDay:'07',pontoon:'08',kiltCheer:'09',diamondStrike:'10'};
const tvLoaded={};
function tvLoadAsset(key){let file=tvAssets[key];if(!file)return Promise.resolve(null);if(!tvLoaded[file])tvLoaded[file]=new Promise(resolve=>{const s=document.createElement('script');s.src='./club-animations-'+file+'.js';s.onload=()=>resolve(true);s.onerror=()=>{delete tvLoaded[file];resolve(false)};document.head.append(s)});return tvLoaded[file].then(()=>window.FM_EXTRA_CELEBRATION_VIDEOS?.[key]||null)}
let tvCartoonPromise=null,tvActiveVideo=null;
function tvStopVideo(){
 const v=tvActiveVideo;tvActiveVideo=null;if(!v)return;
 try{v.onended=null;v.onerror=null;v.onplaying=null;v.ontimeupdate=null;v.pause();v.removeAttribute('src');v.load()}catch(e){}
}
function tvCartoonLoad(){if(!tvCartoonPromise)tvCartoonPromise=new Promise(resolve=>{const sc=document.createElement('script');sc.src='./tv-cartoon.js';sc.onload=()=>resolve(typeof drawCartoon==='function');sc.onerror=()=>{tvCartoonPromise=null;resolve(false)};document.head.append(sc)});return tvCartoonPromise}
function tvEvent(e){
 if(!e||!e.token||e.token===tvEventToken||Date.now()-e.time>12000)return;tvEventToken=e.token;
 const token=++tvPlaySequence,el=tvEl('tvCelebration');
 clearTimeout(tvEventTimer);tvStopVideo();el.hidden=true;el.replaceChildren();el.style.opacity='';el.style.pointerEvents='';
 const active=()=>token===tvPlaySequence;
 const close=()=>{
  if(!active())return;
  ++tvPlaySequence;clearTimeout(tvEventTimer);tvEventTimer=null;tvStopVideo();
  el.hidden=true;el.replaceChildren();el.style.opacity='';el.style.pointerEvents='';
 };
 const arm=(ms,fn=close)=>{clearTimeout(tvEventTimer);tvEventTimer=setTimeout(()=>{if(active())fn()},ms)};
 const prepare=()=>{if(active()){el.style.opacity='0';el.style.pointerEvents='none';el.hidden=false}};
 const reveal=()=>{if(active()){el.style.opacity='';el.style.pointerEvents='';el.hidden=false}};
 const audioOn=tvCastMode?!!e.sound:tvSound,volume=Math.max(0,Math.min(1,Number.isFinite(e.volume)?e.volume:.7));
 const configureAudio=()=>{tvEl('partySound').checked=audioOn;tvEl('partyVolume').value=String(volume*100)};
 // A deliberate bowler call is not an animation intro; retain its visible cue.
 if(e.type==='call'){
  el.innerHTML='<div class="tvFallback"><h1>YO, YO, YOOOOOO!</h1><p>'+esc(e.player||'')+' · TIME TO BOWL!</p></div>';
  reveal();arm(4500);
  tvCartoonLoad().then(ok=>{if(ok&&active()&&audioOn)try{configureAudio();playRecorded('call',volume)}catch(err){}}).catch(()=>{});
  return;
 }
 // Never put the strike/spare preview title on screen while media is loading.
 // If loading or decoding fails, leave (or return to) the live scoreboard.
 if(!e.key){close();return}
 arm(8000);
 const playCanvas=()=>{
  tvCartoonLoad().then(ok=>{
   if(!active())return;if(!ok){close();return}
   configureAudio();
   const canvas=document.createElement('canvas');canvas.width=720;canvas.height=420;
   const ctx=canvas.getContext('2d');if(!ctx){close();return}
   el.replaceChildren(canvas);prepare();
   let start=performance.now(),soundState=[],duration=['muhaulCartoon','pounded','cleaned','gotcha','vacuum','cleanedOriginal','vacuumOriginal','pinSlayer'].includes(e.key)?8:e.key==='spf1000'?8.5:e.key==='pontoon'?6.5:e.key==='river'?6:['alien','west','santa','snowman','candy','tree','xmasTurkey','dino','flush','elfSnow'].includes(e.key)?5.8:4.8;
   if(audioOn&&!['pinSlayer','spf1000'].includes(e.key))try{partyPlay(e.type,0)}catch(err){}
   function tick(now){
    if(!active())return;const t=(now-start)/1000;
    try{drawCartoon(ctx,e.key,e.name||'',e.type,t);if(e.key==='pinSlayer')pinSlayerSound(t,soundState);if(e.key==='spf1000')spfSound(t,soundState);reveal()}catch(err){close();return}
    if(t<duration)requestAnimationFrame(tick);else close();
   }
   arm((duration+2)*1000);requestAnimationFrame(tick);
  }).catch(close);
 };
 const playVideo=src=>{
  if(!active()||!src)return close();
  const v=document.createElement('video');tvStopVideo();tvActiveVideo=v;
  let started=false,lastPosition=0,lastProgress=Date.now(),mutedRetry=false;
  const begin=lastProgress;
  const current=()=>active()&&tvActiveVideo===v;
  function markPlaying(){
   if(!current())return;
   if(!started){started=true;lastProgress=Date.now();reveal()}
  }
  function measure(){
   if(!current())return;
   if(Number.isFinite(v.currentTime)&&v.currentTime>lastPosition+.025){lastPosition=v.currentTime;lastProgress=Date.now();markPlaying()}
  }
  function watchdog(){
   if(!current())return;
   measure();const now=Date.now();
   // Startup is allowed 8 seconds; after the first frame, lack of forward
   // progress for 5 seconds is a stall. Retain a hard 30s safety cap.
   if(now-begin>=30000||(!started&&now-begin>=8000)||(started&&now-lastProgress>=5000)){close();return}
   arm(500,watchdog);
  }
  const fail=()=>{if(current())close()};
  v.muted=!audioOn;v.volume=volume;v.playsInline=true;v.preload='auto';
  v.onended=close;v.onerror=fail;v.onplaying=markPlaying;v.ontimeupdate=measure;
  el.replaceChildren(v);prepare();v.src=src;arm(500,watchdog);
  // Direct clips carry their own sound. Retry a rejected play once, muted,
  // but never retry media errors or substitute an unrelated animation.
  function play(){
   if(!current())return;
   try{Promise.resolve(v.play()).catch(retry)}catch(err){retry()}
  }
  function retry(){
   if(!current())return;
   if(mutedRetry||v.muted){fail();return}
   mutedRetry=true;v.muted=true;play();
  }
  play();
 };
 if(tvDirectAssets[e.key]){playVideo('./'+tvDirectAssets[e.key]);return}
 if(!tvAssets[e.key]){playCanvas();return}
 tvLoadAsset(e.key).then(src=>{if(active())playVideo(src)}).catch(close);
}

function tvReceive(s,source='local'){
 if(tvCastMode&&source!=='cast')return false;if(tvCastMode&&source==='cast'&&[0,1].includes(s?.pair)){tvPair=s.pair;tvEl('tvPair').textContent=tvLaneLabel(tvPair)}
 if(tvDemoMode||s?.v!==1||s.pair!==tvPair||![1,2].includes(s.game)||!Array.isArray(s.teams)||s.teams.length!==2||!s.teams.every(t=>t.players?.length===9)||!Number.isFinite(s.sentAt)||(!tvCastMode&&(Date.now()-s.sentAt>35000||s.sentAt<tvLast)))return false;
 tvLast=tvCastMode?Date.now():s.sentAt;const key=s.date+'|'+s.pair+'|'+s.game+'|'+s.recap;
 if(key!==tvRecapKey){tvRecapKey=key;tvPage=0;tvRecapPage=0}
 let signature=JSON.stringify({...s,sentAt:0,event:null});
 tvData=s;if(signature!==tvKeyLast){tvKeyLast=signature;tvRedraw()}
 tvEvent(tvCastMode&&s.event?{...s.event,time:Date.now()-Math.max(0,s.sentAt-s.event.time)}:s.event);tvEl('tvStatus').textContent=tvCastMode?'LIVE · Connected':'Local preview · connected';return true;
}
function tvRead(){try{tvReceive(JSON.parse(localStorage.getItem(tvKey)||'null'))}catch(e){}}
if(!tvCastMode&&'BroadcastChannel' in window){const channel=new BroadcastChannel('fmduckpin_tv_preview_v1');channel.onmessage=e=>tvReceive(e.data)}
if(!tvCastMode)window.addEventListener('storage',e=>{if(e.key===tvKey)tvRead()});
setInterval(()=>{if(!tvDemoMode){if(!tvCastMode)tvRead();if(!tvLast||Date.now()-tvLast>25000)tvEl('tvStatus').textContent=tvData?'Connection interrupted · last received scores':tvCastMode?'Waiting for scoring tablet':'Waiting for same-device preview'}},3000);
setInterval(()=>{if(!tvData)return;if(tvData.recap){tvRecapPage=(tvRecapPage+1)%4}else{tvPage=(tvPage+1)%(!tvData.active&&Array.isArray(tvData.standings)?4:3)}tvRedraw()},5500);
async function tvKeepAwake(){if(document.visibilityState==='visible'&&navigator.wakeLock&&!tvWake){try{tvWake=await navigator.wakeLock.request('screen');tvWake.addEventListener('release',()=>{tvWake=null})}catch(e){}}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')tvKeepAwake()});
tvEl('tvFullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch(e){tvEl('tvStatus').textContent='Full screen not supported by this browser'}tvKeepAwake()};
tvEl('tvAudio').onclick=()=>{tvSound=!tvSound;tvEl('tvAudio').textContent=tvSound?'Sound on':'Sound off'};
let tvDemoStep=0;
tvEl('tvDemo').onclick=()=>{
 if(!tvDemoMode){tvDemoMode=true;tvDemoStep=0;}else if(++tvDemoStep>3){tvDemoMode=false;tvData=null;tvKeyLast='';tvLast=0;tvEl('tvMain').classList.remove('tvLive');tvEl('tvDateGame').textContent='';tvEl('tvMain').innerHTML='<div class="tvWait"><h2>Ready for live preview</h2><p>Open the scorer’s TV Scoreboard Preview button on the same device.</p></div>';tvEl('tvDemo').textContent='Try demo';tvRead();return}
 let game=tvDemoStep>1?2:1,recap=tvDemoStep%2===1;
 const teams=['Demo Team A','Demo Team B'].map((name,i)=>({id:i,name,handicap:i?30:0,total:[i?645:661,i?699:678],done:[tvDemoStep>=1,tvDemoStep>=3],players:Array.from({length:9},(_,j)=>({id:i*9+j,name:'Bowler '+(i*9+j+1),games:[{score:65+j*2+i,complete:tvDemoStep>=1,frame:7,frames:Array.from({length:10},(_,k)=>({balls:k<6?(k===2?'X':'5 /'):'—',total:k<6?(k+1)*10:''}))},{score:72+j*2+i,complete:tvDemoStep>=3,frame:3,frames:Array.from({length:10},(_,k)=>({balls:k<2?'4 4':'—',total:k<2?(k+1)*8:''}))}]}))}));
 tvData={v:1,date:'DEMO ONLY',pair:tvPair,game,recap,teams,active:'0',next:'1',deck:'2'};tvPage=0;tvRecapPage=0;tvEl('tvStatus').textContent='DEMO · not league scores';tvEl('tvDemo').textContent=tvDemoStep===3?'End demo':'Next demo screen';tvRedraw();tvKeepAwake();
};
if(!tvCastMode)tvRead();

