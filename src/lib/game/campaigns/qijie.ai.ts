import type { EvalScratch } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go } from "./tactics";

export function planQijie(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const u83 = s.units["jp-83"]!;
  const u49 = s.units["jp-49"]!;
  const u65 = s.units["jp-65"]!;
  const u25 = s.units["jp-25"]!;
  if (s.flags.kmtRelieves === undefined) s.flags.kmtRelieves = rng.chance(0.48) ? 1 : 0;
  const relieve = !!s.flags.kmtRelieves;
  const txHot = pic.at("taixing") > 18 || s.gunfireNodes.includes("taixing");

  if ([u83, u49, u65].filter((u) => broken(u)).length >= 2) {
    s.jpIntent = "各部受损。改为收缩南通、海安，不再出城对打。";
    go(u83, "withdraw", "rugao", rng);
    go(u49, "hold", "rugao", rng);
    go(u65, "hold", "haian", rng);
    go(u25, "hold", "shaobo", rng);
    return;
  }

  s.jpIntent = relieve
    ? txHot
      ? "泰兴告急。49师出如皋增援，65师仍看海安——李默庵还没把海安的令写出去。"
      : "各点固守。没有命令，不把旅送出城。"
    : "李默庵令各点自守。49师不出如皋。他们以为共军会同时打四个点。";

  if (broken(u83)) go(u83, "withdraw", "rugao", rng);
  else go(u83, "hold", "taixing", rng);

  if (relieve && txHot && s.turn >= 3) go(u49, "attack", "taixing", rng);
  else go(u49, "hold", "rugao", rng);

  if (relieve && txHot && s.turn >= 4) go(u65, "attack", pic.at("dingyan") < 12 ? "dingyan" : "taixing", rng);
  else go(u65, "hold", "haian", rng);

  go(u25, pic.at("shaobo") > 20 ? "hold" : "hold", "shaobo", rng);
}

export const qijieModule: CampaignModule = {
  id: "qijie",
  planJapanese: planQijie,
  staffHint: (s) => ({
    text:
      s.turn <= 2
        ? "参谋处：泰兴弱，是真的。65师南下，对不上俘供。要打就集中，要拦就认准一路。"
        : s.flags.splitRugao
          ? "参谋处：6师去拦如皋了。泰兴还剩1师。打残和拦住，今晚只能做成一件。"
          : "参谋处：打完的点不要再添油。他们的增援令比我们的电台慢，但不是永远慢。",
    suggested: s.turn <= 2 ? "1、6师先打泰兴。7纵看李堡、海安，不要填进泰兴城里。" : "残了就转。如皋、海安哪一处空着，哪一处才是下一刀。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const u83 = s.units["jp-83"];
    if (u83 && (u83.shattered || u83.strength < 18)) {
      score += 16;
      details.push("83旅被吃掉或打残。");
    } else details.push("83旅还在。");
    const pocketed = ["cn-1", "cn-6"].filter((id) => s.units[id]?.shattered).length;
    if (pocketed) {
      score -= 18;
      details.push("有师打残。集中打成了添油。");
    } else {
      score += 8;
      details.push("主力还在。");
    }
    if (s.flags.kmtRelieves) details.push("这一局49师确实出援了。");
    else details.push("这一局他们没有出援。内线那份南下是假的。");
    if (occupiers(s, c, "haian", "cn").length && occupiers(s, c, "taixing", "cn").length) {
      score -= 8;
      details.push("两个点同时打响，增援对上了。");
    }
    return { ...scratch, score, details };
  },
};
