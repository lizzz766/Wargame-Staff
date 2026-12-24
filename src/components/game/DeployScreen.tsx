"use client";

import { ArrowLeft } from "lucide-react";
import { getCampaign } from "@/lib/game/campaigns";
import { isPlayerTemplate, plaSide } from "@/lib/game/umpire";
import { campaignPlan } from "@/lib/game/campaign-plan";
import { Button } from "@/components/ui/button";
import { useGameStore } from "@/store/game-store";
import { cn } from "@/lib/utils";
import type { CampaignDef, Deployment, MapNode } from "@/lib/game/types";

export function DeployScreen() {
  const campaignId = useGameStore((s) => s.campaignId);
  const deployDraft = useGameStore((s) => s.deployDraft);
  const setDeployDraft = useGameStore((s) => s.setDeployDraft);
  const confirmDeploy = useGameStore((s) => s.confirmDeploy);
  const backHome = useGameStore((s) => s.backHome);
  if (!campaignId || !deployDraft) return null;
  const c = getCampaign(campaignId);
  const mine = c.units.filter(t=>isPlayerTemplate(t)&&(t.arrivesTurn??1)<=1);
  const drill = c.id === "drill";
  const startingJp = new Set(c.units.filter(t=>t.faction==="jp"&&(t.arrivesTurn??1)<=1).map(t=>t.defaultNode));
  const candidates = c.nodes.filter(n=>!n.offmap && !c.entryNodesJp.includes(n.id) && !startingJp.has(n.id));
  const reconPosts = deployDraft.reconPosts ?? [];
  const fortNodes = deployDraft.fortNodes ?? [];
  const toggleRecon = (id:string) => {
    const has = reconPosts.includes(id);
    const next = has ? reconPosts.filter(x=>x!==id) : reconPosts.length >= 3 ? reconPosts : [...reconPosts, id];
    setDeployDraft({ ...deployDraft, reconPosts: next });
  };
  const toggleFort = (id:string) => {
    const has = fortNodes.includes(id);
    const next = has ? fortNodes.filter(x=>x!==id) : fortNodes.length >= 2 ? fortNodes : [...fortNodes, id];
    setDeployDraft({ ...deployDraft, fortNodes: next });
  };

  return (
    <main className="mx-auto min-h-dvh max-w-3xl bg-ink px-4 py-6 text-bone safe-pad-t safe-pad-b">
      <button type="button" onClick={backHome} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-bone">
        <ArrowLeft className="size-4" />
        返回
      </button>
      <h1 className="mt-4 font-display text-3xl">兵力配置</h1>
      <p className="mt-2 text-sm text-muted">
        {c.id === "drill"
          ? "入门三课不改部署。1营留在清河车站，2营留在北岗，补充连留在县城。"
          : plaSide(c)
            ? `司令部在${c.nodes.find((n) => n.id === c.hqNode)?.name}。先把各纵放到能打到薄弱处的位置。集中在一处，另一处就只能靠内线。`
            : `司令部在${c.nodes.find((n) => n.id === c.hqNode)?.name}。先把各部放到还能接到电报的地方。`}
      </p>

      <DeployMapPreview c={c} deploy={deployDraft} />

      {(campaignPlan(c)?.plans.length ?? 0) > 1 && <section className="mt-6 rounded-lg border border-bone/15 bg-ink-2 p-4 space-y-2">
        <h2 className="font-display text-lg">战役模式</h2>
        <p className="text-xs text-muted">重大历史事件与增援日期不变；变化模式随机采用预设的抽象剧本，具体计划战后公开。</p>
        <div className="flex gap-2">
          {(["historical","variant"] as const).map(mode=><button key={mode} type="button" aria-pressed={(deployDraft.campaignMode??"historical")===mode} onClick={()=>setDeployDraft({...deployDraft,campaignMode:mode})} className={cn("min-h-11 rounded px-3 text-sm border border-bone/20",(deployDraft.campaignMode??"historical")===mode?"bg-paper text-ink":"text-bone")}>{mode==="historical"?"历史模式":"变化模式"}</button>)}
        </div>
      </section>}

      {!drill && (
        <section className="mt-6 rounded-lg border border-bone/15 bg-ink-2 p-4 space-y-3">
          <div>
            <h2 className="font-display text-lg">侦察哨 <span className="text-sm text-muted">({reconPosts.length}/3)</span></h2>
            <p className="text-xs text-muted">选择至多三处哨位；开场将在哨位及邻格观察敌军。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {candidates.map((n) => (
              <button key={n.id} type="button" aria-pressed={reconPosts.includes(n.id)} aria-label={`侦察哨·${n.name}`} onClick={() => toggleRecon(n.id)} className={cn("min-h-10 rounded px-3 text-xs border border-bone/20", reconPosts.includes(n.id) ? "bg-paper text-ink" : "text-bone hover:bg-ink-3")}>{n.name}</button>
            ))}
          </div>
          <div className="mt-4">
            <h2 className="font-display text-lg">预设工事 <span className="text-sm text-muted">({fortNodes.length}/2)</span></h2>
            <p className="text-xs text-muted">选择至多两处预设工事；守方在工事内减伤。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {candidates.filter(n=>!n.fort).map((n) => (
              <button key={n.id} type="button" aria-pressed={fortNodes.includes(n.id)} aria-label={`工事·${n.name}`} onClick={() => toggleFort(n.id)} className={cn("min-h-10 rounded px-3 text-xs border border-bone/20", fortNodes.includes(n.id) ? "bg-paper text-ink" : "text-bone hover:bg-ink-3")}>{n.name}</button>
            ))}
          </div>
        </section>
      )}

      <ul className="mt-6 space-y-4">
        {mine.map((t) => {
          const loc = deployDraft.locations[t.id] ?? t.defaultNode;
          return (
            <li key={t.id} className="rounded-lg border border-bone/15 bg-ink-2 p-4">
              <p className="font-display text-lg">{t.short}</p>
              <p className="text-sm text-muted">
                {t.commander} · 约{t.strength}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {t.deployNodes.map((id) => {
                  const n = c.nodes.find((x) => x.id === id);
                  const on = loc === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        setDeployDraft({
                          ...deployDraft,
                          locations: { ...deployDraft.locations, [t.id]: id },
                        })
                      }
                      className={cn(
                        "min-h-11 rounded-md px-3 text-sm",
                        on ? "bg-paper text-ink" : "border border-bone/20 text-bone hover:bg-ink-3",
                      )}
                    >
                      {n?.name ?? id}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>

      <Button variant="paper" size="md" className="mt-8 min-h-11 w-full" onClick={() => confirmDeploy(deployDraft)}>
        开设司令部
      </Button>
    </main>
  );
}

function DeployMapPreview({ c, deploy }: { c: CampaignDef; deploy: Deployment }) {
  const nodeById = (id: string): MapNode | undefined => c.nodes.find((n) => n.id === id);
  const playerNodes = c.units.filter((t) => isPlayerTemplate(t) && (t.arrivesTurn ?? 1) <= 1).map((t) => ({ t, loc: deploy.locations[t.id] ?? t.defaultNode }));
  const reconPosts = deploy.reconPosts ?? [];
  const fortNodes = deploy.fortNodes ?? [];
  return (
    <div className="mt-4 rounded-lg border border-bone/15 bg-ink-2 p-3">
      <h2 className="font-display text-sm text-muted">地形预览</h2>
      <svg viewBox={c.art.viewBox} role="img" aria-label="兵力配置要图" className="mt-2 w-full rounded bg-paper">
        {(c.art.sea ?? []).map((s, i) => (
          <path key={`sea-${i}`} d={s.d} fill="#819da8" />
        ))}
        {c.art.rivers.map((r, i) => (
          <path key={`river-${i}`} d={r.d} fill="none" stroke="#819da8" strokeWidth={r.width} />
        ))}
        {c.edges.map((e, i) => {
          const a = nodeById(e.from);
          const b = nodeById(e.to);
          return a && b ? <line key={`edge-${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#a29b88" strokeWidth={2} /> : null;
        })}
        {c.nodes.map((n) => (
          <g key={n.id}>
            <circle cx={n.x} cy={n.y} r={n.hq ? 8 : 5} fill="#69634f" />
            <text x={n.x} y={n.y + 18} textAnchor="middle" fontSize="12" fill="#38352e">{n.name}</text>
          </g>
        ))}
        {playerNodes.map(({ t, loc }) => {
          const n = nodeById(loc);
          return n ? (
            <g key={t.id}>
              <rect x={n.x - 24} y={n.y - 34} width={48} height={14} rx={2} fill="#44647c" />
              <text x={n.x} y={n.y - 23} textAnchor="middle" fontSize="9" fill="#fff">{t.short}</text>
            </g>
          ) : null;
        })}
        {reconPosts.map((id) => {
          const n = nodeById(id);
          return n ? (
            <g key={`recon-${id}`}>
              <circle cx={n.x} cy={n.y} r={14} fill="none" stroke="#305f91" strokeWidth={2} strokeDasharray="3 2" />
              <text x={n.x} y={n.y - 20} textAnchor="middle" fontSize="9" fill="#305f91">侦察</text>
            </g>
          ) : null;
        })}
        {fortNodes.map((id) => {
          const n = nodeById(id);
          return n ? (
            <g key={`fort-${id}`}>
              <rect x={n.x - 12} y={n.y - 12} width={24} height={24} fill="none" stroke="#79612d" strokeWidth={2} />
              <text x={n.x} y={n.y - 20} textAnchor="middle" fontSize="9" fill="#79612d">工事</text>
            </g>
          ) : null;
        })}
      </svg>
    </div>
  );
}
