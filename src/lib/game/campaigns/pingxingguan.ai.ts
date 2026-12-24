import type { CampaignModule, JpPicture } from "./module";
import { broken, go, leadFollow, nextOn } from "./tactics";

const road = ["lingqiu", "caijiayu", "xiaozhai", "qiaogou", "guan"];

export function planPing(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const vg = s.units["jp-vanguard"]!;
  const bg = s.units["jp-baggage"]!;
  const mt = s.units["jp-motor"]!;
  const rf = s.units["jp-relief"]!;
  const sprung = !!s.flags.jpAlerted || !!s.flags.earlyAmbush || !!s.flags.ambushSprung || s.gunfireNodes.length > 0;
  if (broken(bg) && broken(vg)) {
    s.jpIntent = "先头与辎重均已残。沿公路向灵丘收缩。";
    go(vg, "withdraw", "lingqiu", rng);
    go(bg, "withdraw", "lingqiu", rng);
    go(mt, "withdraw", "lingqiu", rng);
    go(rf, "hold", "lingqiu", rng);
    return;
  }
  if (sprung) {
    s.jpIntent = "已中伏。先头夺老爷庙，汽车队卡驿马岭断退路，本队沿谷来援。不在乔沟里添油。";
    go(vg, "attack", vg.location === "laoyemiao" ? "qiaogou" : "laoyemiao", rng);
    go(bg, broken(bg) ? "withdraw" : "hold", broken(bg) ? "caijiayu" : bg.location, rng);
    go(mt, "attack", pic.at("yimailing") < 16 ? "yimailing" : "caijiayu", rng);
    go(rf, "attack", pic.at("yimailing") > 18 ? "qiaogou" : "yimailing", rng);
    return;
  }
  s.jpIntent = "先头开路，辎重隔一日跟进。求迅速通过平型关，不在谷里停留。";
  leadFollow(vg, bg, road, rng);
  go(mt, "attack", nextOn(["lingqiu", "caijiayu", "xiaozhai"], mt.location), rng);
  if (s.turn >= 3) go(rf, "attack", nextOn(road, rf.location), rng);
  else go(rf, "hold", "lingqiu", rng);
}

export const pingxingguanModule: CampaignModule = {
  id: "pingxingguan",
  planJapanese: planPing,
  staffHint: (s) => ({
    text: s.flags.earlyAmbush ? "敌已警觉，口袋正在关闭。" : "先头距乔沟大约一日。辎重会跟在后面。主张仍按原案隐蔽。",
    suggested: "继续隐蔽。不要为先头开枪。",
  }),
  evaluateExtra: (s, _c, scratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const bg = s.units["jp-baggage"]!;
    if (bg.strength < 12) {
      score += 28;
      details.push("辎重队遭到歼击。");
    } else details.push("公路上的辎重大部漏网。");
    return { ...scratch, score, details };
  },
};
