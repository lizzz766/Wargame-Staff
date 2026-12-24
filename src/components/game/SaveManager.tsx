"use client";
import { useState } from "react";
import { getCampaign } from "@/lib/game/campaigns";
import { importSave, readSave, readSlot, restoreSlot, saveToSlot } from "@/lib/game/save";
import { Button } from "@/components/ui/button";

export function SaveManager({onResume,onChange}:{onResume:()=>void;onChange:()=>void}){
  const [open,setOpen]=useState(false);
  const [revision,setRevision]=useState(0);
  const [message,setMessage]=useState("");
  function done(ok:boolean,label:string){setMessage(ok?label:"操作未成功：请检查存档格式或浏览器存储空间。");setRevision(v=>v+1);onChange();}
  function download(){
    const s=readSave();if(!s?.state){setMessage("没有可导出的战役。");return;}
    const url=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=`RadioCommander-${s.campaignId}-${s.state.turn}.json`;a.click();URL.revokeObjectURL(url);
  }
  return <section className="mt-5 rounded-lg border border-bone/15 bg-ink-2 p-4">
    <button type="button" className="min-h-10 w-full text-left font-display text-lg" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>本地存档室 {open?"−":"＋"}</button>
    {open&&<div className="mt-2 space-y-3" data-revision={revision}>
      <p className="text-xs text-muted">三个独立备份位。导入或恢复会替换当前自动存档，请先备份。</p>
      {[1,2,3].map(slot=>{const saved=readSlot(slot);return <div key={slot} className="flex flex-wrap items-center justify-between gap-2 rounded border border-bone/10 p-2 text-sm">
        <span>档案 {slot} · {saved?.state?`${getCampaign(saved.campaignId!).title} 第${saved.state.turn}日`:"空"}</span>
        <div className="flex gap-2"><Button variant="outline" disabled={!readSave()?.state} onClick={()=>{if(!saved||window.confirm("覆盖此备份？"))done(saveToSlot(slot),"备份已保存。");}}>备份</Button><Button variant="outline" disabled={!saved} onClick={()=>{if(window.confirm("恢复该档案并替换当前自动存档？")){const ok=restoreSlot(slot);done(ok,"已恢复。");if(ok)onResume();}}}>恢复</Button></div>
      </div>;})}
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={download}>导出 JSON</Button><label className="block cursor-pointer rounded border border-bone/20 px-3 py-2 text-sm">导入 JSON<input className="sr-only" type="file" accept=".json,application/json" onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file||!window.confirm("导入后将替换当前自动存档，确认？"))return;try{if(file.size>10_000_000){done(false,"");return;}done(importSave(await file.text()),"已导入，可继续战役。");}catch{done(false,"");}}}/></label></div>
      {message&&<p role="status" className="text-sm text-muted">{message}</p>}
    </div>}
  </section>;
}
