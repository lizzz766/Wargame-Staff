"use client";

import { ArrowLeft } from "lucide-react";
import { getCampaign } from "@/lib/game/campaigns";
import { Button } from "@/components/ui/button";
import { useGameStore } from "@/store/game-store";

export function BriefingScreen() {
  const campaignId = useGameStore((s) => s.campaignId);
  const confirmBriefing = useGameStore((s) => s.confirmBriefing);
  const backHome = useGameStore((s) => s.backHome);
  if (!campaignId) return null;
  const c = getCampaign(campaignId);

  return (
    <main className="mx-auto min-h-dvh max-w-3xl bg-ink px-4 py-6 text-bone safe-pad-t safe-pad-b">
      <button type="button" onClick={backHome} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-bone">
        <ArrowLeft className="size-4" />
        返回
      </button>
      <p className="mt-4 font-mono text-xs text-muted">
        {c.year} · {c.datesLabel}
      </p>
      <h1 className="mt-2 font-display text-3xl">{c.title}</h1>
      <p className="mt-2 text-sm text-muted">
        {c.commanderRole} {c.commander}
        <span className="mx-2">·</span>
        当面 {c.opponent}
      </p>

      <div className="mt-6 space-y-4 text-sm leading-relaxed">
        {c.briefing.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>

      <section className="mt-8 rounded-lg border border-bone/15 bg-ink-2 p-4">
        <h2 className="font-display text-lg">企图</h2>
        <ul className="mt-2 space-y-1 text-sm text-muted">
          <li>主：{c.objectives.primary}</li>
          <li>次：{c.objectives.secondary}</li>
          <li className="text-seal">败：{c.objectives.fail}</li>
        </ul>
      </section>

      <section className="mt-4">
        <h2 className="font-display text-lg">要则</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          {c.doctrine.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </section>

      <Button variant="paper" size="md" className="mt-8 min-h-11 w-full" onClick={confirmBriefing}>
        进入兵力配置
      </Button>
    </main>
  );
}
