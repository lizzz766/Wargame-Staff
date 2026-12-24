import type { EvalScratch } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, nextOn } from "./tactics";

const ROAD = ["yueyang", "xinqiang", "miluo", "laodao", "changsha"];
const RAIL = ["yueyang", "miluo", "laodao", "changsha"];
const EAST = ["tongcheng", "pingjiang", "jinjing", "laodao", "changsha"];

export function planChangsha(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const j6 = s.units["jp-6"]!;
  const j3 = s.units["jp-3"]!;
  const j40 = s.units["jp-40"]!;

  if (broken(j6) && broken(j3)) {
    s.jpIntent = "第6、第3师团受损过重。改为巩固汨罗，第40师团仍向长沙压迫。";
    go(j6, "hold", j6.location === "yueyang" ? "xinqiang" : j6.location, rng);
    go(j3, "hold", j3.location, rng);
    if (!broken(j40)) go(j40, "attack", nextOn(EAST, j40.location), rng);
    return;
  }

  const cityOpen = pic.at("changsha") < 28;
  s.jpIntent = cityOpen
    ? "长沙外围已稀。三师团不在汨罗过夜，直取长沙城。"
    : "第6师团走新墙，第3师团沿铁路不在新墙过夜。第40师团走平江。汨罗有兵也过，目标是长沙。";

  go(j6, broken(j6) ? "hold" : "attack", broken(j6) ? j6.location : nextOn(ROAD, j6.location), rng);
  go(j3, broken(j3) ? "hold" : "attack", broken(j3) ? j3.location : nextOn(RAIL, j3.location), rng);
  go(j40, broken(j40) ? "hold" : "attack", broken(j40) ? j40.location : nextOn(EAST, j40.location), rng);
}

export const changshaModule: CampaignModule = {
  id: "changsha",
  planJapanese: planChangsha,
  staffHint: (s) => ({
    text:
      s.turn <= 2
        ? "参谋处：新墙是接触。第40师团第一日就会动，平江空了他们会先到捞刀河。"
        : "参谋处：他们要长沙。汨罗有兵，他们也会过。不要把4军全部填进汨罗。",
    suggested: "79军接触后转进。70军看平江。4军留在长沙外围。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const city = occupiers(s, c, "changsha", "cn").length > 0 && occupiers(s, c, "changsha", "jp").length === 0;
    if (city) {
      score += 16;
      details.push("长沙仍在第九战区手里。");
    } else {
      score -= 22;
      details.push("长沙失守。");
    }
    if (s.flags.bagHit) {
      score += 8;
      details.push("在汨罗以南做过一次转进打击。");
    }
    const east = occupiers(s, c, "pingjiang", "cn").length > 0 || occupiers(s, c, "jinjing", "cn").length > 0;
    if (east) {
      score += 6;
      details.push("东路没有完全放空。");
    } else details.push("平江一线空了。");
    return { ...scratch, score, details };
  },
  finishEarly: (s) =>
    s.turn >= 5 &&
    Object.values(s.units).some((u) => u.id.startsWith("jp") && u.alive && !u.shattered && u.location === "changsha") &&
    !Object.values(s.units).some((u) => u.id.startsWith("cn") && u.alive && !u.shattered && u.location === "changsha"),
};
