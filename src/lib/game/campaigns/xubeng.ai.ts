import type { EvalScratch, GameState } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, massOn, nextOn } from "./tactics";

const HUB = ["yongcheng", "shuangduiji", "suxian"];
const EAST = ["suining", "nianzhuang", "xuzhou"];

function attitudeOf(s: GameState, allyId: string, fallback = 50) {
  const v = s.flags[`ally:${allyId}:attitude`];
  return typeof v === "number" ? v : fallback;
}

export function planXubeng(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], c: Parameters<NonNullable<CampaignModule["planJapanese"]>>[1], rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const v1 = s.units["jp-1"]!;
  const ve = s.units["jp-e"]!;
  const vz = s.units["jp-z"]!;
  const seven = s.units["cn-7"];
  const wei = s.units["cn-12"];
  const hubOpen = pic.at("suxian") < 22;
  const hill = seven && seven.location === "nianzhuang";

  if ([v1, ve, vz].filter((u) => broken(u)).length >= 2) {
    s.jpIntent = "各纵受损。改为巩固宿县，切断津浦，不再强攻徐州。";
    go(vz, "hold", "suxian", rng);
    go(v1, "hold", v1.location, rng);
    go(ve, "hold", ve.location, rng);
    return;
  }

  if (s.turn <= 2) {
    s.jpIntent = "中野先切宿县。4纵、13纵围碾庄，不打徐州城。电报一断，黄百韬会继续按旧令顶着。";
    go(vz, "attack", nextOn(HUB, vz.location), rng);
    go(v1, "attack", nextOn(EAST, v1.location), rng);
    go(ve, "attack", "nianzhuang", rng);
    return;
  }

  if (wei?.alive && ["bengbu", "shuangduiji", "suxian"].includes(wei.location)) {
    s.jpIntent = hubOpen
      ? "宿县已乱。中野卡双堆集，专吃北上的黄维。华野继续围碾庄。"
      : "黄维到了。一部拦双堆集，一部仍砸碾庄。不让两兵团靠上。";
    go(vz, "attack", wei.location === "bengbu" ? "shuangduiji" : wei.location, rng);
    if (hill) massOn([v1, ve], "nianzhuang", c, rng);
    else {
      go(v1, "attack", seven?.location ?? "xuzhou", rng);
      go(ve, "attack", pic.at("suxian") < 16 ? "suxian" : "nianzhuang", rng);
    }
    return;
  }

  s.jpIntent = hill
    ? "7兵团还在碾庄。华野围点，中野死卡宿县。2兵团来救只挡，不决战徐州。"
    : "黄百韬开始西撤。咬尾，同时不放宿县。黄维若来，让他走进双堆集。";

  if (hubOpen || vz.location !== "suxian") go(vz, "attack", nextOn(HUB, vz.location), rng);
  else go(vz, "hold", "suxian", rng);

  if (hill) massOn([v1, ve], "nianzhuang", c, rng);
  else {
    go(v1, "attack", seven?.alive ? seven.location : "xuzhou", rng);
    go(ve, "attack", "suxian", rng);
  }
}

export function planHuangwei(s: Parameters<NonNullable<CampaignModule["planAllies"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planAllies"]>>[2], pic: JpPicture) {
  const u = s.units["cn-12"];
  if (!u?.alive) return;
  if (broken(u)) {
    go(u, "hold", u.location, rng);
    return;
  }
  const att = attitudeOf(s, "huangwei", 58);
  if (att < 28) {
    go(u, "hold", u.location, rng);
    return;
  }
  if (att >= 65) {
    // T5 crisis +15 / ally coordination +8 push Huangwei past 65: switch from a
    // cautious relief march to an aggressive drive on Xuzhou through Shuangduiji/Suxian.
    if (u.location === "bengbu") go(u, "attack", "shuangduiji", rng);
    else if (u.location === "shuangduiji") go(u, "attack", "suxian", rng);
    else if (u.location === "suxian") go(u, "attack", "xuzhou", rng);
    else go(u, "attack", "xuzhou", rng);
    return;
  }
  const suxianHot = pic.at("suxian") > 28 || s.gunfireNodes.includes("suxian");
  if (u.location === "bengbu") go(u, "move", suxianHot ? "shuangduiji" : "suxian", rng);
  else if (u.location === "shuangduiji") go(u, suxianHot ? "attack" : "move", "suxian", rng);
  else if (u.location === "suxian") go(u, "move", "xuzhou", rng);
  else go(u, "hold", u.location, rng);
}

export const xubengModule: CampaignModule = {
  id: "xubeng",
  planJapanese: planXubeng,
  planAllies: planHuangwei,
  staffHint: (s) => ({
    text: s.flags.c2Collapse
      ? "参谋处：宿县已断。再写给碾庄的令也到不了。能做的是让还听得见的兵团去抢路，或承认失联。"
      : s.turn <= 2
        ? "参谋处：他们要宿县，不是今晚就爬徐州城。13兵团若都填在碾庄，南路会空。"
        : "参谋处：黄维不会准时。宿县还在，电报还在。",
    suggested: s.flags.c2Collapse ? "能听见的部队去陈官庄或蚌埠。不要再督战失联的7兵团。" : "一部看宿县，一部能接则接碾庄。不要三兵团都去东面。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const u7 = s.units["cn-7"];
    const wei = s.units["cn-12"];
    const city = occupiers(s, c, "xuzhou", "cn").length > 0 && occupiers(s, c, "xuzhou", "jp").length === 0;
    const hub = occupiers(s, c, "suxian", "cn").length > 0;
    if (u7?.alive && !u7.shattered && ["xuzhou", "chenguanzhuang", "suxian"].includes(u7.location)) {
      score += 16;
      details.push("7兵团主力靠到了西面。");
    } else if (u7?.shattered || (u7 && u7.location === "nianzhuang")) {
      score -= 20;
      details.push("黄百韬还在碾庄口袋里。");
    }
    if (city) {
      score += 8;
      details.push("徐州还在。");
    } else {
      score -= 16;
      details.push("徐州失守。");
    }
    if (hub) {
      score += 8;
      details.push("宿县通路还在。");
    } else details.push("宿县被卡，电报断了。");
    if (s.flags.c2Collapse) details.push("指挥中断发生过。闪击打到了电报。");
    if (wei?.shattered) {
      score -= 10;
      details.push("黄维兵团被歼。");
    } else if (wei?.alive && ["xuzhou", "suxian", "bengbu"].includes(wei.location)) {
      score += 6;
      details.push("黄维没有在双堆集被吃掉。");
    }
    return { ...scratch, score, details };
  },
  finishEarly: (s) => s.turn >= 5 && !!s.units["cn-7"]?.shattered && !!s.flags.c2Collapse,
};
