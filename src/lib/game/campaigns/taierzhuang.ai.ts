import type { EvalScratch } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, nextOn } from "./tactics";

const SEYA = ["zaozhuang", "yi", "taierzhuang", "yunhe", "xuzhou"];
const SAKAMOTO = ["linyi", "xiangcheng", "taierzhuang"];

export function planTaierzhuang(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const seya = s.units["jp-10"]!;
  const saka = s.units["jp-5"];
  if (broken(seya) && (!saka?.alive || broken(saka))) {
    s.jpIntent = "支队受损过重。向枣庄、临沂收缩，不再强攻台儿庄。";
    go(seya, "withdraw", "zaozhuang", rng);
    if (saka?.alive) go(saka, "withdraw", "linyi", rng);
    return;
  }
  const village = pic.at("taierzhuang");
  s.jpIntent =
    village > 36 && seya.location === "yi"
      ? "台儿庄有兵。濑谷仍要庄，不在峄县过夜。坂本从临沂向向城靠拢，不跟59军恋战。"
      : "濑谷沿公路南下取台儿庄。坂本能进则进。目标是运河，不是歼灭孙连仲。";
  go(seya, "attack", nextOn(SEYA, seya.location), rng);
  if (saka?.alive) {
    if (broken(saka)) go(saka, "hold", saka.location, rng);
    else go(saka, "attack", pic.at("xiangcheng") > 28 && saka.location === "linyi" ? "xiangcheng" : nextOn(SAKAMOTO, saka.location), rng);
  }
}

export function planTang(s: Parameters<NonNullable<CampaignModule["planAllies"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planAllies"]>>[2]) {
  const u = s.units["cn-52"];
  if (!u?.alive) return;
  if (s.turn <= 2) go(u, "hold", "xiangcheng", rng);
  else if (s.turn === 3) go(u, "move", "yi", rng);
  else go(u, s.gunfireNodes.length ? "attack" : "move", "yi", rng);
}

export const taierzhuangModule: CampaignModule = {
  id: "taierzhuang",
  planJapanese: planTaierzhuang,
  planAllies: planTang,
  staffHint: (s) => ({
    text: s.turn <= 2 ? "参谋处：濑谷要进庄。汤军团还在向城。侧击不是今日。" : "参谋处：庄里能顶，侧后才有用。临沂那一路不要当成已经挡住。",
    suggested: "31师死守台儿庄。27师不要过早填光。催汤，但不要把计划建立在他已到上。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const held = occupiers(s, c, "taierzhuang", "cn").length > 0 && occupiers(s, c, "taierzhuang", "jp").length === 0;
    const seya = s.units["jp-10"]!;
    if (held) {
      score += 16;
      details.push("台儿庄仍在。");
    } else {
      score -= 20;
      details.push("台儿庄失守。");
    }
    if (seya.strength < 28) {
      score += 12;
      details.push("濑谷支队受到明显打击。");
    }
    if (occupiers(s, c, "xuzhou", "jp").length > 0) {
      score -= 16;
      details.push("徐州暴露。");
    }
    return { ...scratch, score, details };
  },
};
