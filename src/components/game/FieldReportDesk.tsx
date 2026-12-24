"use client";
import {useState} from "react";
import type {CommanderView} from "@/lib/game/commander-view";
import type {ReportTopic,FieldReport} from "@/lib/game/types";
import {getCampaign} from "@/lib/game/campaigns";
import {compareReports,differingObservations} from "@/lib/game/field-reports";
import {BAND_LABEL,CONF_LABEL} from "@/lib/game/labels";
import {nodeName} from "@/lib/game/graph";
import {MAX_MARKS} from "@/lib/game/map-marks";
import {useGameStore} from "@/store/game-store";
const topics:Record<ReportTopic,string>={status:"情况报告",position:"位置核对",progress:"命令进度",clarify:"补充核对"};
const progress:Record<FieldReport["progress"],string>={none:"无已知命令",received:"已收令",inProgress:"执行中/未结案",unconfirmed:"进度未核清",reportedComplete:"报告完成"};
const ownActionLabel:Record<"attack"|"defend"|"meeting",string>={attack:"我方进攻",defend:"我方防守",meeting:"遭遇激战"};
const assessmentLabel:Record<"favorable"|"contested"|"unfavorable",string>={favorable:"有利",contested:"相持",unfavorable:"不利"};
const lossBandLabel:Record<"light"|"moderate"|"heavy",string>={light:"轻微",moderate:"中等",heavy:"沉重"};
export function FieldReportDesk({view,selectedUnitId}:{view:CommanderView;selectedUnitId:string|null}){
 const [expanded,setExpanded]=useState(true);
 const select=useGameStore(s=>s.selectUnit),request=useGameStore(s=>s.requestContact),reply=useGameStore(s=>s.replyCommanderCall);
 const quickMark=useGameStore(s=>s.quickMarkNode),phase=useGameStore(s=>s.phase);
 const canMark=phase==="command"&&(view.mapMarks?.length??0)<MAX_MARKS;
 const c=getCampaign(view.campaignId);
 const calls=(view.commanderCalls??[]).filter(r=>!r.response);
 const selected=selectedUnitId&&view.units[selectedUnitId]?.alive?selectedUnitId:null;
 const reports=(view.fieldReports??[]).filter(r=>!selected||r.unitId===selected);
 const comparison=selected?compareReports(view.fieldReports??[],selected):null;
 const pending=view.contactRequests?.some(x=>x.unitId===selected);
 const disagreements=differingObservations(view.sightings).slice(0,3);
 const combatReports=(view.combatReports??[]).slice(0,6);
 return <section className="space-y-3 rounded-lg border border-bone/15 bg-ink-2 p-3">
 <button type="button" className="w-full text-left font-display text-lg" aria-expanded={expanded} onClick={()=>setExpanded(x=>!x)}>师部联络簿 {calls.length?(" · "+calls.length+"待回电"):""} {expanded?"−":"＋"}</button>
 {expanded&&<>
  {calls.map(r=>{
  const unit=view.units[r.unitId];
  const controllable=!!unit?.controllable;
  const four=controllable&&r.kind&&r.kind!=="report";
  const disabled=phase!=="command";
  return <div key={r.id} className="space-y-2 rounded border border-bone/25 p-3 text-sm"><p className="font-medium">主动来电 · 第{r.turn}回合</p><p>{r.body}</p>{r.staffNote&&<p className="rounded border border-bone/10 bg-ink p-2 text-xs text-muted">参谋附注：{r.staffNote}</p>}<div className="flex flex-wrap gap-2">{four?<><button type="button" disabled={disabled} className="min-h-10 rounded border border-bone/20 px-3 disabled:opacity-40" onClick={()=>reply(r.id,"maintain")}>维持原任务，下一回合重新评估</button><button type="button" disabled={disabled} className="min-h-10 rounded border border-bone/20 px-3 disabled:opacity-40" onClick={()=>reply(r.id,"approve_resupply")}>{c.orderKinds.includes("resupply")?"批准整顿申请":"批准就地休整"}</button><button type="button" disabled={disabled} className="min-h-10 rounded border border-bone/20 px-3 disabled:opacity-40" onClick={()=>reply(r.id,"delegate")}>授权师长相机处置</button><button type="button" disabled={disabled} className="min-h-10 rounded border border-bone/20 px-3 disabled:opacity-40" onClick={()=>{select(r.unitId);reply(r.id,"clarify");}}>要求补充报告后再决定</button></>:<><button type="button" disabled={disabled} className="min-h-10 rounded border border-bone/20 px-3 disabled:opacity-40" onClick={()=>{select(r.unitId);reply(r.id,"clarify");}}>请补充核对</button><button type="button" disabled={disabled} className="min-h-10 rounded border border-bone/20 px-3 disabled:opacity-40" onClick={()=>reply(r.id,"acknowledge")}>收到，先归档</button></>}</div></div>;
  })}
 <p className="text-xs text-muted">收信时间与情况观察时间分别记录。联络正常不代表所属记录齐全。</p>
  {combatReports.length>0&&<div className="space-y-2 rounded border border-bone/15 bg-ink p-2 text-xs">
   <p className="font-medium">交战掷骰简报</p>
   {combatReports.map((r,i)=><article key={`${r.turn}-${r.nodeId}-${i}`} className="rounded border border-bone/10 p-2">
    <p className="font-medium">第{r.turn}回合 · {nodeName(c,r.nodeId)} · {ownActionLabel[r.ownAction]}</p>
    <p>骰点 {r.dice[0]} + {r.dice[1]} = {r.dice[0]+r.dice[1]}</p>
    {r.observableMods.length>0&&<p>公开修正：{r.observableMods.map(m=>`${m.label}${m.value>0?"+":""}${m.value}`).join(" · ")}</p>}
    <p>战况：{assessmentLabel[r.assessment]} · 我方战损：{lossBandLabel[r.ownLossBand]}{r.ownRetreated?" · 我部被迫后撤":""}</p>
   </article>)}
   <p className="text-muted">仅含已回报交战的公开修正；完整战力比与敌情修正于战后复盘公开。</p>
  </div>}
  <label className="block text-xs">联络对象<select aria-label="联络对象" className="mt-1 w-full rounded bg-ink p-2" value={selected??""} onChange={e=>select(e.target.value||null)}><option value="">全部记录</option>{c.units.filter(t=>t.faction==="cn"&&view.units[t.id]?.alive).map(t=><option key={t.id} value={t.id}>{t.short} · {t.commander}</option>)}</select></label>
  {selected&&<div className="flex flex-wrap gap-2">{(["position","progress","clarify"] as const).map(t=>{const quotaDone=t!=="clarify"&&(view.radioBudget.used>=view.radioBudget.max);return <button key={t} type="button" disabled={pending||quotaDone} className="min-h-10 rounded border border-bone/20 px-2 text-sm disabled:opacity-40" onClick={()=>request(selected,t)}>{topics[t]}</button>;})}{pending&&<p className="text-xs text-muted">等待回应</p>}</div>}
 {comparison&&<div className="rounded border border-bone/20 p-2 text-xs"><p className="font-medium">{comparison.sameObservation?"记录存在分歧":"记录存在时间差"}</p><p>{nodeName(c,comparison.prior.nodeId)}（第{comparison.prior.observedTurn}回合） → {nodeName(c,comparison.newest.nodeId)}（第{comparison.newest.observedTurn}回合）</p><p className="text-muted">时间不同不等于谁在说谎；请保留两份记录。</p></div>}
 {disagreements.map(a=><article key={a[0].nodeId+"-"+a[0].observedTurn} className="rounded border border-bone/25 p-2 text-xs"><p className="font-medium">不同来源口径 · {nodeName(c,a[0].nodeId)} · 第{a[0].observedTurn}回合</p>{a.map(r=><p key={r.id}>{c.units.find(t=>t.id===r.observerId)?.short??"报告来源"}：{BAND_LABEL[r.band]} · {CONF_LABEL[r.confidence]}</p>)}<p className="text-muted">这是并列的游戏估计，不是裁决结果。</p></article>)}
 <div className="max-h-[36dvh] space-y-2 overflow-y-auto">{reports.slice(0,12).map(r=>{const tpl=c.units.find(t=>t.id===r.unitId);return <article key={r.id} className="rounded border border-bone/10 p-2 text-sm"><p className="font-medium">{tpl?.short} · {topics[r.topic]}</p><p className="text-xs text-muted">第{r.receivedTurn}回合收到 · 第{r.observedTurn}回合记录 · {r.source}</p><p className="mt-1">{r.summary}</p><p className="text-xs text-muted">{r.coverage==="partial"?"部分回报 · 待核实":"汇总回报"} · {progress[r.progress]}</p><button type="button" disabled={!canMark} className="mt-1 text-xs underline disabled:opacity-40" onClick={()=>quickMark(r.nodeId, tpl?.short??r.unitId, "friendly", "focus")}>标到图上</button></article>;})}{!reports.length&&<p className="text-xs text-muted">尚无本版本部队回报，推进回合或主动呼叫。</p>}</div>
 </>}
 </section>
}
