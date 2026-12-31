/* Game completion is a view/controller only. League scoring and cloud conflict checks
   remain owned by the existing application. TV preview receives read-only snapshots. */
const FM_FLOW_KEY='fmduckpin_game_flow_v1';
const FM_TV_PREFIX='fmduckpin_tv_preview_v1_';
let fmFlowDialog=null,fmFlowActive=null,fmFlowTimer=null,fmFlowPending=null,fmFlowBusy=false,fmFlowPreviewChannel=null,fmTvLast='',fmTvLastTime=0,fmTvPublishTimer=null;
let fmFlowMem={},fmTvEvent=null;
function fmFlowRead(){try{return JSON.parse(localStorage.getItem(FM_FLOW_KEY)||'null')||fmFlowMem}catch(e){return fmFlowMem}}
function fmFlowWrite(key,state){let store=fmFlowRead();store[key]=state;fmFlowMem=store;try{localStorage.setItem(FM_FLOW_KEY,JSON.stringify(store))}catch(e){}}
function fmFlowContext(g=game){
 const pair=+$('tabletAssignment').value,date=$('leagueDate').value,pairs=weeklyPairs();
 if(!date||!pairs[pair]||matchup!==pair||document.body.classList.contains('spectator'))return null;
 return {date,pair,g,teams:[...pairs[pair]],key:date+'|'+pair+'|'+pairs[pair].join('-')+'|'+g};
}
function fmFlowComplete(ctx){
 return !!ctx&&ctx.teams.every(t=>gameTeamComplete(t,ctx.g))&&(ctx.g!==2||ctx.teams.every(t=>gameTeamComplete(t,1)));
}
function fmFlowFingerprint(ctx){
 // Only the assigned teams and locked scoring values; other team syncs don't invalidate the backup.
 return JSON.stringify(ctx.teams.map(t=>({t,handicap:handicapFor(t),guests:Object.entries(data.guests||{}).map(([k,v])=>[k,Object.entries(v.games||{}).filter(([_,x])=>x.team===t&&x.date===ctx.date&&x.game<=ctx.g)]).filter(([_,v])=>v.length),players:teamKeys(t).map(id=>[playerName(id),...[1,2].slice(0,ctx.g).map(g=>absent(g,id)?['A',absenceScore(id)]:frames(g,id))])})));
}
function fmFlowState(ctx){const found=fmFlowRead()[ctx.key];return found?.fingerprint===fmFlowFingerprint(ctx)?found:{fingerprint:fmFlowFingerprint(ctx),pending:false,started:false,saved:false,uploaded:false,synced:false}}
function fmFlowSet(ctx,fields){const state={...fmFlowState(ctx),...fields};fmFlowWrite(ctx.key,state);return state}
function fmFlowPlayer(id,g){const a=absent(g,id),fs=frames(g,id),score=scoreDetails(fs);return {score:a?absenceScore(id):score.total,absent:a,complete:a||score.finished,frame:a?10:nextFrame(fs)<0?10:nextFrame(fs)+1,frames:Array.from({length:10},(_,i)=>({balls:shownBall(fs[i]||[],i),total:score.totals[i]}))}}
function fmFlowGuest(t,g,recap){const id='t'+t;if(!temp.names[t]?.trim()||(temp.date&&temp.date!==handicapDate()))return null;const games=[1,2].map(n=>fmFlowPlayer(id,n));if(recap?temp.date!==handicapDate()||!games.slice(0,g).some(x=>x.complete):!temp.enabled[t]&&!games.slice(0,g).some(x=>x.complete))return null;return {id,name:playerName(id)+' (guest)',games,guest:true};}
function fmFlowSnapshot(ctx,recap=false){
 const teams=ctx.teams.map(t=>({id:t,name:data.teams[t].name,handicap:handicapFor(t),total:[teamTotal(t,1),teamTotal(t,2)],done:[gameTeamComplete(t,1),gameTeamComplete(t,2)],players:teamKeys(t).map(id=>({id,name:playerName(id),average:preNightAvg(id),games:[fmFlowPlayer(id,1),fmFlowPlayer(id,2)],late:isLate(ctx.g,id)})),guest:fmFlowGuest(t,ctx.g,recap)}));
 const a=rotation(),eligible=deckEligible(a,data.current%a.length),catchUp=catchState(),active=catchUp?.id??eligible[0],next=catchUp?null:eligible[1],deck=catchUp?null:eligible[2];
 const standings=standingsFor(data.weeks);const notice=typeof fmOpNotice!=='undefined'&&fmOpNotice?.date===ctx.date&&fmOpNotice.pair===ctx.pair&&fmOpNotice.g===ctx.g?{text:fmOpNotice.text,time:fmOpNotice.time}:null;return {v:1,notice,standings:data.teams.map((t,i)=>({name:t.name,w:standings.wins[i],l:standings.losses[i],ties:standings.ties[i]})),date:ctx.date,pair:ctx.pair,game:ctx.g,teams,recap,active:active==null?null:String(active),next:next==null?null:String(next),deck:deck==null?null:String(deck),event:fmTvEvent?.ctx===ctx.key?fmTvEvent.event:null};
}
function fmFlowWinner(s,g){const [a,b]=s.teams,tot=t=>g===0?t.total[0]+t.total[1]:t.total[g-1];if(g===0&&!s.teams.every(t=>t.done.every(Boolean))||g!==0&&!s.teams.every(t=>t.done[g-1]))return null;return tot(a)===tot(b)?-1:tot(a)>tot(b)?a.id:b.id}
function fmFlowWinnerText(s,g){const winner=fmFlowWinner(s,g);return winner===null?'Results pending':winner===-1?'Tie game':s.teams.find(t=>t.id===winner).name+' wins!'}
function fmFlowResult(s,page){
 const g=s.game,win=fmFlowWinner(s,g);
 if(page===0)return '<div class="fmFlowWinner">'+esc(fmFlowWinnerText(s,g))+'</div><div class="fmFlowTeams">'+s.teams.map(t=>'<div class="fmFlowTeam '+(t.id===win?'fmWinner':'')+'"><div class="fmName">'+esc(t.name)+'</div><div class="fmTotal">'+t.total[g-1]+'</div><div class="fmCaption">Game '+g+' · Includes '+t.handicap+' handicap pins</div>'+(g===2?'<h3>Series: '+(t.total[0]+t.total[1])+'</h3><div class="fmCaption">Game 1: '+t.total[0]+' · Game 2: '+t.total[1]+'</div>':'')+'</div>').join('')+'</div>'+(g===2?'<div class="fmFlowWinner">Combined: '+esc(fmFlowWinnerText(s,0))+'</div><p>Game 1: '+esc(fmFlowWinnerText(s,1))+' · Game 2: '+esc(fmFlowWinnerText(s,2))+'</p>':'');
 const start=(page-1)*3;
 return '<div class="fmFlowList">'+s.teams.map(t=>'<div class="fmFlowTeam"><div class="fmName">'+esc(t.name)+'</div><table class="fmFlowTable"><thead><tr><th>Bowler</th><th>G1</th>'+(g===2?'<th>G2</th><th>Series*</th>':'')+'</tr></thead><tbody>'+[...t.players.slice(start,start+3),...(page===3&&t.guest?[t.guest]:[])].map(p=>{
 const score=x=>x.absent?x.score+' A':x.complete?x.score:'—';
 return '<tr><td>'+esc(p.name)+'</td><td>'+score(p.games[0])+'</td>'+(g===2?'<td>'+score(p.games[1])+'</td><td>'+ (p.games.every(x=>x.complete)?p.games[0].score+p.games[1].score:'—')+'</td>':'')+'</tr>'
 }).join('')+'</tbody></table></div>').join('')+'</div><p class="fmCaption">Bowlers '+(start+1)+'–'+(start+3)+' of 9 per team. A = absence credit, not personal pins. Guest scores do not count toward team totals.'+(g===2?' *Series includes credited absence scores where applicable.':'')+'</p>';
}
function fmFlowClose(){clearTimeout(fmFlowTimer);fmFlowTimer=null;if(fmFlowDialog?.open)fmFlowDialog.close();fmFlowActive=null;fmFlowPublish(true)}
function fmFlowPage(page,auto=true){
 if(!fmFlowActive)return;clearTimeout(fmFlowTimer);const a=fmFlowActive;a.page=Math.max(0,Math.min(3,page));
 $('fmFlowRows').innerHTML=fmFlowResult(a.snapshot,a.page);$('fmFlowPage').textContent=a.page===0?'Team results · 1 of 4':'Individual results · '+(a.page+1)+' of 4';
 $('fmFlowBack').disabled=a.page===0;$('fmFlowNext').disabled=a.page===3;
 $('fmFlowPause').textContent=auto?'Pause scroll':'Resume scroll';a.auto=auto;
 // One pass: hold last page until the scorer confirms, without looping indefinitely.
 if(auto&&a.page<3)fmFlowTimer=setTimeout(()=>fmFlowPage(a.page+1,true),5500);else if(a.page===3){a.auto=false;$('fmFlowPause').textContent='Replay results'}
}
function fmFlowSteps(){
 if(!fmFlowActive)return;const ctx=fmFlowActive.ctx,state=fmFlowState(ctx);
 $('fmFlowControls').innerHTML=ctx.g===1?'<button id="fmFlowStart" class="green">SAVE &amp; START GAME 2</button><button id="fmFlowLater">Return to scoring</button>':
 '<div style="width:100%"><h3>Finish the league night</h3>'+
 '<div class="fmFlowStep"><div class="fmStepText"><b>1. Save a dated score backup</b><br>'+ (state.saved?'<strong>Backup export requested ✓</strong>':'Keep a copy on this tablet.')+'</div><button id="fmFlowSave" class="green">'+(state.saved?'Save again':'SAVE BACKUP (JSON)')+'</button></div>'+
 '<div class="fmFlowStep"><div class="fmStepText"><b>2. Upload this tablet’s two teams</b><br>'+(state.uploaded?'<strong>Both teams uploaded ✓</strong>':'Upload after saving the backup.')+'</div><button id="fmFlowUpload" class="primary" '+(!state.saved||fmFlowBusy?'disabled':'')+'>'+(state.uploaded?'Upload again':'UPLOAD SCORES')+'</button></div>'+
 '<div class="fmFlowStep"><div class="fmStepText"><b>3. Sync both tablets</b><br>'+(state.synced?'<strong>All four teams synced; standings updated ✓</strong>':'Wait for the other tablet to upload its teams, then sync on BOTH tablets.')+'</div><button id="fmFlowSync" class="primary" '+(!state.uploaded||fmFlowBusy?'disabled':'')+'>'+(state.synced?'SYNC AGAIN':'SYNC LEAGUE')+'</button></div><div class="fmFlowControls"><button id="fmFlowLater" '+(fmFlowBusy?'disabled':'')+'>'+(state.synced?'DONE':'Finish later')+'</button></div></div>';
 $('fmFlowLater').onclick=()=>{if(fmFlowBusy)return;fmFlowClose()};
 if(ctx.g===1){$('fmFlowStart').onclick=()=>{
  const current=fmFlowContext(1);if(!current||current.key!==ctx.key||!fmFlowComplete(current))return alert('Game 1 is no longer complete. Review scores first.');
  if(catchState())return alert('Pause catch-up first.');
  if(ctx.teams.some(t=>temp.enabled[t]&&temp.names[t]?.trim()&&frames(1,'t'+t).some(f=>f?.length)&&!scoreDetails(frames(1,'t'+t)).finished)&&!confirm('A guest still has an unfinished game. Start Game 2 anyway? Cancel to return and finish their game.'))return;
  try{persist();fmFlowSet(ctx,{pending:false,started:true});fmFlowClose();$('game').value='2';$('game').onchange({target:$('game')});}catch(e){alert('Could not save: '+e.message)}
 };return}
 $('fmFlowSave').disabled=fmFlowBusy;
 $('fmFlowSave').onclick=()=>{
  if(!fmFlowValid(ctx))return;
  if(ctx.teams.some(t=>temp.enabled[t]&&temp.names[t]?.trim()&&[1,2].some(g=>frames(g,'t'+t).some(f=>f?.length)&&!scoreDetails(frames(g,'t'+t)).finished))&&!confirm('A guest has an unfinished game. Export the regular-team backup anyway?'))return;
  try{$('saveOffline').onclick();fmFlowSet(ctx,{saved:true});$('fmFlowStatus').textContent='Backup export requested. Check your Downloads folder and keep the JSON file.';fmFlowSteps()}catch(e){$('fmFlowStatus').textContent='Backup failed: '+e.message}
 };
 $('fmFlowUpload').onclick=()=>fmFlowDrive('upload',ctx);
 $('fmFlowSync').onclick=()=>fmFlowDrive('sync',ctx);
}
function fmFlowValid(ctx){let now=fmFlowContext(ctx.g);if(!now||now.key!==ctx.key||!fmFlowComplete(now)){alert('This game has changed or is incomplete. Return to scoring and verify scores.');return false}return true}
async function fmFlowDrive(mode,ctx){
 if(fmFlowBusy||!fmFlowValid(ctx))return;const state=fmFlowState(ctx);
 if(mode==='upload'&&!state.saved||mode==='sync'&&!state.uploaded)return;
 fmFlowBusy=true;fmFlowSteps();$('fmFlowStatus').textContent=mode==='upload'?'Checking and uploading scores…':'Checking all four uploaded teams…';
 try{
  const result=await fmDriveAction(mode);
  if(result?.ok&&result.date===ctx.date&&fmFlowValid(ctx)){
   // The drive checks may legitimately recalculate handicap/absence credits.
   // Require another backup before continuing if the saved score data changed.
   if(fmFlowFingerprint(ctx)!==state.fingerprint){fmFlowSet(ctx,{pending:true,saved:false,uploaded:false,synced:false});$('fmFlowStatus').textContent='Score or credit data changed during verification. Save the updated backup and repeat upload/sync.'}
   else if(mode==='upload'){fmFlowSet(ctx,{uploaded:true,pending:true});$('fmFlowStatus').textContent='Upload successful. Ask the other tablet to upload, then sync here and on the other tablet.'}
   else if(result.teams===4&&result.finished){fmFlowSet(ctx,{synced:true,pending:false});$('fmFlowStatus').textContent='All four teams synced. League standings and season statistics updated.'}
   else $('fmFlowStatus').textContent='Not all four teams are ready. Wait for the other upload, then press SYNC LEAGUE again.';
  }else $('fmFlowStatus').textContent='Not completed. Check the Google Drive message, then retry. Your local scores are retained.';
 }catch(e){$('fmFlowStatus').textContent='Could not complete: '+e.message}
 finally{fmFlowBusy=false;if(fmFlowActive){fmFlowActive.snapshot=fmFlowSnapshot(ctx,true);fmFlowPage(fmFlowActive.page,false);fmFlowSteps();fmFlowPublish(true)}}
}
function fmFlowOpen(ctx,automatic=false){
 if(!fmFlowComplete(ctx)||fmFlowActive||fmDriveBusy||fmFlowBusy)return;
 if(automatic&&fmFlowState(ctx).started)return;
 fmFlowSet(ctx,{pending:!fmFlowState(ctx).synced});
 fmFlowActive={ctx,snapshot:fmFlowSnapshot(ctx,true),page:0,auto:true};
 $('fmFlowHeading').textContent=ctx.g===1?'GAME 1 COMPLETE':'LEAGUE NIGHT COMPLETE';
 $('fmFlowDate').textContent=ctx.date+' · Tablet '+(ctx.pair+1);$('fmFlowStatus').textContent='';
 fmFlowSteps();fmFlowPage(0,true);fmFlowDialog.showModal();fmFlowPublish(true);
}
function fmFlowQueue(ctx){
 if(!fmFlowComplete(ctx))return;
 fmFlowSet(ctx,{pending:true,started:false,saved:false,uploaded:false,synced:false});fmFlowPending=ctx;fmFlowTryPending();
}
function fmFlowTryPending(){
 const ctx=fmFlowPending;if(!ctx)return;let now=fmFlowContext(ctx.g);
 if(!now||now.key!==ctx.key||game!==ctx.g||!fmFlowComplete(now)){fmFlowPending=null;return}
 if(!$('partyFlash').hidden||fmDriveBusy||document.querySelector('dialog[open]')||!$('overlay').classList.contains('hidden')){
  setTimeout(fmFlowTryPending,600);return;
 }
 fmFlowPending=null;fmFlowOpen(ctx,true);
}
function fmFlowAfterRender(){
 const ctx=fmFlowContext(),btn=$('fmFinishGame');if(!btn)return;
 btn.hidden=!fmFlowComplete(ctx);if(!btn.hidden){const finalCtx=fmFlowContext(2),finalPending=ctx.g===1&&fmFlowComplete(finalCtx)&&!fmFlowState(finalCtx).synced;const state=fmFlowState(ctx);btn.textContent=finalPending?'FINISH NIGHT / SAVE & SYNC':ctx.g===1?'GAME 1 RESULTS / START GAME 2':state.synced?'GAME 2 RESULTS':'FINISH NIGHT / SAVE & SYNC'}
 fmFlowPublish();
}
function fmFlowPublish(force=false){
 const castOn=typeof fmCastIsConnected==='function'&&fmCastIsConnected();if(!fmFlowPreviewChannel&&!fmTvPublishTimer&&!castOn)return;
 const ctx=fmFlowContext();if(!ctx)return;
 const pkt=fmFlowSnapshot(ctx,!!fmFlowActive&&fmFlowActive.ctx.key===ctx.key);
 const signature=JSON.stringify(pkt);
 if(!force&&signature===fmTvLast&&Date.now()-fmTvLastTime<10000)return;
 fmTvLast=signature;fmTvLastTime=Date.now();pkt.sentAt=fmTvLastTime;
 if(fmFlowPreviewChannel||fmTvPublishTimer)try{localStorage.setItem(FM_TV_PREFIX+ctx.pair,JSON.stringify(pkt))}catch(e){}
 try{fmFlowPreviewChannel?.postMessage(pkt)}catch(e){}
 if(castOn)try{fmCastPush(pkt)}catch(e){console.warn('TV score update failed',e)}
}
function fmOpenTvPreview(){
 const ctx=fmFlowContext();if(!ctx)return alert('Select this tablet’s assigned matchup first.');
 if(!fmFlowPreviewChannel&&'BroadcastChannel' in window)fmFlowPreviewChannel=new BroadcastChannel('fmduckpin_tv_preview_v1');
 if(!fmTvPublishTimer)fmTvPublishTimer=setInterval(()=>fmFlowPublish(true),10000);
 fmFlowPublish(true);window.open('./tv.html?pair='+ctx.pair,'fmTvPreview'+ctx.pair);
}
function fmFlowInstall(){
 fmFlowDialog=document.createElement('dialog');fmFlowDialog.id='fmFlowDialog';
 fmFlowDialog.innerHTML='<div class="fmFlowTitle"><h2 id="fmFlowHeading"></h2><span id="fmFlowDate"></span></div><div id="fmFlowRows" class="fmFlowRows"></div><div class="fmFlowPager"><button id="fmFlowBack">Previous</button><b id="fmFlowPage"></b><button id="fmFlowPause">Pause scroll</button><button id="fmFlowNext">Next</button></div><div id="fmFlowStatus" role="status"></div><div id="fmFlowControls" class="fmFlowControls"></div>';
 document.body.append(fmFlowDialog);
 fmFlowDialog.addEventListener('cancel',e=>{e.preventDefault();if(!fmFlowBusy)fmFlowClose()});
 $('fmFlowBack').onclick=()=>fmFlowPage(fmFlowActive.page-1,false);$('fmFlowNext').onclick=()=>fmFlowPage(fmFlowActive.page+1,false);
 $('fmFlowPause').onclick=()=>{if(fmFlowActive.page===3)fmFlowPage(0,true);else fmFlowPage(fmFlowActive.page,!fmFlowActive.auto)};
 $('fmFinishGame').onclick=()=>{let ctx=fmFlowContext();const finalCtx=fmFlowContext(2);if(ctx?.g===1&&fmFlowComplete(finalCtx)&&!fmFlowState(finalCtx).synced){if(catchState())return alert('Pause catch-up first.');$('game').value='2';$('game').onchange({target:$('game')});ctx=fmFlowContext()}if(ctx)fmFlowOpen(ctx)};
 $('fmTvPreview').onclick=fmOpenTvPreview;
 const originalRender=render;render=function(){const result=originalRender.apply(this,arguments);fmFlowAfterRender();return result};
 // Completion may only be triggered by real scoring/attendance/master-edit actions,
 // never by loading, importing, syncing, or changing a date.
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||!(b.dataset.roll!==undefined||b.dataset.spare!==undefined||b.dataset.absent!==undefined||b.id==='meSave'))return;
  const ctx=fmFlowContext();if(!ctx||fmDriveBusy||fmFlowActive)return;
  const before=fmFlowComplete(ctx);
  queueMicrotask(()=>{const after=fmFlowContext();if(after?.key===ctx.key&&!before&&fmFlowComplete(after))fmFlowQueue(after)});
 },true);
 // Publish a tiny event key, not video bytes. Existing scoring animations are unchanged.
 const oldShow=showCartoon;showCartoon=function(c,id){const ctx=fmFlowContext();if(ctx&&(id!=null||fmFlowPreviewChannel||fmTvPublishTimer||(typeof fmCastIsConnected==='function'&&fmCastIsConnected()))){fmTvEvent={ctx:ctx.key,event:{token:Date.now()+'-'+Math.random().toString(36).slice(2,8),time:Date.now(),key:c[3],type:c[1],name:c[0],player:id==null?'Animation preview':playerName(id),sound:!!$('partySound').checked,volume:(+$('partyVolume').value||0)/100}};fmFlowPublish(true);if(typeof fmCastUseTvOnly==='function'&&fmCastUseTvOnly())return;}return oldShow.apply(this,arguments)};
 const oldCall=callNext;callNext=function(id){const ctx=fmFlowContext();if(ctx&&id!=null){fmTvEvent={ctx:ctx.key,event:{token:Date.now()+'-call-'+Math.random().toString(36).slice(2,8),time:Date.now(),key:'call',type:'call',name:'Time to bowl!',player:playerName(id),sound:!!$('partySound').checked,volume:(+$('partyVolume').value||0)/100}};fmFlowPublish(true);if(typeof fmCastUseTvOnly==='function'&&fmCastUseTvOnly()){openOverlay('<div class="alerttext">YO, YO, YOOOOOO!</div><div class="alertname">'+esc(playerName(id))+'</div><div class="alerttext">TIME TO BOWL!</div>');return}}return oldCall.apply(this,arguments)};
 fmFlowAfterRender();
}
