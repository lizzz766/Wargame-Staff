"use client";

import { getCampaign } from "@/lib/game/campaigns";
import { nodeName } from "@/lib/game/graph";
import { RANK_LABEL } from "@/lib/game/labels";
import { Button } from "@/components/ui/button";
import { DecisionReplay } from "./DecisionReplay";
import { campaignPlan } from "@/lib/game/campaign-plan";
import { isControllableUnit } from "@/lib/game/roster";
import { completeChapter, CHAPTERS } from "@/lib/game/career";
import { useGameStore } from "@/store/game-store";
import type { CombatMode } from "@/lib/game/types";

const COMBAT_MODE_LABEL: Record<CombatMode, string> = {
  assault: "进攻战",
  meeting: "遭遇战",
  sustained: "阵地相持",
};

export function DebriefScreen() {
  const state = useGameStore((s) => s.state);
  const backHome = useGameStore((s) => s.backHome);
  const startCampaign = useGameStore((s) => s.startCampaign);
  const restartSameSeed = useGameStore(s=>s.restartSameSeed);
  const nextChapter=useGameStore(s=>s.nextChapter);
  if (!state?.outcome) return null;
  const c = getCampaign(state.campaignId);
  const o = state.outcome;
  const career=completeChapter(state);
  const collapse = !!(state.flags.everC2Collapse || state.flags.c2Collapse);

  const frames = state.decisionFrames ?? [];
  const controllableIds = new Set(c.units.filter((t) => isControllableUnit(state, c, t)).map((t) => t.id));
  const staleOrderTurns = frames.filter((f) => f.orders.length > 0 && f.knownUnits.some((u) => controllableIds.has(u.id) && f.turn - (u.observedTurn ?? u.lastKnownTurn) > 0)).length;
  const manualMarks = state.mapMarks?.length ?? 0;
  const calls = state.commanderCalls ?? [];
  const handledCalls = calls.filter((x) => x.response).length;
  const combatLogs = state.combatLogs ?? [];
  const combatRetreats = combatLogs.reduce((n, r) => n + r.retreatedIds.length, 0);

  return (
    <main className="mx-auto min-h-dvh max-w-6xl bg-ink px-4 py-8 text-bone safe-pad-t safe-pad-b">
      <p className="font-mono text-xs text-muted">{c.title} · 复盘</p>
      <h1 className="mt-2 font-display text-3xl">{RANK_LABEL[o.rank]}</h1>
      <p className="mt-1 font-display text-xl text-muted">{o.title}</p>
      <p className="mt-4 text-sm leading-relaxed">{o.body}</p>
      {collapse && (
        <p className="mt-4 rounded-md border border-seal/40 bg-ink-2 px-3 py-2 text-sm text-seal">
          指挥中断发生过。闪击打到的是电报，不是城墙。
        </p>
      )}
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted">
        {o.details.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>

      <section className="mt-6 rounded-lg border border-bone/20 bg-ink-2 p-4 space-y-2">
        <h2 className="font-display text-xl">参谋复盘摘要</h2>
        <p className="text-sm">在情报已过时的情况下仍下令的回合：{staleOrderTurns}</p>
        <p className="text-sm">手动标图：{manualMarks} 处</p>
        <p className="text-sm">下属来电：共 {calls.length} 件 · 已回复 {handledCalls} 件</p>
      </section>
      {combatLogs.length > 0 && (
        <section className="mt-6 rounded-lg border border-bone/20 bg-ink-2 p-4 space-y-3">
          <h2 className="font-display text-xl">交战掷骰与 CRT 复盘</h2>
          <p className="text-sm">
            交战共 {combatLogs.length} 次 · 被迫后撤 {combatRetreats} 部次
          </p>
          <p className="text-xs text-muted">以下为战后公开的完整裁决记录：战力比、全部修正、骰点与战损。</p>
          <div className="space-y-2">
            {combatLogs.map((r, i) => (
              <details key={`${r.turn}-${r.nodeId}-${i}`} className="rounded border border-bone/15 p-3 text-sm">
                <summary className="cursor-pointer">
                  第{r.turn}回合 · {nodeName(c, r.nodeId)} · {COMBAT_MODE_LABEL[r.mode]} ·{" "}
                  {r.attackerFaction === "cn" ? "我方攻" : `${c.foeLabel ?? "敌方"}攻`} · {r.resultCode}
                </summary>
                <div className="mt-2 space-y-1 text-xs">
                  <p>
                    战力比 {r.odds} · 骰点 {r.dice[0]}+{r.dice[1]}={r.rawRoll} · 总修正{" "}
                    {r.totalDrm >= 0 ? "+" : ""}
                    {r.totalDrm} · 修正后骰点 {r.modifiedRoll} · 结果 {r.resultCode}
                  </p>
                  <p>
                    完整修正：
                    {r.drms.length
                      ? r.drms.map((d) => `${d.label}${d.value >= 0 ? "+" : ""}${d.value}`).join(" · ")
                      : "无"}
                  </p>
                  <p>实际损失：攻方 {r.attLossTotal} · 守方 {r.defLossTotal}</p>
                  <p>
                    后撤部队：
                    {r.retreatedIds.length
                      ? r.retreatedIds.map((id) => c.units.find((t) => t.id === id)?.short ?? id).join("、")
                      : "无"}
                  </p>
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      {career&&<section className="mt-6 rounded-lg border border-bone/20 bg-ink-2 p-4 space-y-3"><h2 className="font-display text-xl">生涯档案 · {career.chapter+1}/{CHAPTERS.length}</h2><p>声望 {career.reputation} · 书记官信任 {career.trust}</p>{career.history.map(h=><div key={h.chapter} className="border-t border-bone/10 pt-2 text-sm"><p>{h.title} · {RANK_LABEL[h.rank]} · {h.archive?"整理入档":"个人记录"}</p>{h.note&&<p className="whitespace-pre-wrap text-muted">{h.note}</p>}</div>)}{career.chapter<CHAPTERS.length-1?<Button variant="paper" onClick={nextChapter}>进入下一章：{CHAPTERS[career.chapter+1]}</Button>:<p className="text-paper">三章生涯已完成。</p>}</section>}
      {state.campaignRuntime&&<CampaignReview state={state} c={c}/>}
      {!!campaignPlan(c)&&!state.campaignRuntime&&<p className="mt-4 text-xs text-muted">本局采用旧版剧本规则，没有 v2.5 阶段记录。</p>}
      <DecisionReplay c={c} state={state}/>
      <p className="mt-5 text-xs text-muted">本局随机种子：{state.seed}</p>
      {state.reconstruction.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-lg">当时敌在何处</h2>
          <p className="mt-1 text-sm text-muted">对照你当时相信的位置。坦克走的路，当时电报未必报得上来。</p>
          <ul className="mt-3 space-y-3">
            {state.reconstruction.map((f) => (
              <li key={f.turn} className="rounded-lg border border-bone/15 bg-ink-2 p-3 text-sm">
                <p className="font-mono text-xs text-muted">
                  {f.date} · {f.note}
                </p>
                <p className="mt-2">
                  实际：
                  {f.trueJp
                    .map((u) => {
                      const t = c.units.find((x) => x.id === u.id);
                      return `${t?.short ?? u.id}在${nodeName(c, u.nodeId)}`;
                    })
                    .join("；") || "无"}
                </p>
                <p className="mt-1 text-muted">
                  当时所知：
                  {f.believed.map((b) => `${b.label}·${nodeName(c, b.nodeId)}`).join("；") || "不明"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 flex flex-wrap gap-2">
        <Button variant="paper" size="md" className="min-h-11" onClick={() => {if(!state.career||window.confirm("以独立剧本开始，不再保留本次生涯记录？"))startCampaign(state.campaignId);}}>
          再打一局
        </Button>
        <Button variant="outline" className="min-h-11" onClick={()=>{if(window.confirm("以相同种子及原部署重开？当前自动存档会被替换。"))restartSameSeed();}}>同种子重开</Button>
        <Button variant="outline" className="min-h-11" onClick={backHome}>
          返回目录
        </Button>
      </div>
    </main>
  );
}

function CampaignReview({state,c}:{state:import("@/lib/game/types").GameState;c:import("@/lib/game/types").CampaignDef}){
 const runtime=state.campaignRuntime;if(!runtime)return null;
 const def=campaignPlan(c,runtime.version);if(!def)return null;
 const plan=def.plans.find(p=>p.id===runtime.planId);
 const objectiveText=(stage:typeof def.stages[number],round:{objectives:number;objectiveMax?:number;stageScore?:number})=>{
   if(runtime.version===2&&(stage.objectiveKind==="evacuate"||stage.objectiveKind==="survive")){
     const label=stage.objectiveKind==="evacuate"?"撤离达标率":"坚持达标率";
     const pct=round.stageScore!==undefined?Math.round(round.stageScore*100):round.objectiveMax?Math.round((round.objectives/round.objectiveMax)*100):0;
     return `${label} ${pct}%`;
   }
   const denom=runtime.version===2?(stage.objectiveNodes?.length??def.objectiveNodes.length):def.objectiveNodes.length;
   return `目标 ${round.objectives}/${denom}`;
 };
 return <section className="mt-6 rounded-lg border border-bone/15 bg-ink-2 p-4 space-y-3">
   <h2 className="font-display text-xl">战役阶段复盘</h2>
   <p className="text-sm">模式：{runtime.mode==="historical"?"历史模式":"变化模式"} · 本局预设：{plan?.title??runtime.planId}</p>
   <p className="text-xs text-muted">以下为抽象游戏数据，不是历史战况。任务记录表示裁判收到的剧本指令，不保证已完成。</p>
   {def.stages.map(stage=>{const rounds=runtime.rounds.filter(r=>r.stageId===stage.id);const last=rounds[rounds.length-1];return <details key={stage.id} className="rounded border border-bone/15 p-3">
     <summary className="cursor-pointer">{stage.title} · {last?`第${rounds[0].turn}–${last.turn}回合 · 保全 ${Math.round(last.preservation*100)}% · ${objectiveText(stage,last)}`:"未经历"}</summary>
     <p className="mt-2 text-xs text-muted">{stage.goal}</p>
     {rounds.map(r=><div key={r.turn} className="mt-2 border-t border-bone/10 pt-2 text-xs">
       <p>{c.dates[r.turn]??r.turn} · 保全 {Math.round(r.preservation*100)}% · {objectiveText(stage,r)}</p>
       <p className="text-muted">{r.decisions.length?r.decisions.map(d=>`${c.units.find(t=>t.id===d.unitId)?.short??d.unitId}：${d.status==="scripted"?d.taskId:d.status==="waiting"?"等待预设任务":d.status==="paused"?"状态不佳，暂缓":d.status==="atTarget"?"已到预设目标位置（不代表任务完成）":"不可行动"}`).join("；"):"开局记录"}</p>
     </div>)}
   </details>})}
 </section>
}
