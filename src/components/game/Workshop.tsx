"use client";
import { useState } from "react";
import { generateScenarioV2, validateScenario, type ScenarioSpec, type WorkshopEdgeKind, type WorkshopNodeSpec, type WorkshopUnitSpec } from "@/lib/game/workshop";
import type { CampaignSector, CampaignStage, ScriptPlan, ScriptTask } from "@/lib/game/campaign-plan";
import type { CommanderStyle, Terrain } from "@/lib/game/types";
import { STYLE_LABEL } from "@/lib/game/labels";
import { Button } from "@/components/ui/button";

const KEY = "rc-workshop-v1";
const read = (): ScenarioSpec[] => { try { const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(raw) ? raw.slice(0, 30).flatMap((x) => { const v = validateScenario(x).spec; return v ? [v] : []; }) : []; } catch { return []; } };

const TERRAINS: Terrain[] = ["town", "city", "village", "mountain", "pass", "valley", "river", "plain", "rail"];
const TERRAIN_LABEL: Record<Terrain, string> = { town: "镇", city: "城", village: "村", mountain: "山", pass: "隘", valley: "谷", river: "河", plain: "野", rail: "铁路" };
const EDGE_KINDS: WorkshopEdgeKind[] = ["road", "rail", "trail"];
const EDGE_LABEL: Record<WorkshopEdgeKind, string> = { road: "公路", rail: "铁路", trail: "小径" };
const OBJECTIVE_KINDS = ["hold", "evacuate", "survive"] as const;
const OBJECTIVE_LABEL: Record<(typeof OBJECTIVE_KINDS)[number], string> = { hold: "占控", evacuate: "撤离", survive: "坚持" };
const TASK_KINDS = ["attack", "move", "hold"] as const;
const TASK_LABEL: Record<(typeof TASK_KINDS)[number], string> = { attack: "攻击", move: "开进", hold: "固守" };
const STYLES: CommanderStyle[] = ["steady", "proactive", "obedient", "independent"];

type TabId = 1 | 2 | 3 | 4 | 5 | 6;
const TABS: { id: TabId; label: string }[] = [
  { id: 1, label: "基础与地图" },
  { id: 2, label: "部队与增援" },
  { id: 3, label: "战役阶段" },
  { id: 4, label: "AI 计划" },
  { id: 5, label: "战区与规则" },
  { id: 6, label: "导入导出与剧本库" },
];

function bfsPath(spec: ScenarioSpec, from: string, to: string): string[] | null {
  if (from === to) return [from];
  const adj = new Map<string, string[]>();
  for (const n of spec.nodes) adj.set(n.id, []);
  for (const e of spec.edges) { adj.get(e.from)?.push(e.to); adj.get(e.to)?.push(e.from); }
  const prev = new Map<string, string | null>([[from, null]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift()!;
    for (const nb of adj.get(cur) ?? []) {
      if (prev.has(nb)) continue;
      prev.set(nb, cur);
      if (nb === to) { const path = [to]; let p: string | null = cur; while (p) { path.push(p); p = prev.get(p) ?? null; } path.reverse(); return path; }
      q.push(nb);
    }
  }
  return null;
}

export function Workshop({ start }: { start: (s: ScenarioSpec) => void }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<TabId>(1);
  const [seed, setSeed] = useState("12345");
  const [spec, setSpec] = useState<ScenarioSpec>(() => generateScenarioV2(12345));
  const [raw, setRaw] = useState("");
  const [library, setLibrary] = useState<ScenarioSpec[]>([]);
  const [msg, setMsg] = useState("");
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [edgeFrom, setEdgeFrom] = useState("");
  const [edgeTo, setEdgeTo] = useState("");
  const [planId, setPlanId] = useState<string>("standard");
  const [appendNode, setAppendNode] = useState<Record<string, string>>({});

  const valid = validateScenario(spec);
  const patch = (p: Partial<ScenarioSpec>) => setSpec((s) => ({ ...s, ...p }));
  const ensureV2 = (s: ScenarioSpec): ScenarioSpec => (s.version === 2 ? s : { ...s, version: 2 });
  const patchNode = (id: string, p: Partial<WorkshopNodeSpec>) => setSpec((s) => {
    const v2Field = "terrain" in p || "coastal" in p || "fort" in p;
    const base = v2Field ? ensureV2(s) : s;
    return { ...base, nodes: base.nodes.map((n) => (n.id === id ? { ...n, ...p } : n)) };
  });
  const patchEdge = (i: number, p: Partial<{ from: string; to: string; kind: WorkshopEdgeKind }>) => setSpec((s) => {
    const base = "kind" in p ? ensureV2(s) : s;
    return { ...base, edges: base.edges.map((e, j) => (j === i ? { ...e, ...p } : e)) };
  });
  const patchUnit = (id: string, p: Partial<WorkshopUnitSpec>) => setSpec((s) => ({ ...ensureV2(s), units: (s.units ?? []).map((u) => (u.id === id ? { ...u, ...p } : u)) }));
  const patchStage = (id: string, p: Partial<CampaignStage>) => setSpec((s) => ({ ...ensureV2(s), stages: (s.stages ?? []).map((st) => (st.id === id ? { ...st, ...p } : st)) }));
  const patchSector = (id: string, p: Partial<CampaignSector>) => setSpec((s) => ({ ...ensureV2(s), sectors: (s.sectors ?? []).map((sec) => (sec.id === id ? { ...sec, ...p } : sec)) }));
  const patchPlan = (id: string, p: Partial<ScriptPlan>) => setSpec((s) => ({ ...ensureV2(s), plans: (s.plans ?? []).map((pl) => (pl.id === id ? { ...pl, ...p } : pl)) }));
  const patchTask = (plan: string, taskId: string, p: Partial<ScriptTask>) => setSpec((s) => ({ ...ensureV2(s), plans: (s.plans ?? []).map((pl) => (pl.id === plan ? { ...pl, tasks: pl.tasks.map((t) => (t.id === taskId ? { ...t, ...p } : t)) } : pl)) }));
  const patchRule = (key: "coastalSupport" | "encirclementBonus" | "besiegedSupply" | "radioQuota", value: boolean | number) => setSpec((s) => ({ ...ensureV2(s), rules: { ...(s.rules ?? {}), [key]: value } }));

  function freshTaskId(plan: ScriptPlan, unitId: string): string {
    let id = "task-" + unitId;
    let i = 1;
    while (plan.tasks.some((t) => t.id === id)) { i++; id = "task-" + unitId + "-" + i; }
    return id;
  }
  function deleteNode(delId: string) {
    setSpec((s) => {
      const rem = s.nodes.filter((n) => n.id !== delId);
      const fallback = rem[0]?.id;
      const strip = (arr: string[] | undefined): string[] | undefined => {
        const next = (arr ?? []).filter((x) => x !== delId);
        return next.length >= 2 ? next : undefined;
      };
      return {
        ...s,
        nodes: rem,
        edges: s.edges.filter((e) => e.from !== delId && e.to !== delId),
        sectors: (s.sectors ?? []).map((sec) => ({ ...sec, nodes: sec.nodes.filter((x) => x !== delId) })),
        stages: (s.stages ?? []).map((st) => ({
          ...st,
          ...(st.objectiveNodes ? { objectiveNodes: st.objectiveNodes.filter((x) => x !== delId) } : {}),
          ...(st.rearguardNodes ? { rearguardNodes: st.rearguardNodes.filter((x) => x !== delId) } : {}),
        })),
        units: (s.units ?? []).map((u) => (u.defaultNode === delId && fallback ? { ...u, defaultNode: fallback } : u)),
        plans: (s.plans ?? []).map((pl) => ({
          ...pl,
          tasks: pl.tasks.map((t) => ({
            ...t,
            targetNode: t.targetNode === delId ? (t.kind === "hold" ? undefined : fallback) : t.targetNode,
            route: strip(t.route),
            flankRoute: strip(t.flankRoute),
          })),
        })),
      };
    });
    setSelectedNode(null);
    setEdgeFrom((f) => (f === delId ? "" : f));
    setEdgeTo((t) => (t === delId ? "" : t));
  }
  function deleteUnit(id: string) {
    setSpec((s) => {
      const nextUnits = (s.units ?? []).filter((x) => x.id !== id);
      return {
        ...ensureV2(s),
        units: nextUnits.length ? nextUnits : undefined,
        plans: (s.plans ?? []).map((pl) => ({ ...pl, tasks: pl.tasks.filter((t) => t.unitId !== id) })),
        stages: (s.stages ?? []).map((st) => ({
          ...st,
          ...(st.evacUnitIds ? { evacUnitIds: st.evacUnitIds.filter((x) => x !== id) } : {}),
          ...(st.keyUnitIds ? { keyUnitIds: st.keyUnitIds.filter((x) => x !== id) } : {}),
          ...(st.rearguardUnitIds ? { rearguardUnitIds: st.rearguardUnitIds.filter((x) => x !== id) } : {}),
        })),
      };
    });
  }
  function setUnitFaction(id: string, faction: "cn" | "jp") {
    setSpec((s) => {
      const units = s.units ?? [];
      const unit = units.find((u) => u.id === id);
      if (!unit || unit.faction === faction) return s;
      const old = unit.faction;
      const nextUnits = units.map((u) => (u.id === id ? { ...u, faction } : u));
      let plans = s.plans ?? [];
      if (old === "cn" && faction === "jp") {
        plans = plans.map((pl) => {
          if (pl.tasks.some((t) => t.unitId === id)) return pl;
          return { ...pl, tasks: [...pl.tasks, { id: freshTaskId(pl, id), unitId: id, from: unit.arrivesTurn ?? 1, kind: "hold" as const }] };
        });
      } else if (old === "jp" && faction === "cn") {
        plans = plans.map((pl) => ({ ...pl, tasks: pl.tasks.filter((t) => t.unitId !== id) }));
      }
      return { ...ensureV2(s), units: nextUnits, plans };
    });
  }
  function addTaskForUnit(planId: string, unitId: string) {
    setSpec((s) => {
      const plans = s.plans ?? [];
      return {
        ...ensureV2(s),
        plans: plans.map((pl) => {
          if (pl.id !== planId || pl.tasks.some((t) => t.unitId === unitId)) return pl;
          const unit = (s.units ?? []).find((u) => u.id === unitId);
          return { ...pl, tasks: [...pl.tasks, { id: freshTaskId(pl, unitId), unitId, from: unit?.arrivesTurn ?? 1, kind: "hold" as const }] };
        }),
      };
    });
  }

  const nodeById = (id: string) => spec.nodes.find((n) => n.id === id);
  const jpUnits = (spec.units ?? []).filter((u) => u.faction === "jp");
  const selectedPlan = (spec.plans ?? []).find((p) => p.id === planId) ?? (spec.plans ?? [])[0];
  const activePlanId = selectedPlan?.id ?? "";

  function persist(items: ScenarioSpec[]) { try { localStorage.setItem(KEY, JSON.stringify(items)); setLibrary(items); setMsg("剧本库已保存。"); } catch { setMsg("保存失败，浏览器空间不足或不可用。"); } }
  function download() { if (!valid.spec) return; const url = URL.createObjectURL(new Blob([JSON.stringify(valid.spec, null, 2)], { type: "application/json" })); const a = document.createElement("a"); a.href = url; a.download = "radio-scenario.json"; a.click(); URL.revokeObjectURL(url); }
  function regen() {
    const n = Number(seed);
    if (!Number.isInteger(n) || n < 1 || n > 4294967295) { setMsg("请输入有效种子。"); return; }
    setSpec(generateScenarioV2(n));
    setSelectedNode(null); setPlanId("standard"); setMsg("已生成架空沙盒场景。");
  }
  function addNode() {
    setSpec((s) => {
      let i = 1; while (s.nodes.some((n) => n.id === "n" + i)) i++;
      const id = "n" + i;
      return { ...s, nodes: [...s.nodes, { id, name: "新地点", x: 500, y: 250, terrain: "plain", coastal: false, fort: false }], edges: [...s.edges, { from: s.nodes[0].id, to: id, kind: "road" }] };
    });
    setSelectedNode(null);
  }
  function addUnit() {
    setSpec((s) => {
      let i = 1; while ((s.units ?? []).some((u) => u.id === "u" + i)) i++;
      const id = "u" + i;
      return { ...ensureV2(s), units: [...(s.units ?? []), { id, name: "新部队", short: "新", faction: "cn", control: "player", commander: "指挥官", arrivesTurn: 1, defaultNode: s.nodes[0].id, strength: 40, quality: 1, cohesion: 80, commanderStyle: "steady" }] };
    });
  }
  function addStage() {
    setSpec((s) => {
      let i = 1; while ((s.stages ?? []).some((st) => st.id === "stage" + i)) i++;
      const first = ((s.stages ?? []).at(-1)?.first ?? 1) + 1;
      return { ...ensureV2(s), stages: [...(s.stages ?? []), { id: "stage" + i, title: "新阶段", first: Math.min(first, s.turns), goal: "守住司令部", objectiveKind: "hold", objectiveNodes: [s.nodes[0].id] }] };
    });
  }
  function addPlan() {
    let i = 1; while ((spec.plans ?? []).some((p) => p.id === "plan" + i)) i++;
    const id = "plan" + i;
    const home = spec.nodes[0].id;
    const tasks: ScriptTask[] = (spec.units ?? []).filter((u) => u.faction === "jp").map((u, k) => ({ id: "task-" + id + "-" + k, unitId: u.id, from: u.arrivesTurn ?? 1, kind: "attack", targetNode: home }));
    setSpec((s) => ({ ...ensureV2(s), plans: [...(s.plans ?? []), { id, title: "新方案", tasks }] }));
    setPlanId(id);
  }
  function addSector() {
    setSpec((s) => {
      let i = 1; while ((s.sectors ?? []).some((sec) => sec.id === "sec" + i)) i++;
      return { ...ensureV2(s), sectors: [...(s.sectors ?? []), { id: "sec" + i, title: "新战区", nodes: [] }] };
    });
  }
  function completeSectors() {
    setSpec((s) => {
      const assigned = new Set((s.sectors ?? []).flatMap((sec) => sec.nodes));
      const unassigned = s.nodes.filter((n) => !assigned.has(n.id)).map((n) => n.id);
      if (!unassigned.length) { setMsg("所有地点均已分配。"); return s; }
      const sectors = [...(s.sectors ?? [])];
      if (sectors.length) {
        const last = sectors[sectors.length - 1];
        sectors[sectors.length - 1] = { ...last, nodes: [...last.nodes, ...unassigned] };
      } else {
        sectors.push({ id: "all", title: "全图", nodes: unassigned });
      }
      setMsg("已补全未分配地点。");
      return { ...ensureV2(s), sectors };
    });
  }
  function autoRoute(plan: string, taskId: string, unitId: string, target: string) {
    const unit = (spec.units ?? []).find((u) => u.id === unitId);
    if (!unit) return;
    if (target === unit.defaultNode) { setMsg("目标与出生点相同，请选择其他地点或改用固守令。"); return; }
    const path = bfsPath(spec, unit.defaultNode, target);
    if (path && path.length >= 2) { patchTask(plan, taskId, { route: path }); setMsg("已按最短路线生成。"); }
    else setMsg("无法连通该目标，请先调整连线。");
  }
  function importJson() {
    try {
      if (raw.length > 200000) throw Error("文本过大");
      const v = validateScenario(JSON.parse(raw));
      if (!v.spec) { setMsg(v.errors.join("；")); return; }
      setSpec(v.spec);
      setSelectedNode(null);
      setPlanId(v.spec.plans?.[0]?.id ?? "");
      setMsg(v.spec.version === 2 ? "导入 v2 剧本成功。" : "导入 v1 剧本成功。");
    } catch { setMsg("JSON 无效或过大。"); }
  }

  const node = selectedNode ? nodeById(selectedNode) : undefined;
  const edgeFromOptions = spec.nodes.filter((n) => n.id !== edgeTo);
  const edgeToOptions = spec.nodes.filter((n) => n.id !== edgeFrom);
  const assigned = new Set((spec.sectors ?? []).flatMap((sec) => sec.nodes));

  return (
    <section className="mt-5 space-y-3 rounded-lg border border-bone/15 bg-ink-2 p-4">
      <button type="button" className="w-full text-left font-display text-xl" aria-expanded={open} onClick={() => { if (!open) setLibrary(read()); setOpen(!open); }}>
        剧本工坊 · 架空沙盒 {open ? "−" : "＋"}
      </button>
      {open && (
        <>
          <p className="text-xs text-muted">本地虚构地图与文本事件；v2 沙盒支持声明式分阶段战役、敌军预案与战区摘要。不包含历史资料导入或真实地图。</p>
          <div className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)} className={`min-h-9 rounded px-2.5 text-sm border ${tab === t.id ? "bg-paper text-ink" : "border-bone/20 text-bone hover:bg-ink-3"}`}>{t.label}</button>
            ))}
          </div>

          {tab === 1 && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <input aria-label="随机种子" type="number" min={1} max={4294967295} className="min-w-0 flex-1 bg-ink rounded p-2" value={seed} onChange={(e) => setSeed(e.target.value)} />
                <Button variant="outline" onClick={regen}>生成架空场景</Button>
              </div>
              <label className="block text-sm">标题<input className="w-full rounded bg-ink p-2" value={spec.title} maxLength={80} onChange={(e) => patch({ title: e.target.value })} /></label>
              <label className="block text-sm">简介<textarea className="w-full rounded bg-ink p-2" value={spec.summary} maxLength={600} onChange={(e) => patch({ summary: e.target.value })} /></label>
              <label className="block text-sm">回合数<input type="number" min={3} max={20} className="ml-2 rounded bg-ink p-2" value={spec.turns} onChange={(e) => patch({ turns: Number(e.target.value) })} /></label>

              <svg className="w-full rounded bg-paper" viewBox="0 0 1000 640" role="img" aria-label="架空地图预览">
                {spec.edges.map((e, i) => {
                  const a = nodeById(e.from), b = nodeById(e.to);
                  if (!a || !b) return null;
                  const dash = e.kind === "rail" ? "8 5" : e.kind === "trail" ? "3 4" : undefined;
                  const color = e.kind === "rail" ? "#8a6a3f" : e.kind === "trail" ? "#66705a" : "#8d8676";
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={e.kind === "rail" ? 5 : 3} strokeDasharray={dash} />;
                })}
                {spec.nodes.map((n) => {
                  const fill = n.terrain === "mountain" ? "#5b6a52" : n.terrain === "pass" ? "#6d6a52" : n.terrain === "town" || n.terrain === "city" ? "#5c5a52" : n.terrain === "river" ? "#4d6a76" : "#596555";
                  return (
                    <g key={n.id} onClick={() => setSelectedNode(n.id)} className="cursor-pointer">
                      <circle cx={n.x} cy={n.y} r={selectedNode === n.id ? 18 : 12} fill={fill} />
                      {n.fort && <rect x={n.x - 8} y={n.y - 20} width={16} height={12} fill="none" stroke="#79612d" strokeWidth={2} />}
                      {n.coastal && <text x={n.x} y={n.y - 22} textAnchor="middle" fontSize="20" fill="#3f7d9a">≈</text>}
                      <text x={n.x} y={n.y + 34} textAnchor="middle" fontSize="24" fill="#403d35">{n.name}</text>
                      <text x={n.x} y={n.y + 54} textAnchor="middle" fontSize="16" fill="#6b6659">{TERRAIN_LABEL[n.terrain ?? "plain"]}</text>
                    </g>
                  );
                })}
              </svg>

              <div className="flex flex-wrap gap-2">
                {spec.nodes.map((n) => (
                  <button type="button" key={n.id} onClick={() => setSelectedNode(n.id)} className={`rounded border px-2 py-1 text-sm ${selectedNode === n.id ? "border-paper" : "border-bone/20"}`}>{n.name}</button>
                ))}
                <Button variant="outline" disabled={spec.nodes.length >= 30} onClick={addNode}>添加地点</Button>
              </div>

              {node && (
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <label>名称<input className="w-full bg-ink p-2" value={node.name} onChange={(e) => patchNode(node.id, { name: e.target.value })} /></label>
                  {(["x", "y"] as const).map((k) => (
                    <label key={k}>{k}<input className="w-full bg-ink p-2" type="number" value={node[k]} onChange={(e) => patchNode(node.id, { [k]: Number(e.target.value) })} /></label>
                  ))}
                  <label>地形<select className="w-full bg-ink p-2" value={node.terrain ?? "plain"} onChange={(e) => patchNode(node.id, { terrain: e.target.value as Terrain })}>{TERRAINS.map((t) => <option key={t} value={t}>{TERRAIN_LABEL[t]}</option>)}</select></label>
                  <div className="flex items-end gap-2">
                    <label className="flex items-center gap-1"><input type="checkbox" checked={!!node.coastal} onChange={(e) => patchNode(node.id, { coastal: e.target.checked })} />沿海</label>
                    <label className="flex items-center gap-1"><input type="checkbox" checked={!!node.fort} onChange={(e) => patchNode(node.id, { fort: e.target.checked })} />工事</label>
                  </div>
                  <Button variant="outline" disabled={spec.nodes.length <= 3} onClick={() => deleteNode(node.id)}>删除地点</Button>
                </div>
              )}

              <h3 className="font-display">连线</h3>
              <div className="flex flex-wrap gap-2 text-sm">
                {spec.edges.map((e, i) => (
                  <span key={i} className="flex items-center gap-1 rounded border border-bone/15 px-2 py-1">
                    {nodeById(e.from)?.name ?? e.from}—{nodeById(e.to)?.name ?? e.to} · {EDGE_LABEL[e.kind ?? "road"]}
                    <select aria-label="连线类型" className="ml-1 bg-ink" value={e.kind ?? "road"} onChange={(ev) => patchEdge(i, { kind: ev.target.value as WorkshopEdgeKind })}>{EDGE_KINDS.map((k) => <option key={k} value={k}>{EDGE_LABEL[k]}</option>)}</select>
                    <button type="button" title="删除连线" onClick={() => patch({ edges: spec.edges.filter((_, j) => j !== i) })}>×</button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <select aria-label="起点" className="min-w-0 flex-1 bg-ink p-2" value={edgeFrom} onChange={(e) => setEdgeFrom(e.target.value)}><option value="">起点</option>{edgeFromOptions.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select>
                <select aria-label="终点" className="min-w-0 flex-1 bg-ink p-2" value={edgeTo} onChange={(e) => setEdgeTo(e.target.value)}><option value="">终点</option>{edgeToOptions.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select>
                <Button variant="outline" disabled={!edgeFrom || !edgeTo || spec.edges.length >= 90} onClick={() => { patch({ edges: [...spec.edges, { from: edgeFrom, to: edgeTo, kind: "road" }] }); setEdgeFrom(""); setEdgeTo(""); }}>连接</Button>
              </div>
            </div>
          )}

          {tab === 2 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between"><h3 className="font-display">部队与增援</h3><Button variant="outline" disabled={(spec.units ?? []).length >= 16} onClick={addUnit}>添加部队</Button></div>
              {(spec.units ?? []).map((u) => (
                <div key={u.id} className="grid grid-cols-2 gap-2 rounded border border-bone/15 p-2 text-sm sm:grid-cols-4">
                  <label>名称<input className="w-full bg-ink p-2" value={u.name} onChange={(e) => patchUnit(u.id, { name: e.target.value })} /></label>
                  <label>简称<input className="w-full bg-ink p-2" value={u.short} onChange={(e) => patchUnit(u.id, { short: e.target.value })} /></label>
                  <label>阵营<select className="w-full bg-ink p-2" value={u.faction} onChange={(e) => setUnitFaction(u.id, e.target.value as "cn" | "jp")}><option value="cn">cn</option><option value="jp">jp</option></select></label>
                  <label>控制<select className="w-full bg-ink p-2" value={u.faction === "cn" ? (u.control ?? "player") : "player"} disabled={u.faction !== "cn"} onChange={(e) => patchUnit(u.id, { control: e.target.value as "player" | "ally" })}><option value="player">直辖</option><option value="ally">友军</option></select></label>
                  <label>指挥官<input className="w-full bg-ink p-2" value={u.commander} onChange={(e) => patchUnit(u.id, { commander: e.target.value })} /></label>
                  <label>到场回合<input type="number" min={1} max={spec.turns} className="w-full bg-ink p-2" value={u.arrivesTurn ?? 1} onChange={(e) => patchUnit(u.id, { arrivesTurn: Number(e.target.value) })} /></label>
                  <label>出生格<select className="w-full bg-ink p-2" value={u.defaultNode} onChange={(e) => patchUnit(u.id, { defaultNode: e.target.value })}>{spec.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
                  <label>行为风格<select className="w-full bg-ink p-2" value={u.commanderStyle ?? "steady"} onChange={(e) => patchUnit(u.id, { commanderStyle: e.target.value as CommanderStyle })}>{STYLES.map((s) => <option key={s} value={s}>{STYLE_LABEL[s]}</option>)}</select></label>
                  <label>兵力<input type="number" min={15} max={90} className="w-full bg-ink p-2" value={u.strength} onChange={(e) => patchUnit(u.id, { strength: Number(e.target.value) })} /></label>
                  <label>质量<input type="number" min={0.7} max={1.5} step={0.05} className="w-full bg-ink p-2" value={u.quality} onChange={(e) => patchUnit(u.id, { quality: Number(e.target.value) })} /></label>
                  <label>凝聚<input type="number" min={50} max={100} className="w-full bg-ink p-2" value={u.cohesion} onChange={(e) => patchUnit(u.id, { cohesion: Number(e.target.value) })} /></label>
                  <Button variant="outline" onClick={() => deleteUnit(u.id)}>删除部队</Button>
                </div>
              ))}
            </div>
          )}

          {tab === 3 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between"><h3 className="font-display">战役阶段</h3><Button variant="outline" disabled={(spec.stages ?? []).length >= 6} onClick={addStage}>添加阶段</Button></div>
              {(spec.stages ?? []).map((st) => (
                <div key={st.id} className="space-y-2 rounded border border-bone/15 p-2 text-sm">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label>标题<input className="w-full bg-ink p-2" value={st.title} onChange={(e) => patchStage(st.id, { title: e.target.value })} /></label>
                    <label>起始回合<input type="number" min={1} max={spec.turns} className="w-full bg-ink p-2" value={st.first} onChange={(e) => patchStage(st.id, { first: Number(e.target.value) })} /></label>
                    <label>目标类型<select className="w-full bg-ink p-2" value={st.objectiveKind ?? "hold"} onChange={(e) => patchStage(st.id, { objectiveKind: e.target.value as CampaignStage["objectiveKind"] })}>{OBJECTIVE_KINDS.map((k) => <option key={k} value={k}>{OBJECTIVE_LABEL[k]}</option>)}</select></label>
                    <label>目标<textarea className="w-full bg-ink p-2" value={st.goal} onChange={(e) => patchStage(st.id, { goal: e.target.value })} /></label>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-xs text-muted">目标地点：</span>
                    {spec.nodes.map((n) => {
                      const on = (st.objectiveNodes ?? []).includes(n.id);
                      const toggle = () => {
                        const cur = st.objectiveNodes ?? [];
                        patchStage(st.id, { objectiveNodes: on ? cur.filter((x) => x !== n.id) : [...cur, n.id] });
                      };
                      return <button key={n.id} type="button" aria-pressed={on} onClick={toggle} className={`rounded border px-2 py-0.5 text-xs ${on ? "bg-paper text-ink" : "border-bone/20 text-bone"}`}>{n.name}</button>;
                    })}
                  </div>
                  <Button variant="outline" onClick={() => setSpec((s) => { const next = (s.stages ?? []).filter((x) => x.id !== st.id); return { ...ensureV2(s), stages: next.length ? next : undefined }; })}>删除阶段</Button>
                </div>
              ))}
            </div>
          )}

          {tab === 4 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between"><h3 className="font-display">AI 计划</h3><Button variant="outline" disabled={(spec.plans ?? []).length >= 3} onClick={addPlan}>添加计划</Button></div>
              <div className="flex flex-wrap gap-1">
                {(spec.plans ?? []).map((p) => (
                  <button key={p.id} type="button" aria-pressed={p.id === activePlanId} onClick={() => setPlanId(p.id)} className={`rounded border px-2 py-1 text-sm ${p.id === activePlanId ? "bg-paper text-ink" : "border-bone/20 text-bone"}`}>{p.title}</button>
                ))}
              </div>
              {selectedPlan && (
                <div className="space-y-2 rounded border border-bone/15 p-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label>计划标题<input className="w-full bg-ink p-2" value={selectedPlan.title} onChange={(e) => patchPlan(selectedPlan.id, { title: e.target.value })} /></label>
                    <Button variant="outline" onClick={() => patch({ plans: (spec.plans ?? []).filter((x) => x.id !== selectedPlan.id) })}>删除计划</Button>
                  </div>
                  {jpUnits.length === 0 && <p className="text-xs text-muted">请先在「部队与增援」中至少添加一支 jp 部队。</p>}
                  {jpUnits.map((u) => {
                    const task = selectedPlan.tasks.find((t) => t.unitId === u.id);
                    if (!task) return (
                      <div key={u.id} className="flex items-center justify-between rounded border border-bone/10 p-2 text-sm">
                        <p className="font-medium">{u.short}（{u.name}）</p>
                        <Button variant="outline" onClick={() => addTaskForUnit(selectedPlan.id, u.id)}>为此敌军添加任务</Button>
                      </div>
                    );
                    return (
                      <div key={u.id} className="space-y-1 rounded border border-bone/10 p-2 text-sm">
                        <p className="font-medium">{u.short}（{u.name}）</p>
                        <div className="flex flex-wrap gap-2">
                          <label>起始回合<input type="number" min={1} max={spec.turns} className="w-20 bg-ink p-1" value={task.from} onChange={(e) => patchTask(selectedPlan.id, task.id, { from: Number(e.target.value) })} /></label>
                          <label>任务类型<select className="bg-ink p-1" value={task.kind} onChange={(e) => patchTask(selectedPlan.id, task.id, { kind: e.target.value as ScriptTask["kind"] })}>{TASK_KINDS.map((k) => <option key={k} value={k}>{TASK_LABEL[k]}</option>)}</select></label>
                          <label>目的地<select className="bg-ink p-1" value={task.targetNode ?? ""} onChange={(e) => patchTask(selectedPlan.id, task.id, { targetNode: e.target.value })}>{spec.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
                          <Button variant="outline" disabled={!task.targetNode} onClick={() => autoRoute(selectedPlan.id, task.id, u.id, task.targetNode!)}>自动生成最短路线</Button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-xs text-muted">路线：</span>
                          {(task.route ?? []).map((nid, idx) => (
                            <span key={idx} className="flex items-center gap-1 rounded border border-bone/15 px-1.5 py-0.5 text-xs">
                              {nodeById(nid)?.name ?? nid}
                              <button type="button" title="删除此步" onClick={() => patchTask(selectedPlan.id, task.id, { route: (task.route ?? []).filter((_, j) => j !== idx) })}>×</button>
                            </span>
                          ))}
                          <Button variant="outline" disabled={!(task.route ?? []).length} onClick={() => patchTask(selectedPlan.id, task.id, { route: undefined })}>清空路线</Button>
                        </div>
                        <div className="flex gap-2">
                          <select className="bg-ink p-1" value={appendNode[u.id] ?? ""} onChange={(e) => setAppendNode((m) => ({ ...m, [u.id]: e.target.value }))}><option value="">追加路标</option>{spec.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select>
                          <Button variant="outline" disabled={!appendNode[u.id]} onClick={() => { const nid = appendNode[u.id]; if (!nid) return; patchTask(selectedPlan.id, task.id, { route: [...(task.route ?? []), nid] }); setAppendNode((m) => ({ ...m, [u.id]: "" })); }}>追加</Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 5 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between"><h3 className="font-display">战区与规则</h3><Button variant="outline" disabled={(spec.sectors ?? []).length >= 4} onClick={addSector}>添加战区</Button></div>
              {(spec.sectors ?? []).map((sec) => (
                <div key={sec.id} className="space-y-1 rounded border border-bone/15 p-2 text-sm">
                  <div className="flex gap-2">
                    <input className="flex-1 bg-ink p-2" value={sec.title} onChange={(e) => patchSector(sec.id, { title: e.target.value })} />
                    <Button variant="outline" onClick={() => setSpec((s) => { const next = (s.sectors ?? []).filter((x) => x.id !== sec.id); return { ...ensureV2(s), sectors: next.length ? next : undefined }; })}>删除战区</Button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {spec.nodes.map((n) => {
                      const on = sec.nodes.includes(n.id);
                      const toggle = () => {
                        const next = on ? sec.nodes.filter((x) => x !== n.id) : [...sec.nodes, n.id];
                        patchSector(sec.id, { nodes: next });
                      };
                      return <button key={n.id} type="button" aria-pressed={on} onClick={toggle} className={`rounded border px-2 py-0.5 text-xs ${on ? "bg-paper text-ink" : "border-bone/20 text-bone"}`}>{n.name}</button>;
                    })}
                  </div>
                </div>
              ))}
              <Button variant="outline" onClick={completeSectors}>一键补全未分配地点</Button>
              <p className="text-xs text-muted">未分配地点：{spec.nodes.filter((n) => !assigned.has(n.id)).map((n) => n.name).join("、") || "无"}</p>

              <h3 className="font-display">特殊规则</h3>
              <div className="flex flex-wrap gap-2 text-sm">
                <label className="flex items-center gap-1"><input type="checkbox" checked={!!spec.rules?.coastalSupport} onChange={(e) => patchRule("coastalSupport", e.target.checked)} />沿海火力支援</label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={!!spec.rules?.encirclementBonus} onChange={(e) => patchRule("encirclementBonus", e.target.checked)} />多向合围加成</label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={!!spec.rules?.besiegedSupply} onChange={(e) => patchRule("besiegedSupply", e.target.checked)} />围城断粮压力</label>
                <label className="flex items-center gap-1">无线电配额<input type="number" min={1} max={6} className="ml-1 w-16 bg-ink p-1" value={spec.rules?.radioQuota ?? 3} onChange={(e) => patchRule("radioQuota", Number(e.target.value))} /></label>
              </div>

              <h3 className="font-display">人物与剧情选项</h3>
              <label className="block text-sm">人物姓名<input className="w-full bg-ink p-2 rounded" value={spec.character?.name ?? "书记官"} maxLength={32} onChange={(e) => patch({ character: { name: e.target.value, bio: spec.character?.bio ?? "整理记录。" } })} /></label>
              <label className="block text-sm">人物背景<textarea className="w-full bg-ink p-2 rounded" value={spec.character?.bio ?? "整理记录。"} maxLength={300} onChange={(e) => patch({ character: { name: spec.character?.name ?? "书记官", bio: e.target.value } })} /></label>
              {(["title", "body", "yes", "no"] as const).map((k, i) => (
                <label key={k} className="block text-sm">{["决断标题", "决断正文", "公开记录选项", "个人记录选项"][i]}<input className="w-full bg-ink p-2 rounded" value={(spec.decision ?? { title: "档案的去向", body: "是否整理入档？", yes: "整理入档", no: "保留个人记录" })[k]} onChange={(e) => patch({ decision: { ...(spec.decision ?? { title: "档案的去向", body: "是否整理入档？", yes: "整理入档", no: "保留个人记录" }), [k]: e.target.value } })} /></label>
              ))}

              <h3 className="font-display">文本事件</h3>
              {spec.events.map((ev, i) => (
                <div className="space-y-2 border border-bone/15 rounded p-2" key={i}>
                  <input aria-label="事件日期" type="number" className="w-full bg-ink p-2" value={ev.turn} onChange={(e) => patch({ events: spec.events.map((x, j) => (i === j ? { ...x, turn: Number(e.target.value) } : x)) })} />
                  <input aria-label="事件标题" className="w-full bg-ink p-2" value={ev.title} onChange={(e) => patch({ events: spec.events.map((x, j) => (i === j ? { ...x, title: e.target.value } : x)) })} />
                  <textarea aria-label="事件正文" className="w-full bg-ink p-2" value={ev.body} onChange={(e) => patch({ events: spec.events.map((x, j) => (i === j ? { ...x, body: e.target.value } : x)) })} />
                  <Button variant="outline" onClick={() => patch({ events: spec.events.filter((_, j) => i !== j) })}>删除事件</Button>
                </div>
              ))}
              <Button variant="outline" disabled={spec.events.length >= 30} onClick={() => patch({ events: [...spec.events, { turn: 2, title: "新来信", body: "一份待核实的记录。" }] })}>添加事件</Button>
            </div>
          )}

          {tab === 6 && (
            <div className="space-y-3">
              <div className="rounded border border-bone/15 p-2 text-sm">
                <p className="font-display">校验状态</p>
                {valid.errors.length === 0 ? <p className="text-muted">剧本有效（v{spec.version}）。可直接试玩或导出。</p> : <ul className="text-seal">{valid.errors.map((s, i) => <li key={i}>{s}</li>)}</ul>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="paper" disabled={!valid.spec} onClick={() => { if (valid.spec && window.confirm("开始新剧本将替换当前自动存档，确认？")) start(valid.spec); }}>试玩</Button>
                <Button variant="outline" disabled={!valid.spec || library.length >= 30} onClick={() => valid.spec && persist([...library, valid.spec])}>加入本地剧本库</Button>
                <Button variant="outline" disabled={!valid.spec} onClick={download}>导出 JSON</Button>
              </div>
              <textarea aria-label="导入剧本 JSON" className="w-full bg-ink p-2 rounded text-sm" placeholder="粘贴剧本 JSON（v1 或 v2）" value={raw} onChange={(e) => setRaw(e.target.value)} />
              <Button variant="outline" onClick={importJson}>导入编辑</Button>
              <h3 className="font-display">本地剧本库</h3>
              {library.map((s, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <span className="flex-1">{s.title} · v{s.version}</span>
                  <Button variant="outline" onClick={() => { setSpec(structuredClone(s)); setSelectedNode(null); setPlanId(s.plans?.[0]?.id ?? ""); }}>编辑</Button>
                  <Button variant="outline" onClick={() => { if (window.confirm("删除此剧本副本？")) persist(library.filter((_, j) => i !== j)); }}>删除</Button>
                </div>
              ))}
            </div>
          )}

          <p role="status" className="text-sm text-muted">{msg}</p>
        </>
      )}
    </section>
  );
}
