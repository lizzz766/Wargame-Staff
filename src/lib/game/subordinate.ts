import type {ActiveOrder,CampaignDef,CommanderCallKind,CommanderStyle,GameState,UnitState} from "./types";
import {nodeName,stepToward} from "./graph";
import {radioDelay} from "./radio";
import {isActiveUnitTemplate,isControllableUnit} from "./roster";
import type {Rng} from "./rng";

/** Order-duration bookkeeping after deliverOrders. Style never changes these numbers. */
export function updateOrderDuration(s:GameState,c:CampaignDef,newlyDeliveredIds:Set<string>){
  for(const t of c.units){
    if(t.faction!=="cn"||!isActiveUnitTemplate(s,t))continue;
    const u=s.units[t.id];if(!u)continue;
    if(newlyDeliveredIds.has(u.id)){
      u.orderDurationTurns=1;
      delete u.delegatedUntilTurn; // a fresh player order revokes delegated autonomy
    }else if(u.currentOrder){
      u.orderDurationTurns=(u.orderDurationTurns??0)+1;
    }else{
      u.orderDurationTurns=0;
    }
  }
}

function setOrder(u:UnitState,kind:ActiveOrder["kind"],target:string,rng:Rng,text:string){
  u.currentOrder={id:`sub-${rng.int(1000,9999)}`,kind,targetNode:target,issuedTurn:0,arriveTurn:0,arrived:true,text};
}

function autonomyPriority(style:CommanderStyle|undefined):("withdraw"|"resupply"|"hold")[]{
  switch(style){
    case "steady":return ["resupply","hold","withdraw"];
    case "obedient":return ["hold","withdraw","resupply"];
    case "proactive":return ["withdraw","resupply","hold"];
    case "independent":return ["resupply","withdraw","hold"];
    default:return ["withdraw","resupply","hold"]; // neutral standard rules
  }
}

/** Layer-3 subordinate autonomy. Runs after deliverOrders, before moveUnits.
 * Only controllable units with active delegation and no fresh order this turn act.
 * Zero RNG consumption when no unit acts; style only reorders triggered actions. */
export function applySubordinateAutonomy(s:GameState,c:CampaignDef,rng:Rng){
  for(const t of c.units){
    if(t.faction!=="cn"||!isControllableUnit(s,c,t))continue;
    const u=s.units[t.id];if(!u?.alive||u.shattered)continue;
    if((u.delegatedUntilTurn??0)<s.turn)continue;
    const criticallyPressed=u.cohesion<38||u.strength<u.maxStrength*0.35;
    const needsResupply=u.supply<35||u.fatigue>=60;
    const order=autonomyPriority(t.commanderStyle);
    let action:"withdraw"|"resupply"|"hold"="hold";
    for(const a of order){
      const available=a==="withdraw"?criticallyPressed:a==="resupply"?needsResupply:a==="hold"?!criticallyPressed:false;
      if(available){action=a;break;}
    }
    let body="";
    if(action==="withdraw"){
      const target=stepToward(c,u.location,c.hqNode);
      setOrder(u,"withdraw",target===u.location?u.location:target,rng,`相机处置：脱离接触，向${nodeName(c,target)}转进。`);
      body=`${t.short}相机处置：当面危急，向${nodeName(c,target)}转进一格整补。`;
    }else if(action==="resupply"){
      setOrder(u,"resupply",u.location,rng,`相机处置：就地整顿补充。`);
      body=`${t.short}相机处置：就地整顿补充。`;
    }else{
      setOrder(u,"hold",u.location,rng,`相机处置：维持原任务，固守现地。`);
      body=`${t.short}相机处置：维持原任务，固守现地。`;
    }
    if(!s.flags.forceCollapse){
      const delay=radioDelay(s,u);
      const d={
        id:`sub-${s.turn}-${u.id}-${rng.int(1000,9999)}`,turn:s.turn,source:"radio" as const,from:t.short,title:"相机处置回报",
        body,nodeId:u.lastKnownNode,confidence:"probable" as const,observedTurn:s.turn,sentTurn:s.turn,deliveryTurn:s.turn+delay,
      };
      if(delay>0)(s.pendingDispatches??=[]).push(d);else s.dispatches.unshift(d);
    }
  }
}

function staffNoteOf(u:UnitState,c:CampaignDef,kind:CommanderCallKind):string{
  const cov=u.reportCoverage==="partial"?"部分回报":"完整回报";
  const place=nodeName(c,u.lastKnownNode);
  const knownStr=Math.round(u.lastKnownStrength);
  const base=`记录至第${u.lastKnownObservedTurn??u.lastKnownTurn}回合（${cov}）；已知位置${place}，已知兵力约${knownStr}。`;
  switch(kind){
    case "pressure":return `前线来电压力：${base}`;
    case "supply":return `补给来电：${base}`;
    case "fatigue":return `久拖来电：${base}`;
    case "report":return `报告待核：${base}`;
  }
}

/** Unified batch emitter for state-triggered proactive calls. At most 1 candidate per unit per turn;
 * capped to min(2, max(0, 3 - unresolved)). Triggers use real state; staffNote uses known state only. */
export function collectCommanderCalls(s:GameState,c:CampaignDef,partialUnitIds:Set<string>){
  if(s.flags.forceCollapse)return;
  const calls=s.commanderCalls??=[];
  const unresolved=calls.filter(x=>!x.response).length;
  const budget=Math.min(2,Math.max(0,3-unresolved));
  if(budget<=0)return;
  type Cand={unitId:string;kind:CommanderCallKind;body:string;staffNote:string;severity:number;independent:boolean};
  const candidates:Cand[]=[];
  for(const t of c.units){
    if(t.faction!=="cn"||!isActiveUnitTemplate(s,t))continue;
    const u=s.units[t.id];if(!u?.alive||u.shattered||u.radioStatus!=="normal")continue;
    if(calls.some(x=>x.unitId===u.id&&x.turn===s.turn))continue;
    const pressure=u.inContact&&(u.cohesion<48||u.strength<u.maxStrength*0.45);
    const supply=u.supply<35&&!u.shattered;
    const fatigue=(u.orderDurationTurns??0)>=3&&u.fatigue>=60;
    const report=partialUnitIds.has(u.id);
    let kind:CommanderCallKind;let severity:number;let body:string;
    if(pressure){kind="pressure";severity=4;body=`${t.short}来电：当面压力极大，请求指示是否后撤或增援。`;}
    else if(supply){kind="supply";severity=3;body=`${t.short}来电：弹药粮秣将尽，请求批准就地整顿补充。`;}
    else if(fatigue){kind="fatigue";severity=2;body=`${t.short}来电：长期执行同一任务，部队疲惫，请示是否调整部署。`;}
    else if(report){kind="report";severity=1;body=`${t.short}来电：本部报告仍待核实，请求补充核对后再作指示。`;}
    else continue;
    candidates.push({unitId:u.id,kind,body,staffNote:staffNoteOf(u,c,kind),severity,independent:t.commanderStyle==="independent"});
  }
  candidates.sort((a,b)=>{
    if(b.severity!==a.severity)return b.severity-a.severity;
    // independent commanders raise tactical-disagreement / fatigue calls first among equals
    const pri=(x:Cand)=>x.independent&&(x.kind==="fatigue"||x.kind==="report")?1:0;
    return pri(b)-pri(a);
  });
  for(const cand of candidates.slice(0,budget)){
    calls.unshift({id:`call-${s.turn}-${cand.unitId}`,unitId:cand.unitId,turn:s.turn,body:cand.body,kind:cand.kind,staffNote:cand.staffNote});
  }
}
