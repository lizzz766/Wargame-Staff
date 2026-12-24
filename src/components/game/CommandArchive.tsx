"use client";
import { useState } from "react";
import type { CommanderView } from "@/lib/game/commander-view";
import { getCampaign } from "@/lib/game/campaigns";
import { nodeName } from "@/lib/game/graph";
import { CONF_LABEL, SOURCE_LABEL } from "@/lib/game/labels";
import { MAX_MARKS } from "@/lib/game/map-marks";
import { useGameStore } from "@/store/game-store";

export function CommandArchive({state, selectedNodeId, onNode}: {state: CommanderView; selectedNodeId: string|null; onNode:(id:string)=>void}) {
  const [tab,setTab]=useState<"wire"|"orders"|"notes">("wire");
  const [query,setQuery]=useState("");
  const [onlyNode,setOnlyNode]=useState(false);
  const pinned=state.pinnedDispatchIds??[];
  const togglePinned=useGameStore(s=>s.togglePinned);
  const [onlyPinned,setOnlyPinned]=useState(false);
  const setAnnotation=useGameStore(s=>s.setAnnotation);
  const quickMark=useGameStore(s=>s.quickMarkNode);
  const phase=useGameStore(s=>s.phase);
  const canMark=phase==="command"&&(state.mapMarks?.length??0)<MAX_MARKS;
  const c=getCampaign(state.campaignId);
  const name=(id:string)=>nodeName(c,id);
  const q=query.trim().toLocaleLowerCase();
  const messages=state.dispatches.filter(d=>(!onlyNode || !selectedNodeId || d.nodeId===selectedNodeId) && (!onlyPinned || pinned.includes(d.id)) && [d.title,d.body,d.from,d.nodeId?name(d.nodeId):""].join(" ").toLocaleLowerCase().includes(q));
  return <section className="space-y-3 rounded-lg border border-bone/15 bg-ink-2 p-3">
    <div className="flex flex-wrap gap-2" role="group" aria-label="档案">
      {([["wire","电报档案"],["orders","命令回执"],["notes","地图批注"]] as const).map(([k,label])=><button key={k} type="button" aria-pressed={tab===k} className={`min-h-10 rounded px-3 text-sm ${tab===k?"bg-paper text-ink":"border border-bone/20"}`} onClick={()=>setTab(k)}>{label}</button>)}
    </div>
    {tab==="wire" && <>
      <input aria-label="搜索电报" placeholder="搜索来源、地点或正文" className="w-full rounded border border-bone/20 bg-ink px-3 py-2 text-sm" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="flex flex-wrap gap-3 text-xs text-muted">
        <label><input type="checkbox" checked={onlyNode} onChange={e=>setOnlyNode(e.target.checked)}/> 当前地点</label>
        <label><input type="checkbox" checked={onlyPinned} onChange={e=>setOnlyPinned(e.target.checked)}/> 收藏</label>
        <span>{messages.length} 条</span>
      </div>
      <ul className="max-h-[55dvh] space-y-2 overflow-y-auto">
        {messages.map((d,i)=><li key={d.id+"-"+i} className="rounded border border-bone/10 bg-ink-3 p-3 text-sm">
          <div className="flex justify-between gap-2"><p className="font-mono text-xs text-muted">第{d.turn}日收到 · {SOURCE_LABEL[d.source]} · {d.from} · {CONF_LABEL[d.confidence]}</p><button type="button" aria-label={pinned.includes(d.id)?"取消收藏":"收藏"} onClick={()=>togglePinned(d.id)}>{pinned.includes(d.id)?"★":"☆"}</button></div>
          {d.observedTurn!==undefined && <p className="text-xs text-muted">观察：第{d.observedTurn}回合{d.sentTurn!==undefined?` · 发出：第${d.sentTurn}回合`:""} · 收到：第{d.turn}回合</p>}
          <p className="mt-1 font-medium">{d.title}</p><p className="mt-1 text-muted">{d.body}</p>
          {d.nodeId && <span className="mt-2 flex flex-wrap gap-3"><button type="button" className="text-xs underline" onClick={()=>onNode(d.nodeId!)}>定位：{name(d.nodeId)}</button><button type="button" disabled={!canMark} className="text-xs underline disabled:opacity-40" onClick={()=>quickMark(d.nodeId!, d.title)}>标到图上</button></span>}
        </li>)}
        {!messages.length && <li className="text-sm text-muted">暂无匹配电报。</li>}
      </ul>
    </>}
    {tab==="orders" && <ul className="max-h-[55dvh] space-y-2 overflow-y-auto">
      {[...(state.orderHistory??[])].reverse().map(r=><li key={r.id} className="rounded border border-bone/15 p-3 text-sm"><p className="font-mono text-xs text-muted">第{r.issuedTurn}日 · {c.units.find(t=>t.id===r.unitId)?.short??r.unitId}</p><p className="mt-1">{r.text}</p><p className="mt-1 text-xs text-muted">{r.status==="completed"?`已确认完成 · 第${r.completedTurn}回合`:r.status==="superseded"?"已被较新命令替代":r.status==="received"?"已收到"+(r.receivedTurn===undefined?"":` · 第${r.receivedTurn}回合`):r.status==="lost"?"报告遗失":"已发出 · 等待回执"}</p></li>)}
      {!state.orderHistory?.length && <li className="text-sm text-muted">暂无命令记录。旧存档不会补造历史回执。</li>}
    </ul>}
    {tab==="notes" && <>
      {selectedNodeId ? <label className="block text-sm">当前地点：{name(selectedNodeId)}<textarea rows={3} maxLength={240} className="mt-2 w-full rounded border border-bone/20 bg-ink p-2" value={state.annotations?.[selectedNodeId]??""} onChange={e=>setAnnotation(selectedNodeId,e.target.value)}/></label>:<p className="text-sm text-muted">在地图上选择地点以添加批注。</p>}
      <ul className="space-y-2">{Object.entries(state.annotations??{}).map(([id,note])=><li key={id} className="rounded border border-bone/15 p-2 text-sm"><button type="button" className="underline" onClick={()=>onNode(id)}>{name(id)}</button><p className="mt-1 whitespace-pre-wrap text-muted">{note}</p></li>)}</ul>
    </>}
  </section>;
}
