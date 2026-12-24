"use client";
import {useState} from "react";
import {STAFF,staffReport} from "@/lib/game/staff";
import {getCampaign} from "@/lib/game/campaigns";
import type {StaffRole} from "@/lib/game/types";
import type {CommanderView} from "@/lib/game/commander-view";
import {useGameStore} from "@/store/game-store";
export function StaffRoom({view}:{view:CommanderView}){
  const [role,setRole]=useState<StaffRole>("chief");
  const [open,setOpen]=useState(false);
  const setNote=useGameStore(s=>s.setCommanderNote);
  const report=staffReport(view,role,getCampaign(view.campaignId));
  return <section className="rounded-lg border border-bone/15 bg-ink-2 p-3 space-y-3">
    <button type="button" className="flex w-full items-center justify-between min-h-10 font-display text-lg" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>参谋会议 <span>{open?"−":"＋"}</span></button>
    {open&&<>
      <p className="text-xs text-muted">各角色仅整理当前已知信息；不读取真实敌情。</p>
      <div className="flex flex-wrap gap-2">{STAFF.map(r=><button key={r.id} type="button" aria-pressed={role===r.id} className={`rounded px-3 min-h-10 text-sm ${role===r.id?"bg-paper text-ink":"border border-bone/20"}`} onClick={()=>setRole(r.id)}>{r.name}</button>)}</div>
      <p className="text-xs text-muted">{STAFF.find(r=>r.id===role)?.style}</p>
      <p className="text-sm">{report.summary}</p><ul className="space-y-1 text-xs text-muted">{report.details.map((d,i)=><li key={i}>{d}</li>)}</ul>
      <label className="block text-sm">第{view.turn}日 · 指挥官日记<textarea rows={4} maxLength={2000} className="mt-2 w-full rounded border border-bone/20 bg-ink p-2" placeholder="当时知道什么？有哪些疑问？为什么作出这个决定？" value={view.commanderNotes?.find(n=>n.turn===view.turn)?.text??""} onChange={e=>setNote(e.target.value)}/></label>
    </>}
  </section>;
}
