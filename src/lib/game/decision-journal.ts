import type { CampaignDef, DecisionFrame, GameState } from "./types";
import { commanderView } from "./commander-view";

/** Capture the actual information available immediately before the player commits. */
export function recordDecision(state:GameState,c:CampaignDef):DecisionFrame {
  const view=commanderView(state,c);
  return {
    turn:state.turn,date:c.dates[state.turn]??`第${state.turn}日`,
    trueUnits:c.units.flatMap(t=>{const u=state.units[t.id];return u?.alive?[{id:t.id,nodeId:u.location,strength:Math.round(u.strength),faction:t.faction}]:[];}),
    knownUnits:Object.values(view.units).filter(u=>u.alive).map(u=>({id:u.id,nodeId:u.lastKnownNode,strength:Math.round(u.lastKnownStrength),lastKnownTurn:u.lastKnownTurn,observedTurn:u.lastKnownObservedTurn??u.lastKnownTurn})),
    mapMarks:structuredClone(view.mapMarks??[]),
    clearedNodes:view.clearedNodes?structuredClone(view.clearedNodes):undefined,
    sightings:view.sightings.map(s=>({...s})),
    dispatches:view.dispatches.filter(d=>d.turn===state.turn).map(d=>({...d})),
    orders:Object.entries(view.draftOrders).map(([unitId,d])=>({unitId,...d})),
    note:view.commanderNotes?.find(n=>n.turn===state.turn)?.text,
    fieldReports:view.fieldReports?.filter(r=>r.receivedTurn===state.turn).map(r=>({...r})),
    commanderCalls:view.commanderCalls?.filter(r=>r.turn===state.turn||r.responseTurn===state.turn).map(r=>({...r})),
  };
}
