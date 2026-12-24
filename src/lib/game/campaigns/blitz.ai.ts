import type { CampaignDef, EvalScratch, GameState } from "../types";
import type { Rng } from "../rng";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, nextOn } from "./tactics";

const RAIL = ["kaifeng", "zhengzhou", "luoyang"];
const SOUTH = ["kaifeng", "zhengzhou", "xinzheng", "xuchang"];
const BYPASS = ["kaifeng", "mixian", "dengfeng", "luoyang"];

export function planBlitz(s: GameState, _c: CampaignDef, rng: Rng, pic: JpPicture) {
  const tank = s.units["jp-tank"]!;
  const i37 = s.units["jp-37"]!;
  const i62 = s.units["jp-62"]!;
  const zz = pic.at("zhengzhou");
  const hqOpen = pic.at("lushan") < 12 && s.turn >= 3;

  if (broken(tank) && broken(i37)) {
    s.jpIntent = "坦克受损过重。改为巩固已占铁路城镇，不再穿插鲁山。";
    go(tank, "hold", tank.location, rng);
    go(i37, "hold", i37.location, rng);
    go(i62, "hold", i62.location, rng);
    return;
  }

  const mixianHeld = pic.at("mixian") > 30;
  const bypass = zz > 28 && !["zhengzhou", "luoyang", "yiyang", "lushan"].includes(tank.location);
  s.jpIntent = hqOpen
    ? "郑州已乱。坦克师团不恋战，直插鲁山，打掉第一战区司令部。"
    : bypass
      ? mixianHeld
        ? "密县有兵。坦克仍要穿插，从密县一线突破，37师团撕郑州。"
        : "郑州有兵。坦克师团不攻城，改走密县、登封穿插，切断电报后再说。"
      : "坦克沿陇海路昼夜西进。第37师团撕郑州，第62师团见许昌空着就占，不在郑州城下堆人。";

  if (hqOpen) {
    const hop =
      tank.location === "luoyang"
        ? "yiyang"
        : tank.location === "yiyang" || tank.location === "dengfeng"
          ? "lushan"
          : tank.location === "mixian"
            ? "dengfeng"
            : nextOn(RAIL, tank.location);
    go(tank, "attack", hop, rng);
  } else if (bypass) {
    go(tank, "attack", nextOn(BYPASS, tank.location), rng);
  } else {
    go(tank, "attack", nextOn(RAIL, tank.location), rng);
  }
  go(i37, "attack", nextOn(RAIL, i37.location), rng);
  if (pic.at("xuchang") < 16 && ["zhengzhou", "xinzheng"].includes(i62.location)) go(i62, "attack", nextOn(SOUTH, i62.location), rng);
  else if (i62.location === "xuchang") go(i62, "hold", "xuchang", rng);
  else go(i62, "attack", nextOn(SOUTH, i62.location), rng);
}

export function staffBlitz(s: GameState, _c: CampaignDef, _rng: Rng) {
  const text = s.flags.c2Collapse
    ? "参谋处：电报已乱。再写进攻令也到不了。能做的是让还听得见的部队去抢路，或承认失联、授权转进。"
    : s.turn <= 2
      ? "参谋处：坦克要的是郑州。29军若只守城、不守路，枢纽会在两日内丢掉。"
      : "参谋处：闪击一旦过郑州，洛阳和鲁山会同时听不见对方。切铁路比增援城墙急。";
  const suggested = s.flags.c2Collapse ? "能接到电报的部队切断铁路或转进山地。不要再督战失联的军。" : "把一部放到陇海路上，不要都填进郑州城里。";
  return { text, suggested };
}

export function evaluateBlitz(s: GameState, c: CampaignDef, scratch: EvalScratch): EvalScratch {
  const details = [...scratch.details];
  let score = scratch.score;
  const tank = s.units["jp-tank"]!;
  const hqJp = occupiers(s, c, "lushan", "jp").length > 0;
  const zzCn = occupiers(s, c, "zhengzhou", "cn").length > 0;
  if (hqJp) {
    score -= 24;
    details.push("鲁山失守，第一战区指挥解体。");
  } else {
    score += 14;
    details.push("鲁山司令部仍在。");
  }
  if (s.flags.c2Collapse) {
    details.push("指挥中断发生过。闪击已经打到了电报。");
  } else {
    score += 16;
    details.push("电报网一直还能用。坦克没有完成闪击。");
  }
  if (tank.location === "luoyang" || tank.location === "lushan" || tank.location === "yiyang") {
    score -= 8;
    details.push("坦克师团已深入腹地。");
  }
  if (zzCn && s.turn >= 4) {
    score += 10;
    details.push("郑州仍有我军，枢纽未彻底丢掉。");
  }
  if (tank.strength < 28) {
    score += 10;
    details.push("第3坦克师团受到明显损耗。");
  }
  if (s.flags.cutTank) {
    score += 6;
    details.push("尝试过切断坦克后路。");
  }
  return { ...scratch, score, details };
}

export const blitzModule: CampaignModule = {
  id: "blitz",
  planJapanese: planBlitz,
  staffHint: staffBlitz,
  evaluateExtra: evaluateBlitz,
  finishEarly: (s) =>
    Object.values(s.units).some((u) => u.id.startsWith("jp") && u.alive && !u.shattered && u.location === "lushan") && s.turn >= 4,
};
