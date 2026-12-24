"use client";

import { Map as MapIcon, Radio, RadioTower } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { playArtillerySound, playWireSound, setSoundEnabled, soundEnabled } from "@/lib/game/sound";
import { commanderView } from "@/lib/game/commander-view";
import { CommandArchive } from "./CommandArchive";
import { StaffRoom } from "./StaffRoom";
import { FieldReportDesk } from "./FieldReportDesk";
import { getCampaign } from "@/lib/game/campaigns";
import { nodeName } from "@/lib/game/graph";
import {
  BAND_LABEL,
  ORDER_LABEL,
  STYLE_LABEL,
  WEATHER_LABEL,
} from "@/lib/game/labels";
import {
  legalOrderNodes,
  latestSightingByNode,
  orderNeedsTarget,
  plaSide,
} from "@/lib/game/umpire";
import { useGameStore } from "@/store/game-store";
import { cn } from "@/lib/utils";
import { CommandDock } from "./CommandDock";
import { MapBoard } from "./MapBoard";

export function CommandScreen() {
  const world = useGameStore((s) => s.state);
  const state = useMemo(() => world ? commanderView(world, getCampaign(world.campaignId)) : null, [world]);
  const career=world?.career;
  const phase = useGameStore((s) => s.phase);
  const selectedUnitId = useGameStore((s) => s.selectedUnitId);
  const selectedNodeId = useGameStore((s) => s.selectedNodeId);
  const awaitingTarget = useGameStore((s) => s.awaitingTarget);
  const mobileTab = useGameStore((s) => s.mobileTab);
  const setMapMarks = useGameStore((s) => s.setMapMarks);
  const selectUnit = useGameStore((s) => s.selectUnit);
  const selectNode = useGameStore((s) => s.selectNode);
  const focusNode = useGameStore((s) => s.focusNode);
  const setMobileTab = useGameStore((s) => s.setMobileTab);
  const backHome = useGameStore((s) => s.backHome);
  const [audio,setAudio]=useState(false);
  const previousCount=useRef<number|null>(null);
  const previousGunfire=useRef<number|null>(null);
  useEffect(()=>setAudio(soundEnabled()),[]);
  const count=state?.dispatches.length??0;
  useEffect(()=>{if(previousCount.current!==null && count>previousCount.current && audio)playWireSound();previousCount.current=count;},[count,audio]);
  const gunfireCount=state?.gunfireNodes.length??0;
  useEffect(()=>{if(previousGunfire.current!==null && gunfireCount>previousGunfire.current && audio)playArtillerySound();previousGunfire.current=gunfireCount;},[gunfireCount,audio]);
  if (!state) return null;
  const c = getCampaign(state.campaignId);
  const date = c.dates[state.turn] ?? `第${state.turn}日`;
  const collapse = !!state.flags.c2Collapse;
  const degraded=!!state.flags.c2Degraded;
  const hubLost = !!state.flags.hubLost;
  const hqThreatened = !!state.flags.hqThreatened;
  const pla = plaSide(c);
  const mine = c.units.filter((t) => {
    const u = state.units[t.id];
    return u?.alive && t.faction === "cn";
  });
  const loc = selectedUnitId ? state.units[selectedUnitId]?.lastKnownNode || state.units[selectedUnitId]?.location : null;
  const legal = awaitingTarget && loc ? legalOrderNodes(c, loc) : [];
  const gaps = (c.hingeNodes ?? []).filter(id => !Object.values(state.units).some(u => u.alive && u.lastKnownNode === id)).map(id=>({name:nodeName(c,id)}));
  const selectedSighting = selectedNodeId ? latestSightingByNode(state).get(selectedNodeId) : undefined;
  const delay = collapse ? "剧本通信事件：新令及报告可能延迟。" : selectedUnitId && state.units[selectedUnitId]?.radioStatus!=="normal" ? "报告暂未更新，可呼叫该部；道路中断不代表无线电中断。" : null;
  const tutorial = c.tutorial?.[state.turn - 1];
  const c2Label=collapse?"剧本通信中断":degraded?"部分回报延迟":"无线电正常";
    const unitRoster = (
<section>
            <h2 className="font-display text-lg">各部</h2>
            <ul className="mt-2 space-y-1">
              {mine.map((t) => {
                const u = state.units[t.id]!;
                const draft = state.draftOrders[t.id];
                const sel = selectedUnitId === t.id;
                const known = nodeName(c, u.lastKnownNode || u.location);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => selectUnit(t.id)}
                      className={cn(
                        "flex w-full min-h-11 items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm",
                        sel ? "bg-paper text-ink" : "bg-ink-3 hover:bg-ink-2",
                      )}
                    >
                      <span>
                        <span className="font-medium">{t.short}</span>
                        {!u.controllable && <span className={cn("ml-2", sel ? "text-ink-3" : "text-muted")}>友军</span>}
                        {t.commanderStyle && <span className={cn("ml-2", sel ? "text-ink-3" : "text-muted")}>· {STYLE_LABEL[t.commanderStyle]}</span>}
                        {u.radioStatus==="silent"?<span className="ml-2 text-seal">暂未联络</span>:u.radioStatus==="delayed"?<span className="ml-2 text-muted">回报延迟</span>:<span className="ml-2 text-muted">联络正常</span>}
                        {u.shattered && <span className="ml-2">溃</span>}
                        <span className={cn("ml-2", sel ? "text-ink-3" : "text-muted")}>{known} · 第{u.lastKnownObservedTurn??u.lastKnownTurn}回合记录{u.reportCoverage==="partial"?"（待核）":""}</span>
                      </span>
                      <span className={cn("font-mono text-xs", sel ? "text-ink-3" : "text-muted")}>
                        {draft
                          ? orderNeedsTarget(draft.kind) && !draft.targetNode
                            ? `${ORDER_LABEL[draft.kind]}（待选目标）`
                            : ORDER_LABEL[draft.kind]
                          : u.currentOrder
                            ? ORDER_LABEL[u.currentOrder.kind]
                            : "无令"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
  );
  return (
    <div className="flex min-h-dvh flex-col bg-ink text-bone">
      <header className="sticky top-0 z-20 border-b border-bone/10 bg-ink/95 px-3 py-2 safe-pad-t">
        <div className="mx-auto flex max-w-[100rem] items-center justify-between gap-2">
          <button type="button" onClick={backHome} className="min-h-11 text-left text-sm text-muted hover:text-bone">
            返回
          </button>
          <div className="text-center">
            <p className="font-display text-base leading-tight">{c.title}</p>
            <p className="font-mono text-xs text-muted">
              {date} · {WEATHER_LABEL[state.weather]} · 第{state.turn}/{c.maxTurns}回合
            </p>
          </div>
          <div className="text-right"><p className={cn("font-mono text-xs", collapse ? "text-seal" : "text-muted")}>{c2Label}</p><button type="button" className="min-h-8 text-xs text-muted" aria-pressed={audio} onClick={()=>{const next=!audio;setAudio(next);setSoundEnabled(next);if(next)playWireSound();}}>电报声 {audio?"开":"关"}</button></div>
        </div>
      </header>

      {degraded&&!collapse&&<p className="bg-ink-2 text-center text-sm text-muted px-3 py-2">部分报告暂未更新；其他部队仍可联络。选中部队可主动呼叫。</p>}
      {(hubLost||hqThreatened)&&!collapse&&<p className="bg-ink-2 text-center text-xs text-muted px-3 py-1">战区交通或司令部态势异常；无线电独立结算。</p>}
      {collapse && (
        <div className="bg-seal px-3 py-2 text-center text-sm text-seal-fg">
          {pla ? "电台中断。新令可能隔夜。各纵仍按已经收到的决心行动。" : "指挥中断。新令可能迟到，或不至。部队仍执行旧令。点验令送不出去。"}
        </div>
      )}

      {tutorial && (
        <p className="border-b border-ink/15 bg-paper px-4 py-2 text-sm leading-relaxed text-ink">{tutorial}</p>
      )}

      <div className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-3 px-3 py-3 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(18rem,1fr)] md:items-start xl:grid-cols-[minmax(12rem,0.65fr)_minmax(0,2fr)_minmax(19rem,1fr)]">
        <aside className="hidden xl:block rounded-lg border border-bone/15 bg-ink-2 p-3">{unitRoster}</aside>
        <div className={cn(mobileTab !== "map" && "hidden md:block")}>
          <MapBoard
            onMarksChange={setMapMarks}
            campaign={c}
            state={state}
            selectedNodeId={selectedNodeId}
            selectedUnitId={selectedUnitId}
            legalTargets={legal}
            awaitingTarget={awaitingTarget}
            onNode={selectNode}
            onUnit={selectUnit}
          />
        </div>

        <aside className={cn("space-y-3 pb-28 md:pb-4", mobileTab !== "wire" && "hidden md:block")}>
          {delay && (
            <p className={cn("rounded-md border px-3 py-2 text-sm", collapse ? "border-seal/50 text-seal" : "border-bone/15 text-muted")}>
              <RadioTower className="mr-1 inline size-4" />
              {delay}
            </p>
          )}
          {gaps.length > 0 && (
            <p className="rounded-md border border-bone/15 px-3 py-2 text-sm text-muted">
              图上空虚：{gaps.map((g) => g.name).join("、")}
            </p>
          )}
          {state.staffEstimate && (
            <p className="rounded-md border border-bone/15 bg-ink-2 px-3 py-2 text-sm leading-relaxed text-muted">
              {state.staffEstimate.text}
            </p>
          )}

          {state.campaignStage&&<section className="rounded-lg border border-bone/15 bg-ink-2 p-3 space-y-2">
            <h2 className="font-display">战役阶段 · {state.campaignStage.number}/{state.campaignStage.total}</h2>
            <p className="text-sm">{state.campaignStage.title} · {state.campaignStage.mode==="historical"?"历史模式":"变化模式"}</p>
            <p className="text-xs text-muted">{state.campaignStage.goal}</p>
            {c.rules&&<div className="flex flex-wrap gap-1">{([] as string[]).concat(
              c.rules.coastalSupport?["沿海火力"]:[],
              c.rules.encirclementBonus?["多向合围"]:[],
              c.rules.besiegedSupply?["围城断粮"]:[],
              c.rules.radioQuota?[`无线电配额 ${c.rules.radioQuota}`]:[],
            ).map(r=><span key={r} className="rounded border border-bone/15 px-1.5 py-0.5 text-[10px] text-muted">{r}</span>)}</div>}
            <div className="flex flex-wrap gap-1">{state.campaignStage.stages.map((stage,i)=><span key={stage.id} className={cn("rounded border border-bone/15 px-2 py-1 text-xs",stage.id===state.campaignStage?.id?"bg-paper text-ink":i<state.campaignStage!.number-1?"text-bone":"text-muted")}>{stage.title}</span>)}</div>
            <p className="text-xs text-muted">公开阶段仅表示剧本时间轴；未知敌方任务不在此显示。</p>
            <div className="grid grid-cols-2 gap-2">{state.campaignStage.reports.map(r=><div key={r.id} className="rounded border border-bone/10 p-2 text-xs"><p>{r.title}</p><p className="text-muted">已知我方 {r.knownUnits} · 待核 {r.staleUnits}</p><p className="text-muted">近两回合敌情地点 {r.reportedSites}</p></div>)}</div>
            <p className="text-xs text-muted">未收到报告不表示安全；各区数字来自现有情报，而非真实战场。</p>
          </section>}
          <div className="xl:hidden">{unitRoster}</div>
          {state.campaignStage&&c.units.some(t=>t.faction==="cn"&&(t.arrivesTurn??1)>1&&state.units[t.id])&&<section className="rounded-lg border border-bone/15 bg-ink-2 p-3 space-y-2"><h2 className="font-display">友军增援计划</h2><p className="text-xs text-muted">预计日期为游戏阶段窗口，并非精确史实。实际到场以电报为准。</p>{c.units.filter(t=>t.faction==="cn"&&(t.arrivesTurn??1)>1&&state.units[t.id]).map(t=><div key={t.id} className="flex justify-between gap-2 text-xs"><span>{t.short} · {state.units[t.id]?.controllable?"直辖":"友军"}</span><span className="text-muted">{state.units[t.id]?.alive?"已有到场记录":c.dates[t.arrivesTurn!]??`第${t.arrivesTurn}回合`}</span></div>)}</section>}
          {career&&<section className="rounded-lg border border-bone/15 bg-ink-2 p-3 text-sm"><p className="font-display">生涯 · 第{career.chapter+1}/3章</p><p className="mt-1 text-muted">声望 {career.reputation} · 信任 {career.trust}</p>{career.history.map(h=><p key={h.chapter} className="mt-1 text-xs text-muted">{h.title} · {h.archive?"已入档":"私人记录"}</p>)}</section>}
          <FieldReportDesk view={state} selectedUnitId={selectedUnitId}/>
          <StaffRoom view={state}/>
          <CommandArchive state={state} selectedNodeId={selectedNodeId} onNode={focusNode} />
        </aside>
      </div>

      <div className="sticky bottom-0 z-20 border-t border-bone/10 bg-ink/95 safe-pad-b">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-1 md:hidden">
          <button
            type="button"
            onClick={() => setMobileTab("map")}
            className={cn("flex min-h-11 flex-1 items-center justify-center gap-1 text-sm", mobileTab === "map" ? "text-paper" : "text-muted")}
          >
            <MapIcon className="size-4" />
            情况图
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("wire")}
            className={cn("flex min-h-11 flex-1 items-center justify-center gap-1 text-sm", mobileTab === "wire" ? "text-paper" : "text-muted")}
          >
            <Radio className="size-4" />
            电报
          </button>
        </div>
        <CommandDock />
      </div>

      {phase === "resolving" && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/80">
          <p className="font-display text-xl text-paper">传令中…</p>
        </div>
      )}

      {selectedNodeId && selectedSighting && mobileTab === "map" && (
        <p className="sr-only">
          {BAND_LABEL[selectedSighting.band]}
        </p>
      )}
    </div>
  );
}
