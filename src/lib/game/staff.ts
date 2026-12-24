import type { CommanderView } from "./commander-view";
import type { CampaignDef, StaffRole } from "./types";
import { nodeName } from "./graph";
import { differingObservations } from "./field-reports";
export const STAFF: {id:StaffRole; name:string; style:string}[] = [
  {id:"chief",name:"参谋长",style:"简洁，重视未解决的问题"},
  {id:"intelligence",name:"情报参谋",style:"谨慎，区分已证实与未证实"},
  {id:"communications",name:"通信参谋",style:"务实，只认记录与回执"},
  {id:"records",name:"书记官",style:"细致，保留决断与档案"},
];
export function staffReport(view:CommanderView,role:StaffRole,c?:CampaignDef): {summary:string; details:string[]} {
  const reports=view.dispatches.filter(d=>d.turn===view.turn);
  const active=Object.values(view.units).filter(u=>u.alive);
  const stale=active.filter(u=>(u.lastKnownObservedTurn??u.lastKnownTurn)<view.turn||u.reportCoverage==="partial");
  const waiting=(view.orderHistory??[]).filter(o=>o.status==="sent");
  const confirmed=reports.filter(d=>d.confidence==="confirmed").length;
  const notes=view.commanderNotes??[];
  const conflicts=differingObservations(view.sightings);
  const staleAdvancing=active.filter(u=>((u.currentOrder?.kind==="move"||u.currentOrder?.kind==="attack")&&(u.lastKnownObservedTurn??u.lastKnownTurn)<view.turn));
  const nm=(id:string)=>c?nodeName(c,id):id;
  const emptyHinges=c?(c.hingeNodes??[]).filter(h=>!active.some(u=>u.lastKnownNode===h)).map(h=>nm(h)):[];
  const stageGoal=view.campaignStage?.goal;
  const quota=view.radioBudget;
  const unresolvedCalls=(view.commanderCalls??[]).filter(r=>!r.response).length;
  switch(role){
    case "chief": {
      const details:string[]=[`今日收到 ${reports.length} 份电报，${stale.length} 部的情况仍待更新。已知各部：${active.length}`,`无线电额度：本回合已用 ${quota.used}/${quota.max}`,`待回复来电：${unresolvedCalls}`];
      if(stageGoal)details.push(`本阶段目标：${stageGoal}`);
      if(conflicts.length)details.push(`矛盾情报 ${conflicts.length} 处：${conflicts.slice(0,2).map(a=>nm(a[0].nodeId)).join("、")}`);
      if(emptyHinges.length)details.push(`空虚铰链：${emptyHinges.join("、")}`);
      if(staleAdvancing.length)details.push(`推进部队情报滞后：${staleAdvancing.slice(0,3).map(u=>c?.units.find(t=>t.id===u.id)?.short??u.id).join("、")}`);
      details.push("参谋会议不会替你作出游戏决断。");
      return {summary:`今日收到 ${reports.length} 份电报，${stale.length} 部的情况仍待更新。先分清事实、推测和空白。`,details};
    }
    case "intelligence": return {summary:`今日报告中 ${confirmed} 份标为已证实，其余 ${reports.length-confirmed} 份仍有不确定性。`,details:[...conflicts.slice(0,4).map(a=>`不同口径 · ${nm(a[0].nodeId)} · 第${a[0].observedTurn}回合（${new Set(a.map(r=>r.band)).size}种强度估计）`),...reports.slice(0,2).map(d=>`第${d.turn}日 · ${d.from}：${d.title}`),"来源的可信度标记不代表绝对事实。"]};
    case "communications":return {summary:view.flags.c2Collapse?"目前通信状态异常；档案中的旧报告不等于新消息。":`目前有 ${waiting.length} 条命令尚未收到回执。`,details:[`未更新报告：${stale.length}`,`推进中且情报滞后：${staleAdvancing.length}`,`已确认收到：${(view.orderHistory??[]).filter(o=>o.status==="received").length}`,`无线电额度：${quota.used}/${quota.max}`,`报告遗失：${(view.orderHistory??[]).filter(o=>o.status==="lost").length}`]};
    case "records":return {summary:`档案共 ${view.dispatches.length} 份电报、${notes.length} 日个人记录。`,details:[`收藏：${view.pinnedDispatchIds?.length??0}`,`地图批注：${Object.keys(view.annotations??{}).length}`,`待回复来电：${unresolvedCalls}`,"今日个人记录将在战后与当时情况并列显示。"]};
  }
}
