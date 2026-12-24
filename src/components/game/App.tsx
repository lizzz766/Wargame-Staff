"use client";

import { useEffect, useRef } from "react";
import { commitOrders } from "@/lib/game/umpire";
import { registerOffline } from "@/lib/game/offline";
import { playCrisisSound, playOrderSound } from "@/lib/game/sound";
import { useGameStore } from "@/store/game-store";
import { BriefingScreen } from "./BriefingScreen";
import { CommandScreen } from "./CommandScreen";
import { CrisisScreen } from "./CrisisScreen";
import { DebriefScreen } from "./DebriefScreen";
import { DeployScreen } from "./DeployScreen";
import { HqHome } from "./HqHome";

export function App() {
  const phase = useGameStore((s) => s.phase);
  const hydrated=useGameStore(s=>s.hydrated);
  const hydrate = useGameStore((s) => s.hydrate);
  const finishResolve = useGameStore((s) => s.finishResolve);

  useEffect(() => {
    hydrate();
    registerOffline();
  }, [hydrate]);

  useEffect(() => {
    if (phase !== "resolving") return;
    const current = useGameStore.getState().state;
    if (!current) return;
    let cancelled = false;
    const next = commitOrders(current);
    const t = window.setTimeout(() => {
      if (!cancelled) finishResolve(next);
    }, 520);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [phase, finishResolve]);

  // Public phase transitions only: synthesized soundscape cues, zero game-state impact.
  const wasResolving = useRef(false);
  useEffect(() => {
    if (phase === "resolving" && !wasResolving.current) playOrderSound();
    wasResolving.current = phase === "resolving";
  }, [phase]);
  const wasCrisis = useRef(false);
  useEffect(() => {
    if (phase === "crisis" && !wasCrisis.current) playCrisisSound();
    wasCrisis.current = phase === "crisis";
  }, [phase]);

  if(!hydrated)return <main className="min-h-dvh bg-ink p-8 text-bone" role="status">正在载入本地档案…</main>;
  switch (phase) {
    case "briefing":
      return <BriefingScreen />;
    case "deploy":
      return <DeployScreen />;
    case "command":
    case "resolving":
      return <CommandScreen />;
    case "crisis":
      return (
        <>
          <CommandScreen />
          <CrisisScreen />
        </>
      );
    case "debrief":
      return <DebriefScreen />;
    default:
      return <HqHome />;
  }
}
