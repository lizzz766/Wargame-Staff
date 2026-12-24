import type { EvalScratch, GameState } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, nextOn } from "./tactics";

const RAIL = ["xiangtan", "hengshan", "hengyang", "leiyang"];

function attitudeOf(s: GameState, allyId: string, fallback = 50) {
  const v = s.flags[`ally:${allyId}:attitude`];
  return typeof v === "number" ? v : fallback;
}

export function planHengyang(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const d68 = s.units["jp-68"]!;
  const d116 = s.units["jp-116"]!;
  const d58 = s.units["jp-58"];
  const hill = pic.at("hengshan");
  const city = pic.at("hengyang");
  const relief = pic.at("leiyang") > 22;

  if (broken(d68) && broken(d116)) {
    s.jpIntent = "攻城受挫。改为巩固衡山，切断粤汉，不再强攻城垣。";
    go(d68, "hold", "hengshan", rng);
    go(d116, "hold", d116.location, rng);
    if (d58?.alive) go(d58, "attack", "leiyang", rng);
    return;
  }

  if (s.turn <= 2) {
    s.jpIntent = "先切衡山。城可以后打。68师团沿铁路，116师团走南岳侧翼，不在湘潭过夜。";
    go(d68, "attack", nextOn(RAIL, d68.location), rng);
    go(d116, "attack", d116.location === "xiangtan" ? "hengshan" : d116.location === "hengshan" ? "nanyue" : "zhuhui", rng);
    return;
  }

  if (relief && d58?.alive) {
    s.jpIntent = "耒阳有兵。58师团去拦62军，68、116继续围城。解围部队比城墙优先。";
    go(d58, "attack", "leiyang", rng);
  } else if (d58?.alive) {
    go(d58, "attack", nextOn(["xiangtan", "hengshan", "qidong"], d58.location === "xiangtan" ? "xiangtan" : d58.location), rng);
    if (d58.location === "hengshan" || d58.location === "hengyang") go(d58, "attack", "qidong", rng);
  }

  s.jpIntent =
    hill < 12 && s.turn >= 3
      ? "衡山已乱。开始攻城，同时派一部切耒阳，让薛岳的电报也断。"
      : "继续压衡山、珠晖。城防还厚，不把三个师团塞进同一个门口。";

  if (city < 36 && s.turn >= 3) {
    go(d68, "attack", "hengyang", rng);
    go(d116, "attack", pic.at("zhuhui") < 18 ? "zhuhui" : "hengyang", rng);
  } else {
    go(d68, "attack", nextOn(RAIL, d68.location), rng);
    go(d116, "attack", d116.location === "nanyue" ? "zhuhui" : nextOn(["xiangtan", "hengshan", "nanyue", "zhuhui"], d116.location), rng);
  }
}

export function planHengyangAllies(s: GameState, c: Parameters<NonNullable<CampaignModule["planAllies"]>>[1], rng: Parameters<NonNullable<CampaignModule["planAllies"]>>[2], _pic: JpPicture) {
  const att = attitudeOf(s, "xue", 44);
  for (const id of ["cn-62", "cn-79"]) {
    const u = s.units[id];
    if (!u?.alive || u.shattered) continue;
    if (att < 28) {
      go(u, "hold", u.location, rng);
      continue;
    }
    if (u.strength < u.maxStrength * 0.32 || u.cohesion < 32) {
      go(u, "withdraw", c.hqNode, rng);
      continue;
    }
    if (u.location === "hengyang" || u.location === "zhuhui") {
      go(u, "hold", u.location, rng);
    } else {
      go(u, att >= 55 ? "attack" : "move", "hengyang", rng);
    }
  }
}

export const hengyangModule: CampaignModule = {
  id: "hengyang",
  planJapanese: planHengyang,
  planAllies: planHengyangAllies,
  staffHint: (s) => ({
    text: s.flags.c2Collapse
      ? "参谋处：北路已断。再写出击令也到不了珠晖。能做的是保耒阳，或承认失联。"
      : s.turn <= 2
        ? "参谋处：他们要衡山，不是今晚就爬城。190师若都填在城里，北路会空。"
        : "参谋处：62军不会准时。衡山还在，电报还在。",
    suggested: s.flags.c2Collapse ? "能听见的部队去耒阳或常宁。不要再督战失联的师。" : "一部看衡山，一部看耒阳，不要三师都进衡阳城。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const city = occupiers(s, c, "hengyang", "cn").length > 0 && occupiers(s, c, "hengyang", "jp").length === 0;
    if (city) {
      score += 16;
      details.push("衡阳仍在第十军手里。");
    } else {
      score -= 22;
      details.push("衡阳失守。");
    }
    if (s.flags.c2Collapse) details.push("指挥中断发生过。闪击打到了电报。");
    else {
      score += 10;
      details.push("电报一直还能用。");
    }
    if (occupiers(s, c, "leiyang", "cn").length > 0) {
      score += 6;
      details.push("耒阳通路还在。");
    }
    return { ...scratch, score, details };
  },
  finishEarly: (s) =>
    s.turn >= 5 &&
    Object.values(s.units).some((u) => u.id.startsWith("jp") && u.alive && !u.shattered && u.location === "hengyang") &&
    !Object.values(s.units).some((u) => u.id.startsWith("cn") && u.alive && !u.shattered && u.location === "hengyang"),
};
