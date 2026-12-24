import type { CampaignDef, EvalScratch, GameState } from "../types";
import { occupiers, playerUnits } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, isolatedPlayer, massOn } from "./tactics";

export function planSiping2(s: GameState, c: CampaignDef, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const v1 = s.units["jp-1"]!;
  const v2 = s.units["jp-2"]!;
  const v6 = s.units["jp-6"]!;
  const cnNorth = playerUnits(s, c).filter((u) => ["siping", "gongzhuling", "dongfeng"].includes(u.location));
  const lone = isolatedPlayer(s, c);
  const sipingCn = pic.at("siping");

  if (broken(v1) && broken(v2)) {
    s.jpIntent = "纵队受损。向公主岭以北收缩，不再决战四平。";
    go(v1, "withdraw", "gongzhuling", rng);
    go(v2, "hold", "gongzhuling", rng);
    go(v6, "withdraw", "shuangliao", rng);
    return;
  }

  const bait = s.turn <= 2 && sipingCn < 40;
  if (bait) {
    s.jpIntent = "四平只留一部接触。1纵准备北撤，2纵在公主岭示形，6纵继续隐蔽于双辽。让他们以为我们垮了。";
    go(v1, sipingCn > 24 ? "withdraw" : "hold", sipingCn > 24 ? "gongzhuling" : "siping", rng);
    go(v2, "hold", "gongzhuling", rng);
    go(v6, "hold", "shuangliao", rng);
    return;
  }

  const prey = lone && ["siping", "gongzhuling", "quantou", "dongfeng"].includes(lone.location) ? lone : cnNorth[0];
  if (prey && (s.turn >= 3 || s.flags.chasedNorth)) {
    s.jpIntent = `北进的那一军已经突出。三纵不攻城，围${prey.id === "cn-n1" ? "新1军" : "突出部"}，切断它和开原的电报。`;
    massOn([v1, v2, v6], prey.location, c, rng);
    return;
  }

  s.jpIntent = "1纵在四平接触，2、6纵从公主岭、双辽向铁路靠拢。等他们把军分成几截。";
  go(v1, "attack", sipingCn < 20 ? "siping" : "quantou", rng);
  go(v2, "attack", "siping", rng);
  go(v6, "attack", pic.at("lishu") < 16 ? "lishu" : "siping", rng);
}

export const siping2Module: CampaignModule = {
  id: "siping2",
  planJapanese: planSiping2,
  staffHint: (s) => ({
    text:
      s.turn <= 2
        ? "参谋处：四平好像要弃。没有搜索双辽之前，不要把新1军独自送过城北。"
        : s.flags.chasedNorth
          ? "参谋处：追击令已经在路上。过了四平，收令要隔夜。西面仍无报。"
          : "参谋处：共军不会只在铁路上。空着的西翼比北面的尘土要紧。",
    suggested: s.turn <= 2 ? "搜索梨树、双辽，再决定过不过四平。" : "把突出的军收回铁路，不要在公主岭过夜。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const sipingCn = occupiers(s, c, "siping", "cn").length > 0;
    const pocketed = playerUnits(s, c).some((u) => u.shattered || (u.location === "gongzhuling" && occupiers(s, c, "gongzhuling", "jp").length > 0));
    if (sipingCn) {
      score += 14;
      details.push("四平在我手。");
    } else details.push("四平没有拿住。");
    if (pocketed) {
      score -= 18;
      details.push("有军在城北突出，遭到反击。");
    } else {
      score += 10;
      details.push("没有把一军单独送进公主岭。");
    }
    if (s.flags.chasedNorth) details.push("下过追击令。");
    return { ...scratch, score, details };
  },
};
