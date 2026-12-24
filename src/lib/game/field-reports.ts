import type {CampaignDef,GameState,UnitState,FieldReport,ReportTopic,CommanderCall,Sighting,StrengthBand,MoveBlock,MoveProgress} from "./types";
import {nodeName} from "./graph";
const hash=(s:string)=>{let n=2166136261;for(const ch of s)n=Math.imul(n^ch.charCodeAt(0),16777619);return n>>>0;};
export function formatMoveBlock(c:CampaignDef,block:MoveBlock,isCurrentOrder:boolean,progress?:MoveProgress):string{
 const target=block.attemptedTarget?nodeName(c,block.attemptedTarget):"目标方向";
 const prefix=isCurrentOrder?"":"（执行前令时）";
 switch(block.reason){
  case "contact":return `${prefix}当面有敌牵制，无法抽身转往${target}（如需脱离请下达转进令）。`;
  case "zoc":return `${prefix}前往${target}方向受敌控制区阻滞，未能开进（可改令攻击破阻或转进脱离）。`;
  case "redirected":return `${prefix}向${target}推进途中遭侧翼敌军牵制，已就近转向接敌。`;
  case "stack":return `${prefix}${target}方向友军拥挤已达上限，暂于现地待命。`;
  case "weather":return `${prefix}受雨泥天气影响，机动受阻，暂留现地。`;
  case "shattered":return `${prefix}部队已溃，暂无法执行机动命令。`;
  case "in_transit":return progress?`${prefix}正沿道路向${nodeName(c,progress.to)}行进途中（进度 ${progress.spent}/${progress.required}）。`:`${prefix}正沿道路向${target}行进途中。`;
  case "no_path":return `${prefix}前往${target}暂无可行道路，暂留现地。`;
 }
}
export function reportCoverage(s:GameState,u:UnitState,topic:ReportTopic,arrival=false):"complete"|"partial"{
 if(arrival||s.turn<=2||u.reportCoverage==="partial")return "complete";
 return (u.cohesion<55||u.fatigue>65)&&hash(s.seed+":"+s.turn+":"+u.id+":"+topic)%3!==0?"partial":"complete";
}
export function createFieldReport(s:GameState,c:CampaignDef,u:UnitState,topic:ReportTopic,coverage:"complete"|"partial"):FieldReport{
 const t=c.units.find(x=>x.id===u.id)!;
 const order=u.lastKnownOrder;
 const record=s.orderHistory?.find(r=>r.id===order?.id);
 const progress:FieldReport["progress"]=coverage==="partial"?"unconfirmed":!order?"none":record?.status==="completed"?"reportedComplete":record?.receivedTurn===s.turn?"received":"inProgress";
 const observedTurn=u.lastKnownObservedTurn??u.lastKnownTurn;
 const place=nodeName(c,u.lastKnownNode);
 const strength=u.lastKnownStrength/Math.max(1,u.maxStrength);
 const condition=strength<.25?"残部":strength<.5?"受损":strength<.75?"仍可维持":"较完整";
 const baseSummary=coverage==="partial"?`本部已应答，所属报告尚未汇齐；${place}为此前记录，不能视为本回合确认位置。`:`本部汇总：报告位置${place}。报告兵力状态：${condition}；组织情况：${u.lastKnownCohesion<55?"仍需核对":"基本清楚"}。均为该部自报。`;
 const summary=coverage==="complete"&&u.lastKnownMoveBlock&&u.lastKnownMoveBlock.turn===s.turn?baseSummary+" "+formatMoveBlock(c,u.lastKnownMoveBlock,u.lastKnownMoveBlock.orderId===u.lastKnownOrder?.id,u.lastKnownMoveProgress):baseSummary;
 return {id:`field-${s.turn}-${u.id}-${topic}`,unitId:u.id,source:t.commander||t.short,receivedTurn:s.turn,observedTurn,topic,coverage,nodeId:u.lastKnownNode,summary,progress};
}
export function recordFieldReport(s:GameState,r:FieldReport){
 const reports=s.fieldReports??=[];
 const idx=reports.findIndex(x=>x.id===r.id);if(idx>=0)reports[idx]=r;else reports.unshift(r);
 if(reports.length>400)reports.length=400;
}
export function maybeCommanderCall(s:GameState,c:CampaignDef,r:FieldReport){
 if(r.topic!=="status"||s.turn<=2)return;
 const order=s.units[r.unitId]?.lastKnownOrder;
 const progressQuestion=r.progress==="inProgress"&&!!order&&s.turn-order.issuedTurn>=2&&hash(r.id)%4===0;
 if(r.coverage!=="partial"&&!progressQuestion)return;
 const calls=s.commanderCalls??=[];
 if(calls.some(x=>x.unitId===r.unitId&&(!x.response||s.turn-x.turn<2)))return;
 const t=c.units.find(x=>x.id===r.unitId)!;
 const call:CommanderCall={id:`call-${s.turn}-${r.unitId}`,unitId:r.unitId,turn:s.turn,body:r.coverage==="partial"?`${t.short}来电：本部记录尚未核齐，先前报告可能需要修订。请问是否需要再整理一次？`:`${t.short}来电：此前命令已收，但结案记录尚不完整。是否需要补充书面进度？`};
 calls.unshift(call);
}
export function compareReports(reports:FieldReport[],unitId:string){
 const items=reports.filter(r=>r.unitId===unitId);
 const newest=items[0];if(!newest)return null;
 const prior=items.find(r=>r.id!==newest.id&&r.nodeId!==newest.nodeId);
 return prior?{newest,prior,sameObservation:newest.observedTurn===prior.observedTurn}:null;
}

/** Board-game observation noise; no change to the underlying world. */
export function reportedBand(s:GameState,observer:UnitState,nodeId:string,base:StrengthBand):StrengthBand{
 const bands:StrengthBand[]=["remnant","detachment","battalion","regiment","main","heavy"];
 const i=bands.indexOf(base);if(i<0)return base;
 const h=hash(s.seed+":"+s.turn+":"+observer.id+":"+nodeId);
 const delta=h%5===0?-1:h%5===1?1:0;
 return bands[Math.max(0,Math.min(bands.length-1,i+delta))];
}
export function differingObservations(items:Sighting[]){
 const groups=new Map<string,Sighting[]>();
 for(const r of items){if(!r.observerId)continue;const k=r.nodeId+":"+r.observedTurn;const a=groups.get(k)??[];if(!a.some(x=>x.observerId===r.observerId))a.push(r);groups.set(k,a);}
 return [...groups.values()].filter(a=>a.length>1&&new Set(a.map(r=>r.band)).size>1).sort((a,b)=>b[0].observedTurn-a[0].observedTurn);
}
