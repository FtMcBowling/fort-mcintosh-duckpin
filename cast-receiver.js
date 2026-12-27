/* The VIZIO TV runs this hosted app through Cast, not tablet-screen mirroring. */
(function(){
 if(!tvCastMode)return;
 const NS='urn:x-cast:com.fortmcduckpin.scoreboard';
 let context=null,owner=null,lockedPair=null,lastOwnerUpdate=0;
 const num=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100000;
 function gameOk(g){return !!g&&num(g.score)&&num(g.frame)&&typeof g.complete==='boolean'&&typeof g.absent==='boolean'}
 function playerOk(p){return !!p&&typeof p.name==='string'&&p.name.length<=160&&(typeof p.id==='number'||typeof p.id==='string')&&Array.isArray(p.games)&&p.games.length===2&&p.games.every(gameOk)}
 function packetOk(p){
  return p?.v===1&&[0,1].includes(p.pair)&&[1,2].includes(p.game)&&typeof p.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&typeof p.recap==='boolean'&&Number.isFinite(p.sentAt)&&Array.isArray(p.teams)&&p.teams.length===2&&new Set(p.teams.map(t=>t.id)).size===2&&p.teams.every(t=>[0,1,2,3].includes(t.id)&&typeof t.name==='string'&&t.name.length<=160&&num(t.handicap)&&Array.isArray(t.total)&&t.total.length===2&&t.total.every(num)&&Array.isArray(t.done)&&t.done.length===2&&t.done.every(x=>typeof x==='boolean')&&Array.isArray(t.players)&&t.players.length===9&&t.players.every(playerOk)&&(!t.guest||playerOk(t.guest)))&&(!p.event||(typeof p.event.token==='string'&&typeof p.event.key==='string'&&typeof p.event.player==='string'&&typeof p.event.name==='string'&&['strike','spare','turkey','call'].includes(p.event.type)&&Number.isFinite(p.event.time)));
 }
 function reply(id,data){try{context.sendCustomMessage(NS,id,data)}catch(e){console.warn('Cast acknowledgement failed',e)}}
 function onMessage(event){
  try{
   const m=typeof event.data==='string'?JSON.parse(event.data):event.data,id=event.senderId,p=m?.payload;
   if(!id||m?.kind!=='snapshot'||!packetOk(p))return;
   if(lockedPair!==null&&lockedPair!==p.pair){reply(id,{kind:'rejected',reason:'pair'});return}
   if(owner&&owner!==id&&Date.now()-lastOwnerUpdate<20000){reply(id,{kind:'rejected',reason:'busy'});return}
   owner=id;lockedPair=p.pair;lastOwnerUpdate=Date.now();
   if(tvReceive(p,'cast')){reply(id,{kind:'ack',pair:p.pair,msgId:m.msgId});try{context.setApplicationState('Fort McIntosh · Tablet '+(p.pair+1))}catch(e){}}
  }catch(e){console.warn('Scoreboard packet rejected',e)}
 }
 function start(){
  try{
   context=cast.framework.CastReceiverContext.getInstance();
   const options=new cast.framework.CastReceiverOptions();
   options.customNamespaces={[NS]:cast.framework.system.MessageType.JSON};options.disableIdleTimeout=true;
   const types=cast.framework.system.EventType;
   context.addEventListener(types.READY,()=>{
    context.addCustomMessageListener(NS,onMessage);
    tvEl('tvStatus').textContent='Ready · Connect your bowling tablet';
   });
   context.addEventListener(types.SENDER_DISCONNECTED,e=>{if(e.senderId===owner){owner=null;tvEl('tvStatus').textContent='Tablet disconnected · last received scores'}});
   context.start(options);
  }catch(e){tvEl('tvStatus').textContent='Unable to start Google Cast receiver';console.warn(e)}
 }
 const script=document.createElement('script');
 script.src='https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js';
 script.onload=start;script.onerror=()=>{tvEl('tvStatus').textContent='Cannot load Google Cast receiver. Check internet connection.'};document.head.append(script);
})();
