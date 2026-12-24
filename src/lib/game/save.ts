import type { CampaignDef, SaveBlob } from "./types";
import { getCampaign, getScenarioSpec, registerScenario } from "./campaigns/catalog";
import { neighbors } from "./graph";
import { validateScenario, scenarioId } from "./workshop";
import { validCareer } from "./career";
import { migrateRadio } from "./radio";
import { validMapMarks } from "./map-marks";
import { validCampaignRuntime } from "./campaign-runtime";

const KEY = "ks-save-v2";
const VERSION = 3;
const slotKey = (slot: number) => KEY + "-slot-" + slot;
const validSlot = (slot: number) => Number.isInteger(slot) && slot >= 1 && slot <= 3;
const MOVE_PROGRESS_KINDS = ["hold","move","attack","recon","ambush","withdraw","reserve","cutline","resupply"];
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
function validMoveProgress(p: unknown, maxTurn: number, ids: Set<string>, c: CampaignDef): boolean {
  if (p === undefined) return true;
  if (!p || typeof p !== "object" || Array.isArray(p)) return false;
  const x = p as {from?:unknown;to?:unknown;targetNode?:unknown;kind?:unknown;spent?:unknown;required?:unknown;startedTurn?:unknown};
  return typeof x.from==="string"&&ids.has(x.from)
    && typeof x.to==="string"&&ids.has(x.to)&&neighbors(c,x.from).includes(x.to)
    && typeof x.targetNode==="string"&&ids.has(x.targetNode)
    && typeof x.kind==="string"&&MOVE_PROGRESS_KINDS.includes(x.kind)
    && isInt(x.spent)&&isInt(x.required)&&x.spent>0&&x.spent<x.required
    && isInt(x.startedTurn)&&x.startedTurn>=1&&x.startedTurn<=maxTurn;
}
const COMBAT_TERRAINS = ["town","city","village","mountain","pass","valley","river","plain","rail"];
const COMBAT_MODES = ["assault","meeting","sustained"];
const COMBAT_FACTIONS = ["cn","jp"];
const COMBAT_ODDS = ["1:3","1:2","1:1","2:1","3:1","4:1+"];
const COMBAT_RESULTS = ["AR","CA","EX","DR","DE"];
function validCombatLogs(raw: unknown, maxTurn: number, ids: Set<string>, unitIds: Set<string>): boolean {
  if (raw === undefined) return true;
  if (!Array.isArray(raw) || raw.length > 400) return false;
  return raw.every((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const r = item as Record<string, unknown>;
    if (!isInt(r.turn) || r.turn < 1 || r.turn > maxTurn) return false;
    if (typeof r.nodeId !== "string" || !ids.has(r.nodeId)) return false;
    if (typeof r.terrain !== "string" || !COMBAT_TERRAINS.includes(r.terrain)) return false;
    if (typeof r.mode !== "string" || !COMBAT_MODES.includes(r.mode)) return false;
    if (typeof r.attackerFaction !== "string" || !COMBAT_FACTIONS.includes(r.attackerFaction)) return false;
    if (typeof r.odds !== "string" || !COMBAT_ODDS.includes(r.odds)) return false;
    if (!Array.isArray(r.dice) || r.dice.length !== 2 || !r.dice.every((d) => isInt(d) && d >= 1 && d <= 6)) return false;
    const dice = r.dice as number[];
    if (r.rawRoll !== dice[0] + dice[1]) return false;
    if (!isInt(r.totalDrm) || !isInt(r.modifiedRoll) || r.modifiedRoll < 2 || r.modifiedRoll > 12) return false;
    if (typeof r.resultCode !== "string" || !COMBAT_RESULTS.includes(r.resultCode)) return false;
    if (typeof r.attLossTotal !== "number" || !Number.isFinite(r.attLossTotal) || r.attLossTotal < 0) return false;
    if (typeof r.defLossTotal !== "number" || !Number.isFinite(r.defLossTotal) || r.defLossTotal < 0) return false;
    if (
      !Array.isArray(r.drms) ||
      !r.drms.every((m) => {
        if (!m || typeof m !== "object") return false;
        const d = m as { label?: unknown; value?: unknown };
        return typeof d.label === "string" && isInt(d.value);
      })
    )
      return false;
    const validUnitIds = (list: unknown): boolean =>
      Array.isArray(list) && list.every((id) => typeof id === "string" && unitIds.has(id));
    if (!validUnitIds(r.retreatedIds) || !validUnitIds(r.cnUnitIds) || !validUnitIds(r.jpUnitIds)) return false;
    return true;
  });
}
function validPublicCombatReports(raw: unknown, maxTurn: number, ids: Set<string>): boolean {
  if (raw === undefined) return true;
  if (!Array.isArray(raw) || raw.length > 100) return false;
  return raw.every((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const r = item as Record<string, unknown>;
    if (!isInt(r.turn) || r.turn < 1 || r.turn > maxTurn) return false;
    if (!isInt(r.observedTurn) || r.observedTurn < 1 || r.observedTurn > r.turn) return false;
    if (typeof r.nodeId !== "string" || !ids.has(r.nodeId)) return false;
    if (typeof r.terrain !== "string" || !COMBAT_TERRAINS.includes(r.terrain)) return false;
    if (typeof r.ownAction !== "string" || !["attack","defend","meeting"].includes(r.ownAction)) return false;
    if (!Array.isArray(r.dice) || r.dice.length !== 2 || !r.dice.every((d) => isInt(d) && d >= 1 && d <= 6)) return false;
    if (
      !Array.isArray(r.observableMods) ||
      !r.observableMods.every((m) => {
        if (!m || typeof m !== "object") return false;
        const d = m as { label?: unknown; value?: unknown };
        return typeof d.label === "string" && isInt(d.value);
      })
    )
      return false;
    if (typeof r.assessment !== "string" || !["favorable","contested","unfavorable"].includes(r.assessment)) return false;
    if (typeof r.ownLossBand !== "string" || !["light","moderate","heavy"].includes(r.ownLossBand)) return false;
    if (typeof r.ownRetreated !== "boolean") return false;
    return true;
  });
}

export function parseSave(raw: string): SaveBlob | null {
  try {
    if(raw.length>12_000_000)return null;
    const p = JSON.parse(raw) as SaveBlob;
    if (!p || ![2, VERSION].includes(p.version) || !p.campaignId || !["home","briefing","deploy","command","resolving","crisis","debrief"].includes(p.phase) || !Number.isFinite(p.savedAt)) return null;
    if (p.campaignId.startsWith("custom-")) {
      const {spec}=validateScenario(p.scenario);
      if (!spec || scenarioId(spec)!==p.campaignId) return null;
      registerScenario(spec);
    }
    const campaign = getCampaign(p.campaignId);
    if(p.deployment?.campaignMode!==undefined&&!['historical','variant'].includes(p.deployment.campaignMode))return null;
    if (p.state) {
      const s = p.state;
      if (s.campaignId !== p.campaignId || !Number.isInteger(s.turn) || !Number.isFinite(s.rngState) || !s.units || !Array.isArray(s.dispatches) || !Array.isArray(s.sightings) || !Array.isArray(s.reconstruction) || !s.flags || !s.draftOrders || !Array.isArray(s.sitrepQueue) || !s.deployment) return null;
      if (Object.keys(s.units).some(id=>!campaign.units.some(t=>t.id===id))) return null;
      // v1 / legacy saves: backfill missing v2-only formations as inert placeholders BEFORE the completeness check.
      if (s.campaignRuntime?.version !== 2) {
        for (const t of campaign.units) {
          if (!t.v2Only || s.units[t.id]) continue;
          s.units[t.id] = {
            id: t.id, alive: false, location: t.defaultNode, prevLocation: t.defaultNode,
            strength: t.strength, maxStrength: t.strength, cohesion: t.cohesion, supply: t.faction === "jp" ? 90 : 85, fatigue: 18, shattered: false,
            currentOrder: null, orderQueue: [], lastKnownNode: t.defaultNode, lastKnownTurn: 1, lastKnownObservedTurn: 1, reportCoverage: "complete",
            lastKnownBand: "regiment", lastKnownStrength: t.strength, lastKnownCohesion: t.cohesion, lastKnownSupply: t.faction === "jp" ? 90 : 85, lastKnownFatigue: 18,
            lastKnownAlive: false, lastKnownShattered: false, lastKnownOrder: null, lostContact: false, radioStatus: "normal", radioMisses: 0, inContact: false,
          };
        }
      }
      if (campaign.units.some(t=>!s.units[t.id] || !Number.isFinite(s.units[t.id].strength) || !Number.isFinite(s.units[t.id].lastKnownStrength) || !campaign.nodes.some(n=>n.id===s.units[t.id].lastKnownNode))) return null;
      if(s.career!==undefined&&!validCareer(s.career))return null;
      if(s.deployment.campaignMode!==undefined&&!['historical','variant'].includes(s.deployment.campaignMode))return null;
      if(s.campaignRuntime!==undefined&&!validCampaignRuntime(s.campaignRuntime,campaign,s.turn,s.seed))return null;
      const ids=new Set(campaign.nodes.map(n=>n.id));
      const unitIds=new Set(campaign.units.map(t=>t.id));
      const validOrder=(o:unknown):boolean=>{if(!o||typeof o!=="object")return false;const x=o as {kind:string;targetNode?:string;text:string;stance?:string};return ["hold","move","attack","recon","ambush","withdraw","reserve","cutline","resupply"].includes(x.kind)&&typeof x.text==="string"&&(x.targetNode===undefined||ids.has(x.targetNode))&&(x.stance===undefined||x.stance==="strict"||x.stance==="flexible");};
      const validMoveBlock=(b:unknown,maxTurn:number,nodeIds:Set<string>):boolean=>{if(b===undefined)return true;if(!b||typeof b!=="object")return false;const x=b as {turn?:unknown;orderId?:unknown;reason?:unknown;attemptedTarget?:unknown};return Number.isInteger(x.turn)&&(x.turn as number)>=1&&(x.turn as number)<=maxTurn&&typeof x.orderId==="string"&&x.orderId.length>0&&typeof x.reason==="string"&&["contact","zoc","stack","weather","in_transit","shattered","redirected","no_path"].includes(x.reason)&&(x.attemptedTarget===undefined||(typeof x.attemptedTarget==="string"&&nodeIds.has(x.attemptedTarget)));};
      const validClearedNodes=(raw:unknown,maxTurn:number,nodeIds:Set<string>):boolean=>{if(raw===undefined)return true;if(!raw||typeof raw!=="object"||Array.isArray(raw))return false;return Object.entries(raw as Record<string,unknown>).every(([nodeId,r])=>{if(!nodeIds.has(nodeId)||!r||typeof r!=="object"||Array.isArray(r))return false;const x=r as {observedTurn?:unknown;receivedTurn?:unknown;source?:unknown};return Number.isInteger(x.observedTurn)&&(x.observedTurn as number)>=1&&(x.observedTurn as number)<=maxTurn&&Number.isInteger(x.receivedTurn)&&(x.receivedTurn as number)>=(x.observedTurn as number)&&(x.receivedTurn as number)<=maxTurn&&typeof x.source==="string"&&["status","sitrep","contact"].includes(x.source);});};
      if(!validClearedNodes(s.clearedNodes,s.turn,ids))return null;
      if(!validCombatLogs(s.combatLogs,s.turn,ids,unitIds))return null;
      if(!validPublicCombatReports(s.publicCombatReports,s.turn,ids))return null;
      if(!Object.values(s.units).every(u=>typeof u.alive==="boolean"&&ids.has(u.location)&&Array.isArray(u.orderQueue)&&u.orderQueue.every(validOrder)&&(u.currentOrder===null||validOrder(u.currentOrder))&&[u.cohesion,u.supply,u.fatigue,u.lastKnownCohesion,u.lastKnownSupply,u.lastKnownFatigue].every(Number.isFinite)&&(u.orderDurationTurns===undefined||(Number.isInteger(u.orderDurationTurns)&&u.orderDurationTurns>=0))&&(u.delegatedUntilTurn===undefined||(Number.isInteger(u.delegatedUntilTurn)&&u.delegatedUntilTurn>=0))&&(u.reassessTurn===undefined||(Number.isInteger(u.reassessTurn)&&u.reassessTurn>=0))&&validMoveBlock(u.lastMoveBlock,s.turn,ids)&&validMoveBlock(u.lastKnownMoveBlock,s.turn,ids)&&validMoveProgress(u.moveProgress,s.turn,ids,campaign)&&(u.moveProgress===undefined||u.moveProgress.from===u.location)&&validMoveProgress(u.lastKnownMoveProgress,s.turn,ids,campaign)))return null;
      if(!Object.entries(s.draftOrders).every(([id,d])=>unitIds.has(id)&&validOrder(d)))return null;
      s.pendingDispatches??=[];
      const validDispatch=(d:unknown)=>{if(!d||typeof d!=="object")return false;const x=d as {id:string;turn:number;title:string;body:string;from:string};return typeof x.id==="string"&&Number.isInteger(x.turn)&&typeof x.title==="string"&&typeof x.body==="string"&&typeof x.from==="string";};
      if(!Array.isArray(s.pendingDispatches)||!s.pendingDispatches.every(validDispatch)||!s.dispatches.every(validDispatch))return null;
      if(s.decisionFrames!==undefined&&(!Array.isArray(s.decisionFrames)||!s.decisionFrames.every(f=>f&&Number.isInteger(f.turn)&&Array.isArray(f.trueUnits)&&Array.isArray(f.knownUnits)&&Array.isArray(f.sightings)&&Array.isArray(f.dispatches)&&Array.isArray(f.orders))))return null;
      if(s.decisionFrames?.some(f=>!validClearedNodes(f.clearedNodes,f.turn,ids)))return null;
      if(p.selectedUnitId!==null&&!unitIds.has(p.selectedUnitId))p.selectedUnitId=null;
      if(p.selectedNodeId!==null&&!ids.has(p.selectedNodeId))p.selectedNodeId=null;
      s.contactRequests ??= [];
      s.fieldReports??=[];s.commanderCalls??=[];
      if(!Array.isArray(s.fieldReports)||s.fieldReports.length>400||!s.fieldReports.every(r=>r&&unitIds.has(r.unitId)&&ids.has(r.nodeId)&&Number.isInteger(r.receivedTurn)&&Number.isInteger(r.observedTurn)&&r.observedTurn<=r.receivedTurn&&typeof r.summary==="string"&&["complete","partial"].includes(r.coverage)))return null;
      if(!Array.isArray(s.commanderCalls)||!s.commanderCalls.every(r=>r&&unitIds.has(r.unitId)&&Number.isInteger(r.turn)&&typeof r.id==="string"&&typeof r.body==="string"&&(r.kind===undefined||["fatigue","pressure","supply","report"].includes(r.kind))&&(r.staffNote===undefined||typeof r.staffNote==="string")&&(r.response===undefined||["maintain","approve_resupply","delegate","clarify","acknowledge"].includes(r.response))&&(r.responseTurn===undefined||Number.isInteger(r.responseTurn))))return null;
      if(s.radioOps!==undefined&&(typeof s.radioOps!=="object"||!s.radioOps||!Number.isInteger(s.radioOps.turn)||s.radioOps.turn<0||!Number.isInteger(s.radioOps.used)||s.radioOps.used<0))return null;
      if(!Array.isArray(s.contactRequests)||!s.contactRequests.every(r=>r&&typeof r.unitId==="string"&&campaign.units.some(t=>t.id===r.unitId)&&Number.isInteger(r.dueTurn)))return null;
      s.orderHistory ??= [];
      s.annotations ??= {};
      if(s.mapMarks!==undefined&&!validMapMarks(s.mapMarks,campaign,s.turn))return null;
      if(s.decisionFrames?.some(f=>f.mapMarks!==undefined&&!validMapMarks(f.mapMarks,campaign,f.turn)))return null;
      s.pinnedDispatchIds ??= [];
      if (!Array.isArray(s.orderHistory) || !Array.isArray(s.pinnedDispatchIds) || typeof s.annotations!=="object" || Array.isArray(s.annotations)) return null;
      migrateRadio(s,campaign);
    } else if (["command","resolving","crisis","debrief"].includes(p.phase)) return null;
    return { ...p, version: VERSION };
  } catch { return null; }
}
export function writeSave(blob: Omit<SaveBlob, "version" | "savedAt">) {
  try {
    localStorage.setItem(KEY, JSON.stringify({...blob, scenario:blob.campaignId?getScenarioSpec(blob.campaignId):undefined, version: VERSION, savedAt: Date.now()}));
    return true;
  } catch { return false; }
}
function readKey(key:string): SaveBlob|null {
  try { const raw=localStorage.getItem(key); return raw?parseSave(raw):null; } catch { return null; }
}
export function readSave() { return readKey(KEY); }
export function readSlot(slot:number) { return validSlot(slot)?readKey(slotKey(slot)):null; }
export function saveToSlot(slot:number) {
  if (!validSlot(slot)) return false;
  const current=readSave();
  if (!current?.state) return false;
  try {localStorage.setItem(slotKey(slot),JSON.stringify(current));return true;}catch{return false;}
}
export function restoreSlot(slot:number) {
  const selected=readSlot(slot);
  if (!selected?.state) return false;
  try {localStorage.setItem(KEY,JSON.stringify(selected));return true;}catch{return false;}
}
export function importSave(raw:string) {
  const parsed=parseSave(raw);
  if (!parsed?.state) return false;
  try {localStorage.setItem(KEY,JSON.stringify(parsed));return true;}catch{return false;}
}
export function clearSave() {try {localStorage.removeItem(KEY);}catch{/* ignore */}}
export function hasSave() {const s=readSave();return !!s?.state && s.phase!=="briefing" && s.phase!=="deploy";}
