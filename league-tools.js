/* Fort McIntosh: date-specific history reconciliation and local weekly recap. */
const fmDay = v => String(v||'').slice(0,10);
const fmDateValid = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
const fmSum = a => a.reduce((s,n)=>s+n,0);
const fmEqual = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const fmScore = n => Number.isInteger(n)&&n>=0&&n<=300;
const fmPlayerGames = a => Array.isArray(a)&&a.length===2&&a.every(n=>n===null||fmScore(n));
const fmTeamGames = a => Array.isArray(a)&&a.length===2&&a.every(n=>Number.isFinite(n)&&n>=0);
const fmHasTotal = n => Number.isFinite(n)&&n>=0;
const fmTeams = [0,1,2,3];
const FM_PRACTICE='2026-11-03', FM_FIRST_OFFICIAL='2026-11-10', FM_SEED_METHOD='carry-one-v1';
function fmUsesSeed(t){return t?.startingAverageMethod===FM_SEED_METHOD}
function fmIsPractice(state,date,t){return date===FM_PRACTICE&&(t===undefined?state.teams.every(x=>x.practiceSeedDate===date):state.teams[t]?.practiceSeedDate===date)}
function fmSeedMismatch(state,x){return !!fmUsesSeed(state.teams[x.team])!==!!fmUsesSeed(x.teamInfo)||state.teams[x.team]?.practiceSeedDate!==x.teamInfo?.practiceSeedDate}

function fmBefore(state,id,date){
  const t=state.teams[Math.floor(id/9)],b=t.baseline?.[id%9]||{games:0,pins:0,through:''};
  // A baseline that includes the selected night cannot establish its pre-night average.
  if(b.through&&fmDay(b.through)>=date&&b.games>0)return null;
  const vals=state.weeks.filter(w=>!fmIsPractice(state,fmDay(w.date),Math.floor(id/9))&&fmDay(w.date)<date&&(!b.through||fmDay(w.date)>fmDay(b.through)))
    .flatMap(w=>(w.games?.[id]||[]).filter(fmScore));
  const seed=Math.round(Number(t.startingAverages?.[id%9])||0),weight=fmUsesSeed(t)?1:0;
  const count=(b.games||0)+vals.length+weight;
  const avg=count?Math.round(((b.pins||0)+fmSum(vals)+seed*weight)/count):seed;
  return {avg,count};
}
function fmWeek(state,date,create=false){
  const found=state.weeks.filter(w=>fmDay(w.date)===date);
  if(found.length>1)throw Error('Duplicate historical records for '+date+'. Resolve them using a league backup before syncing.');
  if(found.length)return found[0];
  if(!create)return undefined;
  const w={date:date+'T12:00:00.000Z',games:{}};state.weeks.push(w);return w;
}
function fmHistoryItem(w,t){
  return {date:w.date,matchups:w.matchups,gameTotals:w.gameTotals?.[t],historicalHandicap:w.handicaps?.[t],combined:w.scores?.[t],games:Object.fromEntries(teamKeys(t).filter(id=>fmPlayerGames(w.games?.[id])).map(id=>[id,w.games[id]]))};
}
function fmHistoryComplete(w,t){
  return !!w&&validPairs(w.matchups)&&fmHasTotal(w.scores?.[t])&&fmTeamGames(w.gameTotals?.[t])&&fmSum(w.gameTotals[t])===w.scores[t]&&teamKeys(t).every(id=>fmPlayerGames(w.games?.[id]));
}
function fmMeaningful(h){
  return fmHasTotal(h.combined)||fmTeamGames(h.gameTotals)||Object.values(h.games||{}).some(fmPlayerGames);
}
function fmHistoryPlan(state){
  return {state:structuredClone(state),conflicts:[],filled:0,notes:[],pairs:new Map()};
}
function fmMergeHistorical(plan,h,t,source,fillOnly=false){
  const date=fmDay(h.date);
  if(!fmDateValid(date)||!fmMeaningful(h)||fmIsPractice(plan.state,date,t))return;
  const s=plan.state,w=fmWeek(s,date,true);w.games||={};
  const label=date+' · '+s.teams[t].name;
  const fields=[];
  if(fmHasTotal(h.combined))fields.push(['combined',()=>w.scores?.[t],v=>{w.scores||=Array(4).fill(null);w.scores[t]=v},h.combined]);
  if(fmTeamGames(h.gameTotals))fields.push(['game totals',()=>w.gameTotals?.[t],v=>{w.gameTotals||=Array(4).fill(null);w.gameTotals[t]=v},h.gameTotals]);
  if(fmHasTotal(h.historicalHandicap))fields.push(['handicap',()=>w.handicaps?.[t],v=>{w.handicaps||=Array(4).fill(null);w.handicaps[t]=v},h.historicalHandicap]);
  for(const id of teamKeys(t))if(fmPlayerGames(h.games?.[id]))fields.push([s.teams[t].players[id%9],()=>w.games[id],v=>{w.games[id]=v},h.games[id]]);
  const diff=fields.filter(([k,get,set,v])=>get()!=null&&!fmEqual(get(),v));
  // Older dated files are recovery sources only. Never silently replace a newer correction.
  if(fillOnly&&diff.length){
    plan.notes.push(label+' — older upload differs; not used to fill this record.');
    return;
  }
  if(validPairs(h.matchups)){
    const pairKey=p=>p.map(a=>[...a].sort().join('-')).sort().join('|');
    const prior=plan.pairs.get(date);
    if(prior&&pairKey(prior)!==pairKey(h.matchups))throw Error('Uploaded historical matchups disagree for '+date+'. No scores changed.');
    if(!fillOnly)plan.pairs.set(date,h.matchups);
    if(w.matchups&&validPairs(w.matchups)&&pairKey(w.matchups)!==pairKey(h.matchups)){
      if(fillOnly){plan.notes.push(label+' — older upload has different matchups; not used.');return}
      plan.conflicts.push(label+' — matchups: '+JSON.stringify(w.matchups)+' → '+JSON.stringify(h.matchups));
    }
    if(!validPairs(w.matchups)||!fillOnly&&pairKey(w.matchups)!==pairKey(h.matchups)){
      w.matchups=structuredClone(h.matchups);s.matchups||={};s.matchups[date]=structuredClone(h.matchups);
    }
  }
  for(const [k,get,set,v] of fields){
    const old=get();
    if(old==null){set(structuredClone(v));plan.filled++}
    else if(!fmEqual(old,v)&&!fillOnly){
      plan.conflicts.push(label+' — '+k+': '+JSON.stringify(old)+' → '+JSON.stringify(v)+' ('+source+')');
      set(structuredClone(v));
    }
  }
}
function fmLatestFile(files,date,t){
  return files.filter(f=>f.name===teamFilename(date,t)).sort((a,b)=>String(b.modifiedTime).localeCompare(String(a.modifiedTime)))[0];
}
function fmCloudDates(files){
  return [...new Set(files.map(f=>/^fmduckpin-v2-(\d{4}-\d{2}-\d{2})-team-[1-4]\.json$/.exec(f.name)?.[1]).filter(Boolean))].sort();
}
function fmValidateDated(x,date,t){
  if(x?.schema!=='fmduckpin-team-v2'||x.date!==date||x.team!==t||!validPairs(x.matchups||[[0,1],[2,3]])||!Array.isArray(x.teamInfo?.players)||x.teamInfo.players.length!==9||!x.scores||!x.absent)throw Error('Invalid cloud record for '+date+', team '+(t+1));
  for(const id of teamKeys(t))for(let g=1;g<=2;g++){
    const k=scoreKey(g,id),fs=x.scores[k];
    if(!Array.isArray(fs)||fs.length>10||fs.some(f=>!Array.isArray(f)||f.some(n=>!Number.isInteger(n)||n<0||n>10))||(!x.absent[k]&&!scoreDetails(fs).finished))throw Error('Incomplete or invalid cloud score for '+date+', '+k);
  }
}
function fmDatedHistory(x){
  const games={},tot=[0,0];
  const hc=fmHasTotal(x.handicap)?x.handicap:null;
  let exact=hc!==null;
  for(const id of teamKeys(x.team)){
    games[id]=[1,2].map(g=>{
      const k=scoreKey(g,id);
      if(x.absent[k]){
        const credit=x.absencePins?.[id];
        if(!fmHasTotal(credit))exact=false;else tot[g-1]+=credit;
        return null;
      }
      const n=scoreDetails(x.scores[k]).total;tot[g-1]+=n;return n;
    });
  }
  const gameTotals=exact?tot.map(n=>n+hc):undefined;
  return {date:x.date,matchups:x.matchups||[[0,1],[2,3]],games,gameTotals,combined:gameTotals?fmSum(gameTotals):undefined,historicalHandicap:hc};
}
function fmAudit(state,before,cloudDates=[]){
  const dates=new Set(cloudDates.filter(d=>d<before&&!fmIsPractice(state,d)));
  for(const w of state.weeks)if(fmDay(w.date)<before&&!fmIsPractice(state,fmDay(w.date))&&(w.scores?.some(fmHasTotal)||w.gameTotals?.some(fmTeamGames)))dates.add(fmDay(w.date));
  const gaps=[],legacy=[];
  for(const date of [...dates].sort()){
    const w=fmWeek(state,date);
    for(const t of fmTeams){
      const name=state.teams[t].name;
      const missing=teamKeys(t).filter(id=>!fmPlayerGames(w?.games?.[id])).length;
      if(!fmHasTotal(w?.scores?.[t])||missing||!validPairs(w?.matchups))
        gaps.push(date+' · '+name+': '+[!fmHasTotal(w?.scores?.[t])?'missing team result':'',missing?missing+' missing bowler records':'',!validPairs(w?.matchups)?'missing matchups':''].filter(Boolean).join(', '));
      else if(!fmTeamGames(w?.gameTotals?.[t]))legacy.push(date+' · '+name+' — combined total only');
      else if(fmSum(w.gameTotals[t])!==w.scores[t])gaps.push(date+' · '+name+': game totals do not match combined score');
    }
  }
  return {gaps,legacy};
}
async function fmBuildHistory(state,date,incoming,files,preferLocal=false){
  const plan=fmHistoryPlan(state);
  // Prefer the newer selected-night team snapshots for each team's earlier records.
  for(const x of incoming)for(const h of x.history||[])if(fmDay(h.date)<date)fmMergeHistorical(plan,h,x.team,'current upload',preferLocal);
  const days=fmCloudDates(files).filter(d=>d<date&&!fmIsPractice(plan.state,d));
  // Before a new night's first upload, the most recent earlier snapshot can recover
  // older manual history that never had a dedicated dated cloud file.
  const readCache=new Map();
  for(const t of fmTeams)if(!incoming.some(x=>x.team===t)){
    const prior=days.slice().reverse().find(d=>fmLatestFile(files,d,t));
    if(!prior)continue;
    const f=fmLatestFile(files,prior,t),x=await readDriveFile(f);fmValidateDated(x,prior,t);readCache.set(f.id,x);
    for(const h of x.history||[])if(fmDay(h.date)<prior)fmMergeHistorical(plan,h,t,'older snapshot',true);
  }
  // Only fetch an older date when a team is missing recorded information.
  for(const day of days)for(const t of fmTeams){
    if(fmHistoryComplete(fmWeek(plan.state,day),t))continue;
    const f=fmLatestFile(files,day,t);if(!f)continue;
    const x=readCache.get(f.id)||await readDriveFile(f);fmValidateDated(x,day,t);
    fmMergeHistorical(plan,fmDatedHistory(x),t,'dated upload',true);
  }
  plan.audit=fmAudit(plan.state,date,days);
  return plan;
}
function fmHistoryConsent(plan){
  if(!plan.conflicts.length)return true;
  const list=plan.conflicts.join('\n');
  return confirm('HISTORICAL SCORE CONFLICT — '+plan.conflicts.length+' difference(s).\n\n'+list+'\n\nOnly choose OK if the newer uploaded history is correct. Cancel keeps your existing records, and no scores will be changed. Export a backup before accepting changes.');
}
function fmIssues(audit){
  return audit.gaps.slice(0,8).join('\n')+(audit.gaps.length>8?'\n… '+(audit.gaps.length-8)+' more':'');
}
function fmCurrentChanges(state,date,teams=fmTeams){
  const pairs=state.matchups?.[date]||[[0,1],[2,3]],changes=[];
  const averages=fmTeams.map(t=>teamKeys(t).map(id=>fmBefore(state,id,date)));
  if(averages.flat().some(v=>v===null))throw Error('A historical baseline includes this date. Pre-night averages cannot be verified.');
  state.handicapLocks||={};state.handicapOverrides||={};state.absencePins||={};
  pairs.forEach(([a,b],i)=>{
    if(!teams.includes(a)&&!teams.includes(b))return;
    const av=[fmSum(averages[a].map(v=>v.avg)),fmSum(averages[b].map(v=>v.avg))],hc=[Math.max(0,av[1]-av[0]),Math.max(0,av[0]-av[1])],key=date+'-'+i,old=state.handicapLocks[key];
    if(old&&!fmEqual(old.handicaps,hc)){
      [a,b].forEach((t,j)=>{if(state.handicapOverrides[date+'-'+t]===undefined&&old.handicaps?.[j]!==hc[j])changes.push(state.teams[t].name+' handicap: '+old.handicaps?.[j]+' → '+hc[j]+' pins/game')});
    }
    state.handicapLocks[key]={averages:av,handicaps:hc,date};
  });
  for(const t of teams)for(const id of teamKeys(t)){
    if(![1,2].some(g=>state.absent?.[scoreKey(g,id)]))continue;
    const key=date+'-'+id,credit=Math.floor(averages[t][id%9].avg*.9+1e-9),old=state.absencePins[key];
    if(Number.isFinite(old)&&old!==credit)changes.push(state.teams[t].players[id%9]+' absence credit: '+old+' → '+credit+' pins/game');
    state.absencePins[key]=credit;
  }
  return changes;
}
function fmCreditConsent(changes){
  return !changes.length||confirm('PRE-NIGHT AVERAGE CHECK\n'+changes.join('\n')+'\n\nOK applies the corrected automatic handicaps and 90% absence credits for this date only. Manual handicaps and individual scores will not change. Cancel keeps existing records.');
}
function fmCurrentFrameConflict(state,x){
  return teamKeys(x.team).some(id=>[1,2].some(g=>{
    const k=scoreKey(g,id),a=state.scores?.[k]||[],b=x.scores[k]||[],abs=!!state.absent?.[k];
    return (abs||a.some(f=>f?.length))&&(abs!==!!x.absent[k]||!fmEqual(a,b));
  }));
}
function fmImportCurrent(x){
  // Historical data is reconciled separately. Do not let an import overwrite it.
  importTeam({...x,history:[]});
}
function fmStaged(fn){
  const prior=fmStaging;fmStaging=true;
  try{return fn()}finally{fmStaging=prior}
}
function fmRecordedComparison(before,after,date){
  const a=fmWeek(before,date),b=fmWeek(after,date);
  return a&&b&&a.scores?.every(fmHasTotal)&&(!fmEqual(a.gameTotals,b.gameTotals)||!fmEqual(a.scores,b.scores)||!fmEqual(a.games,b.games)||!fmEqual(a.handicaps,b.handicaps));
}
async function fmReadCurrent(files,date){
  const rows=[];
  for(const t of fmTeams){
    const f=fmLatestFile(files,date,t);if(!f)continue;
    const x=await readDriveFile(f);fmValidateDated(x,date,t);validatePayload(x,date,t);rows.push(x);
  }
  return rows;
}
let fmDriveBusy=false;
async function fmDriveAction(mode){
  if(fmDriveBusy)return;
  const date=$('leagueDate').value;
  if(!date)return alert('Choose a league-night date.');
  const teams=weeklyPairs()[+$('tabletAssignment').value];
  if(mode==='upload'&&!teams.every(teamComplete))return alert('Upload blocked: both games must be complete for your assigned teams.');
  fmDriveBusy=true;
  const buttons=['syncDrive','uploadDrive','historyCheck'];
  buttons.forEach(k=>$(k).disabled=true);
  const original=structuredClone(data),snapshot=JSON.stringify(data);
  let committed=false;
  try{
    cloudStatus('Checking uploaded history and pre-night averages…');
    await needDrive();
    const files=await listDriveFiles(),incoming=await fmReadCurrent(files,date);
    if(mode!=='upload'&&incoming.some(x=>fmSeedMismatch(original,x)))throw Error('Starting-average correction differs between this tablet and uploaded records. Apply the season correction on both tablets, upload both assigned pairs, THEN sync. No records changed.');
    let plan=await fmBuildHistory(original,date,incoming,files);
    if(JSON.stringify(data)!==snapshot||$('leagueDate').value!==date)throw Error('Local scores or league date changed during this check. Please try again.');
    if(mode==='upload'&&plan.conflicts.length){
      if(!confirm('Existing local history differs from the cloud snapshot:\n'+plan.conflicts.join('\n')+'\n\nOK keeps your LOCAL historical corrections and publishes them. Choose this only if the local history is verified correct. Cancel stops the upload.')){cloudStatus('Upload canceled; local history preserved.');return}
      plan=await fmBuildHistory(original,date,incoming,files,true);
      if(JSON.stringify(data)!==snapshot||$('leagueDate').value!==date)throw Error('Local scores or league date changed during this check. Please try again.');
    }else if(!fmHistoryConsent(plan)){cloudStatus('History conflict — canceled; existing scores preserved.');return}
    const candidate=plan.state;
    const gaps=plan.audit.gaps;
    if(gaps.length){
      // Save recovered history only if explicitly requested, never publish calculations from gaps.
      if(mode==='check'&&plan.filled&&confirm('History still has gaps:\n'+fmIssues(plan.audit)+'\n\nSave the recovered historical fields only? Current scores and existing handicap locks remain unchanged.')){data=candidate;committed=true;persist();render()}
      cloudStatus('History check: '+gaps.length+' unresolved gap(s). Upload/automatic rebuild blocked; keep backups.');
      alert('Incomplete prior history. No new results published.\n'+fmIssues(plan.audit)+'\n\nRecover or verify those records before calculating this night.');return;
    }
    if(mode==='sync'){
      const baselines=incoming.filter(x=>!fmEqual(original.teams[x.team].startingAverages,x.teamInfo.startingAverages)||!fmEqual(original.teams[x.team].baseline||[],x.teamInfo.baseline||[]));
      if(baselines.length&&!confirm('Starting averages or historical baseline totals differ for '+baselines.map(x=>candidate.teams[x.team].name).join(', ')+'. Apply the uploaded baseline(s)? Cancel preserves local data.'))return;
      const conflicts=incoming.filter(x=>fmCurrentFrameConflict(original,x));
      if(conflicts.length&&!confirm('Current scores differ for '+conflicts.map(x=>candidate.teams[x.team].name).join(', ')+'. Replace these teams’ local scores with the uploaded scores? Cancel preserves all scores.')){cloudStatus('Sync canceled; local scores preserved.');return}
    }
    // Apply any changes in a staging copy; nothing persists until all checks pass.
    const previous=data;
    let changes=[],finished=false;
    try{
      data=candidate;
      fmStaged(()=>{
        if(mode==='sync')for(const x of incoming)fmImportCurrent(x);
        if(mode!=='check'||!fmWeek(candidate,date)?.scores?.every(fmHasTotal)){
          changes=fmCurrentChanges(candidate,date,mode==='upload'?teams:fmTeams);
        }else{
          // History check must not rewrite a completed night merely because it was opened.
          const test=structuredClone(candidate);changes=fmCurrentChanges(test,date);
          if(changes.length)plan.notes.push('Recorded night has different calculated credits. Use Sync League or Recalculate before republishing.');
          changes=[];
        }
        if(mode==='sync'&&incoming.length===4)finished=rebuildNight(date);
        if(mode==='upload'&&fmWeek(candidate,date)&&fmTeams.every(teamComplete))finished=rebuildNight(date);
        if(mode==='sync')for(const x of incoming){
          if(x.handicapMode==='AUTO'&&Number.isFinite(x.handicap)&&x.handicap!==handicapFor(x.team))changes.push(candidate.teams[x.team].name+' uploaded handicap: '+x.handicap+' → '+handicapFor(x.team));
        }
      });
    }finally{data=previous}
    if(!fmCreditConsent(changes)){cloudStatus('Average check canceled; existing scores preserved.');return}
    if(finished&&fmRecordedComparison(original,candidate,date)&&!confirm('The recorded result for '+date+' differs from the rebuilt result. Replace this date’s recorded result with the verified uploaded scores? Other historical dates are not recalculated.')){cloudStatus('Sync canceled; recorded results preserved.');return}
    if(mode==='upload'&&!confirm('Upload completed scores for '+teams.map(t=>candidate.teams[t].name).join(' and ')+' on '+date+'? Existing cloud files for these teams/date will be replaced.'))return;
    data=candidate;committed=true;persist();render();
    // Name changes published by the administrator remain authoritative.
    try{await pullAdmin(files);persist();render()}catch(e){plan.notes.push('Published names could not be refreshed: '+e.message)}
    if($('leagueDate').value!==date)throw Error('League date changed. Review your local data and retry.');
    if(mode==='upload'){
      const uploadSnapshot=JSON.stringify(data),latest=await listDriveFiles();
      if(JSON.stringify(data)!==uploadSnapshot||$('leagueDate').value!==date)throw Error('Local scores changed. Recheck before retrying.');
      for(const t of teams){
        const old=fmLatestFile(files,date,t),now=fmLatestFile(latest,date,t);
        if(old?.id!==now?.id||old?.modifiedTime!==now?.modifiedTime)throw Error('Cloud scores changed during upload preparation. Recheck before retrying.');
      }
      const payloads=teams.map(t=>teamPayload(t,date));
      for(const x of payloads)await writeDriveFile(teamFilename(date,x.team),x,fmLatestFile(latest,date,x.team));
    }
    const tip=plan.audit.legacy.length?' • older combined-only results retained':'';
    const note=plan.notes.length?' • '+plan.notes.length+' older-source note(s)':'';
    const recovered=plan.filled?' • '+plan.filled+' missing history fields recovered':' • prior history checked';
    const status=mode==='upload'?'Upload successful for both assigned teams':mode==='check'?'History check complete':('Synced '+incoming.length+'/4 teams for '+date+(finished?' • season statistics and standings updated':' • waiting for all four current team uploads'));
    cloudStatus(status+recovered+tip+note);
    alert(status+recovered+(plan.audit.legacy.length?'\nOlder combined-only results retained.':'')+(plan.notes.length?'\n'+plan.notes.slice(0,5).join('\n'):''));
    return {ok:true,mode,teams:incoming.length,finished,date,status};
  }catch(e){
    cloudStatus((mode==='upload'?'Upload':'History/sync')+' stopped: '+e.message);alert(e.message);
  }finally{buttons.forEach(k=>$(k).disabled=false);fmDriveBusy=false}
}

/* Recap: all results and awards are computed locally, with no API key or network. */
function fmRanks(weeks){
  const r=standingsFor(weeks),rows=fmTeams.map(i=>{
    const n=r.wins[i]+r.losses[i]+r.ties[i];
    return {i,w:r.wins[i],l:r.losses[i],t:r.ties[i],n,pct:n?(r.wins[i]+r.ties[i]/2)/n:0}
  }).sort((a,b)=>b.pct-a.pct||a.i-b.i);
  rows.forEach((r,i)=>r.rank=1+rows.slice(0,i).filter(x=>Math.abs(x.pct-r.pct)>1e-10).length);
  return rows;
}
function fmFullNight(w){
  return !!w&&validPairs(w.matchups)&&fmTeams.every(t=>fmHistoryComplete(w,t));
}
function fmRecap(state,date){
  const w=fmWeek(state,date);
  if(!fmDateValid(date)||!fmFullNight(w))throw Error('The selected night does not have complete four-team results and individual scores. Sync both tablets before generating a recap.');
  const names=state.teams.map(t=>t.name),name=id=>state.teams[Math.floor(id/9)].players[id%9];
  const dateText=new Date(date+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  const past=state.weeks.filter(x=>fmDay(x.date)<date),through=[...past,w],prior=fmRanks(past),now=fmRanks(through);
  const weekIndex=Math.floor(Date.parse(date+'T00:00:00Z')/604800000);
  const openers=['The pins have settled, the scores are in, and bragging rights have officially been awarded.','Another night in the books. Some bowlers brought the heat, others brought the entertainment.','It was another night of flying pins, clutch marks and questionable excuses at the club.','The lanes have spoken: the scorecards tell the story, even if the bowlers tell it a little differently.'];
  const closers=['Until next week: keep the balls rolling and the excuses creative! 🎳','See you next week. Bring your A-game — the pins aren’t going to knock themselves down! 🎳','That’s a wrap. May your next frame be a strike and your excuses be believable! 🎳','Back to the lanes next week. Bragging rights are officially up for grabs again! 🎳'];
  const jokeIndex=weekIndex%openers.length;
  const hasPrior=prior.some(r=>r.n),winTeams=new Set(),lines=['🎳 *FORT McINTOSH DUCKPIN LEAGUE*','*Weekly Bowling Recap — '+dateText+'*','',openers[jokeIndex],'','🏆 *THE MATCHUPS*'];
  for(const [a,b] of w.matchups){
    const ga=w.gameTotals[a],gb=w.gameTotals[b],sa=w.scores[a],sb=w.scores[b];
    const decisions=[Math.sign(ga[0]-gb[0]),Math.sign(ga[1]-gb[1]),Math.sign(sa-sb)];
    const wa=decisions.filter(n=>n===1).length,wb=decisions.filter(n=>n===-1).length,ties=3-wa-wb;
    if(wa>wb)winTeams.add(a);else if(wb>wa)winTeams.add(b);
    let story=wa===3?names[a]+' swept the matchup 3–0.':wb===3?names[b]+' swept the matchup 3–0.':wa>wb?names[a]+' took '+wa+' of the three decisions.':wb>wa?names[b]+' took '+wb+' of the three decisions.':'The teams split the decisions evenly.';
    if(ties)story+=' '+ties+' tied decision'+(ties===1?'':'s')+'.';
    const margin=Math.abs(sa-sb);
    if(margin===0)story+=' The two-game totals were dead even.';
    else story+=' '+names[sa>sb?a:b]+' won the combined total by '+margin+' pin'+(margin===1?'':'s')+'.';
    const gameLine=decisions.slice(0,2).map((n,i)=>'Game '+(i+1)+': '+(n===0?'tie':names[n>0?a:b])).join(' · ');
    lines.push('',story,gameLine,names[a]+': '+ga.join(' / ')+' = '+sa,names[b]+': '+gb.join(' / ')+' = '+sb);
  }
  const players=Array.from({length:36},(_,id)=>{
    const g=w.games[id],scores=g.filter(fmScore),pre=fmBefore(state,id,date),series=scores.length===2?fmSum(scores):null;
    return {id,name:name(id),team:Math.floor(id/9),g,scores,series,pre,delta:series===null||!pre||pre.count===0?null:series-2*pre.avg,spread:series===null?null:Math.abs(g[0]-g[1])};
  });
  const two=players.filter(p=>p.series!==null),actual=players.filter(p=>p.scores.length),up=two.filter(p=>p.delta!==null&&p.delta>0);
  const best=(items,key,min=false)=>{
    if(!items.length)return [];
    const v=(min?Math.min:Math.max)(...items.map(key));return items.filter(x=>key(x)===v)
  };
  const person=p=>p.name;
  const tied=(items,detail)=>items.map(p=>person(p)+' — '+detail(p)).join('; ');
  const high=best(actual,p=>Math.max(...p.scores)),series=best(two,p=>p.series),consistent=best(two,p=>p.spread,true);
  // The Shoes award is a single scratch game, not a two-game series.
  // A bowler who missed one game is still eligible for the game actually bowled.
  const singleImprovement=p=>Math.max(...p.scores)-p.pre.avg;
  const shoes=best(actual.filter(p=>p.pre&&(p.pre.count>0||p.pre.avg>0)&&singleImprovement(p)>0),singleImprovement);
  const mvp=best(up.filter(p=>winTeams.has(p.team)),p=>p.delta);
  lines.push('','🌟 *WEEKLY AWARDS*');
  if(mvp.length)lines.push('🏅 *MVP — Match Winner’s Edge:* '+tied(mvp,p=>p.series+' total, '+p.delta+' pins above two-game average on a winning team')+'.');
  else lines.push('🏅 *MVP:* '+(series.length?tied(series,p=>p.series+' scratch pins (top series; no qualifying above-average winner)'):'No qualifying two-game score')+'.');
  if(shoes.length)lines.push('🧦 *Bowled Outta Their Shoes:* '+tied(shoes,p=>Math.max(...p.scores)+' pins (Game '+[1,2].filter(g=>p.g[g-1]===Math.max(...p.scores)).join(' & ')+') vs. '+p.pre.avg+' entering avg (+'+singleImprovement(p)+' pins)')+'. Somebody check those bowling shoes!');
  else lines.push('🧦 *Bowled Outta Their Shoes:* No qualifying above-average individual game this week.');
  if(high.length)lines.push('🔥 *High Game:* '+tied(high,p=>Math.max(...p.scores)+' pins (Game '+[1,2].filter(g=>p.g[g-1]===Math.max(...p.scores)).join(' & ')+')')+'.');
  if(series.length)lines.push('👑 *High Series:* '+tied(series,p=>p.g.join(' + ')+' = '+p.series+' pins')+'.');
  if(consistent.length)lines.push('🎯 *Steady Eddie — Consistency Award:* '+tied(consistent,p=>p.g.join(' / ')+' ('+p.spread+'-pin difference)')+'.');
  const highlighted=new Set([...mvp,...shoes,...high,...series,...consistent].map(p=>p.id));
  const honorable=up.filter(p=>!highlighted.has(p.id)).sort((a,b)=>b.delta-a.delta||a.id-b.id).slice(0,3);
  if(honorable.length)lines.push('👏 *Honorable Mentions:* '+tied(honorable,p=>'+'+p.delta+' over expected two-game total')+'.');
  lines.push('','📈 *LEAGUE STANDINGS*');
  for(const r of now){
    const prev=prior.find(p=>p.i===r.i),move=hasPrior&&prev?r.rank<prev.rank?'⬆️ up '+(prev.rank-r.rank):r.rank>prev.rank?'⬇️ down '+(r.rank-prev.rank):'↔️ unchanged':'';
    lines.push(r.rank+'. '+names[r.i]+' — '+r.w+'W / '+r.l+'L'+(r.t?' / '+r.t+'T':'')+(move?' · '+move:''));
  }
  const leader=now.filter(r=>r.rank===1).map(r=>names[r.i]);
  lines.push('',leader.length>1?leader.join(' and ')+' share the league lead.':leader[0]+' holds the league lead.', '', closers[jokeIndex],'', '_Team totals include handicaps and absence credits. Individual awards use actual scratch scores only; above-average awards use the rounded average entering that night. Standings ranked by win percentage, tied ranks shared._');
  if(past.some(x=>x.scores?.some(fmHasTotal)&&!fmFullNight(x)))lines.push('_Some earlier historical records are incomplete; standings/entering averages reflect the recorded history._');
  return lines.join('\n');
}
function fmOpenRecap(){
  const dates=[...new Set(data.weeks.filter(w=>validPairs(w.matchups)&&w.scores?.length===4&&w.scores.every(fmHasTotal)).map(w=>fmDay(w.date)))].sort().reverse();
  if(!dates.length)return alert('Record or sync a completed league night first.');
  $('recapDate').innerHTML=dates.map(d=>'<option>'+esc(d)+'</option>').join('');
  if(dates.includes(handicapDate())&&!document.body.classList.contains('spectator'))$('recapDate').value=handicapDate();
  $('recapDialog').showModal();fmDrawRecap();
}
function fmDrawRecap(){
  const text=$('recapText'),status=$('recapStatus');
  try{text.value=fmRecap(data,$('recapDate').value);status.textContent='Ready to copy, share or save. You can edit the wording first.'}
  catch(e){text.value='';status.textContent=e.message}
  for(const key of ['recapCopy','recapShare','recapDownload'])$(key).disabled=!text.value;
}
async function fmCopyRecap(){
  const el=$('recapText');
  try{await navigator.clipboard.writeText(el.value);$('recapStatus').textContent='Copied! Open WhatsApp and paste it into the group chat.'}
  catch{el.focus();el.select();if(document.execCommand('copy'))$('recapStatus').textContent='Copied! Paste into WhatsApp.';else $('recapStatus').textContent='Text selected. Long-press, then Copy.'}
}
async function fmShareRecap(){
  if(navigator.share)try{await navigator.share({text:$('recapText').value});$('recapStatus').textContent='Share menu opened.';return}catch(e){if(e.name==='AbortError')return}
  await fmCopyRecap();
}
function fmSaveRecap(){
  const u=URL.createObjectURL(new Blob([$('recapText').value],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');
  a.href=u;a.download='Fort-McIntosh-Recap-'+$('recapDate').value+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
  $('recapStatus').textContent='Text recap download started.';
}
function fmInstallLeagueTools(){
  $('seasonSeedCorrection').onclick=fmOpenSeedCorrection;
  const record=$('recordWeek');
  if(record){
    const old=record.onclick;
    record.onclick=()=>{
      const date=handicapDate(),audit=fmAudit(data,date);
      if(audit.gaps.length)return alert('Prior history is incomplete. Use Check League History before recording.\n'+fmIssues(audit));
      const candidate=structuredClone(data);
      try{const changes=fmCurrentChanges(candidate,date);if(!fmCreditConsent(changes))return;
        if(changes.length){data=candidate;persist();render()}
        if(old)old();else recordWeek();
      }catch(e){alert(e.message)}
    };
  }
  $('historyCheck').onclick=()=>fmDriveAction('check');
  $('uploadDrive').onclick=()=>fmDriveAction('upload');
  $('syncDrive').onclick=()=>fmDriveAction('sync');
  for(const id of ['recapStats','recapDrive','recapSpectator'])$(id).onclick=fmOpenRecap;
  $('recapDate').onchange=fmDrawRecap;$('recapCopy').onclick=fmCopyRecap;$('recapShare').onclick=fmShareRecap;$('recapDownload').onclick=fmSaveRecap;
  $('recapClose').onclick=()=>$('recapDialog').close();
  $('recalcHC').onclick=()=>{
    const date=handicapDate(),candidate=structuredClone(data),audit=fmAudit(candidate,date);
    if(audit.gaps.length)return alert('Prior history is incomplete. Check league history before recalculating.\n'+fmIssues(audit));
    try{
      const changes=fmCurrentChanges(candidate,date);
      if(!confirm('Recalculate automatic handicaps AND 90% absence credits for '+date+' using averages before this night? Manual overrides and individual scores remain unchanged.\n'+(changes.join('\n')||'No differences found.')))return;
      const old=data;let finished=false;
      try{data=candidate;fmStaged(()=>{if(fmTeams.every(teamComplete)&&fmWeek(data,date))finished=rebuildNight(date)})}finally{data=old}
      data=candidate;persist();render();alert('Pre-night handicaps and absence credits checked. '+(finished?'Recorded results updated for this date. ':'')+'Re-upload corrected scores before syncing.');
    }catch(e){alert(e.message)}
  };
}

/* Spectator view uses the most recent complete upload and its historical snapshots,
   rather than replaying stale earlier dated handicap locks over newer corrections. */
async function fmRefreshSpectator(connect){
  if(specBusy||!specOriginal)return;
  specBusy=true;const old=data;
  try{
    $('specStatus').textContent='Checking uploaded league history…';
    if(!connected()){
      if(!connect)throw Error('Connect Google account first.');
      $('clientId').value=$('specClient').value.trim();cloudSave('client',$('clientId').value);await requestToken();
    }
    const files=await listDriveFiles(),dates=fmCloudDates(files);
    const date=dates.slice().reverse().find(d=>fmTeams.every(t=>fmLatestFile(files,d,t)));
    if(!date)throw Error('Waiting for all four teams to upload a completed night.');
    const incoming=[];
    for(const t of fmTeams){
      const x=await readDriveFile(fmLatestFile(files,date,t));fmValidateDated(x,date,t);incoming.push(x);
    }
    if(incoming.some(x=>fmUsesSeed(x.teamInfo))&&!incoming.every(x=>fmUsesSeed(x.teamInfo)&&x.teamInfo.practiceSeedDate===FM_PRACTICE))throw Error('Waiting for both tablets to upload the starting-average correction.');
    const pairs=incoming[0].matchups||[[0,1],[2,3]];
    if(incoming.some(x=>!samePairTeams(x.matchups||[[0,1],[2,3]],pairs)))throw Error('Current cloud matchups disagree.');
    const initial=defaults();initial.teams=incoming.map(x=>structuredClone(x.teamInfo));initial.matchups={[date]:pairs};
    initial.guests={};
    for(const x of incoming)for(const [key,v] of Object.entries(x.guests||{})){
      const item=initial.guests[key]||={name:v.name,games:{}};
      for(const [g,info] of Object.entries(v.games||{}))if(info.team===x.team)item.games[g]=structuredClone(info);
    }
    const plan=await fmBuildHistory(initial,date,incoming,files);
    for(const x of incoming)fmMergeHistorical(plan,fmDatedHistory(x),x.team,'latest upload');
    if(plan.conflicts.length)throw Error('Uploaded historical records conflict. Use Check League History on a scoring tablet.');
    const audit=fmAudit(plan.state,'9999-12-31',dates.filter(d=>d<=date));
    if(audit.gaps.length)throw Error('Uploaded history incomplete; saved snapshot retained. '+audit.gaps.slice(0,2).join('; '));
    if(!fmFullNight(fmWeek(plan.state,date)))throw Error('Latest upload lacks verified totals or absence credits.');
    const adminFile=files.filter(x=>x.name===ADMIN_FILE).sort((a,b)=>String(b.modifiedTime).localeCompare(String(a.modifiedTime)))[0];
    if(adminFile){const a=await readDriveFile(adminFile);if(!validAdmin(a))throw Error('Invalid published roster');localStorage.setItem(ADMIN_FILE,JSON.stringify(a))}
    data=plan.state;applyAdminNames(data);
    localStorage.setItem('fmduckpin_spectator_cache',JSON.stringify(data));
    const waiting=dates.filter(d=>d>date).length;
    $('specStatus').textContent='Updated '+new Date().toLocaleString()+' • through '+date+(waiting?' • '+waiting+' newer incomplete night(s) waiting for uploads':'')+(audit.legacy.length?' • older combined-only results retained':'');
    specDraw();
  }catch(e){data=old;$('specStatus').textContent='Refresh stopped: '+e.message}
  finally{specBusy=false}
}

/* One-time explicit conversion of the Nov 3 practice/starting-average record.
   The live tablet is the source, so names, actual games and settings are retained. */
function fmDecisionSummary(w,teams){
  const out={};
  for(const [a,b] of w.matchups){
    const aa=[...w.gameTotals[a],w.scores[a]],bb=[...w.gameTotals[b],w.scores[b]];
    for(let i=0;i<3;i++)out[a+'-'+b+'-'+i]={label:teams[a].name+' vs '+teams[b].name+' — '+['Game 1','Game 2','Combined'][i],winner:aa[i]===bb[i]?'Tie':teams[aa[i]>bb[i]?a:b].name,totals:[aa[i],bb[i]]};
  }
  return out;
}
function fmSeasonSeedPlan(original,currentDate){
  if(original.teams.every(t=>fmUsesSeed(t)&&t.practiceSeedDate===FM_PRACTICE)&&!fmWeek(original,FM_PRACTICE))throw Error('Starting-average correction already applied on this tablet.');
  const state=structuredClone(original),practice=fmWeek(state,FM_PRACTICE);
  if(!practice||practice.scores?.some(fmHasTotal)||practice.gameTotals?.some(fmTeamGames))throw Error('Expected the November 3 individual-only practice record. Export a league backup for review instead.');
  if(state.weeks.some(w=>fmDay(w.date)<FM_PRACTICE))throw Error('Earlier historical records exist. Export a league backup for review.');
  if(state.teams.some(t=>t.baseline?.some(b=>b?.games>0||b?.pins>0)))throw Error('Historical aggregate baselines exist. Export a league backup for review rather than changing them automatically.');
  const seed=[],newPlayers=[];
  for(let id=0;id<36;id++){
    const g=practice.games?.[id];
    if(!fmPlayerGames(g)||!g.some(fmScore))throw Error('Missing November 3 starting average for bowler '+(id+1)+'.');
    const vals=g.filter(fmScore),a=Math.round(fmSum(vals)/vals.length),t=state.teams[Math.floor(id/9)],old=Number(t.startingAverages?.[id%9])||0;
    if(old!==0&&old!==a)throw Error('Existing starting average differs for '+t.players[id%9]+'. Export a backup for review.');
    seed.push(a);if(vals.length===2)newPlayers.push(id);
  }
  if(newPlayers.length!==6)throw Error('November 3 does not match the verified six-new-bowler pattern. Export a backup instead.');
  const official=state.weeks.filter(w=>fmDay(w.date)>=FM_FIRST_OFFICIAL);
  if(official.length<7||state.weeks.some(w=>fmDay(w.date)!==FM_PRACTICE&&fmDay(w.date)<FM_FIRST_OFFICIAL)||official.some(w=>!fmFullNight(w)))throw Error('Official history is incomplete. Sync both tablets and export backups before applying the correction.');
  for(const w of official)fmWeek(state,fmDay(w.date));
  const prevStandings=standingsFor(official);
  for(const t of fmTeams){
    state.teams[t].startingAverages=seed.slice(t*9,t*9+9);
    state.teams[t].startingAverageMethod=FM_SEED_METHOD;
    state.teams[t].practiceSeedDate=FM_PRACTICE;
  }
  // Keep the original practice scores for audit, outside all official stats.
  state.practiceStartingRecord=structuredClone(practice);
  state.weeks=state.weeks.filter(w=>fmDay(w.date)!==FM_PRACTICE);
  state.handicapLocks||={};state.handicapOverrides||={};state.absencePins||={};
  const differences=[],weeks=[];
  for(const w of [...state.weeks].sort((a,b)=>fmDay(a.date).localeCompare(fmDay(b.date)))){
    const date=fmDay(w.date),old=fmDecisionSummary(w,state.teams),previousTotals=structuredClone(w.gameTotals);
    const av=fmTeams.map(t=>fmSum(teamKeys(t).map(id=>fmBefore(state,id,date).avg)));
    const hc=[0,0,0,0];
    w.matchups.forEach(([a,b],i)=>{
      const h=[Math.max(0,av[b]-av[a]),Math.max(0,av[a]-av[b])];
      // Preserve orientation of any stored date's matchup.
      const actual=(state.matchups?.[date]||w.matchups)[i];
      if(!samePairTeams(state.matchups?.[date]||w.matchups,w.matchups))throw Error('Stored matchup differs on '+date+'.');
      state.handicapLocks[date+'-'+i]=orientLock({date,averages:[av[a],av[b]],handicaps:h},[a,b],actual);
      hc[a]=state.handicapOverrides[date+'-'+a]??h[0];hc[b]=state.handicapOverrides[date+'-'+b]??h[1];
    });
    const totals=fmTeams.map(t=>[0,1].map(g=>hc[t]+fmSum(teamKeys(t).map(id=>{
      const raw=w.games[id][g];return raw===null?Math.floor(fmBefore(state,id,date).avg*.9+1e-9):raw;
    }))));
    w.handicaps=hc;w.gameTotals=totals;w.scores=totals.map(fmSum);
    const next=fmDecisionSummary(w,state.teams);
    for(const [key,prior] of Object.entries(old))if(prior.winner!==next[key].winner)differences.push(date+' — '+prior.label+': '+prior.winner+' → '+next[key].winner+' ('+prior.totals.join('–')+' → '+next[key].totals.join('–')+')');
    weeks.push({date,previousTotals,totals});
  }
  // Refresh only the active date's locks/credits; no current frames are rewritten.
  if(fmDateValid(currentDate)&&currentDate>=FM_FIRST_OFFICIAL)fmCurrentChanges(state,currentDate);
  const standings=standingsFor(state.weeks);
  return {state,differences,weeks,prevStandings,standings,newPlayers};
}
function fmOpenSeedCorrection(){
  if(document.body.classList.contains('spectator'))return alert('Apply the correction on both scoring tablets only.');
  try{
    const date=handicapDate(),snapshot=JSON.stringify(data),plan=fmSeasonSeedPlan(data,date);
    const lines=plan.state.teams.map((t,i)=>t.name+': '+plan.prevStandings.wins[i]+'–'+plan.prevStandings.losses[i]+' → '+plan.standings.wins[i]+'–'+plan.standings.losses[i]);
    if(!confirm('NOVEMBER 3 STARTING-AVERAGE CORRECTION\n\nRemove 42 practice/starting entries from official games and pins. Carry one starting average per bowler into all future average calculations. Recalculate '+plan.weeks.length+' official league nights, preserving every actual bowled score, name, and manual handicap override.\n\nChanged decisions:\n'+(plan.differences.join('\n')||'None')+'\n\nStandings:\n'+lines.join('\n')+'\n\nOK saves a pre-correction backup and applies the correction on this tablet. Cancel makes no changes. Apply on both tablets before uploading or syncing.'))return;
    if(snapshot!==JSON.stringify(data)||date!==handicapDate())throw Error('Scores or date changed. Open the correction again.');
    downloadJSON(data,'Fort-McIntosh-BEFORE-Starting-Average-Correction.json');
    data=plan.state;persist();render();
    alert('Season correction applied. Verify Games, Pins, Average and League standings. Apply on the other tablet, then upload both assigned pairs for the latest completed night before syncing either.');
  }catch(e){alert(e.message)}
}
