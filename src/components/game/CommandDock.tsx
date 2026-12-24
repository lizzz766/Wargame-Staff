"use client";

import { useMemo, useState } from "react";
import { commanderView } from "@/lib/game/commander-view";
import { getCampaign } from "@/lib/game/campaigns";
import { nodeName } from "@/lib/game/graph";
import { ORDER_HINT, ORDER_LABEL } from "@/lib/game/labels";
import {
  cohesionWord,
  fatigueWord,
  isAllyTemplate,
  orderNeedsTarget,
  strengthWord,
  supplyWord,
  templateOf,
} from "@/lib/game/umpire";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGameStore } from "@/store/game-store";
import { cn } from "@/lib/utils";
import type { OrderKind } from "@/lib/game/types";

const isCompleteDraft = (d?: { kind: OrderKind; targetNode?: string }) =>
  !!d && (!orderNeedsTarget(d.kind) || !!d.targetNode);

export function CommandDock() {
  const world = useGameStore((s) => s.state);
  const state = useMemo(() => world ? commanderView(world, getCampaign(world.campaignId)) : null, [world]);
  const selectedUnitId = useGameStore((s) => s.selectedUnitId);
  const selectedNodeId = useGameStore((s) => s.selectedNodeId);
  const awaitingTarget = useGameStore((s) => s.awaitingTarget);
  const phase = useGameStore((s) => s.phase);
  const setDraft = useGameStore((s) => s.setDraft);
  const setDraftStance = useGameStore((s) => s.setDraftStance);
  const holdRest = useGameStore((s) => s.holdRest);
  const cancelAwaiting = useGameStore((s) => s.cancelAwaiting);
  const requestSitrep = useGameStore((s) => s.requestSitrep);
  const requestContact=useGameStore(s=>s.requestContact);
  const requestAllyCoordination=useGameStore(s=>s.requestAllyCoordination);
  const submitTurn = useGameStore((s) => s.submitTurn);
  const [confirm, setConfirm] = useState(false);
  if (!state) return null;
  const c = getCampaign(state.campaignId);
  const unit = selectedUnitId ? state.units[selectedUnitId] : null;
  const tpl = selectedUnitId ? templateOf(c, selectedUnitId) : null;
  const controllable = tpl ? !!unit?.controllable : false;
  const ally = tpl ? !!isAllyTemplate(tpl) && !unit?.controllable : false;
  const allyGroup = tpl ? (tpl.allyId ?? tpl.id) : null;
  const draft = selectedUnitId ? state.draftOrders[selectedUnitId] : undefined;
  const kinds = c.orderKinds;
  const playerIds = c.units.filter((t) => state.units[t.id]?.controllable && state.units[t.id]?.alive).map((t) => t.id);
  const drafted = playerIds.filter((id) => isCompleteDraft(state.draftOrders[id])).length;
  const incompleteUnits = Object.entries(state.draftOrders)
    .filter(([, d]) => orderNeedsTarget(d.kind) && !d.targetNode)
    .map(([id]) => templateOf(c, id)?.short ?? id);
  const pendingReceipt = !!selectedUnitId && !!state.orderHistory?.some((r) => r.unitId === selectedUnitId && r.status === "sent");
  const collapse = !!state.flags.c2Collapse;
  const crisis = phase === "crisis";
  const quota = state.radioBudget;

  return (
    <div className="mx-auto max-w-6xl px-3 pb-3 pt-2">
      {awaitingTarget && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-md bg-ink-3 px-3 py-2 text-sm">
          <p>在情况图上点出目标地点。</p>
          <Button variant="outline" onClick={cancelAwaiting}>
            取消
          </Button>
        </div>
      )}

      {incompleteUnits.length > 0 && (
        <p className="mb-2 rounded-md border border-seal/50 bg-ink-3 px-3 py-2 text-sm text-seal">
          未指定目标的草稿：{incompleteUnits.join("、")}，请先选定地点或撤销。
        </p>
      )}

      {unit && tpl && (
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <p>
            <span className="font-display text-base">{tpl.short}</span>
            <span className="ml-2 text-muted">{tpl.commander}</span>
            <span className={cn("ml-2",unit.radioStatus==="silent"?"text-seal":"text-muted")}>{unit.radioStatus==="silent"?"暂未联络":unit.radioStatus==="delayed"?"回报延迟":"无线电正常"}</span>
            <span className="ml-2 text-muted">最后回报：{c.dates[unit.lastKnownTurn]??`第${unit.lastKnownTurn}回合`}{unit.reportCoverage==="partial"?" · 部分回报，位置待核":""}</span>
          </p>
          <p className="font-mono text-xs text-muted">
            {nodeName(c, unit.lastKnownNode || unit.location)} · {strengthWord(unit.lastKnownStrength, unit.maxStrength)} ·{" "}
            {cohesionWord(unit.lastKnownCohesion, unit.shattered)} · {supplyWord(unit.lastKnownSupply)} ·{" "}
            {fatigueWord(unit.lastKnownFatigue)}
          </p>
        </div>
      )}

      {ally && (
        <p className="mb-2 text-sm text-muted">友军。按自己的判断行动，你不能直接下令。</p>
      )}

      {crisis && (
        <p className="mb-2 text-sm text-seal">急电未决。请先处理急电；期间不能发令或索取报告。</p>
      )}

      {controllable && !awaitingTarget && (
        <div className="flex flex-wrap gap-2">
          {kinds.map((k) => {
            const on = draft?.kind === k;
            const shatterBlocked = !!unit?.shattered && k !== "resupply" && k !== "reserve";
            return (
              <button
                key={k}
                type="button"
                title={ORDER_HINT[k]}
                disabled={crisis || !unit?.alive || shatterBlocked}
                onClick={() => selectedUnitId && setDraft(selectedUnitId, k as OrderKind)}
                className={cn(
                  "min-h-11 rounded-md px-3 text-sm",
                  on ? "bg-paper text-ink" : "border border-bone/20 hover:bg-ink-3",
                )}
              >
                {ORDER_LABEL[k]}
              </button>
            );
          })}
        </div>
      )}

      {draft && (
        <p className="mt-2 text-xs text-muted">
          拟：{ORDER_LABEL[draft.kind]}
          {draft.targetNode ? ` → ${nodeName(c, draft.targetNode)}` : orderNeedsTarget(draft.kind) ? "（未指定地点）" : ""}
        </p>
      )}

      {controllable && unit && (unit.radioStatus === "delayed" || unit.radioStatus === "silent") && (
        <p className="mt-2 text-xs text-seal">无线电延迟：新令将在下一回合送达，再下一回合开始机动。</p>
      )}
      {controllable && pendingReceipt && (
        <p className="mt-2 text-xs text-muted">已有在途命令等待回执。</p>
      )}

      {draft && controllable && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>训令口气：</span>
          {(["strict","flexible"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={(draft.stance ?? "strict") === s}
              disabled={crisis}
              onClick={() => selectedUnitId && setDraftStance(selectedUnitId, s)}
              className={cn(
                "rounded border border-bone/20 px-2 py-1 disabled:opacity-40",
                (draft.stance ?? "strict") === s ? "bg-paper text-ink" : "",
              )}
            >
              {s === "strict" ? "严令" : "机断"}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="rounded border border-bone/20 px-2 py-1 font-mono text-xs text-muted">无线电配额 {quota.used}/{quota.max}</span>
        {(controllable||ally)&&selectedUnitId&&unit?.alive&&<Button variant="outline" className="min-h-11" disabled={crisis || quota.used>=quota.max || state.contactRequests?.some(r=>r.unitId===selectedUnitId)} onClick={()=>requestContact(selectedUnitId)}>{state.contactRequests?.some(r=>r.unitId===selectedUnitId)?"等待无线电回报":"呼叫部队 / 索取报告"}</Button>}
        {ally&&selectedUnitId&&unit?.alive&&<Button variant="outline" className="min-h-11" disabled={crisis || quota.used>=quota.max || (allyGroup?!!state.flags[`allyCoord:${allyGroup}`]:false)} onClick={()=>requestAllyCoordination(selectedUnitId)}>发协同电报</Button>}
        {draft&&<Button variant="outline" className="min-h-11" onClick={cancelAwaiting}>撤销未发草稿</Button>}
        <Button variant="outline" className="min-h-11" disabled={crisis} onClick={holdRest}>
          显式命令其余固守
        </Button>
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => selectedNodeId && requestSitrep(selectedNodeId)}
          disabled={crisis || !selectedNodeId || quota.used>=quota.max}
        >
          {collapse ? "点验（不通）" : "索点验"}
        </Button>
        <Button variant="paper" size="md" className="min-h-11 flex-1" disabled={crisis || awaitingTarget || incompleteUnits.length > 0} onClick={() => setConfirm(true)}>
          发出本日命令 · {drafted}/{playerIds.length}
        </Button>
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>发出本日命令</DialogTitle>
            <DialogDescription>
              未下新令的部队继续执行原令；无原令则原地等待。命令走时间
              {collapse ? "；剧本通信事件可能影响回执。" : "；无线电回执与道路连通性分离。"}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex gap-2">
            <Button variant="outline" className="min-h-11 flex-1" onClick={() => setConfirm(false)}>
              再拟
            </Button>
            <Button
              variant="paper"
              size="md"
              className="min-h-11 flex-1"
              onClick={() => {
                setConfirm(false);
                submitTurn();
              }}
            >
              发出
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
