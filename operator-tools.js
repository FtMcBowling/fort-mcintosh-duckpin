/* Fort McIntosh: operator features. Existing scoring, handicap and Drive methods remain authoritative. */
const FM_OP_KEY='fmduckpin_operator_v1',FM_OP_CHECK='fmduckpin_operator_recovery_v1';
let fmOpNotice=null;
let fmOpMem={log:[],prefs:{},undo:null};
function fmOpRead(){try{return JSON.parse(localStorage.getItem(FM_OP_KEY)||'null')||fmOpMem}catch{return fmOpMem}}
function fmOpWrite(s){fmOpMem=s;try{localStorage.setItem(FM_OP_KEY,JSON.stringify(s));return true}catch{return false}}
function fmOpIsScorer(){return !document.body.classList.contains('spectator')}
function fmOpRecorded(date=handicapDate()){return data.weeks.some(w=>String(w.date).slice(0,10)===date&&w.gameTotals?.length===4&&w.scores?.length===4&&w.scores.every(Number.isFinite)&&w.gameTotals.every((a,i)=>a?.length===2&&a.every(Number.isFinite)&&a[0]+a[1]===w.scores[i]))}
function fmOpHasScores(){return Object.values(data.scores||{}).some(a=>Array.isArray(a)&&a.some(f=>f?.length))||Object.values(data.absent||{}).some(Boolean)||Object.values(temp.scores||{}).some(a=>Array.isArray(a)&&a.some(f=>f?.length))}
function fmOpCheckpoint(reason){if(!fmOpIsScorer())return false;try{const c={date:handicapDate(),tablet:+$('tabletAssignment').value,time:new Date().toISOString(),reason,data:structuredClone(data)};let a=JSON.parse(localStorage.getItem(FM_OP_CHECK)||'[]');a.unshift(c);localStorage.setItem(FM_OP_CHECK,JSON.stringify(a.slice(0,2)));return true}catch(e){console.warn('Recovery checkpoint unavailable',e);return false}}
function fmOpLog(id,g,i,before,after,kind){let s=fmOpRead();s.log=[{date:handicapDate(),time:new Date().toISOString(),name:playerName(id),g,i:i+1,before,after,kind},...(s.log||[])].slice(0,80);fmOpWrite(s)}
function fmOpDialog(id,html){let d=$(id);if(!d){d=document.createElement('dialog');d.id=id;d.className='fmOpDialog';document.body.append(d)}d.innerHTML=html;return d}
function fmOpTab(t){document.querySelector('nav button[data-tab="'+t+'"]')?.click()}
function fmOpSetupStatus(){
 const pair=+$('tabletAssignment').value,date=handicapDate(),teams=weeklyPairs()[pair],ctx=fmFlowContext(2),has=fmOpHasScores(),recorded=fmOpRecorded(date);
 const audit=typeof fmAudit==='function'?fmAudit(data,date):null,history=audit?.gaps?.length||0;
 const row=(ok,label,detail)=>'<li class="'+(ok?'fmOpOk':'fmOpWait')+'"><span>'+ (ok?'✓':'!')+'</span><div><b>'+esc(label)+'</b><small>'+esc(detail)+'</small></div></li>';
 let status='';
 status+=row(!!date,'League date',date+' — confirm it is identical on both tablets.');
 status+=row(matchup===pair,'Tablet '+(pair+1),(teams||[]).map(t=>data.teams[t].name).join(' vs ')+' — confirm assignment is different on the other tablet.');
 status+=row(!history,'Prior results',history?history+' history issue(s). Use Check League History.':'No local history gaps detected. Compare the other tablet before scoring.');
 status+=row(true,'Handicap preview',(teams||[]).map(t=>data.teams[t].name+': '+handicapFor(t)+' pins ('+handicapDescription(t)+')').join(' • ')+' — auto calculated; locked when scored.');
 status+=row(connected(),'Google Drive',connected()?'Signed in (connection still needs a successful upload/sync).':'Connect when online. Scoring works offline.');
 const live=typeof fmCastUseTvOnly==='function'&&fmCastIsConnected()&&Date.now()-fmCastAck<12000&&!fmCastError;
 status+=row(live,'TV scoreboard',live?'Receiver acknowledged the live scoreboard.':'Connect to the assigned TV and check the picture.');
 status+=row(!has||recorded,'Current score protection',has?(recorded?'Recorded night is loaded; save a full backup before preparing the next night.':'Current scores are not a fully recorded night. Do not clear or change date.'): 'No current scores on this tablet.');
 if(ctx&&fmFlowComplete(ctx)){const s=fmFlowState(ctx);status+=row(s.synced,'End-of-night sync',s.synced?'All four teams verified by guided sync.':'Use Finish Night / Save & Sync; wait for the other tablet. A historical recorded night may already be correct.')}
 return status
}
function fmOpSetup(){
 let d=fmOpDialog('fmOpSetup','<h2>League Night Setup</h2><p class="muted">Follow this checklist on BOTH tablets. No scores are changed just by opening this screen.</p><ul id="fmOpChecklist" class="fmOpChecklist"></ul><div class="fmOpActions"><button id="fmOpCheckHistory">Check league history</button><button id="fmOpBackup">Export full league backup</button><button id="fmOpDrive">Google Drive</button><button id="fmOpMatch">Weekly matchup setup</button><button id="fmOpTV">Connect to / check TV</button><button id="fmOpRefresh">Refresh checklist</button></div><hr><h3>Prepare a new league night</h3><p>Only after both tablets have the same previous results and backups. If scores exist, they must belong to a fully recorded night. No date is assumed.</p><div class="toolbar"><label>New league date <input type="date" id="fmOpNewDate"></label><label><input type="checkbox" id="fmOpConfirmed"> Both tablets verified; full backups saved.</label></div><p id="fmOpSetupMsg" role="status"></p><div class="fmOpActions"><button class="green" id="fmOpPrepare">Prepare new night</button><button class="primary" id="fmOpResume">Return to scoring / resume</button><button id="fmOpClose">Close</button></div>');
 $('fmOpChecklist').innerHTML=fmOpSetupStatus();const close=()=>d.close();
 $('fmOpRefresh').onclick=()=>$('fmOpChecklist').innerHTML=fmOpSetupStatus();
 $('fmOpClose').onclick=close;$('fmOpResume').onclick=()=>{close();fmOpTab('monitor')};
 $('fmOpCheckHistory').onclick=()=>{close();fmOpTab('cloud');$('historyCheck').click()};
 $('fmOpDrive').onclick=()=>{close();$('syncDrive').closest('section')&&fmOpTab($('syncDrive').closest('section').id)};
 $('fmOpMatch').onclick=()=>{close();fmOpTab('monitor');$('weeklySetup').click()};
 $('fmOpTV').onclick=()=>{close();fmOpTab('monitor');if(!fmCastIsConnected())$('fmCastConnect').click();else alert('TV already connected: '+$('fmCastStatus').textContent)};
 $('fmOpBackup').onclick=()=>{exportData();$('fmOpSetupMsg').textContent='Full league export requested. Check Downloads before continuing.'};
 $('fmOpPrepare').onclick=()=>{
   const date=$('fmOpNewDate').value,old=handicapDate(),msg=$('fmOpSetupMsg');
   if(!date||date<=old&&fmOpHasScores()||date===old&&fmOpRecorded(old)||fmOpRecorded(date)){msg.textContent='Choose a new, unrecorded date after the loaded night.';return}
   if(!$('fmOpConfirmed').checked){msg.textContent='First verify both tablets and save their full backups.';return}
   if(fmOpHasScores()&&!fmOpRecorded(old)){msg.textContent='Previous night is not fully recorded. Finish Save & Sync before clearing.';return}
   if(typeof fmAudit==='function'&&fmAudit(data,date).gaps.length){msg.textContent='Prior results have gaps. Check league history before starting.';return}
   if(catchState()){msg.textContent='Pause catch-up first.';return}
   if(!confirm('Prepare '+date+' on Tablet '+(+$('tabletAssignment').value+1)+'? This clears current scoring cards only, keeping recorded history.'))return;
   if(fmOpHasScores()){
    $('newNight').click();if(fmOpHasScores()){msg.textContent='New night canceled; scores retained.';return}
   }
   $('leagueDate').value=date;$('leagueDate').onchange({target:$('leagueDate')});
   $('tabletAssignment').onchange({target:$('tabletAssignment')});
   $('game').value='1';$('game').onchange({target:$('game')});
   close();fmOpTab('monitor');alert('Game 1 ready for '+date+'. Confirm matchup and TV on both tablets before bowling.');
 };
 d.showModal()
}
function fmOpMasterCard(){
 const id=$('mePlayer').value,g=+$('meGame').value,i=+$('meFrame').value-1,fs=frames(g,id),sc=scoreDetails(fs);
 $('fmOpMasterScore').textContent=absent(g,id)?'Absent — credited '+absenceScore(id):'Current score: '+sc.total+(sc.pending?' (bonus pending)':'');
 $('fmOpScorecard').innerHTML=Array.from({length:10},(_,j)=>{
  let f=fs[j]||[],n=j===9?3:2,ball=shownBall(f,j).split(' ');
  return '<div class="fmOpFrame '+(j===i?'sel':'')+'"><button class="fmOpFrameHead" data-fm-frame="'+j+'">Frame '+(j+1)+'</button><div class="fmOpBallRow">'+Array.from({length:n},(_,k)=>'<button data-fm-frame="'+j+'" data-fm-ball="'+k+'" aria-label="Frame '+(j+1)+', ball '+(k+1)+'">'+esc(f[k]==null?'–':ball[k]??f[k])+'</button>').join('')+'</div><button class="fmOpFrameTotal" data-fm-frame="'+j+'">'+esc(sc.totals[j]||'–')+'</button></div>'
 }).join('');
 $('fmOpScorecard').querySelectorAll('[data-fm-frame]').forEach(b=>b.onclick=()=>{if($('fmOpDirty').dataset.changed==='1'&&!confirm('Discard unsaved frame changes?'))return;$('meFrame').value=String(+b.dataset.fmFrame+1);masterLoad();if(b.dataset.fmBall!==undefined)fmOpSelectBall(+b.dataset.fmBall)});
 $('fmOpDirty').dataset.changed='0';
}
let fmOpBall=0,fmOpMasterSelection={};
function fmOpSelectBall(k){fmOpBall=k;document.querySelectorAll('#meBalls input').forEach((e,j)=>e.classList.toggle('fmOpSelected',j===k));$('fmOpBallLabel').textContent='Editing ball '+(k+1)}
function fmOpMasterKey(n){let el=$('meBall'+fmOpBall);if(!el)return;el.value=n;if(n===10&&fmOpBall===0&&+$('meFrame').value<10&&$('meBall1'))$('meBall1').value='';$('fmOpDirty').dataset.changed='1';$('meError').textContent='';if(n!==''&&!(n===10&&fmOpBall===0&&+$('meFrame').value<10)&&$('meBall'+(fmOpBall+1)))fmOpSelectBall(fmOpBall+1)}
function fmOpInstallMaster(){
 const d=$('masterDialog'),oldLoad=masterLoad,oldSave=$('meSave').onclick;
 d.classList.add('fmOpMaster');d.querySelector('h2').textContent='Master Edit — Tap a frame';
 $('meOld').insertAdjacentHTML('beforebegin','<div id="fmOpMasterScore"></div><div id="fmOpScorecard" class="fmOpScorecard"></div><p class="muted">Tap a frame, its ball number or cumulative score. Use the keypad or type pins below. Save one frame at a time.</p>');
 $('meBalls').insertAdjacentHTML('afterend','<div id="fmOpBallLabel"></div><div class="fmOpPad">'+Array.from({length:11},(_,n)=>'<button type="button" data-fm-pin="'+n+'">'+(n===10?'10 / X':n)+'</button>').join('')+'<button id="fmOpSpare">Spare /</button><button id="fmOpErase">Clear ball</button><button id="fmOpClearFrame">Clear frame</button></div><span id="fmOpDirty" hidden></span>');
 d.querySelectorAll('[data-fm-pin]').forEach(b=>b.onclick=()=>fmOpMasterKey(+b.dataset.fmPin));
 $('fmOpErase').onclick=()=>fmOpMasterKey('');
 $('fmOpSpare').onclick=()=>{let i=+$('meFrame').value-1,k=fmOpBall,prior=$('meBall'+(k-1))?.value;if(k<1||prior==null||prior===''||+prior>=10||(k===2&&(i!==9||$('meBall0').value!=='10'))||(k===1&&i===9&&$('meBall0').value==='10')){$('meError').textContent='Select the second ball of a spare, or the third ball after a tenth-frame strike.';return}fmOpMasterKey(10-Number(prior))};
 $('fmOpClearFrame').onclick=()=>{document.querySelectorAll('#meBalls input').forEach(x=>x.value='');$('fmOpDirty').dataset.changed='1';fmOpSelectBall(0)};
 masterLoad=function(){oldLoad();fmOpMasterCard();fmOpMasterSelection=Object.fromEntries(['mePlayer','meGame','meFrame'].map(k=>[k,$(k).value]));document.querySelectorAll('#meBalls input').forEach((e,k)=>{e.onfocus=()=>fmOpSelectBall(k);e.oninput=()=>{$('fmOpDirty').dataset.changed='1'}});fmOpSelectBall(0)};
 for(let k of ['mePlayer','meGame','meFrame'])$(k).onchange=()=>{if($('fmOpDirty').dataset.changed==='1'&&!confirm('Discard unsaved frame changes?')){$(k).value=fmOpMasterSelection[k];return}masterLoad()};
 $('meSave').onclick=()=>{
  const id=$('mePlayer').value,g=+$('meGame').value,i=+$('meFrame').value-1,before=structuredClone(frames(g,id)[i]||[]);
  const after=Array.from({length:i===9?3:2},(_,j)=>$('meBall'+j).value.trim());while(after.length&&after.at(-1)==='')after.pop();
  if(after.some(v=>v==='')||!masterValidate(after.map(Number),i)){$('meError').textContent='Invalid pin combination or missing earlier ball.';return}
  if(JSON.stringify(before.map(String))===JSON.stringify(after)){ $('meError').textContent='No changes to save.';return}
  if(!confirm('Save '+playerName(id)+' — Game '+g+', Frame '+(i+1)+'?\n'+(before.join(', ')||'Empty')+' → '+(after.join(', ')||'Empty')+(fmOpRecorded()?'\nRecorded night: re-upload this tablet and sync both tablets after correction.':'')))return;
  if(!fmOpCheckpoint('Before Master Edit')){$('meError').textContent='Recovery checkpoint unavailable. Scores were not changed. Export a full backup and contact the administrator.';return}
  oldSave.call($('meSave'));
  if(JSON.stringify(before)!==JSON.stringify(frames(g,id)[i]||[])){fmOpLog(id,g,i,before,structuredClone(frames(g,id)[i]||[]),'Master Edit');let s=fmOpRead();s.undo=null;fmOpWrite(s);fmOpUpdateUndo()}
 }
}
function fmOpUpdateUndo(){let b=$('fmOpUndo');if(!b)return;const u=fmOpRead().undo;b.disabled=!u||u.date!==handicapDate()||u.pair!==matchup||u.g!==game||fmOpRecorded()||!fmOpIsScorer();b.textContent='Undo last ball'+(!b.disabled?' · '+u.name:'')}
function fmOpInstallUndo(){
 const oldAdd=addBall,oldUndo=undo;
 addBall=function(id,n){
  if(matchup!==+$('tabletAssignment').value)return alert('Select this tablet’s assigned matchup before scoring.');
  if(fmOpRecorded()&&!isTemp(id))return alert('This night is recorded. Use Master Edit for authorized corrections.');
  const g=game,date=handicapDate(),pair=matchup,i=nextFrame(frames(g,id)),before=structuredClone(frames(g,id));
  const result=oldAdd.apply(this,arguments);const after=structuredClone(frames(g,id));
  if(JSON.stringify(before)!==JSON.stringify(after)&&i>=0){const s=fmOpRead();s.undo={id:String(id),name:playerName(id),date,pair,g,i,before,after};fmOpWrite(s);fmOpUpdateUndo();fmOpAchievement(id,g,i,before,after)}
  return result
 };
 undo=function(id){
  if(fmOpRecorded()&&!isTemp(id))return alert('Recorded night: use Master Edit.');
  const g=game,before=structuredClone(frames(g,id)),i=before.findLastIndex(f=>f?.length);
  if(i<0)return;
  if(!fmOpCheckpoint('Before undo'))return alert('Recovery checkpoint unavailable. Save a full backup first.');
  const result=oldUndo.apply(this,arguments);
  let s=fmOpRead();s.undo=null;fmOpWrite(s);fmOpLog(id,g,i,before[i]||[],structuredClone(frames(g,id)[i]||[]),'Undo');fmOpUpdateUndo();return result
 };
 $('fmOpUndo').onclick=()=>{
  const u=fmOpRead().undo;if(!u||u.date!==handicapDate()||u.pair!==matchup||u.g!==game||fmOpRecorded()||catchState())return alert('No safe undo available. Use Master Edit.');
  if(absent(game,u.id)||JSON.stringify(frames(game,u.id))!==JSON.stringify(u.after))return alert('Scores have changed since the last ball. Use Master Edit instead.');
  if(!confirm('Undo the last ball for '+u.name+' in Frame '+(u.i+1)+'?'))return;
  undo(u.id);const a=rotation(),j=a.findIndex(x=>String(x)===u.id);if(j>=0){data.current=j;persist();render()}
 };
}
function fmOpAchievement(id,g,i,before,after){
 if(isTemp(id)||absent(g,id))return;
 const f=after[i],was=before[i]||[];if(!complete(f,i)||complete(was,i))return;
 const score=scoreDetails(after),mark=j=>{let f=after[j]||[];return f[0]===10||f[0]+f[1]===10},streak=i>=2&&[i,i-1,i-2].every(mark),two=i>=1&&after[i]?.[0]===10&&after[i-1]?.[0]===10;
 let labels=[];if(two&&!(i>=2&&after[i-2]?.[0]===10))labels.push('Turkey watch — two strikes!');
 if(streak&&!((i>=3)&&mark(i-3)))labels.push('Three consecutive marks!');
 if(score.finished){let high=Math.max(-1,...historicGames(id));if(high>=0&&score.total>high)labels.push('New season high game: '+score.total);let avg=preNightAvg(id);if(score.total-avg>=25)labels.push('Bowled outta their shoes: +'+(score.total-avg)+' above average');if(g===2&&scoreDetails(frames(1,id)).finished&&!absent(1,id)){const total=score.total+scoreDetails(frames(1,id)).total;const old=fmOpBowlerNights(+id).map(x=>x.series).filter(Number.isFinite);if(old.length&&total>Math.max(...old))labels.push('New season high series: '+total)}}
 if(labels.length){const b=$('fmOpAchievement');b.textContent=playerName(id)+' · '+labels.join(' • ');fmOpNotice={text:b.textContent,time:Date.now(),date:handicapDate(),pair:matchup,g:game};fmFlowPublish(true);b.hidden=false;clearTimeout(fmOpAchievement.timer);fmOpAchievement.timer=setTimeout(()=>{b.hidden=true;fmOpNotice=null;fmFlowPublish(true)},11000)}
}
function fmOpBowlerNights(id){return data.weeks.filter(w=>data.teams[teamOf(id)].practiceSeedDate!==String(w.date).slice(0,10)).map(w=>{const games=w.games?.[id]||[],valid=games.filter(Number.isFinite);return {date:String(w.date).slice(0,10),games,series:valid.length===2?valid[0]+valid[1]:null}}).filter(w=>w.games.some(Number.isFinite)).sort((a,b)=>a.date.localeCompare(b.date))}
function fmOpProfile(id){
 const d=fmOpDialog('fmOpProfile','<h2>Bowler profile</h2><div class="toolbar"><label>Bowler <select id="fmOpProfileSelect">'+Array.from({length:36},(_,i)=>'<option value="'+i+'">'+esc(playerName(i))+' — '+esc(data.teams[teamOf(i)].name)+'</option>').join('')+'</select></label><button id="fmOpProfileClose">Close</button></div><div id="fmOpProfileData"></div>');
 $('fmOpProfileSelect').value=String(id??0);const draw=()=>{
  let id=+$('fmOpProfileSelect').value,st=statsFor(id),n=fmOpBowlerNights(id),vals=n.flatMap(x=>x.games.filter(Number.isFinite)),series=n.map(x=>x.series).filter(Number.isFinite),diff=series.length?n.filter(x=>x.series!==null).map(x=>Math.abs(x.games[0]-x.games[1])):[],avg=seasonAvg(id),last=vals.slice(-6),prior=vals.slice(-12,-6);
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const metrics=[['Season avg',avg],['Games',st.games],['Total pins',st.pins],['High game',vals.length?Math.max(...vals):'—'],['High series',series.length?Math.max(...series):'—'],['Avg game-to-game gap',diff.length?mean(diff).toFixed(1):'—'],['Last 6 vs previous 6',last.length===6&&prior.length===6?(mean(last)-mean(prior)).toFixed(1):'—']];
  $('fmOpProfileData').innerHTML='<div class="fmOpMetrics">'+metrics.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div><h3>Recorded nights</h3><table class="statstable"><tr><th>Date</th><th>G1</th><th>G2</th><th>Series</th></tr>'+[...n].reverse().map(x=>'<tr><td>'+esc(x.date)+'</td><td>'+esc(x.games[0]??'—')+'</td><td>'+esc(x.games[1]??'—')+'</td><td>'+esc(x.series??'—')+'</td></tr>').join('')+'</table><p class="muted">Practice and absence credits excluded from personal scores. Highs and trends use available individual game records; historical totals alone cannot establish game highs or strike/spare percentages.</p>'
 };$('fmOpProfileSelect').onchange=draw;$('fmOpProfileClose').onclick=()=>d.close();draw();d.showModal()
}
function fmOpRecords(){
 let a=[];for(let id=0;id<36;id++)for(const n of fmOpBowlerNights(id)){for(const [g,v] of n.games.entries())if(Number.isFinite(v))a.push({k:'High game',name:playerName(id),date:n.date,score:v,detail:'Game '+(g+1)});if(n.series!==null)a.push({k:'High series',name:playerName(id),date:n.date,score:n.series,detail:'Two games'})}
 for(const w of data.weeks)for(let t=0;t<4;t++){let name=data.teams[t].name,date=String(w.date).slice(0,10);if(data.teams[t].practiceSeedDate===date)continue;for(const [g,v] of (w.gameTotals?.[t]||[]).entries())if(Number.isFinite(v))a.push({k:'Team high game',name,date,score:v,detail:'Game '+(g+1)});if(Number.isFinite(w.scores?.[t]))a.push({k:'Team high series',name,date,score:w.scores[t],detail:'Two games'})}
 let form=Array.from({length:36},(_,id)=>{const v=fmOpBowlerNights(id).flatMap(n=>n.games.filter(Number.isFinite));if(v.length<12)return null;let sum=a=>a.reduce((x,y)=>x+y,0);return {name:playerName(id),delta:(sum(v.slice(-6))-sum(v.slice(-12,-6)))/6}}).filter(Boolean).sort((a,b)=>b.delta-a.delta);
 let h=['High game','High series','Team high game','Team high series'].map(k=>{let list=a.filter(x=>x.k===k).sort((x,y)=>y.score-x.score);return '<h3>'+k+'</h3><table class="statstable"><tr><th>Bowler / team</th><th>Score</th><th>Date</th><th></th></tr>'+list.slice(0,5).map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+x.score+'</td><td>'+esc(x.date)+'</td><td>'+esc(x.detail)+'</td></tr>').join('')+'</table>'}).join('')+(form.length?'<h3>Most improved recent form</h3><p class="muted">Last 6 recorded games versus preceding 6.</p><table class="statstable"><tr><th>Bowler</th><th>Average change</th></tr>'+form.slice(0,5).map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+ (x.delta>0?'+':'')+x.delta.toFixed(1)+'</td></tr>').join('')+'</table>':'');
 const d=fmOpDialog('fmOpRecords','<h2>Fort McIntosh Record Book</h2><p class="muted">This season · available recorded games only. Team scores include handicap and absence credits. Personal scores exclude absence and practice. Career records and past champions need an archived season history.</p>'+h+'<button id="fmOpRecordsClose">Close</button>');$('fmOpRecordsClose').onclick=()=>d.close();d.showModal()
}
/* Share only animation choices, never game results, roster, handicaps, or TV pairing. */
const FM_ANIM_FILE='fmduckpin-shared-animation-settings-v1.json';
const FM_ANIM_TYPES=['strike','spare','turkey'];
const FM_ANIM_MODES=['kids','club','christmas','all','custom'];
let fmAnimBusy=false;
function fmAnimValidate(payload){
 if(payload?.schema!=='fmduckpin-shared-animation-settings-v1'||!FM_ANIM_MODES.includes(payload.mode)||!Array.isArray(payload.off)||!payload.prefs||typeof payload.prefs!=='object'||Array.isArray(payload.prefs))throw Error('Invalid shared animation settings.');
 const allowed=new Set(cartoons.map(c=>c[3])),off=[...new Set(payload.off)],prefs={};
 if(off.some(k=>typeof k!=='string'||!allowed.has(k)))throw Error('Shared collection contains an unknown animation. Make sure both tablets have the same app update.');
 for(const [id,v] of Object.entries(payload.prefs)){
  if(!/^(0|[1-9]|[12][0-9]|3[0-5])$/.test(id)||!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(t=>!FM_ANIM_TYPES.includes(t)))throw Error('Invalid bowler animation preference.');
  prefs[id]={};for(const t of FM_ANIM_TYPES){const key=v[t]??'';if(typeof key!=='string'||(key&&!cartoons.some(c=>c[1]===t&&c[3]===key)))throw Error('Shared favorite is unavailable on this tablet. Update both tablets.');prefs[id][t]=key}
 }
 return {schema:payload.schema,mode:payload.mode,off,prefs,updatedAt:typeof payload.updatedAt==='string'?payload.updatedAt:''};
}
function fmAnimCurrent(){return fmAnimValidate({schema:'fmduckpin-shared-animation-settings-v1',mode:cartoonPrefs.mode,off:[...cartoonPrefs.off],prefs:fmOpRead().prefs||{}})}
function fmAnimCloudFile(files){
 const found=files.filter(f=>f.name===FM_ANIM_FILE);
 if(found.length>1)throw Error('Multiple shared animation files found. Contact the administrator; your local choices have not changed.');
 return found[0]||null;
}
function fmAnimCount(p){return Object.values(p.prefs).filter(v=>FM_ANIM_TYPES.some(t=>v[t])).length}
function fmAnimSetStatus(message){document.querySelectorAll('[data-fm-anim-status]').forEach(el=>el.textContent=message)}
function fmAnimApply(payload){
 const a=fmAnimValidate(payload),old=fmAnimCurrent(),oldOp=fmOpRead();
 try{
  // Back up local choices only. The operator's undo and correction history stay untouched.
  localStorage.setItem('fmduckpin-animation-settings-backup-v1',JSON.stringify(old));
  if(!fmOpWrite({...oldOp,prefs:a.prefs}))throw Error('Preferences could not be saved.');
  cartoonPrefs.mode=a.mode;cartoonPrefs.off=a.off;saveCartoonPrefs();
 }catch(e){
  fmOpWrite(oldOp);cartoonPrefs.mode=old.mode;cartoonPrefs.off=old.off;try{saveCartoonPrefs()}catch{}
  throw e;
 }
 $('cartoonMode').value=a.mode;cartoonSettings();
}
async function fmAnimTransfer(mode,refresh,saveBefore){
 if(fmAnimBusy||fmDriveBusy){fmAnimSetStatus('Another Drive operation is running. Try again shortly.');return}
 if(mode==='publish'&&saveBefore&&!saveBefore())return;
 fmAnimBusy=true;document.querySelectorAll('[data-fm-anim-action]').forEach(b=>b.disabled=true);
 try{
  fmAnimSetStatus('Connecting to Google Drive…');await needDrive();
  const f=fmAnimCloudFile(await listDriveFiles());
  if(mode==='load'){
   if(!f)throw Error('No shared animation settings yet. Publish them from the tablet with your preferred selections.');
   const a=fmAnimValidate(await readDriveFile(f));
   if(!confirm('Use the shared collection and favorites for '+fmAnimCount(a)+' bowler(s)? This replaces this tablet’s current animation choices only. No scores or other settings will change.')){fmAnimSetStatus('Load canceled.');return}
   fmAnimApply(a);refresh?.();fmAnimSetStatus('Shared animation settings loaded and saved on this tablet.');
  }else{
   const a=fmAnimCurrent();
   if(!confirm('Publish this tablet’s animation collection and all favorites ('+fmAnimCount(a)+' bowler(s)) for both tablets? '+(f?'This replaces the previous shared settings. ':'')+'On the other tablet, select Load shared animations. No scores will change.')){fmAnimSetStatus('Publish canceled.');return}
   const current=fmAnimCloudFile(await listDriveFiles());
   if(current?.id!==f?.id||current?.modifiedTime!==f?.modifiedTime)throw Error('The shared file changed elsewhere. Load/review the latest settings and try again.');
   await writeDriveFile(FM_ANIM_FILE,{...a,updatedAt:new Date().toISOString()},current);
   fmAnimSetStatus('Published! On the other tablet, tap Load shared animations.');
  }
 }catch(e){fmAnimSetStatus('Animation sync stopped: '+e.message);alert(e.message)}
 finally{fmAnimBusy=false;document.querySelectorAll('[data-fm-anim-action]').forEach(b=>b.disabled=false)}
}
function fmAnimShareControls(refresh,saveBefore){
 const box=document.createElement('div');box.className='fmAnimShare';box.innerHTML='<h3>Share animation settings</h3><p class="muted">Publish from the tablet with the complete favorites and custom collection. Load the shared settings on the other tablet. Scores and sound/volume remain separate.</p><div class="toolbar"><button type="button" class="green" data-fm-anim-action="publish">Publish shared animations</button><button type="button" class="primary" data-fm-anim-action="load">Load shared animations</button></div><p class="muted" role="status" data-fm-anim-status></p>';
 box.querySelector('[data-fm-anim-action="publish"]').onclick=()=>fmAnimTransfer('publish',refresh,saveBefore);
 box.querySelector('[data-fm-anim-action="load"]').onclick=()=>fmAnimTransfer('load',refresh);
 return box;
}

function fmOpPersonal(){
 const d=fmOpDialog('fmOpPersonal','<h2>Personalized animations</h2><p>Give each regular bowler a favorite strike, spare or turkey animation. Favorites are more likely (~65%) only when allowed in the selected animation mode. Other animations remain random. Save preferences on this tablet, then publish once to share with the other tablet.</p><label>Bowler <select id="fmOpAnimBowler">'+Array.from({length:36},(_,i)=>'<option value="'+i+'">'+esc(playerName(i))+' — '+esc(data.teams[teamOf(i)].name)+'</option>').join('')+'</select></label><div id="fmOpAnimChoices"></div><div class="toolbar"><button class="green" id="fmOpAnimSave">Save preferences</button><button id="fmOpAnimClose">Close</button></div><p id="fmOpAnimStatus" role="status"></p>');
 const types=['strike','spare','turkey'],draw=()=>{let v=fmOpRead().prefs?.[$('fmOpAnimBowler').value]||{};$('fmOpAnimChoices').innerHTML=types.map(t=>'<label class="fmOpAnimLabel">'+t+'<select id="fmOpAnim-'+t+'"><option value="">Random</option>'+cartoons.filter(c=>c[1]===t).map(c=>'<option value="'+esc(c[3])+'" '+(v[t]===c[3]?'selected':'')+'>'+esc(c[0])+'</option>').join('')+'</select></label>').join('')};
 const saveCurrent=()=>{let s=fmOpRead();s.prefs||={};s.prefs[$('fmOpAnimBowler').value]=Object.fromEntries(types.map(t=>[t,$('fmOpAnim-'+t).value]));const ok=fmOpWrite(s);$('fmOpAnimStatus').textContent=ok?'Saved on this tablet.':'Could not save permanently.';return ok};
 $('fmOpAnimBowler').onchange=draw;$('fmOpAnimSave').onclick=saveCurrent;$('fmOpAnimClose').onclick=()=>d.close();d.append(fmAnimShareControls(draw,saveCurrent));draw();d.showModal()
}
function fmOpPreferred(type,id,choices){if(id==null||isTemp(id))return null;const key=fmOpRead().prefs?.[id]?.[type];return key&&Math.random()<.65?choices.find(c=>c[3]===key)||null:null}
function fmOpRecovery(){
 let a=[];try{a=JSON.parse(localStorage.getItem(FM_OP_CHECK)||'[]')}catch{}
 let s=fmOpRead(),d=fmOpDialog('fmOpRecovery','<h2>Recovery & correction history</h2><p>Checkpoints stay on this tablet; download one for safekeeping. Never import an older full league file without reviewing it first: full import replaces all local league history.</p><h3>Recovery checkpoints (last 2)</h3>'+ (a.length?a.map((x,i)=>'<p>'+esc(x.date)+' · '+esc(x.reason)+' · '+esc(new Date(x.time).toLocaleString())+' <button data-fm-recovery="'+i+'">Download league JSON</button></p>').join(''):'<p>No checkpoints yet.</p>')+'<h3>Recent corrections</h3>'+((s.log||[]).length?'<table class="statstable"><tr><th>Date / bowler</th><th>Game / frame</th><th>Before → after</th></tr>'+s.log.map(x=>'<tr><td>'+esc(x.date)+'<br>'+esc(x.name)+'</td><td>G'+x.g+' · F'+x.i+'<br>'+esc(x.kind)+'</td><td>'+esc(x.before.join(', ')||'Empty')+' → '+esc(x.after.join(', ')||'Empty')+'</td></tr>').join('')+'</table>':'<p>No corrections logged yet.</p>')+'<button id="fmOpRecoveryClose">Close</button>');
 d.querySelectorAll('[data-fm-recovery]').forEach(b=>b.onclick=()=>{let c=a[+b.dataset.fmRecovery];downloadJSON(c.data,'Fort-McIntosh-'+c.date+'-Tablet-'+(c.tablet+1)+'-RECOVERY.json')});$('fmOpRecoveryClose').onclick=()=>d.close();d.showModal()
}
function fmOpInstall(){
 if(!fmOpIsScorer())return;
 const bar=document.createElement('div');bar.className='panel fmOpBar';bar.innerHTML='<div class="toolbar"><button class="green" id="fmOpSetupButton">LEAGUE NIGHT SETUP</button><button id="fmOpUndo">Undo last ball</button><button id="fmOpRecoveryButton">Recovery & corrections</button></div><p id="fmOpAchievement" role="status" hidden></p>';
 $('monitor').prepend(bar);
 $('fmOpSetupButton').onclick=fmOpSetup;$('fmOpRecoveryButton').onclick=fmOpRecovery;
 const stats=document.createElement('div');stats.className='toolbar fmOpStats';stats.innerHTML='<button id="fmOpProfileBtn" class="primary">Bowler profiles</button><button id="fmOpRecordBtn" class="primary">Record book</button><button id="fmOpAnimBtn">Personalized animations</button>';
 $('statsContent').before(stats);$('fmOpProfileBtn').onclick=()=>fmOpProfile(0);$('fmOpRecordBtn').onclick=fmOpRecords;$('fmOpAnimBtn').onclick=fmOpPersonal;
 $('animCount').after(fmAnimShareControls());
 fmOpInstallMaster();fmOpInstallUndo();
 const oldDrive=fmDriveAction;fmDriveAction=async function(mode){if(mode==='sync'&&fmOpHasScores()&&!fmDriveBusy)fmOpCheckpoint('Before league sync');return oldDrive.apply(this,arguments)};
 const oldRender=render;render=function(){let r=oldRender.apply(this,arguments);fmOpUpdateUndo();return r};
 const oldNew=$('newNight').onclick;$('newNight').onclick=()=>{if(fmOpHasScores()&&!fmOpRecorded())return alert('Current scores are not fully recorded. Save & Sync on both tablets first.');if(fmOpHasScores()&&!fmOpCheckpoint('Before clearing current scores'))return alert('Checkpoint failed. Current scores retained.');oldNew.call($('newNight'));if(!fmOpHasScores()){let s=fmOpRead();s.undo=null;fmOpWrite(s);fmOpUpdateUndo()}};
 const oldDate=$('leagueDate').onchange;let dateBefore=handicapDate();$('leagueDate').onchange=e=>{dateBefore=cloudSetting('date',dateBefore);const next=e.target.value;if(next!==dateBefore&&fmOpHasScores()){e.target.value=dateBefore;return alert('Current scores are loaded. Use League Night Setup to finish and prepare a new date, rather than relabeling scores.')}if(!next){e.target.value=dateBefore;return}dateBefore=next;oldDate.call($('leagueDate'),e)};
 // Block ordinary scoring/attendance alterations of a recorded night; existing Master Edit validates complete four-team results.
 document.addEventListener('click',e=>{let b=e.target.closest('button');if(b&&b.dataset.absent!==undefined&&fmOpRecorded()){e.preventDefault();e.stopImmediatePropagation();alert('Recorded night: attendance corrections require administrator review.')}},true);
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!(b.dataset.roll!==undefined||b.dataset.spare!==undefined||b.dataset.absent!==undefined||b.id==='meSave'))return;const ctx=fmFlowContext();if(!ctx||fmFlowComplete(ctx))return;queueMicrotask(()=>{const now=fmFlowContext();if(now?.key===ctx.key&&fmFlowComplete(now))fmOpCheckpoint('Game '+ctx.g+' complete')})},true);
 fmOpUpdateUndo()
}
