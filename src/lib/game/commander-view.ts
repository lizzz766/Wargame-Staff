import type { CampaignDef, GameState, PublicCombatReport, UnitState } from "./types";
import {publicCampaignStage} from "./campaign-runtime";
import { isActiveUnitTemplate, isControllableUnit, isAllyTemplate, maxRadioOps } from "./roster";

/** UI projection: never pass enemy unit records or the reconstruction log to live command widgets.
 * This is a gameplay information boundary, not protection against browser devtools.
 */
export type CommanderView = Pick<GameState,
  "campaignId" | "turn" | "weather" | "flags" | "draftOrders" | "dispatches" |
  "sightings" | "clearedNodes" | "mapMarks" | "staffEstimate" | "gunfireNodes" | "orderHistory" | "annotations" | "pinnedDispatchIds" | "commanderNotes" | "contactRequests" | "fieldReports" | "commanderCalls"> & {
  units: Record<string, UnitState>;
  campaignStage?: ReturnType<typeof publicCampaignStage>;
  radioBudget: { used: number; max: number };
  combatReports?: PublicCombatReport[];
};

export function commanderView(state: GameState, campaign: CampaignDef): CommanderView {
  const units: Record<string, UnitState> = {};
  for (const t of campaign.units) {
    if (t.faction !== "cn") continue;
    if (!isActiveUnitTemplate(state, t)) continue;
    const u = state.units[t.id];
    if (!u) continue;
    const knownAlive = u.lastKnownAlive ?? ((t.arrivesTurn ?? 1) <= state.turn);
    units[t.id] = {
      id: u.id, alive: knownAlive, location: u.lastKnownNode,
      strength: u.lastKnownStrength, maxStrength: t.strength,
      cohesion: u.lastKnownCohesion, supply: u.lastKnownSupply, fatigue: u.lastKnownFatigue,
      shattered: u.lastKnownShattered ?? false, currentOrder: u.lastKnownOrder ?? null,
      orderQueue: [], lastKnownNode: u.lastKnownNode, lastKnownTurn: u.lastKnownTurn,
      lastKnownObservedTurn:u.lastKnownObservedTurn??u.lastKnownTurn,reportCoverage:u.reportCoverage??"complete",
      lastKnownBand: u.lastKnownBand, lastKnownStrength: u.lastKnownStrength,
      lastKnownCohesion: u.lastKnownCohesion, lastKnownSupply: u.lastKnownSupply,
      lastKnownFatigue: u.lastKnownFatigue, lostContact: u.lostContact, inContact: false,
      lastKnownAlive: knownAlive, lastKnownShattered: u.lastKnownShattered,
      lastKnownOrder: u.lastKnownOrder,
      lastKnownMoveBlock: u.lastKnownMoveBlock ? { ...u.lastKnownMoveBlock } : undefined,
      lastKnownMoveProgress: u.lastKnownMoveProgress ? { ...u.lastKnownMoveProgress } : undefined,
      contactSince:u.contactSince,lastRecoveryTurn:u.lastRecoveryTurn,radioStatus:u.radioStatus??(u.lostContact?"silent":"normal"),
      controllable: isControllableUnit(state, campaign, t),
    };
  }
  return {
    campaignId: state.campaignId, turn: state.turn, weather: state.weather, units,
    campaignStage:publicCampaignStage(state,campaign),
    radioBudget: { used: state.radioOps?.turn === state.turn ? state.radioOps.used : 0, max: maxRadioOps(campaign) },
    flags: Object.fromEntries([
      ...["c2Collapse","c2Degraded","hubLost","hqThreatened"].map(k=>[k, Boolean(state.flags[k])]),
      ...campaign.units.filter(t=>isAllyTemplate(t)).map(t=>[`allyCoord:${t.allyId ?? t.id}`, state.flags[`allyCoord:${t.allyId ?? t.id}`] === state.turn]),
    ]),
    draftOrders: structuredClone(state.draftOrders),
    dispatches: state.dispatches.map(({isMisleading: _hidden,orderId:_order,receipt:_receipt,deliveryTurn:_delivery,...d})=>({...d})),
    sightings: state.sightings.map(s=>({...s})), staffEstimate: state.staffEstimate,
    clearedNodes: state.clearedNodes ? structuredClone(state.clearedNodes) : undefined,
    gunfireNodes: state.sightings.filter(s=>s.source==="gunfire" && s.receivedTurn===state.turn).map(s=>s.nodeId),
    orderHistory: (state.orderHistory ?? []).map(r=>({...r})),
    mapMarks: structuredClone(state.mapMarks??[]),
    annotations: {...state.annotations},
    pinnedDispatchIds: [...(state.pinnedDispatchIds ?? [])],
    commanderNotes: (state.commanderNotes??[]).map(n=>({...n})),
    contactRequests:(state.contactRequests??[]).map(r=>({...r})),
    fieldReports:(state.fieldReports??[]).map(r=>({...r})),
    commanderCalls:(state.commanderCalls??[]).map(r=>({...r})),
    combatReports: (state.publicCombatReports ?? []).map((r) => ({
      turn: r.turn,
      nodeId: r.nodeId,
      observedTurn: r.observedTurn,
      terrain: r.terrain,
      ownAction: r.ownAction,
      dice: [r.dice[0], r.dice[1]] as [number, number],
      observableMods: r.observableMods.map((m) => ({ label: m.label, value: m.value })),
      assessment: r.assessment,
      ownLossBand: r.ownLossBand,
      ownRetreated: r.ownRetreated,
    })),
  };
}
