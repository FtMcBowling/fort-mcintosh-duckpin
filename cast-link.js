/* Google Cast sender. No backups, season history or OAuth credentials are sent.
   Only read-only current scoreboard snapshots and animation IDs go to the selected TV. */
const FM_CAST_NS='urn:x-cast:com.fortmcduckpin.scoreboard';
const FM_CAST_CONFIG='fmduckpin_cast_receiver_v1';
let fmCastConfig={appId:'',both:false},fmCastCtx=null,fmCastSession=null,fmCastReady=false,fmCastLoading=false,fmCastAck=0,fmCastSeq=0,fmCastPending=null,fmCastSending=false,fmCastError='',fmCastInitTimer=null,fmCastOwnerPair=null,fmCastDialog=null,fmCastEpoch=0,fmCastListener=null;
function fmCastStatus(text){const el=$('fmCastStatus');if(el)el.textContent=text}
function fmCastRead(){try{const v=JSON.parse(localStorage.getItem(FM_CAST_CONFIG)||'{}');if(/^[0-9A-F]{8}$/i.test(v.appId||''))fmCastConfig={appId:v.appId.toUpperCase(),both:!!v.both}}catch(e){}}
function fmCastIsConnected(){return !!fmCastSession}
function fmCastUseTvOnly(){return fmCastIsConnected()&&!fmCastConfig.both&&Date.now()-fmCastAck<12000&&!fmCastError}
function fmCastUpdate(){
 const btn=$('fmCastConnect');if(!btn)return;
 btn.textContent=fmCastSession?'DISCONNECT TV':'CONNECT TO TV';
 if(fmCastSession){
  if(!fmFlowContext()){fmCastStatus('Return to this tablet’s assigned matchup to update the TV.');return}
  const device=fmCastSession.getCastDevice?.()?.friendlyName||'TV';
  fmCastStatus(fmCastError||((Date.now()-fmCastAck<12000)?'Live • '+device:'Connecting / waiting for scoreboard on '+device));
 }else fmCastStatus(fmCastError||(fmCastConfig.appId?fmCastReady?'Ready to connect':'TV setup loading…':'TV setup required'));
}
function fmCastAttach(session){
 if(fmCastSession===session)return;
 fmCastEpoch++;fmCastPending=null;fmCastSending=false;fmCastAck=0;fmCastOwnerPair=null;fmCastError='';
 if(fmCastSession&&fmCastListener)try{fmCastSession.removeMessageListener(FM_CAST_NS,fmCastListener)}catch(e){}
 fmCastSession=session;fmCastListener=null;
 if(session){
  const epoch=fmCastEpoch;
  fmCastListener=(_,msg)=>{
   if(epoch!==fmCastEpoch)return;
   try{const m=typeof msg==='string'?JSON.parse(msg):msg;
    if(m?.kind==='ack'&&m.pair===fmCastOwnerPair){fmCastAck=Date.now();fmCastError='';}
    if(m?.kind==='rejected'){fmCastAck=0;fmCastError=m.reason==='busy'?'TV is already connected to another scoring tablet. Disconnect and choose your own TV.':'TV rejected this matchup. Disconnect and choose the correct TV.'}
    fmCastUpdate();
   }catch(e){}
  };
  session.addMessageListener(FM_CAST_NS,fmCastListener);
  setTimeout(()=>{if(epoch===fmCastEpoch)fmFlowPublish(true)},150);
 }
 fmCastUpdate();
}
function fmCastPush(pkt){
 if(!fmCastSession||!pkt)return;
 if(fmCastOwnerPair!==null&&fmCastOwnerPair!==pkt.pair){fmCastError='Tablet assignment changed. Disconnect and connect to the correct TV.';fmCastAck=0;fmCastUpdate();return}
 fmCastOwnerPair=pkt.pair;
 // Only fields used by the display; animation media is loaded on the receiver.
 const p={...pkt,teams:pkt.teams.map(t=>({...t,players:t.players.map(x=>fmCastSlimPlayer(x,pkt)),guest:t.guest?fmCastSlimPlayer(t.guest,pkt):null}))};
 fmCastPending={kind:'snapshot',msgId:++fmCastSeq,payload:p};fmCastFlush();
}
function fmCastSlimPlayer(p,pkt){const live=[pkt?.active,pkt?.next,pkt?.deck].includes(String(p.id));return {...p,games:p.games.map(({frames,...g},i)=>live&&i===pkt?.game-1?{...g,frames}:g)}}
async function fmCastFlush(){
 if(!fmCastSession||fmCastSending||!fmCastPending)return;
 fmCastSending=true;const epoch=fmCastEpoch,session=fmCastSession,m=fmCastPending;fmCastPending=null;
 try{await session.sendMessage(FM_CAST_NS,m)}catch(e){if(epoch===fmCastEpoch){fmCastAck=0;fmCastError='TV connection interrupted; local scoring continues. Reconnect if needed.';fmCastUpdate()}}
 finally{if(epoch===fmCastEpoch){fmCastSending=false;if(fmCastPending)fmCastFlush()}}
}
function fmCastInit(){
 if(!fmCastConfig.appId||fmCastReady||fmCastLoading)return;
 fmCastLoading=true;fmCastUpdate();
 function available(ok){
  if(fmCastReady)return;
  if(!ok){fmCastLoading=false;fmCastError='Google Cast unavailable here. Open the app in Chrome and check the Wi-Fi.';fmCastUpdate();return}
  try{
   fmCastCtx=cast.framework.CastContext.getInstance();
   fmCastCtx.setOptions({receiverApplicationId:fmCastConfig.appId,autoJoinPolicy:chrome.cast.AutoJoinPolicy.TAB_AND_ORIGIN_SCOPED,resumeSavedSession:true});
   fmCastReady=true;fmCastLoading=false;fmCastError='';clearTimeout(fmCastInitTimer);
   const event=cast.framework.CastContextEventType.SESSION_STATE_CHANGED;
   fmCastCtx.addEventListener(event,()=>fmCastAttach(fmCastCtx.getCurrentSession()));
   fmCastCtx.addEventListener(cast.framework.CastContextEventType.CAST_STATE_CHANGED,()=>fmCastUpdate());
   fmCastAttach(fmCastCtx.getCurrentSession());fmCastUpdate();
  }catch(e){fmCastLoading=false;fmCastReady=false;fmCastError='Could not initialize Google Cast: '+e.message;fmCastUpdate()}
 }
 if(window.cast?.framework&&window.chrome?.cast){available(true);return}
 window.__onGCastApiAvailable=available;
 const script=document.createElement('script');script.src='https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';script.async=true;
 script.onerror=()=>{fmCastLoading=false;fmCastError='Unable to load Google Cast. Check internet connection.';fmCastUpdate()};document.head.append(script);
 fmCastInitTimer=setTimeout(()=>{if(!fmCastReady){fmCastLoading=false;fmCastError='Google Cast not ready. Check Chrome and network; try again.';fmCastUpdate()}},18000);
}
async function fmCastConnect(){
 if(fmCastSession){try{fmCastSession.endSession(true)}catch(e){fmCastError='Could not disconnect: '+e.message}fmCastAttach(null);return}
 if(!fmFlowContext())return alert('Select the matchup assigned to this tablet first.');
 if(!fmCastConfig.appId){fmCastOpenSetup();return}
 if(!fmCastReady){fmCastInit();return alert('Google Cast is starting. Wait until Ready, then press Connect to TV again. If it does not start, open the bowling website directly in Chrome.')}
 try{
  fmCastError='';fmCastUpdate();
  await fmCastCtx.requestSession();fmCastAttach(fmCastCtx.getCurrentSession());fmFlowPublish(true);
 }catch(e){if(!fmCastSession){fmCastError='Connection did not start. Select the VIZIO TV again.';fmCastUpdate()}}
}
/* Re-send the scoreboard to a healthy session, or clear a stale
   session and let the operator select the intended TV again. */
async function fmCastReconnect(){
 if(!fmFlowContext())return alert('Select the matchup assigned to this tablet first.');
 if(!fmCastReady||!fmCastCtx)return fmCastConnect();
 const session=fmCastCtx.getCurrentSession();
 if(!session){fmCastAttach(null);return fmCastConnect()}
 if(session===fmCastSession&&Date.now()-fmCastAck<12000&&!fmCastError){
  fmFlowPublish(true);fmCastStatus('Refreshing scoreboard on '+(session.getCastDevice?.()?.friendlyName||'TV'));return;
 }
 try{session.endSession(true)}catch(e){fmCastError='Could not end the stale TV session. Use Disconnect TV and try again.';fmCastUpdate();return}
 fmCastAttach(null);
 if(!fmCastCtx.getCurrentSession())return fmCastConnect();
 fmCastError='Stale TV connection cleared. Tap RECONNECT TV again when ready, then choose the correct TV.';
 fmCastUpdate();
}
function fmCastOpenSetup(){
 if(!fmCastDialog){
  fmCastDialog=document.createElement('dialog');fmCastDialog.id='fmCastSettingsDialog';
  fmCastDialog.style.cssText='max-width:min(90vw,600px);padding:20px;color:#fff;background:#162238;border:1px solid #63809b;border-radius:12px';
  fmCastDialog.innerHTML='<h2>Direct TV scoreboard setup</h2><p>One-time setup. Enter the Custom Receiver Application ID from the Google Cast Developer Console (8 hexadecimal characters). This is not the Google Drive client ID.</p><label>Receiver application ID <input id="fmCastId" maxlength="8" autocomplete="off" style="width:130px;text-transform:uppercase"></label><p><label><input type="checkbox" id="fmCastBoth"> Also play celebrations on tablet when the TV is connected</label></p><p class="muted">Without a healthy TV connection, original tablet animations still play. Scores are always saved locally.</p><div class="toolbar"><button id="fmCastSaveSettings" class="green">Save TV setup</button><button id="fmCastCancelSettings">Close</button></div>';
  document.body.appendChild(fmCastDialog);
  $('fmCastSaveSettings').onclick=()=>{
   const id=$('fmCastId').value.trim().toUpperCase();if(!/^[0-9A-F]{8}$/.test(id))return alert('Enter the 8-character Custom Receiver Application ID shown in the Cast console.');
   if(fmCastSession&&id!==fmCastConfig.appId)return alert('Disconnect the TV before changing its receiver ID.');
   const changed=id!==fmCastConfig.appId;
   fmCastConfig={appId:id,both:$('fmCastBoth').checked};try{localStorage.setItem(FM_CAST_CONFIG,JSON.stringify(fmCastConfig))}catch(e){return alert('Could not save TV setup: '+e.message)}
   fmCastDialog.close();
   if(changed&&fmCastReady){alert('TV setup saved. Reopen the app before connecting.');return}
   fmCastError='';fmCastInit();fmCastUpdate();
  };
  $('fmCastCancelSettings').onclick=()=>fmCastDialog.close();
 }
 $('fmCastId').value=fmCastConfig.appId;$('fmCastBoth').checked=fmCastConfig.both;fmCastDialog.showModal();
}
function fmCastInstall(){
 fmCastRead();
 $('fmCastConnect').onclick=fmCastConnect;$('fmCastSetup').onclick=fmCastOpenSetup;
 if(!$('fmCastReconnect')){const b=document.createElement('button');b.id='fmCastReconnect';b.className='primary';b.type='button';b.textContent='RECONNECT TV';b.onclick=fmCastReconnect;$('fmCastConnect').after(b)}

 if(!document.body.classList.contains('spectator'))fmCastInit();
 fmCastUpdate();
 setInterval(()=>{if(fmCastReady&&fmCastCtx){const session=fmCastCtx.getCurrentSession();if(session!==fmCastSession)fmCastAttach(session)}if(fmCastSession){fmFlowPublish(true);fmCastUpdate()}},4500);
 window.addEventListener('online',()=>{if(!fmCastReady&&!fmCastLoading)fmCastInit();if(fmCastSession)fmFlowPublish(true)});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&fmCastSession)fmFlowPublish(true)});
}

