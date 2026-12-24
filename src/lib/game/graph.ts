import type { CampaignDef, EdgeKind, MapNode, Weather } from "./types";

export function nodeById(c: CampaignDef, id: string): MapNode {
  const n = c.nodes.find((x) => x.id === id);
  if (!n) throw new Error(`unknown node ${id}`);
  return n;
}

export function nodeName(c: CampaignDef, id: string) {
  return c.nodes.find((x) => x.id === id)?.name ?? id;
}

export function isOffmap(c: CampaignDef, id: string) {
  return !!c.nodes.find((x) => x.id === id)?.offmap;
}

export function adjacency(c: CampaignDef) {
  const m = new Map<string, { to: string; cost: number; kind: EdgeKind }[]>();
  for (const n of c.nodes) m.set(n.id, []);
  for (const e of c.edges) {
    m.get(e.from)?.push({ to: e.to, cost: e.cost, kind: e.kind });
    m.get(e.to)?.push({ to: e.from, cost: e.cost, kind: e.kind });
  }
  return m;
}

export function bfsPath(c: CampaignDef, from: string, to: string, opts?: { blocked?: Set<string> }): string[] | null {
  if (from === to) return [from];
  const adj = adjacency(c);
  const blocked = opts?.blocked;
  const prev = new Map<string, string | null>([[from, null]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift()!;
    for (const e of adj.get(cur) ?? []) {
      if (prev.has(e.to)) continue;
      if (blocked?.has(e.to) && e.to !== to && e.to !== from) continue;
      prev.set(e.to, cur);
      if (e.to === to) {
        const path = [to];
        let p: string | null = cur;
        while (p) {
          path.push(p);
          p = prev.get(p) ?? null;
        }
        path.reverse();
        return path;
      }
      q.push(e.to);
    }
  }
  return null;
}

export function hopCount(c: CampaignDef, from: string, to: string) {
  const p = bfsPath(c, from, to);
  return p ? p.length - 1 : 99;
}

export function stepToward(c: CampaignDef, from: string, to: string, opts?: { blocked?: Set<string> }) {
  const around = bfsPath(c, from, to, opts);
  if (around && around.length >= 2) return around[1]!;
  if (opts?.blocked?.size) {
    const direct = bfsPath(c, from, to);
    if (direct && direct.length >= 2) return direct[1]!;
  }
  return from;
}

export function neighbors(c: CampaignDef, id: string) {
  return (adjacency(c).get(id) ?? []).map((e) => e.to);
}

export function edgeKind(c: CampaignDef, a: string, b: string): EdgeKind | null {
  return (adjacency(c).get(a) ?? []).find((x) => x.to === b)?.kind ?? null;
}

export function edgeCost(c: CampaignDef, a: string, b: string) {
  return (adjacency(c).get(a) ?? []).find((x) => x.to === b)?.cost ?? 1;
}

export function telegraphPathClear(c: CampaignDef, heldByJp: Set<string>, from: string, to: string) {
  if (!c.nodes.some(n=>n.id===from) || !c.nodes.some(n=>n.id===to)) return false;
  if (from===to) return true;
  const blocked=new Set(c.nodes.filter(n=>heldByJp.has(n.id)&&(n.rail||n.terrain==="town"||n.terrain==="city"||n.hq)).map(n=>n.id));
  if(blocked.has(to))return false;
  return bfsPath(c,from,to,{blocked})!==null;
}

export function railPathClear(c: CampaignDef, blocked: Set<string>, from: string, to: string) {
  const start = c.nodes.find((n) => n.id === from);
  const end = c.nodes.find((n) => n.id === to);
  if (!start || (!start.rail && start.terrain !== "rail")) return false;
  if (!end || (!end.rail && end.terrain !== "rail")) return false;
  if (from === to) return true;
  const adj = adjacency(c);
  const seen = new Set([from]);
  const q = [from];
  while (q.length) {
    const cur = q.shift()!;
    for (const e of adj.get(cur) ?? []) {
      if (e.kind !== "rail") continue;
      if (seen.has(e.to)) continue;
      if (blocked.has(e.to) && e.to !== to) continue;
      if (e.to === to) return true;
      seen.add(e.to);
      q.push(e.to);
    }
  }
  return false;
}

export function zocCork(c: CampaignDef, from: string, to: string, enemyHeld: Set<string>): string | null {
  if (from === to || enemyHeld.has(to)) return null;
  if (isOffmap(c, from) || isOffmap(c, to)) return null;
  const fromN = new Set(neighbors(c, from));
  for (const e of neighbors(c, to)) {
    if (!enemyHeld.has(e) || isOffmap(c, e)) continue;
    if (fromN.has(e)) return e;
  }
  return null;
}

export function legalOrderNodes(c: CampaignDef, from: string) {
  const out = new Set<string>([from]);
  for (const n of neighbors(c, from)) out.add(n);
  const adj = adjacency(c);
  for (const n of neighbors(c, from)) {
    for (const e of adj.get(n) ?? []) out.add(e.to);
  }
  return [...out];
}

export function edgeMoveCost(
  c: CampaignDef,
  from: string,
  to: string,
  weather: Weather = "clear",
  tags: string[] = [],
): number {
  const edge = (adjacency(c).get(from) ?? []).find((x) => x.to === to);
  if (!edge) return Infinity;
  if (
    (weather === "mud" || weather === "rain") &&
    tags.includes("motor") &&
    !tags.includes("armor") &&
    edge.kind !== "rail" &&
    edge.kind !== "road"
  ) {
    return Infinity;
  }
  const baseCost = Math.max(1, edge.cost);
  if (edge.kind === "rail") return (weather === "mud" ? 2 : 1) * baseCost;
  if (edge.kind === "road") return (weather === "mud" ? 3 : 2) * baseCost;
  if (edge.kind === "trail") return (baseCost >= 2 ? 4 : 2) + (weather === "mud" ? 1 : 0);
  return (baseCost >= 2 ? 4 : 3) + (weather === "mud" ? 1 : 0);
}

export function enemyZocSet(c: CampaignDef, enemyHeld: Set<string>): Set<string> {
  const out = new Set<string>();
  const adj = adjacency(c);
  for (const held of enemyHeld) {
    if (isOffmap(c, held)) continue;
    for (const e of adj.get(held) ?? []) {
      if (isOffmap(c, e.to)) continue;
      if (enemyHeld.has(e.to)) continue;
      out.add(e.to);
    }
  }
  return out;
}

export interface WeightedPathOpts {
  weather?: Weather;
  tags?: string[];
  blockedNodes?: Set<string>;
  avoidNodes?: Set<string>;
  avoidPenalty?: number;
  blockedEdge?: (from: string, to: string) => boolean;
  allowTargetBlocked?: boolean;
}

export function shortestPathWeighted(
  c: CampaignDef,
  from: string,
  to: string,
  opts?: WeightedPathOpts,
): string[] | null {
  if (from === to) return [from];
  const nodeIndex = new Map(c.nodes.map((n, i) => [n.id, i]));
  if (!nodeIndex.has(from) || !nodeIndex.has(to)) return null;
  if (!opts?.allowTargetBlocked && opts?.blockedNodes?.has(to)) return null;
  const adj = adjacency(c);
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string | null>([[from, null]]);
  const visited = new Set<string>();
  while (true) {
    let cur: string | null = null;
    let best = Infinity;
    let bestIdx = Infinity;
    for (const [id, d] of dist) {
      if (visited.has(id)) continue;
      const idx = nodeIndex.get(id) ?? 9999;
      if (d < best || (d === best && idx < bestIdx)) {
        cur = id;
        best = d;
        bestIdx = idx;
      }
    }
    if (cur === null) break;
    if (cur === to) {
      const path: string[] = [];
      let p: string | null = cur;
      while (p !== null) {
        path.push(p);
        p = prev.get(p) ?? null;
      }
      path.reverse();
      return path;
    }
    visited.add(cur);
    const curIdx = nodeIndex.get(cur) ?? 9999;
    for (const e of adj.get(cur) ?? []) {
      if (visited.has(e.to)) continue;
      if (opts?.blockedNodes?.has(e.to) && !(opts?.allowTargetBlocked && e.to === to)) continue;
      if (opts?.blockedEdge?.(cur, e.to)) continue;
      let stepCost = edgeMoveCost(c, cur, e.to, opts?.weather ?? "clear", opts?.tags ?? []);
      if (!Number.isFinite(stepCost)) continue;
      if (e.to !== to && opts?.avoidNodes?.has(e.to)) stepCost += opts.avoidPenalty ?? 12;
      const alt = best + stepCost;
      const oldDist = dist.get(e.to);
      const oldPrevIdx = nodeIndex.get(prev.get(e.to) ?? "") ?? 9999;
      if (oldDist === undefined || alt < oldDist || (alt === oldDist && curIdx < oldPrevIdx)) {
        dist.set(e.to, alt);
        prev.set(e.to, cur);
      }
    }
  }
  return null;
}

export function stepTowardWeighted(
  c: CampaignDef,
  from: string,
  to: string,
  opts?: WeightedPathOpts,
): string | null {
  if (from === to) return from;
  const p = shortestPathWeighted(c, from, to, opts);
  return p && p.length >= 2 ? p[1]! : null;
}
