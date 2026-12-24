import type {
  CombatDrm,
  CombatMode,
  CombatOddsColumn,
  CombatRecord,
  CombatResultCode,
  Faction,
  PublicCombatReport,
  Terrain,
} from "./types";

/** Ordered CRT odds columns, from worst to best for the attacker. */
export const CRT_COLUMNS: readonly CombatOddsColumn[] = ["1:3", "1:2", "1:1", "2:1", "3:1", "4:1+"];

/** Map a raw attacker/defender power ratio to its CRT odds column. */
export function oddsColumnFromRatio(ratio: number): CombatOddsColumn {
  if (ratio < 0.42) return "1:3";
  if (ratio < 0.70) return "1:2";
  if (ratio < 1.43) return "1:1";
  if (ratio < 2.25) return "2:1";
  if (ratio < 3.50) return "3:1";
  return "4:1+";
}

/** CRT result codes indexed by `modifiedRoll - 2` for each odds column (2d6 = 2..12). */
export const CRT_TABLE: Record<CombatOddsColumn, readonly CombatResultCode[]> = {
  "1:3": ["AR", "AR", "AR", "AR", "AR", "AR", "CA", "CA", "CA", "EX", "EX"],
  "1:2": ["AR", "AR", "AR", "AR", "CA", "CA", "CA", "EX", "EX", "DR", "DR"],
  "1:1": ["AR", "AR", "AR", "CA", "CA", "CA", "EX", "EX", "DR", "DR", "DE"],
  "2:1": ["AR", "CA", "CA", "EX", "EX", "EX", "DR", "DR", "DR", "DE", "DE"],
  "3:1": ["CA", "EX", "EX", "EX", "DR", "DR", "DR", "DE", "DE", "DE", "DE"],
  "4:1+": ["EX", "EX", "DR", "DR", "DR", "DE", "DE", "DE", "DE", "DE", "DE"],
};

/** Base percentages, cohesion losses and retreat side for each CRT result code. */
export const CRT_RESULT_STATS: Record<
  CombatResultCode,
  { attPct: number; defPct: number; attCoh: number; defCoh: number; retreat: "none" | "att" | "def" }
> = {
  AR: { attPct: 0.16, defPct: 0.06, attCoh: 8, defCoh: 3, retreat: "att" },
  CA: { attPct: 0.11, defPct: 0.11, attCoh: 5, defCoh: 5, retreat: "none" },
  EX: { attPct: 0.15, defPct: 0.15, attCoh: 7, defCoh: 7, retreat: "none" },
  DR: { attPct: 0.08, defPct: 0.16, attCoh: 4, defCoh: 9, retreat: "def" },
  DE: { attPct: 0.06, defPct: 0.22, attCoh: 3, defCoh: 13, retreat: "def" },
};

/** Terrain-based defensive DRM for assault combat. */
export function terrainDefenseDrm(terrain: Terrain): { label: string; value: number } | null {
  switch (terrain) {
    case "mountain":
      return { label: "山地防守", value: -2 };
    case "pass":
      return { label: "关口防守", value: -2 };
    case "city":
      return { label: "市区巷战", value: -2 };
    case "town":
      return { label: "城镇防守", value: -1 };
    case "valley":
      return { label: "谷地防守", value: -1 };
    default:
      return null;
  }
}

export interface CombatDrmInput {
  mode: CombatMode;
  terrain: Terrain;
  attackerFaction: Faction;
  defenderHasFort: boolean;
  defenderHolding: boolean;
  attackerRiverCrossing: boolean;
  attackerAmbush: boolean;
  defenderAmbush: boolean;
  attackerEncircled: boolean;
  defenderEncircled: boolean;
  coastalJpSupport: boolean;
}

/** Build the deterministic DRM list for one combat. Supply and fatigue stay in unitPower. */
export function computeCombatDrms(input: CombatDrmInput): { drms: CombatDrm[]; totalDrm: number } {
  const drms: CombatDrm[] = [];

  if (input.mode === "assault") {
    const defensive: CombatDrm[] = [];
    const terrainDrm = terrainDefenseDrm(input.terrain);
    if (terrainDrm) {
      defensive.push({ label: terrainDrm.label, value: terrainDrm.value, publicObservable: true });
    }
    if (input.defenderHasFort) {
      defensive.push({ label: "工事防守", value: -1, publicObservable: true });
    }
    if (input.defenderHolding) {
      defensive.push({
        label: "固守防御",
        value: -1,
        publicObservable: input.attackerFaction === "jp",
      });
    }

    const defensiveSum = defensive.reduce((sum, d) => sum + d.value, 0);
    if (defensiveSum < -4) {
      let excess = defensiveSum + 4;
      for (let i = defensive.length - 1; i >= 0 && excess < 0; i--) {
        const d = defensive[i];
        const add = Math.min(-d.value, -excess);
        d.value += add;
        excess += add;
      }
      for (let i = defensive.length - 1; i >= 0; i--) {
        if (defensive[i].value === 0) defensive.splice(i, 1);
      }
    }
    drms.push(...defensive);

    if (input.attackerRiverCrossing) {
      drms.push({
        label: "渡河进攻",
        value: -1,
        publicObservable: input.attackerFaction === "cn",
      });
    }
  }

  if (input.attackerAmbush && !input.defenderAmbush) {
    drms.push({
      label: "伏击先手",
      value: 2,
      publicObservable: input.attackerFaction === "cn",
    });
  }
  if (input.defenderAmbush && !input.attackerAmbush) {
    drms.push({
      label: "遭敌伏击",
      value: -2,
      publicObservable: input.attackerFaction === "jp",
    });
  }

  if (input.defenderEncircled) {
    drms.push({ label: "守方受围", value: 1, publicObservable: false });
  }
  if (input.attackerEncircled) {
    drms.push({ label: "攻方受围", value: -1, publicObservable: false });
  }

  if (input.coastalJpSupport) {
    drms.push({
      label: "沿海火力",
      value: input.attackerFaction === "jp" ? 1 : -1,
      publicObservable: true,
    });
  }

  return {
    drms,
    totalDrm: drms.reduce((sum, d) => sum + d.value, 0),
  };
}

export interface CombatResolutionInput {
  mode: CombatMode;
  attackerFaction: Faction;
  attPower: number;
  defPower: number;
  dice: [number, number];
  drms: CombatDrm[];
  totalDrm: number;
  asymmetry: "resistance" | "symmetric";
}

export interface CombatResolutionOutput {
  odds: CombatOddsColumn;
  rawRoll: number;
  modifiedRoll: number;
  resultCode: CombatResultCode;
  attLossPct: number;
  defLossPct: number;
  attCohLoss: number;
  defCohLoss: number;
  retreat: "none" | "att" | "def";
}

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

/** Resolve a deterministic 2d6 combat roll. */
export function resolveCombatRoll(input: CombatResolutionInput): CombatResolutionOutput {
  const { mode, attPower, defPower, dice, totalDrm } = input;
  const rawRoll = dice[0] + dice[1];
  const modifiedRoll = clamp(rawRoll + totalDrm, 2, 12);
  const ratio = attPower / Math.max(1, defPower);
  const odds = oddsColumnFromRatio(ratio);

  if (mode === "assault") {
    const resultCode = CRT_TABLE[odds][modifiedRoll - 2];
    const base = CRT_RESULT_STATS[resultCode];
    const adv = clamp(
      (rawRoll + totalDrm - 7) * 0.03 + Math.log(clamp(ratio, 0.25, 4)) * 0.055,
      -0.35,
      0.35,
    );
    const attLossPct = clamp(base.attPct * (1 - adv), 0.03, 0.32);
    const defLossPct = clamp(base.defPct * (1 + adv), 0.03, 0.32);
    const attCohLoss = Math.max(1, Math.round(base.attCoh * (1 - adv * 0.5)));
    const defCohLoss = Math.max(1, Math.round(base.defCoh * (1 + adv * 0.5)));
    let retreat = base.retreat;
    if (resultCode === "AR" && modifiedRoll > 3) retreat = "none";
    return {
      odds,
      rawRoll,
      modifiedRoll,
      resultCode,
      attLossPct,
      defLossPct,
      attCohLoss,
      defCohLoss,
      retreat,
    };
  }

  const clampedRatio = clamp(ratio, 0.25, 4);
  const s = rawRoll - 7 + totalDrm;
  const score = Math.log2(clampedRatio) * 2 + s;
  let resultCode: CombatResultCode;
  let baseAttPct: number;
  let baseDefPct: number;
  let baseAttCoh: number;
  let baseDefCoh: number;
  let retreat: "none" | "att" | "def";

  if (score <= -4) {
    resultCode = "AR";
    baseAttPct = 0.20;
    baseDefPct = 0.07;
    baseAttCoh = 11;
    baseDefCoh = 3;
    retreat = "att";
  } else if (score <= -1.75) {
    resultCode = "AR";
    baseAttPct = 0.16;
    baseDefPct = 0.08;
    baseAttCoh = 8;
    baseDefCoh = 4;
    retreat = "none";
  } else if (score < 1.75) {
    const isExchange = Math.abs(rawRoll - 7) <= 1;
    resultCode = isExchange ? "EX" : "CA";
    if (isExchange) {
      baseAttPct = 0.14;
      baseDefPct = 0.14;
      baseAttCoh = 7;
      baseDefCoh = 7;
    } else {
      baseAttPct = 0.11;
      baseDefPct = 0.11;
      baseAttCoh = 5;
      baseDefCoh = 5;
    }
    retreat = "none";
  } else if (score < 4) {
    resultCode = "DR";
    baseAttPct = 0.08;
    baseDefPct = 0.16;
    baseAttCoh = 4;
    baseDefCoh = 8;
    retreat = "none";
  } else {
    resultCode = "DE";
    baseAttPct = 0.07;
    baseDefPct = 0.20;
    baseAttCoh = 3;
    baseDefCoh = 11;
    retreat = "def";
  }

  const adv = clamp(score * 0.045, -0.35, 0.35);
  const attLossPct = clamp(baseAttPct * (1 - adv), 0.03, 0.32);
  const defLossPct = clamp(baseDefPct * (1 + adv), 0.03, 0.32);
  const attCohLoss = Math.max(1, Math.round(baseAttCoh * (1 - adv * 0.4)));
  const defCohLoss = Math.max(1, Math.round(baseDefCoh * (1 + adv * 0.4)));

  return {
    odds,
    rawRoll,
    modifiedRoll,
    resultCode,
    attLossPct,
    defLossPct,
    attCohLoss,
    defCohLoss,
    retreat,
  };
}

/** Build the strictly whitelisted, fog-safe public report from a full combat record. */
export function toPublicCombatReport(
  rec: CombatRecord,
  cnOwnAction: "attack" | "defend" | "meeting",
  cnLossRatio: number,
  cnRetreated: boolean,
): PublicCombatReport {
  const observableMods = rec.drms
    .filter((d) => d.publicObservable)
    .map((d) => ({ label: d.label, value: d.value }));
  const ownLossBand: PublicCombatReport["ownLossBand"] =
    cnLossRatio < 0.09 ? "light" : cnLossRatio < 0.17 ? "moderate" : "heavy";
  let assessment: PublicCombatReport["assessment"];
  if (rec.attackerFaction === "cn") {
    assessment =
      rec.resultCode === "DR" || rec.resultCode === "DE"
        ? "favorable"
        : rec.resultCode === "AR"
          ? "unfavorable"
          : "contested";
  } else {
    assessment =
      rec.resultCode === "AR"
        ? "favorable"
        : rec.resultCode === "DR" || rec.resultCode === "DE"
          ? "unfavorable"
          : "contested";
  }
  return {
    turn: rec.turn,
    nodeId: rec.nodeId,
    observedTurn: rec.turn,
    terrain: rec.terrain,
    ownAction: cnOwnAction,
    dice: [rec.dice[0], rec.dice[1]],
    observableMods,
    assessment,
    ownLossBand,
    ownRetreated: cnRetreated,
  };
}
