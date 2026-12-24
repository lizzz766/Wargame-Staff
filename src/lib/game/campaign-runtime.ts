import type {CampaignDef,CampaignMode,GameState,EvalScratch} from "./types";
import {campaignPlan,selectPlan,stageAt,validateCampaignPlan} from "./campaign-plan";
import {opponentView} from "./opponent-view";
import {scriptDecisions,type ScriptDecision} from "./plan-runner";
import {isActiveUnitTemplate} from "./roster";

export interface CampaignRound {
  turn:number;stageId:string;preservation:number;objectives:number;decisions:ScriptDecision[];
  stageScore?:number;objectiveMax?:number;
}
export interface CampaignRuntime {version:1|2;mode:CampaignMode;planId:string;rounds:CampaignRound[]}

const clamp=(n:number)=>Math.max(0,Math.min(100,n));

export function initCampaignRuntime(c:CampaignDef,seed:number,mode:CampaignMode):CampaignRuntime|undefined{
  const def=campaignPlan(c,2);if(!def)return undefined;
  const errors=validateCampaignPlan(def,c,2);if(errors.length)throw Error(errors.join("; "));
  return {version:2,mode,planId:selectPlan(def,mode,seed).id,rounds:[]};
}

export function campaignDecisions(s:GameState,c:CampaignDef):ScriptDecision[]|undefined{
  const runtime=s.campaignRuntime;if(!runtime)return undefined;
  const def=campaignPlan(c,runtime.version);if(!def)return undefined;
  const p=def.plans.find(p=>p.id===runtime.planId);if(!p)throw Error("Unknown campaign plan");
  return scriptDecisions(opponentView(s,c),p,runtime.version===2?c:undefined);
}

/** Public timeline is independent of the hidden plan. */
export function publicCampaignStage(s:GameState,c:CampaignDef){
  const runtime=s.campaignRuntime;if(!runtime)return undefined;
  const def=campaignPlan(c,runtime.version);if(!def)return undefined;
  const stage=stageAt(def,s.turn);
  const reports=def.sectors.map(sector=>{
    const nodes=new Set(sector.nodes);
    const known=c.units.filter(t=>t.faction==="cn"&&isActiveUnitTemplate(s,t)).map(t=>s.units[t.id]).filter(u=>u&&(u.lastKnownAlive??false)&&nodes.has(u.lastKnownNode));
    const recent=s.sightings.filter(r=>nodes.has(r.nodeId)&&r.receivedTurn<=s.turn&&r.observedTurn>=s.turn-1);
    return {id:sector.id,title:sector.title,knownUnits:known.length,staleUnits:known.filter(u=>(u.lastKnownObservedTurn??u.lastKnownTurn)<s.turn||u.reportCoverage==="partial").length,reportedSites:new Set(recent.map(r=>r.nodeId)).size};
  });
  return {
    mode:runtime.mode,id:stage.id,title:stage.title,goal:stage.goal,number:def.stages.indexOf(stage)+1,total:def.stages.length,
    stages:def.stages.map(x=>({id:x.id,title:x.title,first:x.first})),reports,
    ...(runtime.version===2&&stage.objectiveKind?{objectiveKind:stage.objectiveKind,objectiveNodes:[...(stage.objectiveNodes??[])]}:{}),
  };
}

function cnHeldNode(s:GameState,c:CampaignDef,node:string):boolean{
  return c.units.some(t=>t.faction==="cn"&&isActiveUnitTemplate(s,t)&&s.units[t.id]?.alive&&s.units[t.id].location===node)&&
    !c.units.some(t=>t.faction==="jp"&&s.units[t.id]?.alive&&s.units[t.id].location===node);
}

export function recordCampaignRound(s:GameState,c:CampaignDef,decisions:ScriptDecision[]){
  const r=s.campaignRuntime;if(!r)return;
  const def=campaignPlan(c,r.version);if(!def)return;
  const roster=c.units.filter(t=>t.faction==="cn"&&isActiveUnitTemplate(s,t)&&(t.arrivesTurn??1)<=s.turn);
  const total=roster.reduce((a,t)=>a+t.strength,0)||1;
  const surviving=roster.reduce((a,t)=>{const u=s.units[t.id];return a+(u?.alive?Math.max(0,u.strength):0);},0);
  const round:CampaignRound={turn:s.turn,stageId:stageAt(def,s.turn).id,preservation:Math.min(1,surviving/total),objectives:0,decisions:structuredClone(decisions)};
  if(r.version===2){
    const stage=stageAt(def,s.turn);
    if(stage.objectiveKind==="evacuate"){
      const safe=new Set(stage.objectiveNodes??[]);
      const rearguard=new Set(stage.rearguardUnitIds??[]);
      const evacIds=stage.evacUnitIds??roster.filter(t=>!rearguard.has(t.id)).map(t=>t.id);
      const jpHereAt=(node:string)=>c.units.some(jt=>jt.faction==="jp"&&s.units[jt.id]?.alive&&s.units[jt.id].location===node);
      const evacMax=evacIds.reduce((a,id)=>a+(c.units.find(t=>t.id===id)?.strength??0),0)||1;
      const evacNow=evacIds.reduce((a,id)=>{const u=s.units[id];if(!u?.alive)return a;return a+(safe.has(u.location)&&!jpHereAt(u.location)?Math.max(0,u.strength):0);},0);
      const guard=rearguard.size===0?false:[...rearguard].some(id=>{const u=s.units[id];return !!u?.alive&&!u.shattered&&(stage.rearguardNodes??[]).includes(u.location);});
      round.objectives=evacIds.filter(id=>{const u=s.units[id];if(!u?.alive)return false;return safe.has(u.location)&&!jpHereAt(u.location);}).length;
      round.objectiveMax=evacIds.length;
      round.stageScore=rearguard.size===0?Math.min(1,evacNow/evacMax):Math.min(1,0.7*(evacNow/evacMax)+(guard?0.3:0));
    }else if(stage.objectiveKind==="survive"){
      const nodes=stage.objectiveNodes??def.objectiveNodes;
      const held=nodes.filter(n=>cnHeldNode(s,c,n)).length;
      const nodeRatio=nodes.length?held/nodes.length:1;
      const keyIds=(stage.keyUnitIds??roster.map(t=>t.id)).filter(id=>{
        const t=c.units.find(x=>x.id===id);
        return !!t&&isActiveUnitTemplate(s,t)&&(t.arrivesTurn??1)<=s.turn;
      });
      const maxStr=keyIds.reduce((a,id)=>a+(c.units.find(t=>t.id===id)?.strength??0),0)||1;
      const survStr=keyIds.reduce((a,id)=>{const u=s.units[id];return a+(u?.alive?Math.max(0,u.strength):0);},0);
      round.objectives=held;
      round.objectiveMax=nodes.length;
      round.stageScore=0.5*nodeRatio+0.5*Math.min(1,survStr/maxStr);
    }else{
      const nodes=stage.objectiveNodes??def.objectiveNodes;
      const held=nodes.filter(n=>cnHeldNode(s,c,n)).length;
      round.objectives=held;
      round.objectiveMax=nodes.length;
      round.stageScore=nodes.length?held/nodes.length:1;
    }
  }else{
    round.objectives=def.objectiveNodes.filter(n=>roster.some(t=>s.units[t.id]?.alive&&s.units[t.id].location===n)&&!c.units.some(t=>t.faction==="jp"&&s.units[t.id]?.alive&&s.units[t.id].location===n)).length;
  }
  r.rounds=[...r.rounds.filter(x=>x.turn!==s.turn),round];
}

export function evaluateCampaign(s:GameState,c:CampaignDef,scratch:EvalScratch):EvalScratch{
  const r=s.campaignRuntime;if(!r||!r.rounds.length)return scratch;
  const def=campaignPlan(c,r.version);if(!def)return scratch;
  const last=r.rounds[r.rounds.length-1];
  const played=r.rounds.filter(x=>x.turn>1),sample=played.length?played:r.rounds;
  if(r.version===2){
    const scored=sample.filter(x=>(x.objectiveMax??0)>0);
    const stageAvg=scored.length?scored.reduce((a,x)=>a+(x.stageScore??0),0)/scored.length:0;
    const hqFled=(s.flags.hqFledEarly&&!s.flags.hqRelocated)?10:0;
    const penalty=(s.flags.everC2Collapse||s.flags.c2Collapse?12:0)+hqFled;
    const score=clamp(25+40*last.preservation+35*stageAvg-penalty);
    return {...scratch,score,details:[`全会战独立评价：${Math.round(score)} / 100（游戏指标）`,`终局到场编制保全：${Math.round(last.preservation*100)}%`,`过程阶段目标：${Math.round(stageAvg*100)}%`,`通信与司令部扣分：${penalty}`]};
  }
  const held=sample.reduce((a,x)=>a+x.objectives,0)/(sample.length*Math.max(1,def.objectiveNodes.length));
  const penalty=(s.flags.everC2Collapse||s.flags.c2Collapse?12:0)+(s.flags.hqFled?10:0);
  const score=clamp(25+40*last.preservation+35*held-penalty);
  return {...scratch,score,details:[`全会战独立评价：${Math.round(score)} / 100（游戏指标）`,`终局到场编制保全：${Math.round(last.preservation*100)}%`,`过程目标记录：${Math.round(held*100)}%`,`通信与司令部扣分：${penalty}`]};
}

export function validCampaignRuntime(value:unknown,c:CampaignDef,turn:number,seed:number):value is CampaignRuntime{
  if(!value||typeof value!=="object")return false;
  const r=value as CampaignRuntime;
  if(r.version!==1&&r.version!==2)return false;
  const def=campaignPlan(c,r.version);if(!def)return false;
  if(!["historical","variant"].includes(r.mode)||r.planId!==selectPlan(def,r.mode,seed).id||!Array.isArray(r.rounds)||r.rounds.length>c.maxTurns)return false;
  const plan=def.plans.find(p=>p.id===r.planId)!;
  const kinds=r.version===2?["hold","move","attack","withdraw"]:["hold","move","attack"];
  const v2Max=r.version===2?c.nodes.length+c.units.length:c.nodes.length;
  const objMax=r.version===2?v2Max:def.objectiveNodes.length;
  return r.rounds.every((x,i)=>x&&Number.isInteger(x.turn)&&x.turn>=1&&x.turn<=turn&&(i===0||x.turn>r.rounds[i-1].turn)&&x.stageId===stageAt(def,x.turn).id&&Number.isFinite(x.preservation)&&x.preservation>=0&&x.preservation<=1&&Number.isInteger(x.objectives)&&x.objectives>=0&&x.objectives<=objMax&&(r.version===1||(x.objectiveMax===undefined||(Number.isInteger(x.objectiveMax)&&x.objectiveMax>=0&&x.objectiveMax<=v2Max))&&(x.stageScore===undefined||(Number.isFinite(x.stageScore)&&x.stageScore>=0&&x.stageScore<=1)))&&Array.isArray(x.decisions)&&x.decisions.length<=c.units.length&&new Set(x.decisions.map(d=>d?.unitId)).size===x.decisions.length&&x.decisions.every(d=>d&&c.units.some(u=>u.faction==="jp"&&u.id===d.unitId&&(u.arrivesTurn??1)<=x.turn)&&["scripted","waiting","unavailable","paused","atTarget"].includes(d.status)&&kinds.includes(d.kind)&&c.nodes.some(n=>n.id===d.targetNode)&&(d.taskId==="default"||d.taskId==="generic"||plan.tasks.some(t=>t.id===d.taskId&&t.unitId===d.unitId&&t.from<=x.turn))));
}
