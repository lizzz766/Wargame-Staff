import { hopCount, neighbors } from "../graph";
import type { CampaignDef, GameState, OrderKind, UnitState } from "../types";
import type { Rng } from "../rng";
import { nearRout, occupiers, playerUnits, setInstantOrder } from "../umpire";
import type { JpPicture } from "./module";

export function nextOn(path: string[], loc: string) {
  const i = path.indexOf(loc);
  if (i < 0) return path[0]!;
  return path[Math.min(i + 1, path.length - 1)]!;
}

export function behindOn(path: string[], loc: string) {
  const i = path.indexOf(loc);
  if (i <= 0) return path[0]!;
  return path[i - 1]!;
}

export function go(u: UnitState | undefined, kind: OrderKind, target: string, rng: Rng) {
  if (!u?.alive || u.shattered) return;
  setInstantOrder(u, kind, target, rng);
}

export function fit(s: GameState, id: string) {
  const u = s.units[id];
  return u?.alive && !u.shattered && u.strength >= 8 ? u : undefined;
}

export function broken(u: UnitState) {
  return nearRout(u) || u.strength < u.maxStrength * 0.28 || u.cohesion < 30;
}

export function isolatedPlayer(s: GameState, c: CampaignDef): UnitState | undefined {
  const us = playerUnits(s, c);
  return us.find((u) => {
    const near = new Set(neighbors(c, u.location));
    near.add(u.location);
    return !us.some((o) => o.id !== u.id && near.has(o.location));
  });
}

export function northernmost(s: GameState, c: CampaignDef, ids: string[]) {
  const ranked = ids
    .map((id) => s.units[id])
    .filter((u): u is UnitState => !!u?.alive)
    .sort((a, b) => {
      const na = c.nodes.find((n) => n.id === a.location)?.y ?? 0;
      const nb = c.nodes.find((n) => n.id === b.location)?.y ?? 0;
      return na - nb;
    });
  return ranked[0];
}

export function weakestNode(pic: JpPicture, nodes: string[]) {
  return nodes.slice().sort((a, b) => pic.at(a) - pic.at(b))[0]!;
}

export function strongestNode(pic: JpPicture, nodes: string[]) {
  return nodes.slice().sort((a, b) => pic.at(b) - pic.at(a))[0]!;
}

export function emptyOf(s: GameState, c: CampaignDef, node: string, faction: "cn" | "jp") {
  return occupiers(s, c, node, faction).length === 0;
}

export function pocketSpots(c: CampaignDef, center: string) {
  return [center, ...neighbors(c, center)];
}

export function massOn(units: (UnitState | undefined)[], target: string, c: CampaignDef, rng: Rng) {
  const spots = pocketSpots(c, target);
  let i = 0;
  for (const u of units) {
    if (!u?.alive) continue;
    if (broken(u)) {
      go(u, "withdraw", neighbors(c, u.location)[0] ?? u.location, rng);
      continue;
    }
    go(u, "attack", spots[i % spots.length]!, rng);
    i += 1;
  }
}

export function leadFollow(leader: UnitState | undefined, follower: UnitState | undefined, path: string[], rng: Rng) {
  if (leader?.alive) go(leader, "attack", nextOn(path, leader.location), rng);
  if (!follower?.alive) return;
  if (!leader?.alive) {
    go(follower, "attack", nextOn(path, follower.location), rng);
    return;
  }
  const li = path.indexOf(leader.location);
  const fi = path.indexOf(follower.location);
  if (fi >= 0 && li >= 0 && fi >= li) go(follower, "hold", follower.location, rng);
  else go(follower, "attack", nextOn(path, follower.location), rng);
}

export function nearestFriendly(s: GameState, c: CampaignDef, from: string, faction: "cn" | "jp") {
  const pool = Object.values(s.units).filter((u) => {
    if (!u.alive || u.shattered) return false;
    const t = c.units.find((x) => x.id === u.id);
    return t?.faction === faction;
  });
  let best: UnitState | undefined;
  let d = 99;
  for (const u of pool) {
    const h = hopCount(c, from, u.location);
    if (h < d) {
      d = h;
      best = u;
    }
  }
  return best;
}
