import type { EvalScratch } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go } from "./tactics";

export function planHewei(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const u74 = s.units["jp-74"]!;
  const u25 = s.units["jp-25"]!;
  const u83 = s.units["jp-83"]!;
  const u7 = s.units["jp-7"]!;
  if (s.flags.liDither === undefined) s.flags.liDither = rng.chance(0.55) ? 1 : 0;
  const dither = !!s.flags.liDither;
  const duoOpen = pic.at("duozhuang") < 14;
  const hillHot = pic.at("menglianggu") > 20 || s.gunfireNodes.includes("menglianggu");

  if (broken(u74)) {
    s.jpIntent = "74师已残。能下崮则下，25师去接，83师自保。";
    go(u74, "withdraw", duoOpen ? "duozhuang" : "tancheng", rng);
    go(u25, "attack", "duozhuang", rng);
    go(u83, "hold", "tancheng", rng);
    go(u7, "hold", "linyi", rng);
    return;
  }

  if (s.turn <= 2) {
    s.jpIntent = "张灵甫要左右会攻。25师在青驼整理，83师报「即到」——李天霞还在坦埠。";
    go(u74, "hold", "menglianggu", rng);
    go(u25, "hold", "qingtuo", rng);
    go(u83, "hold", "tancheng", rng);
    go(u7, "hold", "linyi", rng);
    return;
  }

  const flee = duoOpen && s.flags.cutFirst && !hillHot;
  s.jpIntent = flee
    ? "垛庄还空，崮上压力未到。张灵甫今夜要下崮走垛庄。左右仍在报即到。"
    : dither
      ? "74师死守崮顶待援。25师向垛庄靠，83师仍在坦埠——李天霞又过夜了。"
      : "74师死守。25、83都在向崮上挤。汤恩伯的会攻令他们收到了。";

  if (flee) go(u74, "withdraw", "duozhuang", rng);
  else go(u74, hillHot ? "hold" : "hold", "menglianggu", rng);

  go(u25, "attack", s.flags.blockRelief && pic.at("qingtuo") > 18 ? "qingtuo" : "duozhuang", rng);
  if (dither && s.turn <= 4) go(u83, "hold", "tancheng", rng);
  else go(u83, "attack", "menglianggu", rng);
  go(u7, "hold", "linyi", rng);
}

export const heweiModule: CampaignModule = {
  id: "hewei",
  planJapanese: planHewei,
  staffHint: (s) => ({
    text: s.flags.cutFirst
      ? "参谋处：垛庄在切。崮上若还没有人，他会走。围而不打，要有人围。"
      : s.flags.stormHill
        ? "参谋处：今夜在打山。垛庄若仍空，弹药还在来。"
        : "参谋处：74师能打。「即到」要对脚步。李天霞的电报不是他的位置。",
    suggested: "6纵去垛庄。崮上至少两纵。不要四纵都爬同一个坡。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const u74 = s.units["jp-74"];
    const escaped = u74 && ["duozhuang", "qingtuo", "linyi"].includes(u74.location) && !u74.shattered;
    const duo = occupiers(s, c, "duozhuang", "cn").length > 0;
    if (u74 && (u74.shattered || u74.strength < 20) && !escaped) {
      score += 22;
      details.push("74师没有走成。");
    } else if (escaped) {
      score -= 20;
      details.push("74师下崮走了。");
    }
    if (duo) {
      score += 8;
      details.push("垛庄被切。");
    } else details.push("垛庄还开着。");
    if (s.flags.liDither) details.push("这一局李天霞确实迟了。");
    else details.push("这一局83师按时报到。截听的「即到」是真的。");
    if (s.flags.cutFirst && escaped) details.push("先切后路，崮上没人，他走了。");
    if (s.flags.stormHill && !duo && !u74?.shattered) details.push("强攻而垛庄未切，弹药还在来。");
    return { ...scratch, score, details };
  },
  finishEarly: (s) => s.turn >= 4 && !!s.units["jp-74"]?.shattered,
};
