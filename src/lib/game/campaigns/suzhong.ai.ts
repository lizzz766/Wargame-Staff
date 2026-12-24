import type { EvalScratch } from "../types";
import { occupiers, playerUnits } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, isolatedPlayer, massOn, weakestNode } from "./tactics";

const GARRISONS = ["taixing", "rugao", "haian", "shaobo", "dingyan", "libao"];

export function planSuzhong(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], c: Parameters<NonNullable<CampaignModule["planJapanese"]>>[1], rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const v1 = s.units["jp-1"]!;
  const v6 = s.units["jp-6"]!;
  const prey = isolatedPlayer(s, c);
  const weak = weakestNode(pic, GARRISONS);

  if (broken(v1) && broken(v6)) {
    s.jpIntent = "两师受损。改为巩固宣家堡、李堡，不再攻坚城。";
    go(v1, "withdraw", "xuanjiabao", rng);
    go(v6, "hold", "libao", rng);
    return;
  }

  const isolatedGarrison = prey && GARRISONS.includes(prey.location) ? prey.location : null;
  const target = isolatedGarrison ?? (s.turn <= 2 && pic.at("taixing") < 50 ? "taixing" : weak);

  if (s.turn <= 2) {
    s.jpIntent = "先打宣家堡、泰兴这一处孤立的旅。如皋、海安只作佯动，不让他们看清主攻。";
    go(v1, "attack", "taixing", rng);
    go(v6, "attack", "taixing", rng);
    return;
  }

  if (pic.at("nantong") < 12 && s.turn >= 6) {
    s.jpIntent = "南通空了。不再打旅，改逼司令部。";
    go(v1, "attack", "rugao", rng);
    go(v6, "attack", "nantong", rng);
    return;
  }

  s.jpIntent = `今夜打${target === "taixing" ? "泰兴" : target === "rugao" ? "如皋" : target === "haian" ? "海安" : target === "shaobo" ? "邵伯" : "最弱的那一点"}。增援来之前解决，打完就转移。`;
  massOn([v1, v6], target, c, rng);
}

export const suzhongModule: CampaignModule = {
  id: "suzhong",
  planJapanese: planSuzhong,
  staffHint: (s) => ({
    text:
      s.turn <= 2
        ? "参谋处：宣家堡有队伍。没有搜索李堡之前，不要把49师也送去泰兴。"
        : "参谋处：他们打完一处会换下一处。增援令在路上的时候，原处往往已经打完了。",
    suggested: "83旅能靠向如皋则靠。海安不要空。邵伯的25师不是今日能用的。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const haian = occupiers(s, c, "haian", "cn").length > 0;
    const nantong = occupiers(s, c, "nantong", "cn").length > 0 && occupiers(s, c, "nantong", "jp").length === 0;
    const pocketed = playerUnits(s, c).some((u) => u.shattered);
    if (haian) {
      score += 10;
      details.push("海安还在。");
    } else details.push("海安丢了。");
    if (nantong) {
      score += 8;
      details.push("南通司令部还在。");
    } else {
      score -= 16;
      details.push("南通暴露。");
    }
    if (pocketed) {
      score -= 16;
      details.push("有旅被吃掉。");
    } else {
      score += 10;
      details.push("没有把一旅单独送给他们。");
    }
    return { ...scratch, score, details };
  },
};
