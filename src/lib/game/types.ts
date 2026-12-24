import type { ScenarioSpec } from "./workshop";
import type { CareerState } from "./career";

export type Faction = "cn" | "jp";
export type Control = "player" | "ally" | "enemy";
export type Terrain = "town" | "city" | "village" | "mountain" | "pass" | "valley" | "river" | "plain" | "rail";
export type EdgeKind = "road" | "rail" | "trail" | "river";
export type OrderKind = "hold" | "move" | "attack" | "recon" | "ambush" | "withdraw" | "reserve" | "cutline" | "resupply";
export type MoveBlockReason =
  | "contact"
  | "zoc"
  | "stack"
  | "weather"
  | "in_transit"
  | "shattered"
  | "redirected"
  | "no_path";

export interface MoveBlock {
  turn: number;
  orderId: string;
  reason: MoveBlockReason;
  attemptedTarget?: string;
}
export type Phase = "home" | "briefing" | "deploy" | "command" | "resolving" | "crisis" | "debrief";
export type StrengthBand = "unknown" | "remnant" | "detachment" | "battalion" | "regiment" | "main" | "heavy";
export type Confidence = "confirmed" | "probable" | "possible" | "rumor";
export type Source = "radio" | "courier" | "telegraph" | "scout" | "civilian" | "prisoner" | "gunfire" | "hq" | "aerial";
export type Weather = "clear" | "overcast" | "rain" | "mud";
export type StaffBias = "cautious" | "aggressive" | "balanced";
export type CommanderStyle = "steady" | "proactive" | "obedient" | "independent";
export type OrderStance = "strict" | "flexible";

export interface MapNode {
  id: string;
  name: string;
  x: number;
  y: number;
  terrain: Terrain;
  rail?: boolean;
  hq?: boolean;
  offmap?: boolean;
  fort?: boolean;
  coastal?: boolean;
}

export interface MapEdge {
  from: string;
  to: string;
  kind: EdgeKind;
  cost: number;
}

export interface MapArt {
  viewBox: string;
  rivers: { d: string; width: number }[];
  hills: { cx: number; cy: number; rx: number; ry: number }[];
  rails: { d: string }[];
  notes: { x: number; y: number; text: string }[];
  sea?: { d: string }[];
  shore?: { d: string }[];
  urban?: { d: string }[];
  railLine?: { x: number; y: number }[];
  captions?: { x: number; y: number; text: string; onWater?: boolean }[];
  sheet?: { x: number; y: number; title: string; sub: string };
}

export interface UnitTemplate {
  id: string;
  name: string;
  short: string;
  faction: Faction;
  commander: string;
  strength: number;
  quality: number;
  cohesion: number;
  defaultNode: string;
  deployNodes: string[];
  tags: string[];
  control?: Control;
  allyId?: string;
  arrivesTurn?: number;
  v2Only?: boolean;
  v2Controllable?: boolean;
  commanderStyle?: CommanderStyle;
}

/** Reusable, declarative campaign rule toggles shared by historical & workshop scenarios. */
export interface CampaignRules {
  coastalSupport?: boolean;
  encirclementBonus?: boolean;
  besiegedSupply?: boolean;
  radioQuota?: number;
}

export interface AllyDef {
  id: string;
  commander: string;
  formation: string;
  doctrine: string;
  defaultAttitude: number;
}

export interface WatchSector {
  id: string;
  name: string;
  nodes: string[];
  vital?: string[];
  warn?: string;
}

export type CampaignMode = "historical" | "variant";
export interface Deployment {
  campaignMode?: CampaignMode;
  locations: Record<string, string>;
  reconPosts: string[];
  fortNodes: string[];
}

export type CrisisTrigger =
  | { kind: "turnEquals"; turn: number }
  | { kind: "turnAtLeast"; turn: number }
  | { kind: "jpAt"; nodeId: string }
  | { kind: "flagTrue"; flag: string }
  | { kind: "and"; items: CrisisTrigger[] };

export type CrisisEffect =
  | { type: "order"; unitId: string; kind: OrderKind; targetNode?: string; instant?: boolean }
  | { type: "flag"; key: string; value: boolean | number }
  | { type: "dispatch"; from: string; body: string; nodeId?: string; confidence: Confidence }
  | { type: "cohesion"; unitId: string; delta: number }
  | { type: "strength"; unitId: string; delta: number }
  | { type: "supply"; unitId: string; delta: number }
  | { type: "fatigue"; unitId: string; delta: number }
  | { type: "flagDelta"; key: string; delta: number };

export interface CrisisChoice {
  id: string;
  label: string;
  staffNote?: string;
  effects: CrisisEffect[];
}

export interface CrisisDef {
  id: string;
  title: string;
  from: string;
  body: string;
  trigger: CrisisTrigger;
  choices: CrisisChoice[];
}

export interface CampaignEvent {
  id: string;
  trigger: CrisisTrigger;
  dispatch: {
    source: Source;
    from: string;
    title: string;
    body: string;
    nodeId?: string;
    confidence: Confidence;
    createsSighting?: boolean;
    band?: StrengthBand;
    sightLabel?: string;
  };
}

export interface HistoricalPlan {
  title: string;
  summary: string;
  beats: { id: string; title: string; body: string; flag?: string }[];
}

export interface OpeningDispatch {
  source: Source;
  from: string;
  title: string;
  body: string;
  nodeId?: string;
  confidence: Confidence;
  createsSighting?: boolean;
  band?: StrengthBand;
  sightLabel?: string;
}

export interface CampaignDef {
  id: string;
  title: string;
  year: string;
  datesLabel: string;
  commander: string;
  commanderRole: string;
  opponent: string;
  difficulty: 1 | 2 | 3;
  fog: 1 | 2 | 3;
  summary: string;
  briefing: string[];
  doctrine: string[];
  objectives: { primary: string; secondary: string; fail: string };
  hqNode: string;
  entryNodesJp: string[];
  dates: Record<number, string>;
  weatherByTurn: Record<number, Weather>;
  maxTurns: number;
  nodes: MapNode[];
  edges: MapEdge[];
  art: MapArt;
  units: UnitTemplate[];
  crises: CrisisDef[];
  events?: CampaignEvent[];
  staffBias: StaffBias;
  openingDispatches: OpeningDispatch[];
  tutorial?: string[];
  orderKinds: OrderKind[];
  historicalPlan: HistoricalPlan;
  allies?: AllyDef[];
  hingeNodes?: string[];
  watchSectors?: WatchSector[];
  era?: "resistance" | "civil";
  foeLabel?: string;
  side?: "kmt" | "pla";
  rules?: CampaignRules;
  campaignPlan?: import("./campaign-plan").CampaignPlanDef;
}

export interface ActiveOrder {
  id: string;
  kind: OrderKind;
  targetNode?: string;
  issuedTurn: number;
  arriveTurn: number;
  arrived: boolean;
  text: string;
  stance?: OrderStance;
}

export interface MoveProgress {
  from: string;
  to: string;
  targetNode: string;
  kind: OrderKind;
  spent: number;
  required: number;
  startedTurn: number;
}

export interface DraftOrder {
  kind: OrderKind;
  targetNode?: string;
  text: string;
  stance?: OrderStance;
}

export interface UnitState {
  id: string;
  alive: boolean;
  location: string;
  prevLocation?: string;
  strength: number;
  maxStrength: number;
  cohesion: number;
  supply: number;
  fatigue: number;
  shattered: boolean;
  currentOrder: ActiveOrder | null;
  orderQueue: ActiveOrder[];
  lastKnownNode: string;
  lastKnownTurn: number;
  lastKnownObservedTurn?: number;
  reportCoverage?: "complete" | "partial";
  lastKnownBand: StrengthBand;
  lastKnownStrength: number;
  lastKnownCohesion: number;
  lastKnownSupply: number;
  lastKnownFatigue: number;
  lastKnownAlive?: boolean;
  lastKnownShattered?: boolean;
  lastKnownOrder?: ActiveOrder | null;
  lastMoveBlock?: MoveBlock;
  lastKnownMoveBlock?: MoveBlock;
  moveProgress?: MoveProgress;
  lastKnownMoveProgress?: MoveProgress;
  lostContact: boolean;
  radioStatus?: "normal" | "delayed" | "silent";
  radioMisses?: number;
  radioCheckedTurn?: number;
  contactSince?: number;
  lastRecoveryTurn?: number;
  inContact: boolean;
  orderDurationTurns?: number;
  delegatedUntilTurn?: number;
  reassessTurn?: number;
  controllable?: boolean;
}

export type ReportTopic="status"|"position"|"progress"|"clarify";
export interface FieldReport {
 id:string;unitId:string;source:string;receivedTurn:number;observedTurn:number;
 topic:ReportTopic;coverage:"complete"|"partial";nodeId:string;summary:string;
 progress:"none"|"received"|"inProgress"|"unconfirmed"|"reportedComplete";
}
export type CommanderCallKind = "fatigue" | "pressure" | "supply" | "report";
export type CallResponse = "maintain" | "approve_resupply" | "delegate" | "clarify" | "acknowledge";
export interface CommanderCall {
 id:string;unitId:string;turn:number;body:string;
 kind?:CommanderCallKind;staffNote?:string;
 response?:CallResponse;responseTurn?:number;
}
export interface OrderRecord {
  id: string;
  unitId: string;
  kind: OrderKind;
  text: string;
  issuedTurn: number;
  status: "sent" | "received" | "lost" | "superseded" | "completed";
  completedTurn?:number;
  receivedTurn?: number;
}

export interface Dispatch {
  id: string;
  turn: number;
  source: Source;
  from: string;
  title: string;
  body: string;
  nodeId?: string;
  confidence: Confidence;
  isMisleading?: boolean;
  observedTurn?: number;
  sentTurn?:number;
  deliveryTurn?:number;
  orderId?:string;
  receipt?: "received" | "lost" | "superseded";
}

export interface Sighting {
  id: string;
  observerId?: string;
  nodeId: string;
  band: StrengthBand;
  label: string;
  receivedTurn: number;
  observedTurn: number;
  confidence: Confidence;
  source: Source;
}

export interface ClearanceReport {
  observedTurn: number;
  receivedTurn: number;
  source: "status" | "sitrep" | "contact";
}

export type StaffRole = "chief" | "intelligence" | "communications" | "records";
export interface CommanderNote {
  turn: number;
  text: string;
}
export type MapMarkKind = "counter" | "unknown" | "area" | "arrow" | "focus" | "text" | "line";
export type MapMarkSide = "friendly" | "enemy" | "neutral";
export interface MapPoint { x:number; y:number }
export interface MapMark { id:string; kind:MapMarkKind; side:MapMarkSide; label:string; a:MapPoint; b?:MapPoint; createdTurn:number; updatedTurn:number }
export interface DecisionFrame {
  mapMarks?: MapMark[];
  clearedNodes?: Record<string, ClearanceReport>;
  turn: number;
  date: string;
  trueUnits: {id:string; nodeId:string; strength:number; faction:Faction}[];
  knownUnits: {id:string; nodeId:string; strength:number; lastKnownTurn:number; observedTurn?:number}[];
  sightings: Sighting[];
  dispatches: Dispatch[];
  orders: {unitId:string; kind:OrderKind; targetNode?:string; text:string}[];
  note?: string;
  fieldReports?: FieldReport[];
  commanderCalls?: CommanderCall[];
}
export interface CrisisRecord {
  turn:number;
  crisisId:string;
  choiceId:string;
  title:string;
  choice:string;
}

export interface ReconstructionFrame {
  turn: number;
  date: string;
  trueJp: { id: string; nodeId: string; strength: number; shattered: boolean }[];
  believed: { nodeId: string; label: string; band: StrengthBand }[];
  issued: { unitId: string; text: string }[];
  jpIntent: string;
  note: string;
}

export interface Outcome {
  rank: "complete" | "victory" | "tactical" | "pyrrhic" | "defeat";
  title: string;
  body: string;
  details: string[];
}

export interface StaffEstimate {
  text: string;
  suggested: string;
  confidence: Confidence;
}

export interface GameState {
  campaignRuntime?: import("./campaign-runtime").CampaignRuntime;
  mapMarks?: MapMark[];
  clearedNodes?: Record<string, ClearanceReport>;
  campaignId: string;
  seed: number;
  rngState: number;
  turn: number;
  weather: Weather;
  units: Record<string, UnitState>;
  flags: Record<string, boolean | number>;
  reconPosts: string[];
  fortNodes: string[];
  draftOrders: Record<string, DraftOrder>;
  draftFocus: { kind: "pressure" | "recon"; unitId?: string; nodeId?: string } | null;
  dispatches: Dispatch[];
  pendingDispatches: Dispatch[];
  sightings: Sighting[];
  staffEstimate: StaffEstimate | null;
  firedCrises: string[];
  pendingCrisisId: string | null;
  reconstruction: ReconstructionFrame[];
  gunfireNodes: string[];
  outcome: Outcome | null;
  log: string[];
  jpIntent: string;
  lastIssued: { unitId: string; kind: OrderKind; text: string }[];
  deployment: Deployment;
  lastHeardByNode: Record<string, number>;
  sitrepQueue: string[];
  contactRequests?: {unitId:string;dueTurn:number;topic?:ReportTopic}[];
  fieldReports?: FieldReport[];
  commanderCalls?: CommanderCall[];
  orderHistory?: OrderRecord[];
  annotations?: Record<string, string>;
  pinnedDispatchIds?: string[];
  commanderNotes?: CommanderNote[];
  decisionFrames?: DecisionFrame[];
  crisisHistory?: CrisisRecord[];
  combatLogs?: CombatRecord[];
  publicCombatReports?: PublicCombatReport[];
  career?: CareerState;
  radioOps?: { turn: number; used: number };
  /** Optional, read-only turn trace for engine tests & post-debrief debugging.
   * Never projected into CommanderView; ignored by save validation. */
  lastTurnTrace?: {
    turn: number;
    phases: string[];
    immediateOrders: number;
    delayedArrivals: number;
    combats: number;
    calls: number;
  };
}

export type CombatMode = "assault" | "meeting" | "sustained";
export type CombatOddsColumn = "1:3" | "1:2" | "1:1" | "2:1" | "3:1" | "4:1+";
export type CombatResultCode = "AR" | "CA" | "EX" | "DR" | "DE";

export interface CombatDrm {
  label: string;
  value: number;
  /** True only when the modifier is observable from the CN player's public info (terrain, known fort, own hold/river/ambush). */
  publicObservable?: boolean;
}

export interface CombatRecord {
  turn: number;
  nodeId: string;
  terrain: Terrain;
  mode: CombatMode;
  attackerFaction: Faction;
  odds: CombatOddsColumn;
  dice: [number, number];
  rawRoll: number;
  drms: CombatDrm[];
  totalDrm: number;
  modifiedRoll: number;
  resultCode: CombatResultCode;
  attLossTotal: number;
  defLossTotal: number;
  retreatedIds: string[];
  cnUnitIds: string[];
  jpUnitIds: string[];
}

export interface PublicCombatReport {
  turn: number;
  nodeId: string;
  observedTurn: number;
  terrain: Terrain;
  ownAction: "attack" | "defend" | "meeting";
  dice: [number, number];
  observableMods: { label: string; value: number }[];
  assessment: "favorable" | "contested" | "unfavorable";
  ownLossBand: "light" | "moderate" | "heavy";
  ownRetreated: boolean;
}

export interface EvalScratch {
  score: number;
  details: string[];
  cnS: number;
  cnMax: number;
}

export interface SaveBlob {
  version: number;
  phase: Phase;
  campaignId: string | null;
  state: GameState | null;
  selectedUnitId: string | null;
  selectedNodeId: string | null;
  savedAt: number;
  deployment?: Deployment | null;
  scenario?: ScenarioSpec;
}
