import type { EvalScratch } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, isolatedPlayer, massOn } from "./tactics";

export function planLaiwu(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], c: Parameters<NonNullable<CampaignModule["planJapanese"]>>[1], rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const v1 = s.units["jp-1"]!;
  const v4 = s.units["jp-4"]!;
  const v6 = s.units["jp-6"]!;
  const v8 = s.units["jp-8"]!;
  const prey = isolatedPlayer(s, c);
  const c73 = s.units["cn-73"];
  const south = c73 && ["laiwu", "yanzhuang", "xintai"].includes(c73.location);

  if ([v1, v4, v6, v8].filter((u) => broken(u)).length >= 3) {
    s.jpIntent = "各纵伤亡过重。改为切断胶济路，不再围莱芜。";
    go(v6, "attack", "mingshui", rng);
    go(v8, "hold", "tusikou", rng);
    go(v1, "withdraw", "yanzhuang", rng);
    go(v4, "hold", "xintai", rng);
    return;
  }

  if (s.turn <= 2 && !s.flags.pushedSouth) {
    s.jpIntent = "让73军再往南走一日。8纵卡吐丝口，其余隐蔽靠拢莱芜。不在新泰打响。";
    go(v8, "attack", pic.at("tusikou") < 20 ? "tusikou" : "boshan", rng);
    go(v6, "hold", "boshan", rng);
    go(v1, "hold", "yanzhuang", rng);
    go(v4, "hold", "xintai", rng);
    return;
  }

  const target = prey && south ? prey.location : south ? "laiwu" : "tusikou";
  s.jpIntent = south
    ? "73军还在莱芜以南。四纵合围莱芜，8纵死卡吐丝口。46军不必打——它自己会让开。"
    : "他们开始往北缩。8纵、6纵在吐丝口拦头，1、4纵咬尾。";
  massOn([v1, v4], target, c, rng);
  go(v8, "attack", "tusikou", rng);
  go(v6, "attack", pic.at("tusikou") > 24 ? "laiwu" : "tusikou", rng);
}

export function planLaiwuAllies(s: Parameters<NonNullable<CampaignModule["planAllies"]>>[0], _c: Parameters<NonNullable<CampaignModule["planAllies"]>>[1], rng: Parameters<NonNullable<CampaignModule["planAllies"]>>[2]) {
  const u = s.units["cn-46"];
  if (!u?.alive) return;
  s.flags["ally:han:attitude"] = 16;
  if (s.turn <= 2) go(u, "hold", "xintai", rng);
  else if (["laiwu", "yanzhuang"].includes(u.location) || s.gunfireNodes.length) go(u, "withdraw", "xintai", rng);
  else go(u, "hold", "xintai", rng);
}

export const laiwuModule: CampaignModule = {
  id: "laiwu",
  planJapanese: planLaiwu,
  planAllies: planLaiwuAllies,
  staffHint: (s) => ({
    text: s.flags.pushedSouth
      ? "参谋处：南进令已在路上。吐丝口今天的报，济南要明天才看见。"
      : s.turn <= 2
        ? "参谋处：73军在莱芜。46军的「正常」不可信。吐丝口比新泰重要。"
        : "参谋处：南面若再无报，就当73军已经失联。能做的是把吐丝口填上。",
    suggested: "令73军转进吐丝口。12军去山口，不要等46军。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const u73 = s.units["cn-73"];
    const gate = occupiers(s, c, "tusikou", "cn").length > 0;
    if (u73?.alive && !u73.shattered && ["jinan", "mingshui", "zhangqiu", "tusikou"].includes(u73.location)) {
      score += 18;
      details.push("73军主力撤到了北面。");
    } else if (u73?.shattered || (u73 && ["laiwu", "yanzhuang", "xintai"].includes(u73.location))) {
      score -= 22;
      details.push("73军还在口袋里。");
    }
    if (gate) {
      score += 8;
      details.push("吐丝口还在。");
    } else details.push("吐丝口被卡。");
    if (s.flags.pushedSouth) details.push("下过南进令。");
    return { ...scratch, score, details };
  },
  finishEarly: (s) => s.turn >= 4 && !!s.units["cn-73"]?.shattered,
};
