"use client";

import { useState } from "react";
import { getCampaign } from "@/lib/game/campaigns";
import { Button } from "@/components/ui/button";
import { useGameStore } from "@/store/game-store";

export function CrisisScreen() {
  const state = useGameStore((s) => s.state);
  const resolveCrisis = useGameStore((s) => s.resolveCrisis);
  const [minimized, setMinimized] = useState(false);
  if (!state?.pendingCrisisId) return null;
  const c = getCampaign(state.campaignId);
  const crisis = c.crises.find((x) => x.id === state.pendingCrisisId);
  if (!crisis) return null;

  if (minimized) {
    return (
      <div className="fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-2 border-b border-seal/40 bg-seal px-3 py-2 text-seal-fg">
        <p className="text-sm font-medium">未决急电：{crisis.title}</p>
        <Button variant="outline" className="min-h-9" onClick={() => setMinimized(false)}>
          返回急电
        </Button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-ink/75 p-4">
      <div className="mx-auto mt-6 max-w-xl rounded-lg border border-seal/40 bg-ink p-6 text-bone shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <p className="font-mono text-xs text-seal">急电 · {crisis.from}</p>
          <Button variant="outline" className="min-h-9" onClick={() => setMinimized(true)}>
            先看情况图
          </Button>
        </div>
        <h1 className="mt-3 font-display text-3xl">{crisis.title}</h1>
        <p className="mt-4 text-sm leading-relaxed text-muted">{crisis.body}</p>
        <ul className="mt-8 space-y-3">
          {crisis.choices.map((ch) => (
            <li key={ch.id}>
              <Button variant="paper" size="md" className="h-auto min-h-11 w-full whitespace-normal py-3 text-left" onClick={() => resolveCrisis(ch.id)}>
                <span className="block">
                  {ch.label}
                  {ch.staffNote && <span className="mt-1 block text-xs text-ink-3">{ch.staffNote}</span>}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
