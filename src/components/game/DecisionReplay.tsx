"use client";
import {useState} from "react";
import {MapMarks} from "./MapMarks";
import type {CampaignDef,DecisionFrame,GameState} from "@/lib/game/types";
import {nodeName} from "@/lib/game/graph";
import {isSightingCleared} from "@/lib/game/umpire";
import {BAND_LABEL,CALL_RESPONSE_LABEL,CONF_LABEL,ORDER_LABEL} from "@/lib/game/labels";

function ReplayMap({c,frame,truth}:{c:CampaignDef;frame:DecisionFrame;truth:boolean}){
 const [selected,setSelected]=useState<string|null>(null);
 const units=truth?frame.trueUnits:frame.knownUnits.map(u=>({...u,faction:"cn" as const}));
 const nodes=new Map(c.nodes.map(n=>[n.id,n]));
 const selectedUnits=units.filter(u=>u.nodeId===selected);
 const sightings=frame.sightings.filter(s=>frame.turn-s.observedTurn<=3&&!isSightingCleared(s,frame.clearedNodes));
 return <div className="min-w-0 rounded border border-bone/15 bg-ink-2 p-2">
   <h3 className="mb-2 font-display text-base">{truth?"真实状态（战后公开）":"当时已知的情况"}</h3>
   <svg viewBox={c.art.viewBox} role="img" aria-label={truth?"真实地图":"认知地图"} className="w-full bg-paper rounded">
     {c.art.rivers.map((r,i)=><path key={i} d={r.d} fill="none" stroke="#819da8" strokeWidth={r.width} opacity=".5"/>)}
     {c.edges.map((e,i)=>{const a=nodes.get(e.from),b=nodes.get(e.to);return a&&b?<line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#a29b88" strokeWidth={2}/>:null;})}
     {c.nodes.map(n=><g key={n.id} onClick={()=>setSelected(n.id)} className="cursor-pointer"><circle cx={n.x} cy={n.y} r={selected===n.id?9:5} fill="#69634f"/><text x={n.x} y={n.y+20} textAnchor="middle" fontSize="12" fill="#38352e">{n.name}</text></g>)}
     {units.map((u,i)=>{const n=nodes.get(u.nodeId);if(!n)return null;const stack=units.slice(0,i).filter(x=>x.nodeId===u.nodeId).length;return <g key={u.id} onClick={()=>setSelected(u.nodeId)} className="cursor-pointer"><rect x={n.x-27} y={n.y-20-stack*14} width={54} height={13} rx={2} fill={u.faction==="cn"?"#44647c":"#9f5546"}/><text x={n.x} y={n.y-10-stack*14} textAnchor="middle" fontSize="9" fill="white">{c.units.find(t=>t.id===u.id)?.short??u.id}</text></g>})}
     {!truth&&sightings.map((s,i)=>{const n=nodes.get(s.nodeId);return n?<g key={s.id+"-"+i} onClick={()=>setSelected(n.id)}><circle cx={n.x} cy={n.y} r={22} fill="none" stroke="#a05242" strokeWidth="2" strokeDasharray="4 3"/><text x={n.x+16} y={n.y-9} fill="#a05242" fontSize="18">?</text></g>:null;})}
     {!truth&&<MapMarks marks={frame.mapMarks??[]}/>}
   </svg>
   {!truth&&<p className="text-xs text-muted">{frame.mapMarks===undefined?"旧记录没有手动标图快照。":"发令前手动标记："+frame.mapMarks.length+"（虚线）"}</p>}
   <p className="mt-2 text-xs text-muted">{selected?nodeName(c,selected):"点选地点查看记录。"}</p>
   {selectedUnits.map(u=><p key={u.id} className="text-xs">{c.units.find(t=>t.id===u.id)?.short??u.id} · {u.strength}</p>)}
   {!truth&&sightings.filter(s=>s.nodeId===selected).map((s,i)=><p key={i} className="text-xs text-muted">{s.label} · {BAND_LABEL[s.band]} · {CONF_LABEL[s.confidence]} · 第{s.observedTurn}日观察</p>)}
 </div>
}
export function DecisionReplay({c,state}:{c:CampaignDef;state:GameState}){
 const frames=state.decisionFrames??[];
 const [index,setIndex]=useState(0);
 const f=frames[Math.min(index,frames.length-1)];
 if(!f)return <p className="mt-6 text-sm text-muted">此旧版存档没有决策前快照；下方仍提供原版复盘。</p>;
 return <section className="mt-8 space-y-4">
   <h2 className="font-display text-2xl">决策前回放</h2>
   <p className="text-sm text-muted">两张图均对应发令前同一时刻。历史事实仅在战后显示。</p>
   <div className="flex items-center gap-3"><button type="button" className="rounded border border-bone/20 px-3 py-2" disabled={index===0} onClick={()=>setIndex(i=>i-1)}>上一日</button><input className="min-w-0 flex-1" type="range" min={0} max={frames.length-1} value={index} aria-label="回放日期" onChange={e=>setIndex(Number(e.target.value))}/><button type="button" className="rounded border border-bone/20 px-3 py-2" disabled={index>=frames.length-1} onClick={()=>setIndex(i=>i+1)}>下一日</button></div>
   <p className="font-mono text-sm">{f.date} · 第{f.turn}回合 · {index+1}/{frames.length}</p>
   <div className="grid grid-cols-3 gap-2 text-center text-sm">{[[f.knownUnits.filter(u=>f.turn-(u.observedTurn??u.lastKnownTurn)>0).length,"过时己方报告"],[f.knownUnits.filter(u=>f.trueUnits.some(t=>t.id===u.id&&t.nodeId!==u.nodeId)).length,"位置不一致"],[f.orders.length,"本次拟令"]].map(([n,label])=><div key={label} className="rounded border border-bone/15 p-2"><p className="text-xl">{n}</p><p className="text-xs text-muted">{label}</p></div>)}</div>
   <div className="grid gap-3 lg:grid-cols-2"><ReplayMap key={"known"+index} c={c} frame={f} truth={false}/><ReplayMap key={"truth"+index} c={c} frame={f} truth/></div>
   <div className="grid gap-3 md:grid-cols-2">
     <section className="rounded border border-bone/15 p-3 space-y-2"><h3 className="font-display">当时的电报</h3>{f.dispatches.map((d,i)=><div key={d.id+"-"+i} className="text-sm"><p>{d.title} · {CONF_LABEL[d.confidence]}</p><p className="text-muted">{d.body}</p></div>)}{!f.dispatches.length&&<p className="text-sm text-muted">本日没有新电报。</p>}</section>
     <section className="rounded border border-bone/15 p-3 space-y-2"><h3 className="font-display">当时的命令与日记</h3>{f.orders.map(o=><p className="text-sm" key={o.unitId}>{c.units.find(t=>t.id===o.unitId)?.short??o.unitId}：{o.text||ORDER_LABEL[o.kind]}{o.targetNode?" · "+nodeName(c,o.targetNode):""}</p>)}{!f.orders.length&&<p className="text-sm text-muted">未发新令。</p>}<p className="whitespace-pre-wrap text-sm text-muted">{f.note||"未填写个人日记。"}</p>{state.crisisHistory?.filter(r=>r.turn===f.turn).map(r=><p key={r.crisisId} className="text-sm">决断：{r.title} · {r.choice}</p>)}</section>
   </div>
   {(f.fieldReports?.length||f.commanderCalls?.length)?<section className="rounded border border-bone/15 p-3 space-y-2"><h3 className="font-display">当时的部队回报与来电</h3>{f.fieldReports?.map(r=><div key={r.id} className="text-sm"><p>{r.source} · 第{r.receivedTurn}回合收到 / 第{r.observedTurn}回合记录 · {r.coverage==="partial"?"待核":"汇总"}</p><p className="text-muted">{r.summary}</p></div>)}{f.commanderCalls?.map(r=><div key={r.id} className="text-sm"><p>{r.body}</p><p className="text-muted">当时回复：{r.response?CALL_RESPONSE_LABEL[r.response]:"尚未回复"}</p></div>)}</section>:null}
 </section>
}
