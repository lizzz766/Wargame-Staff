import type { EvalScratch, GameState } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, massOn, weakestNode } from "./tactics";

const WALLS = ["north", "east", "west", "south"];

export function planSiping3(s: GameState, c: Parameters<NonNullable<CampaignModule["planJapanese"]>>[1], rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const v1 = s.units["jp-1"]!;
  const v2 = s.units["jp-2"]!;
  const v6 = s.units["jp-6"]!;
  const v3 = s.units["jp-3"];
  const city = pic.at("siping") + pic.at("south");
  const weak = weakestNode(pic, WALLS);
  const southOpen = pic.at("south") < 14;

  if ([v1, v2, v6].filter((u) => broken(u)).length >= 2) {
    s.jpIntent = "攻城代价太大。改为切断南门，围城待变。";
    go(v1, "hold", v1.location, rng);
    go(v2, "hold", v2.location, rng);
    go(v6, "attack", "south", rng);
    if (v3?.alive) go(v3, "attack", "changtu", rng);
    return;
  }

  const reliefNear = pic.at("changtu") > 20 || pic.at("south") > 28;
  if (s.turn >= 4 && southOpen && !reliefNear) {
    s.jpIntent = "南门空着。3纵、6纵去卡昌图，不让新6军进四平。其余继续砸最弱的一面墙。";
    go(v1, "attack", weak === "south" ? "siping" : weak, rng);
    go(v2, "attack", "siping", rng);
    go(v6, "attack", "south", rng);
    if (v3?.alive) go(v3, "attack", "changtu", rng);
    return;
  }

  s.jpIntent =
    s.turn <= 2
      ? "北面先打响，东西两面接触。不把主力同时送进四平城里。看哪一面墙先软。"
      : `今夜主力砸${weak === "north" ? "北关" : weak === "east" ? "东郊" : weak === "west" ? "西郊" : "南门"}。另一面只作佯攻。`;

  if (s.turn <= 2) {
    go(v1, "attack", "north", rng);
    go(v2, "hold", "east", rng);
    go(v6, "hold", "west", rng);
    return;
  }

  massOn([v1, v2], weak === "south" ? "siping" : weak, c, rng);
  go(v6, "attack", s.flags.filledNorth ? "south" : weak === "west" ? "siping" : "west", rng);
  if (v3?.alive) go(v3, city > 70 ? "attack" : "attack", southOpen ? "south" : "changtu", rng);
}

export const siping3Module: CampaignModule = {
  id: "siping3",
  planJapanese: planSiping3,
  staffHint: (s) => ({
    text: s.flags.filledNorth
      ? "参谋处：预备队已经去了北关。南门从这一刻起只有工事。"
      : s.turn <= 2
        ? "参谋处：先响的不一定是主攻。预备队不要今晚就填光。"
        : "参谋处：他们会打空着的那一面。新6军的「即到」不是今天。",
    suggested: "88师盯南门。北关能顶则顶，不能顶再抽一部。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const city = occupiers(s, c, "siping", "cn").length > 0 && occupiers(s, c, "siping", "jp").length === 0;
    const south = occupiers(s, c, "south", "cn").length > 0;
    const n6 = s.units["cn-n6"];
    if (city) {
      score += 18;
      details.push("四平仍在71军手里。");
    } else {
      score -= 24;
      details.push("四平失守。");
    }
    if (south) {
      score += 8;
      details.push("南门通路还在。");
    } else details.push("南门被卡，援军进不来。");
    if (n6?.alive && ["south", "siping", "changtu"].includes(n6.location)) {
      score += 8;
      details.push("新6军已经接近。");
    }
    return { ...scratch, score, details };
  },
  finishEarly: (s) =>
    s.turn >= 4 &&
    Object.values(s.units).some((u) => u.id.startsWith("jp") && u.alive && !u.shattered && u.location === "siping") &&
    !Object.values(s.units).some((u) => u.id.startsWith("cn") && u.alive && !u.shattered && u.location === "siping"),
};
