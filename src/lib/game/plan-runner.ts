import type {CampaignDef,OrderKind} from "./types";
import type {ScriptPlan,ScriptTask} from "./campaign-plan";
import type {OpponentView} from "./opponent-view";
import {hopCount,neighbors,stepToward,stepTowardWeighted} from "./graph";
import {STACK_CAP} from "./roster";

export interface ScriptDecision {unitId:string;taskId:string;kind:OrderKind;targetNode:string;status:"scripted"|"waiting"|"unavailable"|"paused"|"atTarget"}

const observedAt=(view:OpponentView,node:string)=>view.observed.some(o=>o.nodeId===node&&o.count>0);
const heavyAt=(view:OpponentView,node:string)=>view.observed.some(o=>o.nodeId===node&&(o.band==="main"||o.band==="heavy"));
const friendlyAt=(view:OpponentView,node:string)=>view.own.filter(u=>u.location===node).length;

/** Adjacent next step along a flank route, or an adjacent flank node when off-route.
 * Never jumps backward to flankRoute[0]; the result is always adjacent to u.location. */
function adjacentFlankStep(c:CampaignDef,u:{location:string},flankRoute:string[]):string|undefined{
  const fi=flankRoute.indexOf(u.location);
  if(fi>=0&&fi+1<flankRoute.length)return flankRoute[fi+1];
  const adj=new Set(neighbors(c,u.location));
  for(const n of flankRoute)if(adj.has(n))return n;
  return undefined;
}

function latestTask(plan:ScriptPlan,unitId:string,turn:number):ScriptTask|undefined{
  return plan.tasks.filter(t=>t.unitId===unitId&&t.from<=turn).sort((a,b)=>b.from-a.from)[0];
}

function routeOf(task:ScriptTask,u:{location:string}):string[]|null{
  if(task.route&&task.route.length)return task.route;
  if(task.targetNode&&task.targetNode!==u.location)return [u.location,task.targetNode];
  return null;
}

function safeNeighbor(view:OpponentView,c:CampaignDef,node:string):string|undefined{
  for(const n of neighbors(c,node)){
    if(!view.visibleNodes.includes(n))continue;
    if(observedAt(view,n))continue;
    if(friendlyAt(view,n)>=STACK_CAP)continue;
    return n;
  }
  return undefined;
}

function advance(view:OpponentView,c:CampaignDef,u:{id:string;location:string},task:ScriptTask):ScriptDecision{
  const base={unitId:u.id,taskId:task.id};
  const route=routeOf(task,u);
  if(!route){
    const atTarget=!!task.targetNode&&task.targetNode===u.location;
    return {...base,kind:task.kind,targetNode:task.targetNode??u.location,status:atTarget?"atTarget":"scripted"};
  }
  const idx=route.indexOf(u.location);
  if(idx>=0){
    if(idx===route.length-1)return {...base,kind:"hold",targetNode:u.location,status:"atTarget"};
    return step(view,c,u,task,route[idx+1]);
  }
  // Off-route: follow flank if present, else closest subsequent route node (never route[0]).
  if(task.flankRoute&&task.flankRoute.length){
    const fi=task.flankRoute.indexOf(u.location);
    if(fi>=0){
      if(fi===task.flankRoute.length-1)return {...base,kind:"hold",targetNode:u.location,status:"atTarget"};
      return step(view,c,u,task,task.flankRoute[fi+1]);
    }
  }
  const candidates=idx>=0?route.slice(idx+1):route.slice(1);
  let best=candidates[0],bestH=99;
  for(const n of candidates){const h=hopCount(c,u.location,n);if(h<bestH){bestH=h;best=n;}}
  if(best===u.location||bestH>=99)return {...base,kind:"hold",targetNode:u.location,status:"waiting"};
  return step(view,c,u,task,best);
}

function step(view:OpponentView,c:CampaignDef,u:{id:string;location:string},task:ScriptTask,next:string):ScriptDecision{
  const base={unitId:u.id,taskId:task.id};
  const full=friendlyAt(view,next)>=STACK_CAP;
  const heavy=heavyAt(view,next);
  const occupied=observedAt(view,next);
  const flank=task.flankRoute&&task.flankRoute.length?adjacentFlankStep(c,u,task.flankRoute):undefined;
  // Friendly stack cap reached on next: divert to an adjacent unfull flank step, else hold.
  if(full){
    if(flank&&flank!==u.location&&friendlyAt(view,flank)<STACK_CAP)return {...base,kind:"move",targetNode:flank,status:"scripted"};
    return {...base,kind:"hold",targetNode:u.location,status:"scripted"};
  }
  if(task.kind==="attack"){
    // Engage an occupied node. Only divert when it is heavily held AND an adjacent,
    // unfull, non-heavy flank step exists. Never freeze an attack task on hold.
    if(heavy&&flank&&flank!==u.location&&friendlyAt(view,flank)<STACK_CAP&&!heavyAt(view,flank)){
      return {...base,kind:"attack",targetNode:flank,status:"scripted"};
    }
    return {...base,kind:"attack",targetNode:next,status:"scripted"};
  }
  if(task.kind==="move"){
    if(occupied){
      if(flank&&flank!==u.location&&!observedAt(view,flank)&&friendlyAt(view,flank)<STACK_CAP){
        return {...base,kind:"move",targetNode:flank,status:"scripted"};
      }
      return {...base,kind:"attack",targetNode:next,status:"scripted"};
    }
    return {...base,kind:"move",targetNode:next,status:"scripted"};
  }
  return {...base,kind:task.kind==="hold"?"move":task.kind,targetNode:next,status:"scripted"};
}

/** Pure scripted board-game opponent. No access to hidden player state. */
export function scriptDecisions(view:OpponentView,plan:ScriptPlan,c?:CampaignDef):ScriptDecision[]{
  return view.own.map<ScriptDecision>(u=>{
    const task=latestTask(plan,u.id,view.turn);
    if(u.shattered)return {unitId:u.id,taskId:task?.id??"default",kind:"hold",targetNode:u.location,status:"unavailable"};
    if(!task)return {unitId:u.id,taskId:"default",kind:"hold",targetNode:u.location,status:"waiting"};
    if(u.strength<.28*u.maxStrength||u.cohesion<30||u.fatigue>=90){
      if(c&&observedAt(view,u.location)){
        const safe=safeNeighbor(view,c,u.location);
        if(safe)return {unitId:u.id,taskId:task.id,kind:"withdraw",targetNode:safe,status:"paused"};
      }
      return {unitId:u.id,taskId:task.id,kind:"hold",targetNode:u.location,status:"paused"};
    }
    if(!c){
      const atTarget=!!task.targetNode&&task.targetNode===u.location;
      return {unitId:u.id,taskId:task.id,kind:task.kind,targetNode:task.targetNode??u.location,status:atTarget?"atTarget":"scripted"};
    }
    return advance(view,c,u,task);
  });
}

/** Generic deterministic heuristic AI for custom-* (workshop & career) campaigns. Zero RNG. */
export function genericOpponentDecisions(view:OpponentView,c:CampaignDef):ScriptDecision[]{
  return view.own.map<ScriptDecision>(u=>{
    if(u.shattered)return {unitId:u.id,taskId:"generic",kind:"hold",targetNode:u.location,status:"unavailable"};
    if(u.strength<.28*u.maxStrength||u.cohesion<30||u.fatigue>=90)return {unitId:u.id,taskId:"generic",kind:"hold",targetNode:u.location,status:"paused"};
    const next=stepTowardWeighted(c,u.location,c.hqNode)??stepToward(c,u.location,c.hqNode);
    if(next===u.location)return {unitId:u.id,taskId:"generic",kind:"hold",targetNode:u.location,status:"atTarget"};
    const obs=view.observed.find(o=>o.nodeId===next);
    if(obs&&obs.count>=40)return {unitId:u.id,taskId:"generic",kind:"hold",targetNode:u.location,status:"waiting"};
    return {unitId:u.id,taskId:"generic",kind:"attack",targetNode:next,status:"scripted"};
  });
}
