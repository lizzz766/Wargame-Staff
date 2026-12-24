import type {
  CampaignDef,
  CampaignRules,
  CommanderStyle,
  EdgeKind,
  MapEdge,
  MapNode,
  Terrain,
  UnitTemplate,
  Weather,
} from "./types";
import type {
  CampaignPlanDef,
  CampaignSector,
  CampaignStage,
  ScriptPlan,
} from "./campaign-plan";
import { validateCampaignPlan } from "./campaign-plan";
import { createRng } from "./rng";
import { STACK_CAP } from "./roster";

const TERRAINS = new Set(["town", "city", "village", "mountain", "pass", "valley", "river", "plain", "rail"]);
const EDGE_KINDS = new Set(["road", "rail", "trail"]);
const STYLES = new Set(["steady", "proactive", "obedient", "independent"]);
const CONTROLS = new Set(["player", "ally"]);
const RESERVED = new Set(["constructor", "prototype", "__proto__"]);

export type WorkshopEdgeKind = "road" | "rail" | "trail";

export interface WorkshopNodeSpec {
  id: string;
  name: string;
  x: number;
  y: number;
  terrain?: Terrain;
  coastal?: boolean;
  fort?: boolean;
}
export interface WorkshopEdgeSpec {
  from: string;
  to: string;
  kind?: WorkshopEdgeKind;
  cost?: 1 | 2;
}
export interface WorkshopUnitSpec {
  id: string;
  name: string;
  short: string;
  faction: "cn" | "jp";
  control?: "player" | "ally";
  commander: string;
  arrivesTurn?: number;
  defaultNode: string;
  strength: number;
  quality: number;
  cohesion: number;
  commanderStyle?: CommanderStyle;
}
export interface ScenarioEventSpec {
  turn: number;
  title: string;
  body: string;
}

export interface ScenarioSpec {
  version: 1 | 2;
  title: string;
  summary: string;
  turns: number;
  seed: number;
  nodes: WorkshopNodeSpec[];
  edges: WorkshopEdgeSpec[];
  events: ScenarioEventSpec[];
  character?: { name: string; bio: string };
  decision?: { title: string; body: string; yes: string; no: string };
  // v2 declarative fields (all optional).
  units?: WorkshopUnitSpec[];
  stages?: CampaignStage[];
  plans?: ScriptPlan[];
  sectors?: CampaignSector[];
  rules?: CampaignRules;
}

const plain = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown, max: number): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= max;
const integer = (x: unknown, min: number, max: number): x is number => typeof x === "number" && Number.isInteger(x) && x >= min && x <= max;
const num = (x: unknown, min: number, max: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;

/** FNV-1a over the already-normalized spec; the single source of a custom id. */
function hashScenario(spec: ScenarioSpec): string {
  let h = 2166136261;
  for (const ch of JSON.stringify(spec)) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  }
  return "custom-" + (h >>> 0).toString(16).padStart(8, "0");
}

export function scenarioId(spec: ScenarioSpec): string {
  const normalized = validateScenario(spec);
  if (!normalized.spec) throw Error(normalized.errors.join("；"));
  return hashScenario(normalized.spec);
}

export function validateScenario(raw: unknown): { spec: ScenarioSpec | null; errors: string[] } {
  const errors: string[] = [];
  if (!plain(raw)) return { spec: null, errors: ["必须为 JSON 对象。"] };
  const version = raw.version;
  if (version !== 1 && version !== 2) errors.push("版本必须为 1 或 2。");
  if (!str(raw.title, 80) || !str(raw.summary, 600)) errors.push("标题或简介不合法。");
  if (!integer(raw.turns, 3, 20) || !integer(raw.seed, 1, 4294967295)) errors.push("回合数须为 3–20，种子须为正 32 位整数。");
  const nodes = raw.nodes, edges = raw.edges, events = raw.events;
  if (!Array.isArray(nodes) || nodes.length < 3 || nodes.length > 30) errors.push("地点数量须为 3–30。");
  if (!Array.isArray(edges) || edges.length < 2 || edges.length > 90) errors.push("连线数量须为 2–90。");
  if (!Array.isArray(events) || events.length > 30) errors.push("事件数量最多 30。");
  const ids = new Set<string>();
  if (Array.isArray(nodes)) for (const n of nodes) {
    if (!plain(n) || !str(n.id, 24) || !/^[a-z][a-z0-9_-]*$/.test(n.id) || RESERVED.has(n.id) || ids.has(n.id) || !str(n.name, 32) || !integer(n.x, 40, 960) || !integer(n.y, 60, 580)) { errors.push("地点 ID、名称、坐标重复或无效。"); continue; }
    ids.add(n.id);
  }
  const links = new Set<string>(), adj = new Map([...ids].map((id) => [id, [] as string[]]));
  if (Array.isArray(edges)) for (const x of edges) {
    if (!plain(x) || typeof x.from !== "string" || typeof x.to !== "string" || !ids.has(x.from) || !ids.has(x.to) || x.from === x.to) { errors.push("连线端点无效。"); continue; }
    const key = [x.from, x.to].sort().join(":"); if (links.has(key)) { errors.push("重复连线。"); continue; }
    links.add(key); adj.get(x.from)!.push(x.to); adj.get(x.to)!.push(x.from);
  }
  const first = [...ids][0];
  if (first) { const seen = new Set([first]), q = [first]; for (let i = 0; i < q.length; i++) for (const n of adj.get(q[i]) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); } if (seen.size !== ids.size) errors.push("所有地点必须连通。"); }
  if (Array.isArray(events)) for (const ev of events) if (!plain(ev) || !integer(ev.turn, 2, Number(raw.turns)) || !str(ev.title, 80) || !str(ev.body, 500)) errors.push("事件日期或文本无效。");
  if (raw.character !== undefined && (!plain(raw.character) || !str(raw.character.name, 32) || !str(raw.character.bio, 300))) errors.push("人物姓名或背景无效。");
  if (raw.decision !== undefined && (!plain(raw.decision) || !str(raw.decision.title, 80) || !str(raw.decision.body, 500) || !str(raw.decision.yes, 80) || !str(raw.decision.no, 80))) errors.push("剧情决断文字无效。");

  // ---- v2 declarative fields ----
  const turns = Number(raw.turns);
  const home = nodes && nodes.length ? (nodes[0] as { id?: unknown })?.id as string : undefined;
  let v2 = false;
  if (version === 2) {
    v2 = true;
    if (Array.isArray(nodes)) for (const n of nodes) {
      if (!plain(n)) continue;
      if (n.terrain !== undefined && !TERRAINS.has(n.terrain)) errors.push("地点地形无效。");
      if (n.coastal !== undefined && typeof n.coastal !== "boolean") errors.push("沿海标记无效。");
      if (n.fort !== undefined && typeof n.fort !== "boolean") errors.push("工事标记无效。");
    }
    if (Array.isArray(edges)) for (const e of edges) {
      if (!plain(e)) continue;
      if (e.kind !== undefined && !EDGE_KINDS.has(e.kind)) errors.push("连线类型无效。");
      if (e.cost !== undefined && !integer(e.cost, 1, 2)) errors.push("连线通行成本须为 1 或 2。");
    }
    if (raw.rules !== undefined) {
      const r = raw.rules;
      if (!plain(r)) errors.push("规则无效。");
      else {
        for (const k of ["coastalSupport", "encirclementBonus", "besiegedSupply"]) if (r[k] !== undefined && typeof r[k] !== "boolean") errors.push("规则开关无效。");
        if (r.radioQuota !== undefined && !integer(r.radioQuota, 1, 6)) errors.push("无线电配额须为 1–6 整数。");
      }
    }
    const unitIds = new Set<string>();
    if (raw.units !== undefined) validateUnits(raw.units, turns, home, ids, unitIds, errors);
    if (raw.stages !== undefined) validateStages(raw.stages, turns, ids, unitIds, raw.units !== undefined, errors);
    if (raw.plans !== undefined) validatePlans(raw.plans, turns, ids, errors);
    if (raw.sectors !== undefined) validateSectors(raw.sectors, ids, errors);
  }

  if (errors.length) return { spec: null, errors: [...new Set(errors)] };

  if (!v2) {
    // ---- v1: byte-identical normalization preserved ----
    const s = raw as unknown as ScenarioSpec;
    return {
      spec: {
        version: 1, title: s.title.trim(), summary: s.summary.trim(), turns: s.turns, seed: s.seed,
        nodes: s.nodes.map((n) => ({ id: n.id, name: n.name, x: n.x, y: n.y })),
        edges: s.edges.map((e) => ({ from: e.from, to: e.to })),
        events: s.events.map((e) => ({ turn: e.turn, title: e.title, body: e.body })),
        ...(s.character ? { character: { name: s.character.name, bio: s.character.bio } } : {}),
        ...(s.decision ? { decision: { title: s.decision.title, body: s.decision.body, yes: s.decision.yes, no: s.decision.no } } : {}),
      },
      errors: [],
    };
  }

  // ---- v2: normalize + auto-fill + attach & validate the campaign plan ----
  const normalized: ScenarioSpec = {
    version: 2,
    title: (raw.title as string).trim(),
    summary: (raw.summary as string).trim(),
    turns,
    seed: raw.seed as number,
    nodes: (raw.nodes as WorkshopNodeSpec[]).map((n, i) => ({ id: n.id, name: n.name, x: n.x, y: n.y, terrain: n.terrain ?? (i === 0 ? "village" : "plain"), coastal: !!n.coastal, fort: !!n.fort })),
    edges: (raw.edges as WorkshopEdgeSpec[]).map((e) => ({ from: e.from, to: e.to, kind: e.kind ?? "road", ...(e.cost === 2 ? { cost: 2 as const } : {}) })),
    events: (raw.events as ScenarioEventSpec[]).map((e) => ({ turn: e.turn, title: e.title, body: e.body })),
    ...(raw.character ? { character: { name: (raw.character as { name: string }).name, bio: (raw.character as { bio: string }).bio } } : {}),
    ...(raw.decision ? { decision: { title: (raw.decision as { title: string }).title, body: (raw.decision as { body: string }).body, yes: (raw.decision as { yes: string }).yes, no: (raw.decision as { no: string }).no } } : {}),
  };
  const units = raw.units !== undefined ? (raw.units as WorkshopUnitSpec[]).map(normalizeUnit) : undefined;
  let stages = raw.stages !== undefined ? (raw.stages as CampaignStage[]).map(normalizeStage) : undefined;
  const plans = raw.plans !== undefined ? (raw.plans as ScriptPlan[]).map(normalizePlan) : undefined;
  let sectors = raw.sectors !== undefined ? (raw.sectors as CampaignSector[]).map(normalizeSector) : undefined;
  const rules = raw.rules !== undefined ? normalizeRules(raw.rules as CampaignRules) : undefined;
  if (units) normalized.units = units;
  if (stages) normalized.stages = stages;
  if (plans) normalized.plans = plans;
  if (sectors) normalized.sectors = sectors;
  if (rules) normalized.rules = rules;

  if (plans && plans.length) {
    // Safe defaults so a plans-bearing scenario always enters CampaignRuntime v2.
    if (!stages || !stages.length) {
      stages = [{ id: "opening", title: "初始阶段", first: 1, goal: "守住司令部", objectiveKind: "hold", objectiveNodes: [home as string] }];
      normalized.stages = stages;
    }
    if (!sectors || !sectors.length) {
      sectors = [{ id: "all", title: "全图", nodes: normalized.nodes.map((n) => n.id) }];
      normalized.sectors = sectors;
    }
    const campaign = buildScenarioUnchecked(normalized);
    const planDef: CampaignPlanDef = {
      campaignId: campaign.id,
      stages,
      plans,
      objectiveNodes: stages[0].objectiveNodes ?? [home as string],
      sectors,
      rules: campaign.rules,
    };
    for (const e of validateCampaignPlan(planDef, campaign, 2)) errors.push(e);
    if (errors.length) return { spec: null, errors: [...new Set(errors)] };
  }
  return { spec: normalized, errors: [] };
}

function validateUnits(raw: unknown, turns: number, home: string | undefined, nodeIds: Set<string>, unitIds: Set<string>, errors: string[]) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 16) { errors.push("部队数量须为 2–16。"); return; }
  for (const u of raw) {
    if (!plain(u)) { errors.push("部队条目无效。"); continue; }
    const ok =
      str(u.id, 24) && /^[a-z][a-z0-9_-]*$/.test(u.id as string) && !RESERVED.has(u.id as string) && !unitIds.has(u.id as string) &&
      str(u.name, 32) && str(u.short, 24) && (u.faction === "cn" || u.faction === "jp") && str(u.commander, 32) &&
      (u.control === undefined || CONTROLS.has(u.control as string)) &&
      typeof u.defaultNode === "string" && nodeIds.has(u.defaultNode) &&
      integer(u.arrivesTurn ?? 1, 1, turns) && num(u.strength, 15, 90) && num(u.quality, 0.7, 1.5) && num(u.cohesion, 50, 100) &&
      (u.commanderStyle === undefined || STYLES.has(u.commanderStyle as string));
    if (!ok) { errors.push("部队 ID、名称、阵营或属性无效。"); continue; }
    unitIds.add(u.id as string);
  }
  const hasT1CnPlayer = raw.some((u) => plain(u) && u.faction === "cn" && u.control !== "ally" && (u.arrivesTurn ?? 1) <= 1);
  const hasJp = raw.some((u) => plain(u) && u.faction === "jp");
  if (!hasT1CnPlayer) errors.push("至少需要一支第一回合可直辖的 cn 部队。");
  if (!hasJp) errors.push("至少需要一支 jp 部队。");
  if (home && raw.some((u) => plain(u) && u.faction === "jp" && (u.arrivesTurn ?? 1) <= 1 && u.defaultNode === home)) errors.push("第一回合敌军不能占据司令部地点。");
  const stack = new Map<string, number>();
  for (const u of raw) {
    if (!plain(u) || (u.arrivesTurn ?? 1) > 1 || typeof u.defaultNode !== "string") continue;
    const key = `${u.faction}:${u.defaultNode}`;
    stack.set(key, (stack.get(key) ?? 0) + 1);
  }
  for (const [key, count] of stack) if (count > STACK_CAP) errors.push(`同格同阵营初始部队超过 ${STACK_CAP} 支（${key}）。`);
}

function validateStages(raw: unknown, turns: number, nodeIds: Set<string>, unitIds: Set<string>, hasUnits: boolean, errors: string[]) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 6) { errors.push("阶段数量须为 1–6。"); return; }
  const ids = new Set<string>();
  let prev = 0;
  raw.forEach((s, i) => {
    if (!plain(s) || !str(s.id, 24) || ids.has(s.id as string) || !str(s.title, 60) || !integer(s.first, 1, turns) || !str(s.goal, 200)) { errors.push("阶段字段无效。"); return; }
    ids.add(s.id as string);
    if (i === 0 && s.first !== 1) errors.push("首个阶段须从第 1 回合开始。");
    if (i > 0 && (s.first as number) <= prev) errors.push("阶段起始回合须递增。");
    prev = s.first as number;
    if (s.objectiveKind !== undefined && !["hold", "evacuate", "survive"].includes(s.objectiveKind as string)) errors.push("阶段目标类型无效。");
    if (s.objectiveNodes !== undefined && (!Array.isArray(s.objectiveNodes) || s.objectiveNodes.some((n) => !nodeIds.has(n)))) errors.push("阶段目标地点无效。");
    if (s.rearguardNodes !== undefined && (!Array.isArray(s.rearguardNodes) || s.rearguardNodes.some((n) => !nodeIds.has(n)))) errors.push("后卫地点无效。");
    const knownUnitIds = hasUnits ? unitIds : new Set<string>(["cn-a", "cn-b", "jp-a"]);
    for (const key of ["evacUnitIds", "keyUnitIds", "rearguardUnitIds"] as const) {
      const arr = s[key];
      if (arr !== undefined && (!Array.isArray(arr) || arr.some((id) => !knownUnitIds.has(id)))) errors.push("阶段编制 ID 无效。");
    }
  });
}

function validatePlans(raw: unknown, turns: number, nodeIds: Set<string>, errors: string[]) {
  if (!Array.isArray(raw) || raw.length > 3) { errors.push("AI 计划数量须为 0–3。"); return; }
  const ids = new Set<string>();
  for (const p of raw) {
    if (!plain(p) || !str(p.id, 24) || ids.has(p.id as string) || !str(p.title, 60) || !Array.isArray(p.tasks)) { errors.push("AI 计划字段无效。"); continue; }
    ids.add(p.id as string);
    for (const t of p.tasks) {
      if (!plain(t) || !str(t.id, 24) || !str(t.unitId, 24) || !integer(t.from, 1, turns) || !["hold", "move", "attack"].includes(t.kind as string)) { errors.push("AI 任务字段无效。"); continue; }
      if (t.targetNode !== undefined && (!nodeIds.has(t.targetNode as string))) errors.push("AI 任务目标无效。");
      for (const r of [t.route, t.flankRoute]) if (r !== undefined && (!Array.isArray(r) || r.some((n) => !nodeIds.has(n)))) errors.push("AI 路线节点无效。");
    }
  }
}

function validateSectors(raw: unknown, nodeIds: Set<string>, errors: string[]) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 4) { errors.push("战区数量须为 1–4。"); return; }
  const ids = new Set<string>();
  for (const s of raw) {
    if (!plain(s) || !str(s.id, 24) || ids.has(s.id as string) || !str(s.title, 60) || !Array.isArray(s.nodes)) { errors.push("战区字段无效。"); continue; }
    ids.add(s.id as string);
    if (s.nodes.some((n) => !nodeIds.has(n))) errors.push("战区地点无效。");
  }
  const flat = raw.flatMap((s) => (plain(s) && Array.isArray(s.nodes) ? (s.nodes as string[]) : []));
  if (new Set(flat).size !== flat.length || flat.length !== nodeIds.size || flat.some((n) => !nodeIds.has(n))) errors.push("战区须互斥且覆盖全部地点。");
}

function normalizeUnit(u: WorkshopUnitSpec): WorkshopUnitSpec {
  return {
    id: u.id, name: u.name, short: u.short, faction: u.faction,
    ...(u.control === "ally" || u.control === "player" ? { control: u.control } : {}),
    commander: u.commander,
    arrivesTurn: u.arrivesTurn ?? 1,
    defaultNode: u.defaultNode,
    strength: u.strength, quality: u.quality, cohesion: u.cohesion,
    ...(u.commanderStyle ? { commanderStyle: u.commanderStyle } : {}),
  };
}
function normalizeStage(s: CampaignStage): CampaignStage {
  return {
    id: s.id, title: s.title, first: s.first, goal: s.goal,
    ...(s.objectiveKind ? { objectiveKind: s.objectiveKind } : {}),
    ...(s.objectiveNodes?.length ? { objectiveNodes: s.objectiveNodes } : {}),
    ...(s.evacUnitIds?.length ? { evacUnitIds: s.evacUnitIds } : {}),
    ...(s.keyUnitIds?.length ? { keyUnitIds: s.keyUnitIds } : {}),
    ...(s.rearguardUnitIds?.length ? { rearguardUnitIds: s.rearguardUnitIds } : {}),
    ...(s.rearguardNodes?.length ? { rearguardNodes: s.rearguardNodes } : {}),
  };
}
function normalizePlan(p: ScriptPlan): ScriptPlan {
  return {
    id: p.id, title: p.title,
    tasks: p.tasks.map((t) => ({
      id: t.id, unitId: t.unitId, from: t.from, kind: t.kind,
      ...(t.targetNode ? { targetNode: t.targetNode } : {}),
      ...(t.route?.length ? { route: t.route } : {}),
      ...(t.flankRoute?.length ? { flankRoute: t.flankRoute } : {}),
      ...(t.until ? { until: t.until } : {}),
    })),
  };
}
function normalizeSector(s: CampaignSector): CampaignSector {
  return { id: s.id, title: s.title, nodes: s.nodes };
}
function normalizeRules(r: CampaignRules): CampaignRules {
  return {
    coastalSupport: !!r.coastalSupport,
    encirclementBonus: !!r.encirclementBonus,
    besiegedSupply: !!r.besiegedSupply,
    radioQuota: r.radioQuota ?? 3,
  };
}

export function generateScenario(seed: number, title = "雾中来信", turns = 6): ScenarioSpec {
  const rng = createRng(seed);
  return { version: 1, title, summary: "虚构的纸面兵棋。阅读来信、记录判断并在有限回合内完成章节。所有名称和地图均为架空。", seed, turns,
    nodes: [{ id: "home", name: "白桦站", x: 200, y: 320 }, { id: "north", name: "北亭", x: 410, y: 160 + rng.int(-30, 30) }, { id: "middle", name: "灰桥", x: 500, y: 320 + rng.int(-25, 25) }, { id: "south", name: "南埠", x: 410, y: 490 + rng.int(-25, 25) }, { id: "east", name: "远灯镇", x: 800, y: 320 }],
    edges: [{ from: "home", to: "north" }, { from: "home", to: "south" }, { from: "north", to: "middle" }, { from: "south", to: "middle" }, { from: "middle", to: "east" }],
    events: [{ turn: 2, title: "两份来信", body: "书记官收到两份描述不同的来信。档案尚不足以确认情况。" }, { turn: Math.min(4, turns), title: "旧日记录", body: "参谋处请你保留今日的判断与疑问，留待章节结束后核对。" }], character: { name: "林书记官", bio: "习惯把所有来信整理成册，也尊重个人日记的边界。" }, decision: { title: "档案的去向", body: "是否把本章个人记录整理入档？", yes: "整理入档", no: "保留为个人记录" } };
}

export function generateScenarioV2(seed: number, title = "架空沙盒 · 灰桥战役", turns = 6): ScenarioSpec {
  const nodes: WorkshopNodeSpec[] = [
    { id: "home", name: "白桦站", x: 200, y: 320, terrain: "village", fort: false, coastal: false },
    { id: "west", name: "西岭", x: 150, y: 170, terrain: "pass", fort: false, coastal: false },
    { id: "north", name: "北山", x: 430, y: 150, terrain: "mountain", fort: false, coastal: false },
    { id: "south", name: "南港", x: 430, y: 490, terrain: "plain", fort: false, coastal: true },
    { id: "middle", name: "灰桥", x: 520, y: 320, terrain: "town", fort: false, coastal: false },
    { id: "east", name: "远灯镇", x: 820, y: 320, terrain: "plain", fort: false, coastal: false },
  ];
  const edges: WorkshopEdgeSpec[] = [
    { from: "home", to: "north", kind: "road" },
    { from: "home", to: "west", kind: "trail" },
    { from: "home", to: "south", kind: "road" },
    { from: "home", to: "middle", kind: "road" },
    { from: "north", to: "middle", kind: "rail" },
    { from: "south", to: "middle", kind: "trail" },
    { from: "middle", to: "east", kind: "rail" },
  ];
  const units: WorkshopUnitSpec[] = [
    { id: "cn-a", name: "白方甲部", short: "甲", faction: "cn", control: "player", commander: "甲指挥", arrivesTurn: 1, defaultNode: "home", strength: 40, quality: 1.0, cohesion: 80, commanderStyle: "steady" },
    { id: "cn-b", name: "白方乙部", short: "乙", faction: "cn", control: "player", commander: "乙指挥", arrivesTurn: 1, defaultNode: "north", strength: 35, quality: 1.0, cohesion: 80, commanderStyle: "proactive" },
    { id: "cn-c", name: "白方丙部", short: "丙", faction: "cn", control: "player", commander: "丙指挥", arrivesTurn: 3, defaultNode: "home", strength: 45, quality: 1.05, cohesion: 85, commanderStyle: "obedient" },
    { id: "jp-a", name: "灰方主力", short: "灰", faction: "jp", commander: "灰指挥", arrivesTurn: 1, defaultNode: "east", strength: 40, quality: 1.0, cohesion: 80, commanderStyle: "independent" },
    { id: "jp-b", name: "灰方增援", short: "灰增", faction: "jp", commander: "灰增指挥", arrivesTurn: 3, defaultNode: "east", strength: 45, quality: 1.05, cohesion: 85, commanderStyle: "steady" },
  ];
  const stages: CampaignStage[] = [
    { id: "opening", title: "接敌", first: 1, goal: "守住白桦站与灰桥", objectiveKind: "hold", objectiveNodes: ["home", "middle"] },
    { id: "climax", title: "决战", first: Math.max(2, Math.min(turns, 4)), goal: "守住白桦站，等待丙部增援", objectiveKind: "hold", objectiveNodes: ["home"] },
  ];
  const plans: ScriptPlan[] = [
    { id: "standard", title: "正面主攻", tasks: [
      { id: "std-a", unitId: "jp-a", from: 1, kind: "attack", targetNode: "home", route: ["east", "middle", "home"] },
      { id: "std-b", unitId: "jp-b", from: 3, kind: "attack", targetNode: "south", route: ["east", "middle", "south"] },
    ] },
    { id: "flank", title: "两翼合围", tasks: [
      { id: "flk-a", unitId: "jp-a", from: 1, kind: "attack", targetNode: "home", route: ["east", "middle", "north", "home"] },
      { id: "flk-b", unitId: "jp-b", from: 3, kind: "attack", targetNode: "home", route: ["east", "middle", "south", "home"] },
    ] },
  ];
  const sectors: CampaignSector[] = [
    { id: "west", title: "西线", nodes: ["home", "west", "north"] },
    { id: "east", title: "东线", nodes: ["middle", "south", "east"] },
  ];
  const rules: CampaignRules = { encirclementBonus: true, besiegedSupply: false, coastalSupport: false, radioQuota: 3 };
  return {
    version: 2, title, seed, turns,
    summary: "虚构的架空沙盒：六处地点、三支直辖部队与两支敌军在灰桥两侧展开。敌军有正面主攻与两翼合围两套预设方案，战后公开。",
    nodes, edges, units, stages, plans, sectors, rules,
    events: [
      { turn: 2, title: "两份来信", body: "参谋处收到两份描述不同的敌情来信，尚不能确认主攻方向。" },
      { turn: Math.max(3, Math.min(4, turns)), title: "旧日记录", body: "请保留今日判断，留待章节结束后与敌方实际方案对照。" },
    ],
    character: { name: "林书记官", bio: "习惯把每一条记录整理成册，也尊重个人判断的边界。" },
    decision: { title: "档案的去向", body: "是否把本章个人记录整理入档？", yes: "整理入档", no: "保留为个人记录" },
  };
}

export function buildScenario(spec: ScenarioSpec): CampaignDef {
  const checked = validateScenario(spec);
  if (!checked.spec) throw Error(checked.errors.join("；"));
  return buildScenarioUnchecked(checked.spec);
}

function campaignPlanFromSpec(spec: ScenarioSpec, campaign: CampaignDef): CampaignPlanDef | undefined {
  if (!spec.plans?.length) return undefined;
  return {
    campaignId: campaign.id,
    stages: spec.stages ?? [],
    plans: spec.plans,
    objectiveNodes: spec.stages?.[0]?.objectiveNodes ?? [spec.nodes[0].id],
    sectors: spec.sectors ?? [],
    rules: campaign.rules,
  };
}

function buildScenarioUnchecked(spec: ScenarioSpec): CampaignDef {
  const rng = createRng(spec.seed);
  const home = spec.nodes[0].id, east = spec.nodes.at(-1)!.id;
  const clerk = spec.character?.name ?? "书记官";
  const weatherByTurn: Record<number, Weather> = {}, dates: Record<number, string> = {};
  for (let t = 1; t <= spec.turns; t++) { weatherByTurn[t] = rng.chance(.25) ? "overcast" : "clear"; dates[t] = "第" + t + "日"; }
  const stylePool: CommanderStyle[] = ["steady", "proactive", "obedient", "independent"];
  const styleAt = (i: number): CommanderStyle => stylePool[(spec.seed + i) % stylePool.length];

  if (spec.version === 1) {
    const nodes: MapNode[] = spec.nodes.map((n, i) => ({ ...n, terrain: i === 0 || i === spec.nodes.length - 1 ? "village" : "plain", hq: i === 0 }));
    const edges: MapEdge[] = spec.edges.map((e) => ({ ...e, kind: "road", cost: 1 }));
    return { id: hashScenario(spec), title: spec.title, year: "架空", datesLabel: spec.turns + "日", commander: "值班指挥官", commanderRole: "虚构章节", opponent: "远方棋手", difficulty: 1, fog: 2, summary: spec.summary,
      briefing: [spec.summary, ...(spec.character ? [spec.character.name + "：" + spec.character.bio] : []), "此场景使用原有抽象游戏裁决与静态对手规则，不对应现实地点或历史事件。"], doctrine: ["报告不是事实本身。", "保留自己的判断。"],
      objectives: { primary: "完成章节", secondary: "保留记录", fail: "以章节裁决为准" }, hqNode: home, entryNodesJp: [east], dates, weatherByTurn, maxTurns: spec.turns, nodes, edges,
      art: { viewBox: "0 0 1000 640", rivers: [], hills: [], rails: [], notes: [{ x: 500, y: 35, text: spec.title }] },
      units: [{ id: "cn-a", name: "白方棋子甲", short: "甲", faction: "cn", commander: "甲", strength: 35, quality: 1, cohesion: 80, defaultNode: home, deployNodes: [home], tags: [], commanderStyle: styleAt(0) }, { id: "cn-b", name: "白方棋子乙", short: "乙", faction: "cn", commander: "乙", strength: 30, quality: 1, cohesion: 80, defaultNode: spec.nodes[1].id, deployNodes: [spec.nodes[1].id], tags: [], commanderStyle: styleAt(1) }, { id: "jp-a", name: "灰方棋子", short: "灰", faction: "jp", commander: "灰", strength: 35, quality: 1, cohesion: 80, defaultNode: east, deployNodes: [], tags: [], commanderStyle: styleAt(2) }],
      crises: [{ id: "archive-choice", title: spec.decision?.title ?? "档案的去向", from: clerk, body: spec.decision?.body ?? "是否把本章个人记录整理入档？", trigger: { kind: "turnEquals", turn: 2 }, choices: [{ id: "archive", label: spec.decision?.yes ?? "整理入档", effects: [{ type: "flag", key: "archiveChoice", value: true }] }, { id: "private", label: spec.decision?.no ?? "保留为个人记录", effects: [{ type: "flag", key: "archiveChoice", value: false }] }] }],
      events: spec.events.map((ev, i) => ({ id: "custom-event-" + i, trigger: { kind: "turnEquals", turn: ev.turn }, dispatch: { source: "hq", from: clerk, title: ev.title, body: ev.body, confidence: "probable" } })),
      openingDispatches: [{ source: "hq", from: clerk, title: "章节开始", body: spec.summary, confidence: "confirmed" }], staffBias: "balanced", orderKinds: ["hold", "move", "recon", "reserve", "resupply"], historicalPlan: { title: "架空章节", summary: "本章为虚构游戏，不是历史复原。", beats: [] } };
  }

  // ---- v2 ----
  const railNodeIds = new Set<string>();
  for (const e of spec.edges) if ((e.kind ?? "road") === "rail") { railNodeIds.add(e.from); railNodeIds.add(e.to); }
  const nodes: MapNode[] = spec.nodes.map((n, i) => ({ ...n, terrain: n.terrain ?? (i === 0 ? "village" : "plain"), hq: i === 0, coastal: !!n.coastal, fort: !!n.fort, ...(railNodeIds.has(n.id) ? { rail: true } : {}) }));
  const edges: MapEdge[] = spec.edges.map((e) => ({ from: e.from, to: e.to, kind: (e.kind ?? "road") as EdgeKind, cost: e.cost ?? 1 }));
  const specUnits = spec.units ?? [];
  const entryNodesJp = [...new Set(specUnits.filter((u) => u.faction === "jp").map((u) => u.defaultNode))];
  const unitTemplates: UnitTemplate[] = specUnits.length ? specUnits.map((u) => ({
    id: u.id, name: u.name, short: u.short, faction: u.faction,
    commander: u.commander, strength: u.strength, quality: u.quality, cohesion: u.cohesion,
    defaultNode: u.defaultNode,
    deployNodes: u.faction === "cn" ? [u.defaultNode] : [],
    tags: [],
    control: u.faction === "cn" && u.control === "ally" ? "ally" as const : undefined,
    arrivesTurn: u.arrivesTurn ?? 1,
    commanderStyle: u.commanderStyle,
  })) : [
    { id: "cn-a", name: "白方棋子甲", short: "甲", faction: "cn", commander: "甲", strength: 35, quality: 1, cohesion: 80, defaultNode: home, deployNodes: [home], tags: [], commanderStyle: styleAt(0) },
    { id: "cn-b", name: "白方棋子乙", short: "乙", faction: "cn", commander: "乙", strength: 30, quality: 1, cohesion: 80, defaultNode: spec.nodes[1].id, deployNodes: [spec.nodes[1].id], tags: [], commanderStyle: styleAt(1) },
    { id: "jp-a", name: "灰方棋子", short: "灰", faction: "jp", commander: "灰", strength: 35, quality: 1, cohesion: 80, defaultNode: east, deployNodes: [], tags: [], commanderStyle: styleAt(2) },
  ];
  const rules: CampaignRules = {
    coastalSupport: !!spec.rules?.coastalSupport,
    encirclementBonus: !!spec.rules?.encirclementBonus,
    besiegedSupply: !!spec.rules?.besiegedSupply,
    radioQuota: spec.rules?.radioQuota ?? 3,
  };
  const id = hashScenario(spec);
  const campaign: CampaignDef = {
    id, title: spec.title, year: "架空", datesLabel: spec.turns + "日", commander: "值班指挥官", commanderRole: "虚构沙盒", opponent: "远方棋手", difficulty: 1, fog: 2, summary: spec.summary,
    briefing: [spec.summary, ...(spec.character ? [spec.character.name + "：" + spec.character.bio] : []), "此场景使用声明式战役底座：两套敌军预设方案、分阶段目标与战区摘要。战后公开敌方实际方案。"],
    doctrine: ["报告不是事实本身。", "保留自己的判断。"],
    objectives: { primary: "守住" + spec.nodes[0].name, secondary: "保全直辖部队", fail: "以阶段裁决为准" }, hqNode: home, entryNodesJp: entryNodesJp.length ? entryNodesJp : [east], dates, weatherByTurn, maxTurns: spec.turns, nodes, edges,
    art: {
      viewBox: "0 0 1000 640", rivers: [], hills: [],
      rails: spec.edges.filter((e) => e.kind === "rail").map((e) => { const a = spec.nodes.find((n) => n.id === e.from)!, b = spec.nodes.find((n) => n.id === e.to)!; return { d: `M ${a.x} ${a.y} L ${b.x} ${b.y}` }; }),
      notes: [{ x: 500, y: 35, text: spec.title }],
    },
    units: unitTemplates,
    crises: [{ id: "archive-choice", title: spec.decision?.title ?? "档案的去向", from: clerk, body: spec.decision?.body ?? "是否把本章个人记录整理入档？", trigger: { kind: "turnEquals", turn: 2 }, choices: [{ id: "archive", label: spec.decision?.yes ?? "整理入档", effects: [{ type: "flag", key: "archiveChoice", value: true }] }, { id: "private", label: spec.decision?.no ?? "保留为个人记录", effects: [{ type: "flag", key: "archiveChoice", value: false }] }] }],
    events: spec.events.map((ev, i) => ({ id: "custom-event-" + i, trigger: { kind: "turnEquals", turn: ev.turn }, dispatch: { source: "hq", from: clerk, title: ev.title, body: ev.body, confidence: "probable" } })),
    openingDispatches: [{ source: "hq", from: clerk, title: "章节开始", body: spec.summary, confidence: "confirmed" }], staffBias: "balanced", orderKinds: ["hold", "move", "attack", "recon", "ambush", "withdraw", "reserve", "cutline", "resupply"], rules, historicalPlan: { title: "架空沙盒", summary: "本章为虚构游戏，不是历史复原。", beats: [] },
  };
  campaign.campaignPlan = campaignPlanFromSpec(spec, campaign);
  return campaign;
}
