import type { EvalScratch, GameState } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, massOn } from "./tactics";

function attitudeOf(s: GameState, allyId: string, fallback = 50) {
  const v = s.flags[`ally:${allyId}:attitude`];
  return typeof v === "number" ? v : fallback;
}

export function planMeng(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], c: Parameters<NonNullable<CampaignModule["planJapanese"]>>[1], rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2]) {
  const v1 = s.units["jp-1"]!;
  const v4 = s.units["jp-4"]!;
  const v6 = s.units["jp-6"]!;
  const v8 = s.units["jp-8"]!;
  const hill = s.units["cn-74"]?.location === "menglianggu";
  const duoOpen = occupiers(s, c, "duozhuang", "cn").length === 0;

  if ([v1, v4, v6, v8].filter((u) => broken(u)).length >= 3) {
    s.jpIntent = "各纵打残。改为保住垛庄切口，不再强攻崮顶。";
    go(v6, "hold", "duozhuang", rng);
    go(v1, "withdraw", "mengyin", rng);
    go(v4, "hold", "tancheng", rng);
    go(v8, "hold", "junan", rng);
    return;
  }

  if (hill) {
    s.jpIntent = duoOpen
      ? "垛庄已无国军。6纵切死补给，其余三纵围崮。不跟25、83师决战，让他们在路上耗时间。"
      : "74师还在崮上。6纵先打垛庄，1、4、8纵从坦埠、莒南、蒙阴三面靠拢。不让25师靠近崮。";
    go(v6, "attack", "duozhuang", rng);
    massOn([v1, v4, v8], "menglianggu", c, rng);
    return;
  }

  s.jpIntent = "74师开始下崮。咬住它，同时不放垛庄。25师若来救，只以一部挡住。";
  const t74 = s.units["cn-74"]?.location ?? "duozhuang";
  massOn([v1, v4, v8], t74, c, rng);
  go(v6, "attack", "duozhuang", rng);
}

export function planMengAllies(s: GameState, c: Parameters<NonNullable<CampaignModule["planAllies"]>>[1], rng: Parameters<NonNullable<CampaignModule["planAllies"]>>[2], _pic: JpPicture) {
  const att = attitudeOf(s, "gui", 38);
  for (const id of ["cn-7", "cn-11h"]) {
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
    if (u.location === "qingtuo" || u.location === "duozhuang") go(u, "hold", u.location, rng);
    else go(u, att >= 55 ? "attack" : "move", "duozhuang", rng);
  }
}

export const mengliangguModule: CampaignModule = {
  id: "menglianggu",
  planJapanese: planMeng,
  planAllies: planMengAllies,
  staffHint: (s) => ({
    text: s.units["cn-74"]?.location === "menglianggu"
      ? "参谋处：崮上能看见坦埠，看不见垛庄背后。左右「即到」不是已到。"
      : "参谋处：74师若已下崮，让25师去接，不要再令它回头攻山。",
    suggested: "25师去垛庄。74师能撤则撤。83师不要在坦埠独自恋战。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const u74 = s.units["cn-74"];
    const duo = occupiers(s, c, "duozhuang", "cn").length > 0;
    if (u74?.alive && !u74.shattered) {
      score += 16;
      details.push("74师还在。");
      if (u74.location !== "menglianggu") {
        score += 8;
        details.push("74师已经脱离崮顶。");
      } else details.push("74师仍在孟良崮。");
    } else {
      score -= 26;
      details.push("整编74师被歼。");
    }
    if (duo) {
      score += 8;
      details.push("垛庄还在。");
    } else details.push("垛庄丢掉，补给断了。");
    return { ...scratch, score, details };
  },
  finishEarly: (s) => s.turn >= 4 && !!s.units["cn-74"]?.shattered,
};
