import type { EvalScratch } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go } from "./tactics";

export function planWeijian(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const u73 = s.units["jp-73"]!;
  const u46 = s.units["jp-46"]!;
  const u12 = s.units["jp-12"]!;
  const u96 = s.units["jp-96"]!;
  if (s.flags.hanLetsThrough === undefined) s.flags.hanLetsThrough = rng.chance(0.58) ? 1 : 0;
  const lets = !!s.flags.hanLetsThrough;
  const gateHot = pic.at("tusikou") > 16;
  const bagHot = pic.at("laiwu") > 22 || s.gunfireNodes.includes("laiwu");

  if (broken(u73) && (lets || broken(u46))) {
    s.jpIntent = "73军已残。残部向明水收缩。46军自保新泰。";
    go(u73, "withdraw", "tusikou", rng);
    go(u46, "hold", "xintai", rng);
    go(u12, "hold", "mingshui", rng);
    return;
  }

  if (s.turn <= 2) {
    s.jpIntent = "济南令仍是南进会合。73军还在莱芜等46军。吐丝口他们看不见有人。";
    go(u73, "hold", "laiwu", rng);
    go(u46, lets ? "hold" : "hold", "xintai", rng);
    go(u12, "hold", "mingshui", rng);
    go(u96, "hold", "zhangqiu", rng);
    return;
  }

  if (gateHot || bagHot) {
    s.jpIntent = lets
      ? "73军要往北撤。46军按韩练成的意思，不向莱芜靠。12军在明水等他们回来。"
      : "73军告急。46军奉令向莱芜靠拢——韩练成这一局没有让路。";
    go(u73, gateHot ? "withdraw" : "hold", gateHot ? "tusikou" : "laiwu", rng);
    if (lets) go(u46, "hold", "xintai", rng);
    else go(u46, "attack", s.flags.fight46 ? "xintai" : "yanzhuang", rng);
    go(u12, gateHot ? "attack" : "hold", gateHot ? "tusikou" : "mingshui", rng);
    go(u96, "hold", "zhangqiu", rng);
    return;
  }

  s.jpIntent = "仍在等济南的会合令。没有炮声，他们不会自己改口。";
  go(u73, "hold", "laiwu", rng);
  go(u46, "hold", "xintai", rng);
  go(u12, "hold", "mingshui", rng);
  go(u96, "hold", "zhangqiu", rng);
}

export const weijianModule: CampaignModule = {
  id: "weijian",
  planJapanese: planWeijian,
  staffHint: (s) => ({
    text: s.flags.trustHan
      ? "参谋处：已经按内线围莱芜。新泰若响，是信错了。吐丝口比城里要紧。"
      : s.flags.fight46
        ? "参谋处：去打新泰了。莱芜的人开始看山口。窗口在缩小。"
        : "参谋处：73军还在等会合。吐丝口空着，口袋就不存在。韩练成的信，对不上第二处。",
    suggested: "8纵卡吐丝口。莱芜可以围，不要把四纵都填进一个镇子。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const u73 = s.units["jp-73"];
    const north = u73 && ["jinan", "mingshui", "zhangqiu"].includes(u73.location);
    const gate = occupiers(s, c, "tusikou", "cn").length > 0;
    if (u73 && (u73.shattered || (u73.strength < 22 && !north))) {
      score += 20;
      details.push("73军没有撤回胶济路。");
    } else if (north) {
      score -= 18;
      details.push("73军撤回了北面。");
    }
    if (gate) {
      score += 8;
      details.push("吐丝口被卡。");
    } else details.push("吐丝口没人。");
    if (s.flags.hanLetsThrough) details.push("这一局46军确实没有打。");
    else details.push("这一局46军打了。内线那封信是错的。");
    if (s.flags.trustHan && !s.flags.hanLetsThrough) details.push("信了内线，侧后挨了打。");
    if (s.flags.fight46 && s.flags.hanLetsThrough) details.push("46军本不打，先打新泰让73军跑了。");
    return { ...scratch, score, details };
  },
  finishEarly: (s) => s.turn >= 4 && !!s.units["jp-73"]?.shattered,
};
