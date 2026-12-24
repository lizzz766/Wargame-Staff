import { getCampaign } from "./campaigns/catalog";
import {initCampaignRuntime,campaignDecisions,recordCampaignRound,evaluateCampaign} from "./campaign-runtime";
import {campaignPlan} from "./campaign-plan";
import { recordDecision } from "./decision-journal";
import { commanderView } from "./commander-view";
import { staffReport } from "./staff";
import { radioTick,radioDelay,migrateRadio } from "./radio";
import {reportCoverage,createFieldReport,recordFieldReport,reportedBand} from "./field-reports";
import { getModule, rankFromScore, type JpPicture } from "./campaigns/module";
import { genericOpponentDecisions } from "./plan-runner";
import { opponentView } from "./opponent-view";
import { applySubordinateAutonomy,updateOrderDuration,collectCommanderCalls } from "./subordinate";
import { STACK_CAP,isActiveUnitTemplate,isControllableUnit,maxRadioOps } from "./roster";
import { createRng, type Rng } from "./rng";
import { computeCombatDrms, resolveCombatRoll, toPublicCombatReport } from "./combat";
import {
  bfsPath,
  edgeMoveCost,
  edgeKind,
  enemyZocSet,
  hopCount,
  isOffmap,
  legalOrderNodes,
  neighbors,
  nodeName,
  railPathClear,
  stepTowardWeighted,
  telegraphPathClear,
  zocCork,
} from "./graph";
import type {
  ActiveOrder,
  CallResponse,
  CampaignDef,
  ClearanceReport,
  CombatMode,
  CombatRecord,
  CrisisEffect,
  CrisisTrigger,
  Deployment,
  Dispatch,
  DraftOrder,
  EvalScratch,
  GameState,
  MoveBlockReason,
  OpeningDispatch,
  OrderKind,
  PublicCombatReport,
  ReportTopic,
  Sighting,
  UnitState,
  UnitTemplate,
} from "./types";

export const TURN_PHASES = ["comms_arrivals", "planning_autonomy", "movement", "combat", "logistics_delayed_orders", "intel_stage"] as const;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const uid = (rng: Rng, p: string) => `${p}-${rng.int(1000, 9999)}`;
export function templateOf(c: CampaignDef, id: string): UnitTemplate {
  return c.units.find((u) => u.id === id)!;
}
export function isAllyTemplate(t: UnitTemplate) {
  return t.control === "ally" || !!t.allyId;
}
export function isPlayerTemplate(t: UnitTemplate) {
  return !isAllyTemplate(t) && t.faction === "cn";
}
export function orderNeedsTarget(k: OrderKind) {
  return k !== "hold" && k !== "reserve" && k !== "recon" && k !== "resupply";
}
export function unitMovePoints(s: GameState, u: UnitState, tpl: UnitTemplate, o: ActiveOrder): number {
  const fast = tpl.tags.includes("rapid") || tpl.tags.includes("armor") || tpl.tags.includes("blitz");
  let mp = fast ? 4 : 2;
  const reserveReady = s.flags["reserveReady:" + u.id] === s.turn - 1 && (o.kind === "move" || o.kind === "attack") && u.fatigue < 65;
  const earlyWithdraw = !!s.flags.earlyWithdrawOrder && tpl.faction === "cn" && o.kind === "withdraw";
  if (reserveReady) mp += 2;
  if (earlyWithdraw) mp += 2;
  if (u.fatigue >= 80 || u.supply < 15) mp = Math.max(1, mp - 1);
  return mp;
}
export function bandFromStrength(v: number): UnitState["lastKnownBand"] {
  if (v < 8) return "remnant";
  if (v < 16) return "detachment";
  if (v < 28) return "battalion";
  if (v < 48) return "regiment";
  if (v < 68) return "main";
  return "heavy";
}
export function cohesionWord(v: number, shattered?: boolean) {
  if (shattered) return "已溃";
  if (v < 28) return "将溃";
  if (v < 45) return "动摇";
  if (v < 70) return "尚可";
  return "严整";
}
export function supplyWord(v: number) {
  if (v < 16) return "将尽";
  if (v < 35) return "紧缺";
  if (v < 60) return "不足";
  return "充足";
}
export function fatigueWord(v: number) {
  if (v > 75) return "疲极";
  if (v > 50) return "疲劳";
  return "可战";
}
export function strengthWord(s: number, max: number) {
  const r = s / Math.max(1, max);
  if (r < 0.25) return "残部";
  if (r < 0.5) return "受损";
  if (r < 0.75) return "可战";
  return "齐装满员";
}
function attitudeOf(s: GameState, allyId: string, fallback = 50) {
  const v = s.flags[`ally:${allyId}:attitude`];
  return typeof v === "number" ? v : fallback;
}
function radioUsed(s: GameState) {
  return s.radioOps?.turn === s.turn ? s.radioOps.used : 0;
}
function spendRadioOp(s: GameState, c: CampaignDef, amount = 1) {
  if (radioUsed(s) + amount > maxRadioOps(c)) return false;
  s.radioOps = { turn: s.turn, used: radioUsed(s) + amount };
  return true;
}
export function playerUnits(s: GameState, c: CampaignDef) {
  return (Object.values(s.units) as UnitState[]).filter(
    (u) => u.alive && isControllableUnit(s, c, templateOf(c, u.id)),
  );
}
function cnUnits(s: GameState, c: CampaignDef) {
  return (Object.values(s.units) as UnitState[]).filter(
    (u) => u.alive && templateOf(c, u.id).faction === "cn",
  );
}
function jpUnits(s: GameState, c: CampaignDef) {
  return (Object.values(s.units) as UnitState[]).filter(
    (u) => u.alive && templateOf(c, u.id).faction === "jp",
  );
}
export function isCombatEffective(u: UnitState | undefined, tpl?: UnitTemplate): boolean {
  if (!u || !u.alive || u.shattered) return false;
  const minStrength = tpl && tpl.faction === "jp" && u.maxStrength >= 50 ? 6 : 8;
  return u.strength >= minStrength;
}
export function occupiers(s: GameState, c: CampaignDef, node: string, faction: "cn" | "jp") {
  return (Object.values(s.units) as UnitState[]).filter((u) => {
    if (!isCombatEffective(u, templateOf(c, u.id))) return false;
    if (u.location !== node) return false;
    return templateOf(c, u.id).faction === faction;
  });
}
export function jpHeldSet(s: GameState, c: CampaignDef) {
  const set = new Set<string>();
  for (const u of jpUnits(s, c))
    if (isCombatEffective(u, templateOf(c, u.id))) set.add(u.location);
  return set;
}
export function cnHeldSet(s: GameState, c: CampaignDef) {
  const set = new Set<string>();
  for (const u of cnUnits(s, c))
    if (isCombatEffective(u, templateOf(c, u.id))) set.add(u.location);
  return set;
}
export function isSightingCleared(sg: Sighting, clearedNodes?: Record<string, ClearanceReport>): boolean {
  const cl = clearedNodes?.[sg.nodeId];
  if (!cl) return false;
  if (sg.observedTurn < cl.observedTurn) return true;
  if (sg.observedTurn === cl.observedTurn && sg.source === "gunfire") return true;
  return false;
}
function recordClearance(s: GameState, nodeId: string, source: ClearanceReport["source"]) {
  s.clearedNodes ??= {};
  const prev = s.clearedNodes[nodeId];
  if (!prev || prev.observedTurn <= s.turn) {
    s.clearedNodes[nodeId] = { observedTurn: s.turn, receivedTurn: s.turn, source };
  }
}
export function setInstantOrder(u: UnitState, kind: OrderKind, target: string, rng: Rng, text?: string) {
  u.currentOrder = {
    id: uid(rng, "j"),
    kind,
    targetNode: target,
    issuedTurn: 0,
    arriveTurn: 0,
    arrived: true,
    text: text ?? `${kind} ${target}`,
  };
}
function orderText(kind: OrderKind, target: string | undefined, c: CampaignDef) {
  const where = target ? nodeName(c, target) : "现地";
  switch (kind) {
    case "hold":
      return `固守${where}，无令不得退。`;
    case "move":
      return `向${where}开进，力避决战。`;
    case "attack":
      return `向${where}攻击前进。`;
    case "recon":
      return `在${where}附近搜索敌情。`;
    case "ambush":
      return `于${where}设伏，待敌进入后再打。`;
    case "withdraw":
      return `向${where}转进，脱离接触。`;
    case "reserve":
      return `以${where}为集结地，为预备队。`;
    case "cutline":
      return `破坏${where}附近交通，截击辎重。`;
    case "resupply":
      return `在${where}整顿补充。`;
  }
}
export function lineCut(s: GameState, c: CampaignDef, from: string, to: string) {
  return !telegraphPathClear(c, jpHeldSet(s, c), from, to);
}
export function orderDelayHint(s:GameState,c:CampaignDef,unitId:string){
 const d=computeDelay(s,c,unitId);
 return s.flags.forceCollapse?"剧本通信事件：回执可能延迟或遗失。":d>0?"无线电回报暂有延迟，预计下一回合反馈。":"无线电联络正常。";
}
function computeDelay(s:GameState,_c:CampaignDef,unitId:string){return radioDelay(s,s.units[unitId]);}
function makeUnit(t: UnitTemplate, node: string, present: boolean): UnitState {
  const supply = t.faction === "jp" ? 90 : 85;
  return {
    id: t.id,
    alive: present,
    location: node,
    strength: t.strength,
    maxStrength: t.strength,
    cohesion: t.cohesion,
    supply,
    fatigue: 18,
    shattered: false,
    currentOrder: null,
    orderQueue: [],
    lastKnownNode: node,
    lastKnownTurn: 1,
    lastKnownObservedTurn:1,reportCoverage:"complete",
    lastKnownBand: bandFromStrength(t.strength),
    lastKnownStrength: t.strength,
    lastKnownCohesion: t.cohesion,
    lastKnownSupply: supply,
    lastKnownFatigue: 18,
    lastKnownAlive: present,
    lastKnownShattered: false,
    lastKnownOrder: null,
    lostContact: false,
    radioStatus:"normal",radioMisses:0,
    inContact: false,
  };
}
function openingToDispatch(o: OpeningDispatch, rng: Rng, turn = 1): Dispatch {
  return {
    id: uid(rng, "d"),
    turn,
    source: o.source,
    from: o.from,
    title: o.title,
    body: o.body,
    nodeId: o.nodeId,
    confidence: o.confidence,
  };
}
export function createGame(campaignId: string, seed: number, deployment: Deployment, legacyCampaign=false): GameState {
  const c = getCampaign(campaignId);
  const rng = createRng(seed);
  const units: Record<string, UnitState> = {};
  for (const t of c.units) {
    const loc =
      t.faction === "cn" &&
      !isAllyTemplate(t) &&
      deployment.locations[t.id] &&
      t.deployNodes.includes(deployment.locations[t.id])
        ? deployment.locations[t.id]
        : t.defaultNode;
    units[t.id] = makeUnit(t, loc, (t.arrivesTurn ?? 1) <= 1);
  }
  const startingJpNodes = new Set(
    c.units.filter((t) => t.faction === "jp" && (t.arrivesTurn ?? 1) <= 1).map((t) => t.defaultNode),
  );
  const sanitize = (arr: string[], max: number, seed = new Set<string>()) => {
    const seen = new Set(seed);
    const out: string[] = [];
    for (const n of arr) {
      if (out.length >= max) break;
      if (seen.has(n)) continue;
      const node = c.nodes.find((x) => x.id === n);
      if (!node || node.offmap || c.entryNodesJp.includes(n) || startingJpNodes.has(n)) continue;
      seen.add(n);
      out.push(n);
    }
    return out;
  };
  const recon = sanitize(deployment.reconPosts, 3);
  const fortBase = c.nodes.filter((n) => n.fort).map((n) => n.id);
  const forts = [...fortBase, ...sanitize(deployment.fortNodes, 2, new Set(fortBase))];
  const s: GameState = {
    campaignId,
    campaignRuntime:legacyCampaign?undefined:initCampaignRuntime(c,seed,deployment.campaignMode??"historical"),
    seed,
    rngState: rng.state,
    turn: 1,
    weather: c.weatherByTurn[1] ?? "clear",
    units,
    flags: Object.fromEntries(
      (c.allies ?? []).map((a) => [`ally:${a.id}:attitude`, a.defaultAttitude]),
    ),
    reconPosts: recon,
    fortNodes: forts,
    draftOrders: {},
    draftFocus: null,
    dispatches: c.openingDispatches.map((o) => openingToDispatch(o, rng)),
    pendingDispatches: [],
    sightings: [],
    staffEstimate: null,
    firedCrises: [],
    pendingCrisisId: null,
    reconstruction: [],
    gunfireNodes: [],
    outcome: null,
    log: [`${c.title}作战开始。司令部开设于${nodeName(c, c.hqNode)}。`],
    jpIntent: "按既定路线开进。",
    lastIssued: [],
    deployment: {
      ...(deployment.campaignMode?{campaignMode:deployment.campaignMode}:{}),
      locations: { ...deployment.locations },
      reconPosts: recon,
      fortNodes: forts,
    },
    lastHeardByNode: {},
    sitrepQueue: [],
    contactRequests: [],
    orderHistory: [],
    annotations: {},
    pinnedDispatchIds: [],
    commanderNotes: [],
    decisionFrames: [],
    crisisHistory: [],
  };
  for (const o of c.openingDispatches)
    if (o.createsSighting && o.nodeId)
      s.sightings.push({
        id: uid(rng, "sg"),
        nodeId: o.nodeId,
        band: o.band ?? "unknown",
        label: o.sightLabel ?? o.title,
        receivedTurn: 1,
        observedTurn: 1,
        confidence: o.confidence,
        source: o.source,
      });
  seedRecon(s, c, rng);
  if (plaSide(c)) seedPlaGarrisons(s, c, rng);
  s.flags.radioModelV2=true;
  updateC2(s, c, rng);
  recordCampaignRound(s,c,[]);
  s.rngState = rng.state;
  return s;
}
export function defaultDeployment(c: CampaignDef): Deployment {
  const locations: Record<string, string> = {};
  for (const t of c.units)
    if (t.faction === "cn" && !isAllyTemplate(t))
      locations[t.id] = t.defaultNode;
  return {
    locations,
    reconPosts: [],
    fortNodes: [],
  };
}
function seedRecon(s: GameState, c: CampaignDef, rng: Rng) {
  for (const post of s.reconPosts)
    for (const n of [post, ...neighbors(c, post)]) {
      const here = occupiers(s, c, n, "jp");
      if (!here.length) continue;
      const str = here.reduce((a, u) => a + u.strength, 0);
      s.sightings.push({
        id: uid(rng, "sg"),
        nodeId: n,
        band: bandFromStrength(str),
        label: "侦察哨报告",
        receivedTurn: 1,
        observedTurn: 1,
        confidence: "probable",
        source: "scout",
      });
    }
}
function confirmReceipt(s:GameState,id:string,receipt:"received"|"lost"|"superseded"){
  const r=s.orderHistory?.find(x=>x.id===id);if(!r)return;
  if(receipt==="lost"){if(r.status==="sent")r.status="lost";return;}
  r.receivedTurn??=s.turn;
  if(receipt==="superseded"||r.status==="superseded"){r.status="superseded";return;}
  if(r.status!=="completed")r.status="received";
  for(const old of s.orderHistory??[])if(old.unitId===r.unitId&&old.issuedTurn<r.issuedTurn&&(old.status==="received"||old.status==="sent"))old.status="superseded";
}
function publishDispatch(s:GameState,d:Dispatch){
  s.dispatches.unshift({...d,turn:s.turn});
  if(d.orderId&&d.receipt)confirmReceipt(s,d.orderId,d.receipt);
}
function deliverDispatches(s:GameState){
  const queue=s.pendingDispatches??[];
  s.pendingDispatches=queue.filter(d=>(d.deliveryTurn??d.turn)>s.turn);
  for(const d of queue.filter(d=>(d.deliveryTurn??d.turn)<=s.turn))publishDispatch(s,d);
}
function queueDispatch(s: GameState, spec: Partial<Dispatch> & Pick<Dispatch, "source" | "from" | "title" | "body" | "confidence">, rng: Rng) {
  const d:Dispatch={
    id:spec.id??uid(rng,"d")+"-"+s.turn+"-"+(s.dispatches.length+(s.pendingDispatches?.length??0)),
    turn:s.turn,source:spec.source,from:spec.from,title:spec.title,body:spec.body,nodeId:spec.nodeId,confidence:spec.confidence,isMisleading:spec.isMisleading,
    observedTurn:spec.observedTurn??s.turn,sentTurn:s.turn,deliveryTurn:spec.deliveryTurn??s.turn,orderId:spec.orderId,receipt:spec.receipt,
  };
  if((d.deliveryTurn??s.turn)>s.turn)(s.pendingDispatches??=[]).push(d);
  else publishDispatch(s,d);
}
export function commitOrders(state: GameState): GameState {
  if(state.outcome||state.pendingCrisisId)return state;
  const s = structuredClone(state);
  const c = getCampaign(s.campaignId);
  migrateRadio(s,c);
  const rng = createRng(s.rngState);
  s.lastIssued = [];
  s.orderHistory ??= [];
  s.decisionFrames ??= [];
  s.decisionFrames.push(recordDecision(s,c));
  const immediateDeliveredIds = new Set<string>();
  for (const [id, draft] of Object.entries(s.draftOrders) as [string, DraftOrder][]) {
    const u = s.units[id];
    if (!u || !c.units.some(t=>t.id===id&&isControllableUnit(s,c,t)) || !c.orderKinds.includes(draft.kind)) continue;
    if (orderNeedsTarget(draft.kind) && (!draft.targetNode || !c.nodes.some(n => n.id === draft.targetNode))) continue;
    const text =
      draft.text || orderText(draft.kind, draft.targetNode ?? u.location, c);
    s.lastIssued.push({
      unitId: id,
      kind: draft.kind,
      text,
    });
    const record = { id: `order-${s.turn}-${id}`, unitId: id, kind: draft.kind, text, issuedTurn: s.turn, status: "sent" as "sent" | "received" | "lost", receivedTurn: undefined as number | undefined };
    s.orderHistory.push(record);
    if (!u.alive) continue; // An unresponsive unit gives no implicit confirmation of its fate.
    const delay = computeDelay(s, c, id);
    if(s.flags.forceCollapse && delay>=2 && rng.chance(.5)) {
      u.lostContact = true;
      queueDispatch(
        s,
        {
          source: "courier",
          from: "传令兵",
          title: "令不得达",
          orderId:record.id,receipt:"lost",deliveryTurn:s.turn+1,
          body: `致${templateOf(c, id).short}的命令在中途失落。前线仍按旧令行动。`,
          nodeId: u.lastKnownNode,
          confidence: "probable",
        },
        rng,
      );
      continue;
    }
    const order = {
      id: record.id,
      kind: draft.kind,
      targetNode:
        draft.targetNode ??
        (orderNeedsTarget(draft.kind) ? undefined : u.location),
      issuedTurn: s.turn,
      arriveTurn: s.turn + delay,
      arrived: delay === 0,
      text,
      stance: draft.stance ?? "strict",
    };
    u.orderQueue = u.orderQueue.filter((o) => !o.arrived);
    u.orderQueue.push(order);
    if (order.arrived) {
      u.currentOrder = order;
      u.lastKnownOrder = order;
      confirmReceipt(s,record.id,"received");
      immediateDeliveredIds.add(id);
    }
  }
  s.draftOrders = {};
  s.rngState = rng.state;
  return resolveTurn(s, immediateDeliveredIds);
}
/** Deliver queued orders that have come due. `bound === "before"` delivers only
 * orders strictly overdue from prior turns (`arriveTurn < s.turn`); `"through"`
 * also delivers this turn's delayed orders (`arriveTurn === s.turn`). */
function deliverOrders(s: GameState, c: CampaignDef, rng: Rng, bound: "before" | "through" = "through") {
  const delivered = new Set<string>();
  for (const u of cnUnits(s, c))
    for (const o of u.orderQueue) {
      const due = bound === "before" ? o.arriveTurn < s.turn : o.arriveTurn <= s.turn;
      if (o.arrived || !due) continue;
      o.arrived = true;
      // A late, older message must not replace a newer accepted order.
      const accepted=!u.currentOrder||o.issuedTurn>=u.currentOrder.issuedTurn;
      if(accepted){
        u.currentOrder=o;
        u.orderDurationTurns=0;
        delete u.delegatedUntilTurn;
        delivered.add(u.id);
      }
      const immediate=!s.flags.forceCollapse&&u.radioStatus==="normal";
      if(immediate&&accepted)u.lastKnownOrder=o;
      queueDispatch(
        s,
        {
          source:"radio",
          from: templateOf(c, u.id).name,
          title: accepted?"收令":"旧令已过时",
          orderId:o.id,receipt:accepted?"received":"superseded",deliveryTurn:s.turn+(immediate?0:1),
          body: `${templateOf(c, u.id).short}收到命令：${o.text}${accepted?"":"（已有较新命令）"}`,
          nodeId: u.location,
          confidence: "confirmed",
        },
        rng,
      );
    }
  return delivered;
}
function jpPicture(s: GameState, c: CampaignDef): JpPicture {
  const seen = new Set<string>();
  for (const j of jpUnits(s, c)) {
    if (!isCombatEffective(j, templateOf(c, j.id))) continue;
    seen.add(j.location);
    for (const n of neighbors(c, j.location)) seen.add(n);
  }
  if (c.era === "civil" && !plaSide(c))
    for (const id of [...seen]) for (const n of neighbors(c, id)) seen.add(n);
  const visible = cnUnits(s, c).filter((u) => {
    if (!isCombatEffective(u, templateOf(c, u.id))) return false;
    if (
      u.currentOrder?.kind === "ambush" &&
      !u.inContact &&
      !s.flags.ambushSprung
    )
      return false;
    return seen.has(u.location);
  });
  return {
    visible: visible.map((u) => ({
      id: u.id,
      location: u.location,
      strength: u.strength,
      currentOrder: u.currentOrder,
    })),
    at: (node) =>
      visible
        .filter((u) => u.location === node)
        .reduce((a, u) => a + u.strength, 0),
    near: (...nodes) =>
      visible
        .filter((u) => nodes.includes(u.location))
        .reduce((a, u) => a + u.strength, 0),
  };
}
function moveUnits(s: GameState, c: CampaignDef, _rng: Rng, movedThisTurn: Set<string>) {
  for (const unit of Object.values(s.units) as UnitState[]) delete unit.lastMoveBlock;
  const cnHeld = cnHeldSet(s, c);
  const jpHeld = jpHeldSet(s, c);
  const occOf = (node: string, faction: "cn" | "jp") => occupiers(s, c, node, faction).length;
  const recordBlock = (unit: UnitState, o: ActiveOrder, reason: MoveBlockReason) => {
    unit.lastMoveBlock = {
      turn: s.turn,
      orderId: o.id,
      reason,
      ...(o.targetNode ? { attemptedTarget: o.targetNode } : {}),
    };
  };
  for (const unit of Object.values(s.units) as UnitState[]) if (unit.alive) unit.prevLocation = unit.location;

  const orderedUnits = c.units
    .map((t) => s.units[t.id])
    .filter((u): u is UnitState => Boolean(u));
  const remainingMp = new Map<string, number>();
  const hasReserveBonus = new Map<string, boolean>();
  for (const unit of orderedUnits) {
    const o = unit.currentOrder;
    if (!unit.alive || unit.shattered || !o) {
      remainingMp.set(unit.id, 0);
      hasReserveBonus.set(unit.id, false);
      continue;
    }
    const tpl = templateOf(c, unit.id);
    const bonus =
      s.flags["reserveReady:" + unit.id] === s.turn - 1 &&
      (o.kind === "move" || o.kind === "attack") &&
      unit.fatigue < 65;
    remainingMp.set(unit.id, unitMovePoints(s, unit, tpl, o));
    hasReserveBonus.set(unit.id, bonus);
  }

  const planStep = (
    unit: UnitState,
    o: ActiveOrder,
    target: string,
    tpl: UnitTemplate,
  ): string | null => {
    if (tpl.faction === "cn") {
      const knownJp = new Set<string>();
      for (const [nodeId, sg] of latestSightingByNode(s)) {
        if (
          s.turn - sg.observedTurn <= 2 &&
          (sg.confidence === "confirmed" || sg.confidence === "probable")
        )
          knownJp.add(nodeId);
      }
      const effectiveJp = jpUnits(s, c).filter((u) =>
        isCombatEffective(u, templateOf(c, u.id)),
      );
      for (const cnU of cnUnits(s, c)) {
        if (!isCombatEffective(cnU, templateOf(c, cnU.id))) continue;
        if (effectiveJp.some((jpU) => jpU.location === cnU.location))
          knownJp.add(cnU.location);
      }
      const knownFullCn = new Set<string>();
      const cnLastNodes = new Map<string, number>();
      for (const cnU of cnUnits(s, c)) {
        if (!cnU.alive || cnU.shattered) continue;
        cnLastNodes.set(cnU.lastKnownNode, (cnLastNodes.get(cnU.lastKnownNode) ?? 0) + 1);
      }
      for (const [nodeId, count] of cnLastNodes) {
        if (nodeId !== unit.location && count >= STACK_CAP) knownFullCn.add(nodeId);
      }
      let next = stepTowardWeighted(c, unit.location, target, {
        weather: s.weather,
        tags: tpl.tags,
        blockedNodes: knownJp,
        allowTargetBlocked: o.kind !== "move",
        avoidNodes: knownFullCn,
        avoidPenalty: 12,
        ...(o.kind === "move"
          ? { blockedEdge: (a: string, b: string) => zocCork(c, a, b, knownJp) !== null }
          : {}),
      });
      if (next === null) {
        next = stepTowardWeighted(c, unit.location, target, {
          weather: s.weather,
          tags: tpl.tags,
          blockedNodes: knownJp,
          allowTargetBlocked: true,
          avoidNodes: knownFullCn,
          avoidPenalty: 12,
        });
      }
      if (next === null) {
        next = stepTowardWeighted(c, unit.location, target, {
          weather: s.weather,
          tags: tpl.tags,
          avoidNodes: knownFullCn,
          avoidPenalty: 12,
        });
      }
      return next;
    }
    const observedCn = new Set(opponentView(s, c).observed.map((obs) => obs.nodeId));
    const fullJp = new Set<string>();
    for (const n of c.nodes) {
      if (n.id === unit.location) continue;
      if (occOf(n.id, "jp") >= STACK_CAP) fullJp.add(n.id);
    }
    let next = stepTowardWeighted(c, unit.location, target, {
      weather: s.weather,
      tags: tpl.tags,
      blockedNodes: observedCn,
      allowTargetBlocked: o.kind !== "move",
      avoidNodes: fullJp,
      avoidPenalty: 12,
    });
    if (next === null) {
      next = stepTowardWeighted(c, unit.location, target, {
        weather: s.weather,
        tags: tpl.tags,
        avoidNodes: fullJp,
        avoidPenalty: 12,
      });
    }
    return next;
  };

  let movedInPass = false;
  const moveUnitTo = (unit: UnitState, next: string, tpl: UnitTemplate) => {
    const faction = tpl.faction;
    unit.prevLocation = unit.location;
    const prev = unit.location;
    unit.location = next;
    movedThisTurn.add(unit.id);
    movedInPass = true;
    // Only drop a node from the faction-held set when no friendly occupier remains.
    if (faction === "cn") {
      if (occOf(prev, "cn") === 0) cnHeld.delete(prev);
      cnHeld.add(next);
    } else {
      if (occOf(prev, "jp") === 0) jpHeld.delete(prev);
      jpHeld.add(next);
    }
    const kind = edgeKind(c, prev, next);
    unit.fatigue = clamp(
      unit.fatigue + (kind === "trail" ? 8 : kind === "rail" ? 2 : 4),
      0,
      100,
    );
    unit.supply = clamp(unit.supply - (kind === "rail" ? 1 : 2), 0, 100);
    if (
      faction === "jp" &&
      (tpl.tags.includes("armor") || tpl.tags.includes("blitz"))
    ) {
      s.flags[`jpRail:${prev}`] = true;
      s.flags[`jpRail:${next}`] = true;
    }
  };

  const stackBlockedIds = new Set<string>();
  const attemptMovement = (unit: UnitState) => {
    if (!unit.alive) {
      delete unit.moveProgress;
      remainingMp.set(unit.id, 0);
      return;
    }
    if (unit.shattered) {
      delete unit.moveProgress;
      const shatteredOrder = unit.currentOrder;
      const shatteredTarget = shatteredOrder?.targetNode ?? unit.location;
      if (
        shatteredOrder &&
        (shatteredOrder.kind === "move" ||
          shatteredOrder.kind === "attack" ||
          shatteredOrder.kind === "withdraw" ||
          shatteredOrder.kind === "cutline" ||
          shatteredOrder.kind === "ambush") &&
        shatteredTarget !== unit.location
      )
        recordBlock(unit, shatteredOrder, "shattered");
      remainingMp.set(unit.id, 0);
      return;
    }
    const o = unit.currentOrder;
    if (!o) {
      delete unit.moveProgress;
      remainingMp.set(unit.id, 0);
      return;
    }
    const target = o.targetNode ?? unit.location;
    if (
      o.kind === "hold" ||
      o.kind === "reserve" ||
      o.kind === "recon" ||
      o.kind === "resupply"
    ) {
      delete unit.moveProgress;
      remainingMp.set(unit.id, 0);
      return;
    }
    if (o.kind === "ambush" && unit.location === target) {
      delete unit.moveProgress;
      remainingMp.set(unit.id, 0);
      return;
    }
    if (unit.location === target) {
      delete unit.moveProgress;
      remainingMp.set(unit.id, 0);
      return;
    }
    const tpl = templateOf(c, unit.id);
    const faction = tpl.faction;
    const enemyFaction: "cn" | "jp" = faction === "cn" ? "jp" : "cn";
    const foesHere = occupiers(s, c, unit.location, enemyFaction);
    const armor = tpl.tags.includes("armor") || tpl.tags.includes("blitz");
    if (foesHere.length && o.kind !== "withdraw" && !armor) {
      recordBlock(unit, o, "contact");
      remainingMp.set(unit.id, 0);
      return;
    }
    const enemyHeld = faction === "jp" ? cnHeld : jpHeld;
    let enemyZoc = enemyZocSet(c, enemyHeld);
    let mp = remainingMp.get(unit.id) ?? 0;
    if (foesHere.length > 0 && o.kind === "withdraw") {
      delete unit.moveProgress;
      remainingMp.set(unit.id, 0);
      const next = planStep(unit, o, target, tpl);
      if (next === null || next === unit.location) {
        recordBlock(unit, o, "no_path");
        return;
      }
      if (!Number.isFinite(edgeMoveCost(c, unit.location, next, s.weather, tpl.tags))) {
        recordBlock(unit, o, "weather");
        return;
      }
      if (!isOffmap(c, next) && occOf(next, faction) >= STACK_CAP) {
        recordBlock(unit, o, "stack");
        return;
      }
      moveUnitTo(unit, next, tpl);
      unit.strength = clamp(unit.strength - Math.max(1, unit.strength * 0.03), 0, unit.maxStrength);
      unit.cohesion = clamp(unit.cohesion - 3, 0, 100);
      maybeShatter(unit, tpl, _rng);
      remainingMp.set(unit.id, 0);
      return;
    }
    let armorAttackPenaltyApplied = false;
    while (mp > 0 && unit.location !== target) {
      if (movedThisTurn.has(unit.id) && occupiers(s, c, unit.location, enemyFaction).length > 0) break;
      let next: string;
      if (
        unit.moveProgress &&
        unit.moveProgress.from === unit.location &&
        unit.moveProgress.targetNode === target &&
        unit.moveProgress.kind === o.kind &&
        neighbors(c, unit.location).includes(unit.moveProgress.to)
      ) {
        next = unit.moveProgress.to;
      } else {
        delete unit.moveProgress;
        const planned = planStep(unit, o, target, tpl);
        if (planned === null) {
          if (!movedThisTurn.has(unit.id)) recordBlock(unit, o, "no_path");
          break;
        }
        next = planned;
      }
      if (next === unit.location) {
        if (!movedThisTurn.has(unit.id)) recordBlock(unit, o, "no_path");
        break;
      }
      const cork = zocCork(c, unit.location, next, enemyHeld);
      let stepTarget = next;
      let redirected = false;
      if (cork) {
        if (o.kind === "attack" || o.kind === "cutline" || o.kind === "ambush") {
          if (occOf(cork, faction) < STACK_CAP) {
            stepTarget = cork;
            redirected = true;
          } else {
            remainingMp.set(unit.id, mp);
            stackBlockedIds.add(unit.id);
            delete unit.moveProgress;
            break;
          }
        } else if (o.kind !== "withdraw") {
          if (!movedThisTurn.has(unit.id)) recordBlock(unit, o, "zoc");
          delete unit.moveProgress;
          break;
        }
      }
      if (o.kind === "move" && enemyHeld.has(stepTarget)) {
        if (!movedThisTurn.has(unit.id)) recordBlock(unit, o, "contact");
        delete unit.moveProgress;
        mp = 0;
        break;
      }
      if (!isOffmap(c, stepTarget) && occOf(stepTarget, faction) >= STACK_CAP) {
        remainingMp.set(unit.id, mp);
        stackBlockedIds.add(unit.id);
        break;
      }
      const req = edgeMoveCost(c, unit.location, stepTarget, s.weather, tpl.tags);
      if (!Number.isFinite(req)) {
        if (!movedThisTurn.has(unit.id)) recordBlock(unit, o, "weather");
        delete unit.moveProgress;
        break;
      }
      const sameProg =
        unit.moveProgress &&
        unit.moveProgress.from === unit.location &&
        unit.moveProgress.to === stepTarget &&
        unit.moveProgress.targetNode === target &&
        unit.moveProgress.kind === o.kind;
      const prevSpent = sameProg ? unit.moveProgress!.spent : 0;
      const required = sameProg ? unit.moveProgress!.required : req;
      const needed = Math.max(1, required - prevSpent);
      if (mp >= needed) {
        const firstStep = !movedThisTurn.has(unit.id);
        mp -= needed;
        delete unit.moveProgress;
        moveUnitTo(unit, stepTarget, tpl);
        if (redirected && firstStep) recordBlock(unit, o, "redirected");
        if (hasReserveBonus.get(unit.id)) {
          delete s.flags["reserveReady:" + unit.id];
          hasReserveBonus.set(unit.id, false);
        }
        if (armor && o.kind === "attack" && !armorAttackPenaltyApplied) {
          unit.fatigue = clamp(unit.fatigue + 6, 0, 100);
          unit.cohesion = clamp(unit.cohesion - 3, 0, 100);
          armorAttackPenaltyApplied = true;
        }
        enemyZoc = enemyZocSet(c, enemyHeld);
        if (enemyHeld.has(stepTarget) || enemyZoc.has(stepTarget)) {
          mp = 0;
          break;
        }
        if (occupiers(s, c, unit.location, enemyFaction).length > 0) break;
        const traversed = edgeKind(c, unit.prevLocation ?? "", unit.location);
        if (traversed !== "road" && traversed !== "rail") break;
      } else {
        unit.moveProgress = {
          from: unit.location,
          to: stepTarget,
          targetNode: target,
          kind: o.kind,
          spent: prevSpent + mp,
          required,
          startedTurn: sameProg ? unit.moveProgress!.startedTurn : s.turn,
        };
        if (hasReserveBonus.get(unit.id)) {
          delete s.flags["reserveReady:" + unit.id];
          hasReserveBonus.set(unit.id, false);
        }
        if (!movedThisTurn.has(unit.id)) recordBlock(unit, o, "in_transit");
        mp = 0;
        break;
      }
    }
    remainingMp.set(unit.id, mp);
  };

  for (const unit of orderedUnits) attemptMovement(unit);

  let retries = 0;
  while (stackBlockedIds.size > 0 && movedInPass && retries < c.units.length) {
    const ids = new Set(stackBlockedIds);
    stackBlockedIds.clear();
    movedInPass = false;
    for (const unit of orderedUnits) {
      if (!ids.has(unit.id)) continue;
      delete unit.lastMoveBlock;
      attemptMovement(unit);
    }
    retries += 1;
  }

  for (const unit of orderedUnits) {
    if (!stackBlockedIds.has(unit.id)) continue;
    if (movedThisTurn.has(unit.id)) continue;
    const o = unit.currentOrder;
    if (o) recordBlock(unit, o, "stack");
  }
}
function supplyFactor(u: UnitState) {
  return u.supply < 15 ? 0.65 : u.supply < 35 ? 0.82 : 1.0;
}
function fatigueFactor(u: UnitState) {
  return u.fatigue > 80 ? 0.78 : u.fatigue > 60 ? 0.90 : 1.0;
}
function isAmbushReady(s: GameState, u: UnitState, node: string) {
  return (
    u.currentOrder?.kind === "ambush" &&
    u.currentOrder.targetNode === node &&
    !s.flags["ambushUsed:" + u.id + ":" + (u.currentOrder?.id ?? "none")]
  );
}
type TurnCombatSummary = {
  record: CombatRecord;
  cnOwnAction: "attack" | "defend" | "meeting";
  cnLossRatio: number;
  cnRetreated: boolean;
};
function resolveCombats(s: GameState, c: CampaignDef, rng: Rng, movedThisTurn: Set<string>): TurnCombatSummary[] {
  const rules = c.rules ?? {};
  // ---- Step 1: Freeze combat snapshots in deterministic node order ----
  const battles: {
    node: string;
    nodeDef: CampaignDef["nodes"][number];
    terrain: CampaignDef["nodes"][number]["terrain"];
    cn: UnitState[];
    jp: UnitState[];
    cnSurrounded: boolean;
    jpSurrounded: boolean;
  }[] = [];
  for (const nodeDef of c.nodes) {
    const node = nodeDef.id;
    const cn = occupiers(s, c, node, "cn");
    const jp = occupiers(s, c, node, "jp");
    if (!cn.length || !jp.length) continue;
    const encircled = (faction: "cn" | "jp"): boolean => {
      const enemy = faction === "cn" ? "jp" : "cn";
      return (
        neighbors(c, node).filter(
          (n) => occupiers(s, c, n, enemy).length > 0 && occupiers(s, c, n, faction).length === 0,
        ).length >= 2
      );
    };
    const cnSurrounded = !!rules.encirclementBonus && encircled("cn");
    const jpSurrounded = !!rules.encirclementBonus && encircled("jp");
    battles.push({ node, nodeDef, terrain: nodeDef.terrain, cn, jp, cnSurrounded, jpSurrounded });
  }

  // ---- Step 2: Roll 2d6 & resolve CRT for each frozen battle ----
  const lossByUnitId = new Map<string, number>();
  const resolved: {
    record: CombatRecord;
    outcome: ReturnType<typeof resolveCombatRoll>;
    att: UnitState[];
    def: UnitState[];
    cnOwnAction: "attack" | "defend" | "meeting";
    cnPreStrength: number;
    cnLoss: number;
  }[] = [];
  for (const battle of battles) {
    const { node, nodeDef, terrain, cn, jp, cnSurrounded, jpSurrounded } = battle;
    s.gunfireNodes.push(node);
    const cnAggressive = cn.some(
      (u) => movedThisTurn.has(u.id) || u.currentOrder?.kind === "attack",
    );
    const jpAggressive = jp.some(
      (u) => movedThisTurn.has(u.id) || u.currentOrder?.kind === "attack",
    );
    const mode: CombatMode =
      cnAggressive && jpAggressive
        ? "meeting"
        : !cnAggressive && !jpAggressive
          ? "sustained"
          : "assault";
    const attackerFaction = mode === "assault" ? (cnAggressive ? "cn" : "jp") : "cn";
    const cnOwnAction: "attack" | "defend" | "meeting" =
      mode === "assault"
        ? attackerFaction === "cn"
          ? "attack"
          : "defend"
        : mode === "meeting"
          ? "meeting"
          : cn.some((u) => u.currentOrder?.kind === "hold")
            ? "defend"
            : "meeting";
    const att = attackerFaction === "cn" ? cn : jp;
    const def = attackerFaction === "cn" ? jp : cn;
    const unitPower = (u: UnitState): number => {
      const tpl = templateOf(c, u.id);
      const armor = tpl.tags.includes("armor") || tpl.tags.includes("blitz");
      return (
        u.strength *
        tpl.quality *
        (u.cohesion / 100) *
        supplyFactor(u) *
        fatigueFactor(u) *
        (armor ? 1.25 : 1)
      );
    };
    const attPower = att.reduce((a, u) => a + unitPower(u), 0);
    const defPower = def.reduce((a, u) => a + unitPower(u), 0);
    const attackerAmbush = att.some((u) => isAmbushReady(s, u, node));
    const defenderAmbush = def.some((u) => isAmbushReady(s, u, node));
    if (attackerAmbush)
      for (const u of att)
        if (isAmbushReady(s, u, node))
          s.flags["ambushUsed:" + u.id + ":" + (u.currentOrder?.id ?? "none")] = true;
    if (defenderAmbush)
      for (const u of def)
        if (isAmbushReady(s, u, node))
          s.flags["ambushUsed:" + u.id + ":" + (u.currentOrder?.id ?? "none")] = true;
    const defenderHasFort =
      (attackerFaction === "jp" && (s.fortNodes.includes(node) || !!nodeDef.fort)) ||
      (attackerFaction === "cn" && !!nodeDef.fort);
    const defenderHolding = def.some(
      (u) => !movedThisTurn.has(u.id) && u.currentOrder?.kind === "hold",
    );
    const attackerRiverCrossing =
      terrain === "river" ||
      att.some(
        (u) =>
          !!u.prevLocation &&
          u.prevLocation !== node &&
          edgeKind(c, u.prevLocation, node) === "river",
      );
    const coastalJpSupport = Boolean(
      nodeDef.coastal && (c.rules?.coastalSupport ?? c.era !== "civil"),
    );
    const { drms, totalDrm } = computeCombatDrms({
      mode,
      terrain,
      attackerFaction,
      defenderHasFort,
      defenderHolding,
      attackerRiverCrossing,
      attackerAmbush,
      defenderAmbush,
      attackerEncircled: attackerFaction === "cn" ? cnSurrounded : jpSurrounded,
      defenderEncircled: attackerFaction === "cn" ? jpSurrounded : cnSurrounded,
      coastalJpSupport,
    });
    const dice: [number, number] = [rng.int(1, 6), rng.int(1, 6)];
    const outcome = resolveCombatRoll({
      mode,
      attackerFaction,
      attPower,
      defPower,
      dice,
      drms,
      totalDrm,
      asymmetry: c.era !== "civil" ? "resistance" : "symmetric",
    });

    // ---- Step 3: Apply casualties, cohesion, fatigue, supply, shatter (no moves yet) ----
    const cnPreStrength = cn.reduce((sum, u) => sum + u.strength, 0);
    let cnLoss = 0;
    for (const u of [...att, ...def]) {
      const tpl = templateOf(c, u.id);
      u.inContact = true;
      delete u.moveProgress;
      const isAtt = att.includes(u);
      let lossPct = isAtt ? outcome.attLossPct : outcome.defLossPct;
      let cohLoss = isAtt ? outcome.attCohLoss : outcome.defCohLoss;
      let maxCap = 0.28;
      if (c.era !== "civil" && tpl.faction === "cn" && tpl.quality < 1.0) {
        lossPct *= 1.25;
        cohLoss += 2;
        maxCap = 0.35;
      }
      if (c.era !== "civil" && tpl.faction === "jp" && u.maxStrength >= 50) {
        lossPct *= 0.55;
        cohLoss = Math.max(1, cohLoss - 2);
        maxCap = 0.22;
      }
      if (
        (tpl.faction === "cn" && battle.cnSurrounded) ||
        (tpl.faction === "jp" && battle.jpSurrounded)
      )
        cohLoss += 3;
      if (u.supply < 15) cohLoss += 4;
      const loss = clamp(u.strength * lossPct, 1, u.strength * maxCap);
      if (tpl.faction === "cn") cnLoss += loss;
      u.strength = clamp(u.strength - loss, 0, u.maxStrength);
      u.cohesion = clamp(u.cohesion - cohLoss, 0, 100);
      u.fatigue = clamp(
        u.fatigue + (tpl.faction === "cn" ? 8 : 6) + (terrain === "city" ? 2 : 0),
        0,
        100,
      );
      u.supply = clamp(u.supply - (tpl.faction === "cn" ? 6 : 4), 0, 100);
      lossByUnitId.set(u.id, loss);
      maybeShatter(u, tpl, rng);
    }
    queueDispatch(
      s,
      {
        source: "gunfire",
        from: "炮声",
        title: `${nodeName(c, node)}有激战`,
        body: `方向${nodeName(c, node)}。胜负要等电报。`,
        nodeId: node,
        confidence: "possible",
      },
      rng,
    );
    const attLossTotal =
      Math.round(att.reduce((sum, u) => sum + (lossByUnitId.get(u.id) ?? 0), 0) * 10) / 10;
    const defLossTotal =
      Math.round(def.reduce((sum, u) => sum + (lossByUnitId.get(u.id) ?? 0), 0) * 10) / 10;
    const record: CombatRecord = {
      turn: s.turn,
      nodeId: node,
      terrain,
      mode,
      attackerFaction,
      odds: outcome.odds,
      dice: [dice[0], dice[1]],
      rawRoll: outcome.rawRoll,
      drms,
      totalDrm,
      modifiedRoll: outcome.modifiedRoll,
      resultCode: outcome.resultCode,
      attLossTotal,
      defLossTotal,
      retreatedIds: [],
      cnUnitIds: cn.map((u) => u.id),
      jpUnitIds: jp.map((u) => u.id),
    };
    resolved.push({ record, outcome, att, def, cnOwnAction, cnPreStrength, cnLoss });
  }

  // ---- Step 4: Unified CRT forced retreat after all battles have applied losses ----
  const crtRetreatedIds = new Set<string>();
  const nodeIndex = new Map(c.nodes.map((n, i) => [n.id, i]));
  for (const { record, outcome, att, def } of resolved) {
    if (outcome.retreat === "none") continue;
    const retreatSide = outcome.retreat === "att" ? att : def;
    const retreaters = retreatSide.filter(
      (u) =>
        u.alive &&
        !u.shattered &&
        (record.mode !== "sustained" || outcome.resultCode === "DE" || u.cohesion < 30),
    );
    for (const u of retreaters) {
      const tpl = templateOf(c, u.id);
      if (
        tpl.faction === "cn" &&
        u.location === c.hqNode &&
        (!u.currentOrder ||
          (u.currentOrder.kind === "hold" && (u.currentOrder.stance ?? "strict") === "strict"))
      ) {
        u.cohesion = clamp(u.cohesion - 5, 0, 100);
        maybeShatter(u, tpl, rng);
        continue;
      }
      if (
        tpl.faction === "jp" &&
        c.entryNodesJp.includes(u.location) &&
        (!u.currentOrder || u.currentOrder.kind === "hold")
      ) {
        u.cohesion = clamp(u.cohesion - 5, 0, 100);
        maybeShatter(u, tpl, rng);
        continue;
      }
      const enemy = tpl.faction === "cn" ? "jp" : "cn";
      const candidates = neighbors(c, u.location).filter(
        (n) =>
          !isOffmap(c, n) &&
          occupiers(s, c, n, enemy).length === 0 &&
          occupiers(s, c, n, tpl.faction).length < STACK_CAP &&
          Number.isFinite(edgeMoveCost(c, u.location, n, s.weather, tpl.tags)),
      );
      if (candidates.length > 0) {
        const rearDistance = (n: string) =>
          tpl.faction === "cn"
            ? hopCount(c, n, c.hqNode)
            : c.entryNodesJp.length > 0
              ? Math.min(...c.entryNodesJp.map((e) => hopCount(c, n, e)))
              : hopCount(c, n, tpl.defaultNode);
        candidates.sort(
          (a, b) =>
            rearDistance(a) - rearDistance(b) ||
            (nodeIndex.get(a) ?? 0) - (nodeIndex.get(b) ?? 0),
        );
        const dest = candidates[0];
        u.prevLocation = u.location;
        u.location = dest;
        delete u.moveProgress;
        u.currentOrder = {
          id: `ret-${s.turn}-${u.id}`,
          kind: "hold",
          targetNode: dest,
          issuedTurn: 0,
          arriveTurn: s.turn,
          arrived: true,
          text: `战局不利，迫退至${nodeName(c, dest)}整顿。`,
          stance: "strict",
        };
        crtRetreatedIds.add(u.id);
        record.retreatedIds.push(u.id);
      } else {
        const pocketLoss = Math.max(1, (lossByUnitId.get(u.id) ?? 4) * 0.35);
        u.strength = clamp(u.strength - pocketLoss, 0, u.maxStrength);
        u.cohesion = clamp(u.cohesion - 8, 0, 100);
        maybeShatter(u, tpl, rng);
      }
    }
  }
  s.combatLogs ??= [];
  for (const { record } of resolved) s.combatLogs.push(record);
  if (s.combatLogs.length > 400) s.combatLogs = s.combatLogs.slice(-400);
  const turnCombats: TurnCombatSummary[] = resolved.map(({ record, cnOwnAction, cnPreStrength, cnLoss }) => ({
    record,
    cnOwnAction,
    cnLossRatio: cnLoss / Math.max(1, cnPreStrength),
    cnRetreated: record.retreatedIds.some((id) => record.cnUnitIds.includes(id)),
  }));

  // ---- Step 5: Post-combat flexible/autonomous withdrawal ----
  autoWithdraw(s, c, rng, movedThisTurn, crtRetreatedIds);
  return turnCombats;
}
function autoWithdraw(
  s: GameState,
  c: CampaignDef,
  rng: Rng,
  movedThisTurn: Set<string>,
  alreadyRetreated: Set<string>,
) {
  for (const u of Object.values(s.units) as UnitState[]) {
    if (!u.alive || u.shattered) continue;
    if (alreadyRetreated.has(u.id)) continue;
    if (u.location === c.hqNode) continue; // never evict a unit already defending HQ
    if (!u.inContact) continue; // post-combat reaction only
    const flexible =
      u.currentOrder?.stance === "flexible" || (u.delegatedUntilTurn ?? 0) >= s.turn;
    if (!flexible) continue;
    if (!(u.cohesion < 38 || u.strength < u.maxStrength * 0.35)) continue;
    // A delegated unit that already executed a withdraw this turn must not move twice.
    if (u.currentOrder?.kind === "withdraw" && movedThisTurn.has(u.id)) continue;
    const tpl = templateOf(c, u.id);
    const enemy = tpl.faction === "cn" ? "jp" : "cn";
    const candidates = neighbors(c, u.location).filter((n) => {
      if (isOffmap(c, n)) return false;
      if (occupiers(s, c, n, enemy).length > 0) return false;
      if (occupiers(s, c, n, tpl.faction).length >= STACK_CAP) return false;
      return true;
    });
    if (!candidates.length) continue;
    candidates.sort((a, b) => hopCount(c, a, c.hqNode) - hopCount(c, b, c.hqNode));
    const dest = candidates[0];
    delete u.moveProgress;
    u.prevLocation = u.location;
    u.location = dest;
    u.currentOrder = {
      id: `flex-${rng.int(1000, 9999)}`,
      kind: "hold",
      targetNode: dest,
      // Stamp with issuedTurn 0 so an in-flight delay===1 player order issued at
      // turn T is NOT falsely rejected as "旧令已过时" when it lands in Phase 5.
      issuedTurn: 0,
      arriveTurn: s.turn,
      arrived: true,
      text: `机断后撤至${nodeName(c, dest)}固守。`,
      stance: "strict",
    };
  }
}
function maybeShatter(u: UnitState, t: UnitTemplate, rng: Rng) {
  const ija = t.faction === "jp" && u.maxStrength >= 50;
  const broke = ija
    ? u.cohesion < 16 && u.strength < u.maxStrength * 0.22
    : u.cohesion < 28 && u.strength < u.maxStrength * 0.3;
  if ((ija ? u.strength < 6 : u.strength < 8) || broke) {
    u.shattered = true;
    u.cohesion = Math.min(u.cohesion, 22);
    delete u.moveProgress;
  } else if (u.strength <= 0) u.alive = false;
  if (rng && u.strength <= 0) u.alive = false;
}
function updateSupply(s: GameState, c: CampaignDef) {
  const jpHeld = jpHeldSet(s, c);
  const cnHeld = cnHeldSet(s, c);
  const cnCutNodes = new Set<string>();
  const jpCutNodes = new Set<string>();
  for (const u of Object.values(s.units) as UnitState[]) {
    if (!u.alive || u.shattered || u.currentOrder?.kind !== "cutline") continue;
    (templateOf(c, u.id).faction === "cn" ? cnCutNodes : jpCutNodes).add(u.location);
  }
  const jpSupplied = (u: UnitState): boolean => {
    const blocked = new Set<string>([...cnHeld, ...cnCutNodes]);
    for (const entry of c.entryNodesJp)
      if (bfsPath(c, u.location, entry, { blocked }) !== null) return true;
    return false;
  };
  for (const u of Object.values(s.units) as UnitState[]) {
    if (!u.alive) continue;
    const t = templateOf(c, u.id);
    const inContact =
      occupiers(s, c, u.location, t.faction === "cn" ? "jp" : "cn").length > 0;
    u.inContact = inContact;
    const cut =
      t.faction === "cn"
        ? !railPathClear(c, jpHeld, u.location, c.hqNode) &&
          lineCut(s, c, c.hqNode, u.location)
        : !jpSupplied(u);
    const nearCnCut =
      cnCutNodes.has(u.location) ||
      neighbors(c, u.location).some((n) => cnCutNodes.has(n));
    const nearJpCut =
      jpCutNodes.has(u.location) ||
      neighbors(c, u.location).some((n) => jpCutNodes.has(n));
    const enemy = t.faction === "cn" ? "jp" : "cn";
    const surrounded =
      neighbors(c, u.location).filter(
        (n) =>
          occupiers(s, c, n, enemy).length > 0 &&
          occupiers(s, c, n, t.faction).length === 0,
      ).length >= 2;
    if (!inContact) {
      u.supply = clamp(u.supply + (cut ? 1 : 6), 0, 100);
      if (u.currentOrder?.kind === "reserve") {
        u.fatigue = clamp(u.fatigue - 10, 0, 100);
        u.cohesion = clamp(u.cohesion + 5, 0, 100);
        s.flags["reserveReady:" + u.id] = s.turn;
      } else {
        u.fatigue = clamp(u.fatigue - 4, 0, 100);
      }
      if (t.faction === "jp") u.cohesion = clamp(u.cohesion + 3, 0, 100);
      if (u.shattered && u.cohesion > 40 && u.strength >= 10)
        u.shattered = false;
    } else {
      if (cut) u.supply = clamp(u.supply - 4, 0, 100);
    }
    if (
      c.rules?.besiegedSupply &&
      (inContact ? cut || surrounded : cut && surrounded)
    ) {
      u.supply = clamp(u.supply - 4, 0, 100);
      u.cohesion = clamp(u.cohesion - 3, 0, 100);
    }
    if (t.faction === "jp" && nearCnCut) u.supply = clamp(u.supply - 6, 0, 100);
    if (t.faction === "cn" && nearJpCut) u.supply = clamp(u.supply - 6, 0, 100);
    if (u.currentOrder?.kind === "cutline" && u.location)
      s.flags[`cut:${u.location}`] = true;
  }
}
function applyResupply(s: GameState, c: CampaignDef) {
  for (const u of cnUnits(s, c)) {
    if (u.currentOrder?.kind !== "resupply") continue;
    if (u.inContact) {
      u.supply = clamp(u.supply + 4, 0, 100);
      u.cohesion = clamp(u.cohesion + 2, 0, 100);
    } else {
      u.supply = clamp(u.supply + 14, 0, 100);
      u.cohesion = clamp(u.cohesion + 8, 0, 100);
      u.strength = clamp(u.strength + 3, 0, u.maxStrength);
      if (u.shattered && u.cohesion > 42) u.shattered = false;
    }
  }
}
function generateIntel(s: GameState, c: CampaignDef, rng: Rng, turnCombats: TurnCombatSummary[] = []) {
  for (const n of s.gunfireNodes)
    s.sightings.push({
      id: uid(rng, "sg"),
      nodeId: n,
      band: "regiment",
      label: "炮声方向",
      receivedTurn: s.turn,
      observedTurn: s.turn,
      confidence: "possible",
      source: "gunfire",
    });
  const partialUnitIds = new Set<string>();
  for (const u of cnUnits(s, c)) {
    if (!u.alive || u.radioStatus!=="normal" || s.flags.forceCollapse) continue;
    const coverage=reportCoverage(s,u,"status",templateOf(c,u.id).arrivesTurn===s.turn);
    if(coverage==="complete")markKnown(u,u.location,s.turn);
    else {u.lastKnownObservedTurn??=u.lastKnownTurn;u.lastKnownTurn=s.turn;u.reportCoverage="partial";partialUnitIds.add(u.id);}
    const record=s.orderHistory?.find(r=>r.id===u.currentOrder?.id);
    if(record&&record.status!=="lost"&&record.status!=="superseded"&&u.currentOrder){
      if(record.status==="sent")confirmReceipt(s,record.id,"received");
      // A move/withdraw order just delivered in Phase 5 has not yet had its first
      // movement turn; never mark it completed before it can act on it.
      const justDelivered=u.currentOrder.arriveTurn===s.turn&&u.currentOrder.issuedTurn<s.turn;
      if(coverage==="complete"&&!justDelivered&&(record.kind==="move"||record.kind==="withdraw")&&u.currentOrder.targetNode===u.location){record.status="completed";record.completedTurn??=s.turn;}
    }
    const report=createFieldReport(s,c,u,"status",coverage);recordFieldReport(s,report);
    if(coverage==="complete")s.lastHeardByNode[u.lastKnownNode] = s.turn;
    const baseTrigger=coverage==="partial"||u.lastRecoveryTurn===s.turn||u.inContact||u.prevLocation!==undefined&&u.prevLocation!==u.location;
    const blockTrigger=coverage==="complete"&&u.lastKnownMoveBlock?.turn===s.turn;
    if(baseTrigger||blockTrigger){
      const blockOnly=!baseTrigger&&blockTrigger;
      queueDispatch(s,{...(blockOnly?{id:`mvblk-${s.turn}-${u.id}`}:{}),source:"radio",from:templateOf(c,u.id).short,title:blockOnly?(u.lastKnownMoveBlock?.reason==="redirected"?"攻击偏转回报":"机动受阻回报"):coverage==="partial"?"部队部分回报":"情况回报",body:report.summary,nodeId:u.lastKnownNode,observedTurn:report.observedTurn,confidence:coverage==="partial"?"possible":"probable"},rng);
    }
    if(coverage==="partial")continue;
    if (!isCombatEffective(u, templateOf(c, u.id))) continue;
    if (occupiers(s, c, u.location, "jp").length === 0) recordClearance(s, u.location, "status");
    if (u.currentOrder?.kind === "recon")
      for (const n of [u.location, ...neighbors(c, u.location)]) {
        const jp = occupiers(s, c, n, "jp");
        if (!jp.length) continue;
        const str = jp.reduce((a, x) => a + x.strength, 0);
        const hid = c.era === "civil" && !plaSide(c);
        s.sightings.push({
          id: uid(rng, "sg"),
          nodeId: n,
          observerId:u.id,
          band: reportedBand(s,u,n,bandFromStrength(str)),
          label: hid ? "搜索：或有一部" : plaSide(c) ? "内线已查明" : "搜索所得",
          receivedTurn: s.turn,
          observedTurn: s.turn,
          confidence: hid ? "possible" : "probable",
          source: "scout",
        });
      }
    if (c.id === "drill") continue;
    for (const n of neighbors(c, u.location)) {
      const jp = occupiers(s, c, n, "jp");
      if (!jp.length) continue;
      const p = plaSide(c) ? 0.82 : c.era === "civil" ? 0.2 : 0.55;
      if (rng.chance(p)) {
        const str = jp.reduce((a, x) => a + x.strength, 0);
        s.sightings.push({
          id: uid(rng, "sg"),
          nodeId: n,
          observerId:u.id,
          band: reportedBand(s,u,n,bandFromStrength(c.era === "civil" && !plaSide(c) ? str * 0.6 : str)),
          label: plaSide(c) ? "邻接已见" : c.era === "civil" ? "邻接疑兵" : "邻接接触",
          receivedTurn: s.turn,
          observedTurn: s.turn,
          confidence: plaSide(c) ? "probable" : "possible",
          source: "scout",
        });
      }
    }
  }
  if (!s.flags.forceCollapse) {
    for (const item of turnCombats) {
      const hasReporter = item.record.cnUnitIds.some((id) => {
        const u = s.units[id];
        return (
          !!u &&
          u.alive &&
          u.radioStatus === "normal" &&
          u.reportCoverage === "complete" &&
          u.lastKnownObservedTurn === s.turn
        );
      });
      if (!hasReporter) continue;
      const pub: PublicCombatReport = toPublicCombatReport(
        item.record,
        item.cnOwnAction,
        item.cnLossRatio,
        item.cnRetreated,
      );
      s.publicCombatReports ??= [];
      s.publicCombatReports.unshift(pub);
      if (s.publicCombatReports.length > 100) s.publicCombatReports.length = 100;
    }
  }
  if (plaSide(c) && !s.flags.c2Collapse) seedPlaInnerLine(s, c, rng);
  collectCommanderCalls(s, c, partialUnitIds);
}
function markKnown(u: UnitState, node: string, turn: number) {
  u.lastKnownNode = node;
  u.lastKnownTurn = turn;
  u.lastKnownObservedTurn=turn;u.reportCoverage="complete";
  u.lastKnownBand = bandFromStrength(u.strength);
  u.lastKnownStrength = u.strength;
  u.lastKnownCohesion = u.cohesion;
  u.lastKnownSupply = u.supply;
  u.lastKnownFatigue = u.fatigue;
  u.lastKnownAlive = u.alive;
  u.lastKnownShattered = u.shattered;
  u.lastKnownOrder = u.currentOrder ? { ...u.currentOrder } : null;
  if (u.lastMoveBlock && u.lastMoveBlock.turn === turn) {
    u.lastKnownMoveBlock = { ...u.lastMoveBlock };
  } else {
    delete u.lastKnownMoveBlock;
  }
  if (u.moveProgress) {
    u.lastKnownMoveProgress = { ...u.moveProgress };
  } else {
    delete u.lastKnownMoveProgress;
  }
}
function updateC2(s:GameState,c:CampaignDef,rng:Rng){
 const wasCollapse=!!s.flags.c2Collapse;
 const hq=c.hqNode;
 const jpAtHq=occupiers(s,c,hq,"jp").length>0;
 s.flags.hqThreatened=jpAtHq||neighbors(c,hq).some(n=>occupiers(s,c,n,"jp").length>0);
 if(jpAtHq){
  s.flags.hqFled=true;
  const def=campaignPlan(c,2);
  const evacStage=def?.stages.find(st=>st.objectiveKind==="evacuate");
  const evacFirst=evacStage?.first??(c.maxTurns+1);
  if(s.turn<evacFirst)s.flags.hqFledEarly=true;
 }
 const jpHomes=new Set(c.units.filter(t=>t.faction==="jp").map(t=>t.defaultNode));
 s.flags.hubLost=!plaSide(c)&&c.nodes.some(n=>n.rail&&n.terrain==="city"&&!c.entryNodesJp.includes(n.id)&&!jpHomes.has(n.id)&&(occupiers(s,c,n.id,"jp").length>0||!!s.flags[`jpRail:${n.id}`]));
 // Only explicit scenario events interrupt the whole radio net.
 const collapse=!!s.flags.forceCollapse;
 s.flags.c2Collapse=collapse;
 if(collapse)s.flags.everC2Collapse=true;
 let degraded=false;
 for(const t of c.units){
  if(t.faction!=="cn")continue;
  const u=s.units[t.id];
  if(!u||(!u.alive&&!u.lastKnownAlive))continue;
  const prev=u.radioStatus??(u.lostContact?"silent":"normal");
  const checked=u.radioCheckedTurn===s.turn;
  const status=radioTick(s,u);
  u.radioStatus=status;
  if(!checked||collapse&&prev!=="silent")u.radioMisses=status==="normal"?0:(u.radioMisses??0)+1;
  u.radioCheckedTurn=s.turn;
  u.lostContact=status==="silent";
  if(u.lostContact)u.contactSince??=s.turn;
  else delete u.contactSince;
  if(status!=="normal")degraded=true;
  if(prev!=="normal"&&status==="normal"){
   u.lastRecoveryTurn=s.turn;
   queueDispatch(s,{source:"radio",from:"通信营",title:"恢复联络",body:t.short+"已恢复无线电回报。",confidence:"confirmed"},rng);
  }
 }
 s.flags.c2Degraded=degraded;
 if(collapse&&!wasCollapse)queueDispatch(s,{source:"hq",from:"通信营",title:"剧本通信中断",body:"发生全局通信事件，各部暂按已收命令行动。",confidence:"confirmed"},rng);
 if(!collapse&&wasCollapse)queueDispatch(s,{source:"hq",from:"通信营",title:"司令部恢复通信",body:"通信事件结束，各部将重新回报。",confidence:"confirmed"},rng);
}
function triggerOk(s: GameState, t: CrisisTrigger): boolean {
  switch (t.kind) {
    case "turnEquals":
      return s.turn === t.turn;
    case "turnAtLeast":
      return s.turn >= t.turn;
    case "jpAt":
      return jpUnits(s, getCampaign(s.campaignId)).some(
        (u) => u.location === t.nodeId && u.alive,
      );
    case "flagTrue":
      return !!s.flags[t.flag];
    case "and":
      return t.items.every((x) => triggerOk(s, x));
  }
  return false;
}
function fireCrises(s: GameState, c: CampaignDef) {
  if (s.pendingCrisisId) return;
  for (const cr of c.crises) {
    if (s.firedCrises.includes(cr.id)) continue;
    if (!triggerOk(s, cr.trigger)) continue;
    s.pendingCrisisId = cr.id;
    s.firedCrises.push(cr.id);
    return;
  }
}
function fireEvents(s: GameState, c: CampaignDef, rng: Rng) {
  for (const ev of c.events ?? []) {
    if (s.firedCrises.includes(ev.id)) continue;
    if (!triggerOk(s, ev.trigger)) continue;
    s.firedCrises.push(ev.id);
    queueDispatch(
      s,
      {
        source: ev.dispatch.source,
        from: ev.dispatch.from,
        title: ev.dispatch.title,
        body: ev.dispatch.body,
        nodeId: ev.dispatch.nodeId,
        confidence: ev.dispatch.confidence,
      },
      rng,
    );
    if (ev.dispatch.createsSighting && ev.dispatch.nodeId)
      s.sightings.push({
        id: uid(rng, "sg"),
        nodeId: ev.dispatch.nodeId,
        band: ev.dispatch.band ?? "unknown",
        label: ev.dispatch.sightLabel ?? ev.dispatch.title,
        receivedTurn: s.turn,
        observedTurn: s.turn,
        confidence: ev.dispatch.confidence,
        source: ev.dispatch.source,
      });
  }
}
export function applyCrisisChoice(state: GameState, choiceId: string): GameState {
  const s = structuredClone(state);
  const c = getCampaign(s.campaignId);
  const rng = createRng(s.rngState);
  const cr = c.crises.find((x) => x.id === s.pendingCrisisId);
  if (!cr) {
    s.pendingCrisisId = null;
    return s;
  }
  const ch = cr.choices.find((x) => x.id === choiceId);
  if (ch) {
    for (const e of ch.effects) applyEffect(s, c, rng, e);
    s.log.push(`决断：${cr.title} → ${ch.label}`);
    (s.crisisHistory ??= []).push({turn:s.turn,crisisId:cr.id,choiceId:ch.id,title:cr.title,choice:ch.label});
  }
  s.pendingCrisisId = null;
  s.rngState = rng.state;
  return s;
}
function applyEffect(s: GameState, c: CampaignDef, rng: Rng, e: CrisisEffect) {
  if (e.type === "flag") s.flags[e.key] = e.value;
  if (e.type === "dispatch")
    queueDispatch(
      s,
      {
        source: "hq",
        from: e.from,
        title: "附报",
        body: e.body,
        nodeId: e.nodeId,
        confidence: e.confidence,
      },
      rng,
    );
  if (e.type === "cohesion") {
    const u = s.units[e.unitId];
    if (u) u.cohesion = clamp(u.cohesion + e.delta, 0, 100);
  }
  if (e.type === "strength") {
    const u = s.units[e.unitId];
    if (u) u.strength = clamp(u.strength + e.delta, 0, u.maxStrength);
  }
  if (e.type === "supply") {
    const u = s.units[e.unitId];
    if (u) u.supply = clamp(u.supply + e.delta, 0, 100);
  }
  if (e.type === "fatigue") {
    const u = s.units[e.unitId];
    if (u) u.fatigue = clamp(u.fatigue + e.delta, 0, 100);
  }
  if (e.type === "flagDelta") {
    const cur = typeof s.flags[e.key] === "number" ? (s.flags[e.key] as number) : 0;
    s.flags[e.key] = clamp(cur + e.delta, 0, 100);
  }
  if (e.type === "order") {
    const u = s.units[e.unitId];
    if (u) setInstantOrder(u, e.kind, e.targetNode ?? u.location, rng);
  }
}
function snapshot(s: GameState, c: CampaignDef, note: string) {
  s.reconstruction.push({
    turn: s.turn,
    date: c.dates[s.turn] ?? `第${s.turn}日`,
    trueJp: jpUnits(s, c).map((u) => ({
      id: u.id,
      nodeId: u.location,
      strength: Math.round(u.strength),
      shattered: u.shattered,
    })),
    believed: latestBeliefs(s),
    issued: s.lastIssued.map((x) => ({
      unitId: x.unitId,
      text: x.text,
    })),
    jpIntent: s.jpIntent,
    note,
  });
}
function latestBeliefs(s: GameState) {
  const byNode = latestSightingByNode(s);
  return [...byNode.values()]
    .filter((sg) => s.turn - sg.observedTurn <= 3)
    .map((sg) => ({
      nodeId: sg.nodeId,
      label: sg.label,
      band: sg.band,
    }));
}
export function latestSightingByNode(s: Pick<GameState, "sightings" | "clearedNodes">) {
  const byNode = new Map<string, Sighting>();
  for (const sg of s.sightings) {
    if (isSightingCleared(sg, s.clearedNodes)) continue;
    const prev = byNode.get(sg.nodeId);
    if (!prev || sg.receivedTurn >= prev.receivedTurn) byNode.set(sg.nodeId, sg);
  }
  return byNode;
}
export function emptyHinges(s: GameState, c: CampaignDef) {
  return (c.hingeNodes ?? [])
    .filter(
      (id) =>
        !cnUnits(s, c).some((u) => (u.lastKnownNode || u.location) === id),
    )
    .map((id) => ({
      id,
      name: nodeName(c, id),
      kind: "gap",
    }));
}
export function requestContact(s:GameState,unitId:string,topic:ReportTopic="status"):GameState{
  const c=getCampaign(s.campaignId),t=c.units.find(t=>t.id===unitId),u=s.units[unitId];
  if(!t||t.faction!=="cn"||!u||!(u.lastKnownAlive??u.alive)||s.outcome)return s;
  if(s.contactRequests?.some(r=>r.unitId===unitId))return s;
  const next=structuredClone(s);
  if(topic!=="clarify"&&!spendRadioOp(next,c))return s;
  (next.contactRequests??=[]).push({unitId,dueTurn:s.turn+1,topic});
  next.dispatches.unshift({id:"contact-"+s.turn+"-"+unitId,turn:s.turn,source:"hq",from:"通信营",title:"无线电呼叫",body:t.short+"："+({status:"情况报告",position:"位置核对",progress:"命令进度",clarify:"补充核对"}[topic])+"已登记，下一回合反馈。",confidence:"confirmed"});
  return next;
}
export function replyCommanderCall(s:GameState,id:string,response:CallResponse):GameState{
  const call=s.commanderCalls?.find(x=>x.id===id);if(!call||call.response||s.outcome)return s;
  const c=getCampaign(s.campaignId);
  const t=c.units.find(x=>x.id===call.unitId);
  let next=structuredClone(s);
  const nu=next.units[call.unitId];
  if(response==="clarify"){
    const pending=next.contactRequests?.find(x=>x.unitId===call.unitId);
    if(pending)pending.topic="clarify";
    else next=requestContact(next,call.unitId,"clarify");
  }else if(response==="maintain"){
    if(nu)nu.reassessTurn=s.turn+1;
    next.dispatches.unshift({id:`maintain-${s.turn}-${call.unitId}`,turn:s.turn,source:"hq",from:"参谋处",title:"已复令",body:`已令${t?.short??call.unitId}维持原任务，下一回合重新评估。`,nodeId:nu?.lastKnownNode,confidence:"confirmed"});
  }else if(response==="approve_resupply"){
    if(t&&nu&&isControllableUnit(next,c,t)){
      const kind:OrderKind=c.orderKinds.includes("resupply")?"resupply":c.orderKinds.includes("reserve")?"reserve":"hold";
      next.draftOrders[call.unitId]={kind,targetNode:nu.lastKnownNode,text:""};
    }
  }else if(response==="delegate"){
    if(t&&nu&&isControllableUnit(next,c,t))nu.delegatedUntilTurn=s.turn+2;
  }
  const r=next.commanderCalls!.find(x=>x.id===id)!;r.response=response;r.responseTurn=s.turn;
  return next;
}
export function requestAllyCoordination(s:GameState,unitId:string):GameState{
  const c=getCampaign(s.campaignId);
  const t=c.units.find(t=>t.id===unitId);
  if(!t||!isAllyTemplate(t)||s.outcome)return s;
  const allyId=t.allyId??t.id;
  const flagKey=`allyCoord:${allyId}`;
  if(s.flags[flagKey]===s.turn)return s;
  if(radioUsed(s)>=maxRadioOps(c))return s;
  const next=structuredClone(s);
  spendRadioOp(next,c);
  next.flags[flagKey]=s.turn;
  const cur=attitudeOf(next,allyId,50);
  next.flags[`ally:${allyId}:attitude`]=Math.min(100,cur+8);
  next.dispatches.unshift({id:`ally-${s.turn}-${unitId}`,turn:s.turn,source:"telegraph",from:"参谋处",title:"协同电报已发",body:`已向${t.short}发出协同电报。`,confidence:"confirmed"});
  return next;
}
function resolveContacts(s:GameState,c:CampaignDef,rng:Rng){
  const due=(s.contactRequests??[]).filter(r=>r.dueTurn<=s.turn);
  s.contactRequests=(s.contactRequests??[]).filter(r=>r.dueTurn>s.turn);
  for(const r of due){
    const u=s.units[r.unitId],t=c.units.find(t=>t.id===r.unitId);
    if(!u||!t)continue;
    // A bounded, abstract board-game fallback. A failed request reveals no hidden state.
    const success=u.alive&&!s.flags.forceCollapse;
    if(success){
      const topic=r.topic??"status";
      const coverage=u.lastKnownTurn===s.turn?(u.reportCoverage??"complete"):reportCoverage(s,u,topic);
      if(coverage==="complete")markKnown(u,u.location,s.turn);
      else{u.lastKnownObservedTurn??=u.lastKnownTurn;u.lastKnownTurn=s.turn;u.reportCoverage="partial";}
      if(coverage==="complete"&&isCombatEffective(u,t)&&occupiers(s,c,u.location,"jp").length===0)recordClearance(s,u.location,"contact");
      u.lastRecoveryTurn=s.turn;u.radioStatus="normal";u.radioMisses=0;u.lostContact=false;delete u.contactSince;
      recordFieldReport(s,createFieldReport(s,c,u,topic,coverage));
    }
    queueDispatch(s,{source:"radio",from:"通信营",title:success?"无线电回报收到":"无线电暂未回应",body:success?t.short+"已回应呼叫；"+(u.reportCoverage==="partial"?"部分记录仍待核实。":"已收到本回合汇总。"):t.short+"暂无可确认回报，可再次呼叫。",nodeId:success?u.lastKnownNode:undefined,confidence:success&&u.reportCoverage==="partial"?"possible":"confirmed"},rng);
  }
}
export function requestSitrep(s: GameState, nodeId: string): GameState {
  const next = structuredClone(s);
  if (next.sitrepQueue.includes(nodeId)) return next;
  if (!getCampaign(next.campaignId).nodes.some(n => n.id === nodeId)) return next;
  if (next.flags.forceCollapse) {
    next.dispatches.unshift({
      id: `sr-${next.turn}`,
      turn: next.turn,
      source: "telegraph",
      from: "通信营",
      title: "查询未通",
      body: "电报网已乱。点验令送不出去。",
      nodeId,
      confidence: "confirmed",
    });
    return next;
  }
  if (!spendRadioOp(next, getCampaign(next.campaignId))) return s;
  next.sitrepQueue.push(nodeId);
  next.dispatches.unshift({
    id: `sr-${next.turn}-${nodeId}`,
    turn: next.turn,
    source: "telegraph",
    from: "参谋处",
    title: "已索点验",
    body: `已向${nodeName(getCampaign(next.campaignId), nodeId)}索取报告，回报需时。`,
    nodeId,
    confidence: "confirmed",
  });
  return next;
}
function resolveSitreps(s: GameState, c: CampaignDef, rng: Rng) {
  for (const nodeId of s.sitrepQueue) {
    const hereAll = cnUnits(s,c).filter(u=>u.location===nodeId&&u.radioStatus==="normal"&&!s.flags.forceCollapse);
    const effective = hereAll.filter(u => isCombatEffective(u, templateOf(c, u.id)));
    const jp = effective.length ? occupiers(s, c, nodeId, "jp") : [];
    let body: string;
    if (effective.length > 0) {
      body = `${effective.map((u) => `${templateOf(c, u.id).short}${Math.round(u.strength)}`).join("、")}在${nodeName(c, nodeId)}。${jp.length ? "与敌接触中。" : "当面无敌。"}`;
      if (jp.length === 0) recordClearance(s, nodeId, "sitrep");
    } else if (hereAll.length > 0) {
      body = `${hereAll.map((u) => `${templateOf(c, u.id).short}（已溃）`).join("、")}在${nodeName(c, nodeId)}收容失散，无力查明当面敌情。`;
    } else {
      body = `${nodeName(c, nodeId)}本日无报。`;
    }
    queueDispatch(
      s,
      {
        source: "telegraph",
        from: "点验",
        title: `${nodeName(c, nodeId)}回报`,
        body,
        nodeId,
        confidence: effective.length ? "confirmed" : "possible",
      },
      rng,
    );
    if (jp.length)
      s.sightings.push({
        id: uid(rng, "sg"),
        nodeId,
        band: bandFromStrength(jp.reduce((a, u) => a + u.strength, 0)),
        label: "点验所见",
        receivedTurn: s.turn,
        observedTurn: s.turn,
        confidence: "probable",
        source: "telegraph",
      });
  }
  s.sitrepQueue = [];
}
function evaluate(s: GameState, c: CampaignDef): EvalScratch {
  const cn = cnUnits(s, c);
  const jp = jpUnits(s, c);
  const cnS = cn.reduce((a, u) => a + u.strength, 0);
  const cnMax = cn.reduce((a, u) => a + u.maxStrength, 0) || 1;
  const jpS = jp.reduce((a, u) => a + u.strength, 0);
  let score = 40 + (cnS / cnMax) * 20 - (jpS > 0 ? 0 : -10);
  const details = [];
  if (s.flags.everC2Collapse || s.flags.c2Collapse) {
    score -= 12;
    details.push("指挥一度中断。各部在失联中自行其是。");
  }
  if (s.flags.hqFled) {
    score -= 10;
    details.push("司令部被迫转移。");
  }
  if (
    occupiers(s, c, c.hqNode, "cn").length > 0 &&
    occupiers(s, c, c.hqNode, "jp").length === 0
  ) {
    score += 8;
    details.push(`${nodeName(c, c.hqNode)}仍在我手。`);
  }
  const scratch = {
    score,
    details,
    cnS,
    cnMax,
  };
  return s.campaignRuntime?evaluateCampaign(s,c,scratch):(getModule(c.id)?.evaluateExtra?.(s, c, scratch) ?? scratch);
}
function maybeEnd(s: GameState, c: CampaignDef) {
  // v2 multi-stage campaigns always play through their final stage; legacy saves
  // without a v2 runtime keep the module's finishEarly shortcut unchanged.
  const early = s.campaignRuntime?.version === 2 ? false : getModule(c.id)?.finishEarly?.(s, c);
  if (s.turn < c.maxTurns && !early) return;
  const scratch = evaluate(s, c);
  const rank = rankFromScore(scratch.score);
  s.outcome = {
    rank,
    title: RANK_TITLE[rank],
    body: c.historicalPlan.summary,
    details: scratch.details,
  };
}
const RANK_TITLE = {
  complete: "完胜",
  victory: "战役胜利",
  tactical: "战术成功",
  pyrrhic: "苦战保全",
  defeat: "失利",
};
function planAlliesDefault(s: GameState, c: CampaignDef, rng: Rng) {
  for (const t of c.units) {
    if (!isAllyTemplate(t) || isControllableUnit(s, c, t)) continue;
    const u = s.units[t.id];
    if (!u?.alive || u.shattered) continue;
    const att = attitudeOf(s, t.allyId ?? t.id, 50);
    if (att < 28) {
      setInstantOrder(u, "hold", u.location, rng);
      continue;
    }
    if (u.strength < u.maxStrength * 0.32 || u.cohesion < 32) {
      setInstantOrder(u, "withdraw", c.hqNode, rng);
      continue;
    }
    const gun = s.gunfireNodes.find((n) => hopCount(c, u.location, n) <= 3);
    if (gun && att >= 48) {
      setInstantOrder(u, "attack", gun, rng);
      continue;
    }
    const vital = (c.hingeNodes ?? []).find(
      (id) =>
        occupiers(s, c, id, "cn").length === 0 &&
        hopCount(c, u.location, id) <= 3,
    );
    if (vital && att >= 40) {
      setInstantOrder(u, att >= 60 ? "attack" : "move", vital, rng);
      continue;
    }
    setInstantOrder(u, "hold", u.location, rng);
  }
}
export function resolveTurn(s: GameState, immediateDeliveredIds?: Set<string>): GameState {
  const c = getCampaign(s.campaignId);
  migrateRadio(s,c);
  const rng = createRng(s.rngState);
  const phases: string[] = [];

  // ---- Phase 1: comms_arrivals ----
  phases.push("comms_arrivals");
  s.turn += 1;
  deliverDispatches(s);
  s.weather = c.weatherByTurn[s.turn] ?? s.weather;
  s.log.push(`—— ${c.dates[s.turn] ?? "第" + s.turn + "日"} ——`);
  for (const t of c.units) {
    if (!isActiveUnitTemplate(s, t)) continue;
    const u = s.units[t.id];
    // Arrive only once, and never resurrect a unit that died (strength <= 0).
    if (!u || u.alive || u.strength <= 0 || (t.arrivesTurn ?? 1) > s.turn) continue;
    let spawnNode = t.defaultNode;
    if (s.campaignRuntime?.version === 2) {
      // Deterministic candidate order: default node first, then its neighbors.
      const chosen = [t.defaultNode, ...neighbors(c, t.defaultNode)].find((n) => {
        if (isOffmap(c, n)) return false;
        return (
          occupiers(s, c, n, t.faction === "cn" ? "jp" : "cn").length === 0 &&
          occupiers(s, c, n, t.faction).length < STACK_CAP
        );
      });
      if (!chosen) continue; // no free spawn spot: stay pending, retry next turn
      spawnNode = chosen;
    }
    u.location = spawnNode;
    u.lastKnownNode = spawnNode;
    u.alive = true;
    if (t.faction === "cn") {
      markKnown(u, spawnNode, s.turn);
      u.radioStatus = "normal"; u.radioMisses = 0; u.lostContact = false; delete u.contactSince;
      queueDispatch(
        s,
        {
          source: "radio",
          from: t.commander,
          title: "到达",
          body: `${t.name}到达${nodeName(c, spawnNode)}。`,
          nodeId: spawnNode,
          confidence: "confirmed",
        },
        rng,
      );
    }
  }
  const phase1Delivered = deliverOrders(s, c, rng, "before");

  // ---- Phase 2: planning_autonomy ----
  phases.push("planning_autonomy");
  const newlyActiveIds = new Set<string>([...(immediateDeliveredIds ?? []), ...phase1Delivered]);
  updateOrderDuration(s, c, newlyActiveIds);
  const mod = getModule(c.id);
  const scripted=campaignDecisions(s,c);
  if(scripted){
    s.jpIntent="预设剧本任务（战后公开）";
    for(const d of scripted){
      const unit=s.units[d.unitId];
      if(d.status==="unavailable")continue;
      if(unit.currentOrder?.kind!==d.kind||unit.currentOrder?.targetNode!==d.targetNode)setInstantOrder(unit,d.kind,d.targetNode,rng);
    }
  }
  const pic = !scripted||mod?.planAllies?jpPicture(s,c):undefined;
  if(scripted){/* New script runner owns opponent orders. */}
  else if (mod?.planJapanese&&pic) mod.planJapanese(s, c, rng, pic);
  else if (c.id.startsWith("custom-")) {
    for (const d of genericOpponentDecisions(opponentView(s, c), c)) {
      const unit = s.units[d.unitId];
      if (d.status === "unavailable") continue;
      if (unit.currentOrder?.kind !== d.kind || unit.currentOrder?.targetNode !== d.targetNode) setInstantOrder(unit, d.kind, d.targetNode, rng);
    }
  }
  else
    for (const j of jpUnits(s, c)) setInstantOrder(j, "hold", j.location, rng);
  if (mod?.planAllies&&pic) mod.planAllies(s, c, rng, pic);
  else planAlliesDefault(s, c, rng);
  applySubordinateAutonomy(s, c, rng);

  // ---- Phase 3: movement ----
  phases.push("movement");
  s.gunfireNodes = [];
  for (const u of Object.values(s.units) as UnitState[]) u.inContact = false;
  const movedThisTurn = new Set<string>();
  moveUnits(s, c, rng, movedThisTurn);

  // ---- Phase 4: combat ----
  phases.push("combat");
  const turnCombats = resolveCombats(s, c, rng, movedThisTurn);

  // ---- Phase 5: logistics_delayed_orders ----
  phases.push("logistics_delayed_orders");
  updateSupply(s, c);
  applyResupply(s, c);
  updateC2(s, c, rng);
  const delayedArrivals = deliverOrders(s, c, rng, "through").size;

  // ---- Phase 6: intel_stage ----
  phases.push("intel_stage");
  generateIntel(s, c, rng, turnCombats);
  if (!s.flags.c2Collapse) resolveSitreps(s, c, rng);
  resolveContacts(s,c,rng);
  s.flags.c2Degraded=c.units.some(t=>t.faction==="cn"&&s.units[t.id]?.lastKnownAlive&&s.units[t.id].radioStatus!=="normal");
  fireEvents(s, c, rng);
  // Only the tutorial instructor may grade orders against the actual board.
  const lesson = c.id === "drill" ? mod?.staffHint?.(s, c, rng) : null;
  if (lesson) {
    s.staffEstimate = { ...lesson, confidence: "confirmed" };
  } else {
    const hint=staffReport(commanderView(s,c),"chief",c);
    s.staffEstimate={text:hint.summary,suggested:hint.details.join("；"),confidence:"probable"};
  }
  snapshot(s, c, s.flags.c2Collapse ? "指挥中断中。" : s.jpIntent);
  fireCrises(s, c);
  recordCampaignRound(s,c,scripted??[]);
  maybeEnd(s, c);
  s.lastTurnTrace = {
    turn: s.turn,
    phases,
    immediateOrders: immediateDeliveredIds?.size ?? 0,
    delayedArrivals,
    combats: s.gunfireNodes.length,
    calls: (s.commanderCalls ?? []).length,
  };
  s.rngState = rng.state;
  return s;
}

function seedPlaInnerLine(s: GameState, c: CampaignDef, rng: Rng) {
  const seen = new Set<string>();
  for (const u of playerUnits(s, c)) {
    if (!isCombatEffective(u, templateOf(c, u.id)) || u.lostContact) continue;
    seen.add(u.location);
    for (const n of neighbors(c, u.location)) {
      seen.add(n);
      for (const n2 of neighbors(c, n)) seen.add(n2);
    }
  }
  for (const j of jpUnits(s, c)) {
    if (!isCombatEffective(j, templateOf(c, j.id)) || !seen.has(j.location)) continue;
    s.sightings.push({
      id: uid(rng, "sg"),
      nodeId: j.location,
      band: bandFromStrength(j.strength),
      label: "内线",
      receivedTurn: s.turn,
      observedTurn: s.turn,
      confidence: "probable",
      source: "scout",
    });
  }
}

function seedPlaGarrisons(s: GameState, c: CampaignDef, rng: Rng) {
  for (const t of c.units) {
    if (t.faction !== "jp") continue;
    const u = s.units[t.id];
    if (!isCombatEffective(u, t)) continue;
    s.sightings.push({
      id: uid(rng, "sg"),
      nodeId: u.location,
      band: bandFromStrength(u.strength),
      label: `${t.short}驻地`,
      receivedTurn: 1,
      observedTurn: 1,
      confidence: "probable",
      source: "prisoner",
    });
  }
}

export function plaSide(c: CampaignDef) {
  return c.side === "pla";
}
export function nearRout(u: UnitState) {
  return u.cohesion < 32 || u.strength < u.maxStrength * 0.32;
}
export function orderDelayTurns(s: GameState, c: CampaignDef, unitId: string) {
  return computeDelay(s, c, unitId);
}
export function canRequestSitrep(s: GameState) {
  return !s.flags.c2Collapse;
}
export { STACK_CAP };
export { legalOrderNodes };
