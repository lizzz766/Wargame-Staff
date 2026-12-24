import type { CampaignDef, GameState, UnitTemplate } from "./types";

export const STACK_CAP = 2;

export function isAllyTemplate(t: UnitTemplate) {
  return t.control === "ally" || !!t.allyId;
}
export function isPlayerTemplate(t: UnitTemplate) {
  return !isAllyTemplate(t) && t.faction === "cn";
}
/** A v2-only formation exists only in version-2 campaign runtimes. */
export function isActiveUnitTemplate(s: Pick<GameState, "campaignRuntime">, t: UnitTemplate): boolean {
  return !t.v2Only || s.campaignRuntime?.version === 2;
}
/** A CN unit is player-commanded when it is a player template, or a formation
 * explicitly flagged `v2Controllable` in a version-2 campaign runtime. */
export function isControllableUnit(s: Pick<GameState, "campaignRuntime">, _c: CampaignDef, t: UnitTemplate): boolean {
  return (
    isPlayerTemplate(t) ||
    Boolean(t.v2Controllable && s.campaignRuntime?.version === 2)
  );
}
/** Per-campaign radio priority quota (default 3). */
export function maxRadioOps(c: CampaignDef): number {
  return c.rules?.radioQuota ?? 3;
}
