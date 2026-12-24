import type { CampaignDef, EvalScratch, GameState, Outcome, StaffEstimate, UnitState } from "../types";
import type { Rng } from "../rng";

export type JpPicture = {
  visible: { id: string; location: string; strength: number; currentOrder: { kind: string } | null }[];
  at: (node: string) => number;
  near: (...nodes: string[]) => number;
};

export interface CampaignModule {
  id: string;
  planJapanese?: (s: GameState, c: CampaignDef, rng: Rng, pic: JpPicture) => void;
  planAllies?: (s: GameState, c: CampaignDef, rng: Rng, pic: JpPicture) => void;
  staffHint?: (s: GameState, c: CampaignDef, rng: Rng) => Pick<StaffEstimate, "text" | "suggested"> | null;
  evaluateExtra?: (s: GameState, c: CampaignDef, scratch: EvalScratch) => EvalScratch;
  finishEarly?: (s: GameState, c: CampaignDef) => boolean;
}

const registry = new Map<string, CampaignModule>();
export function registerModule(mod: CampaignModule) {
  registry.set(mod.id, mod);
}
export function getModule(id: string) {
  return registry.get(id);
}

export function rankFromScore(score: number): Outcome["rank"] {
  if (score >= 80) return "complete";
  if (score >= 64) return "victory";
  if (score >= 48) return "tactical";
  if (score >= 32) return "pyrrhic";
  return "defeat";
}

export function drive(unit: UnitState | undefined, path: string[], rng: { chance: (p: number) => boolean }, kind: "move" | "attack", set: (u: UnitState, k: "move" | "attack", t: string) => void) {
  if (!unit?.alive) return;
  const i = path.indexOf(unit.location);
  const next = i < 0 ? path[0]! : path[Math.min(i + 1, path.length - 1)]!;
  if (unit.strength < unit.maxStrength * 0.28 || unit.cohesion < 28) return;
  set(unit, kind, next);
}
