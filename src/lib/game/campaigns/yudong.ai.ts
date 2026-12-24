import type { EvalScratch } from "../types";
import { occupiers } from "../umpire";
import type { CampaignModule, JpPicture } from "./module";
import { broken, go, isolatedPlayer, massOn } from "./tactics";

export function planYudong(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], c: Parameters<NonNullable<CampaignModule["planJapanese"]>>[1], rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const v1 = s.units["jp-1"]!;
  const v3 = s.units["jp-3"]!;
  const v4 = s.units["jp-4"]!;
  const v6 = s.units["jp-6"]!;
  const qu = s.units["cn-72"];
  const c5 = s.units["cn-5"];
  const quSouth = qu && ["suixian", "qixian", "diqiudian"].includes(qu.location);
  const fiveForward = c5 && ["kaifeng", "qixian"].includes(c5.location);
  const lone = isolatedPlayer(s, c);

  if ([v1, v3, v4, v6].filter((u) => broken(u)).length >= 3) {
    s.jpIntent = "各纵伤亡过重。改为巩固开封，切断陇海，不再围区兵团。";
    go(v1, "hold", "kaifeng", rng);
    go(v4, "hold", "kaifeng", rng);
    go(v3, "attack", "lanfeng", rng);
    go(v6, "withdraw", "diqiudian", rng);
    return;
  }

  if (s.turn <= 2) {
    s.jpIntent = "开封示形撤退。1、4纵接触兰封，3纵在杞县隐蔽，6纵卡帝丘店。让区寿年再往南走一日。";
    go(v1, "attack", pic.at("lanfeng") < 36 ? "lanfeng" : "kaifeng", rng);
    go(v4, "hold", "kaifeng", rng);
    go(v3, "hold", "qixian", rng);
    go(v6, "hold", "diqiudian", rng);
    return;
  }

  if (quSouth && qu?.alive && !qu.shattered) {
    s.jpIntent = fiveForward
      ? "第5军已经离开兰封。3、6纵围区寿年，1、4纵回头切兰封，不让邱清泉接上。"
      : "区寿年还在睢杞。四纵合围帝丘店、睢县。不跟第5军在铁路上对打。";
    massOn([v3, v6], qu.location, c, rng);
    go(v1, "attack", fiveForward ? "lanfeng" : pic.at("lanfeng") < 24 ? "lanfeng" : "qixian", rng);
    go(v4, "attack", fiveForward ? "qixian" : "kaifeng", rng);
    return;
  }

  const prey = lone && ["lanfeng", "qixian", "kaifeng", "minquan"].includes(lone.location) ? lone.location : "lanfeng";
  s.jpIntent = "区兵团若已靠拢，改打突出的第5军。切断兰封，商丘就听不见开封。";
  massOn([v1, v3, v4], prey, c, rng);
  go(v6, "attack", "diqiudian", rng);
}

export function planQu(s: Parameters<NonNullable<CampaignModule["planAllies"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planAllies"]>>[2]) {
  const u = s.units["cn-72"];
  if (!u?.alive) return;
  if (s.turn <= 2) go(u, "hold", "suixian", rng);
  else if (s.turn === 3) go(u, "move", "qixian", rng);
  else if (s.gunfireNodes.includes("suixian") || s.gunfireNodes.includes("diqiudian") || s.gunfireNodes.includes("qixian")) {
    go(u, "withdraw", u.location === "qixian" ? "suixian" : "diqiudian", rng);
  } else go(u, "hold", u.location, rng);
}

export const yudongModule: CampaignModule = {
  id: "yudong",
  planJapanese: planYudong,
  planAllies: planQu,
  staffHint: (s) => ({
    text: s.flags.wentSouth
      ? "参谋处：南折令已在路上。兰封今天的报，商丘要明天才看见。"
      : s.turn <= 2
        ? "参谋处：开封像要弃。区兵团在睢县。没有搜索杞县之前，不要把5军独自送过兰封。"
        : "参谋处：区寿年不会准时靠拢。兰封比开封先要有人。",
    suggested: "5军、83师看兰封。70师能接则接区兵团，不能接就不要再往南。",
  }),
  evaluateExtra: (s, c, scratch: EvalScratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const u5 = s.units["cn-5"];
    const qu = s.units["cn-72"];
    const gate = occupiers(s, c, "lanfeng", "cn").length > 0;
    if (u5?.alive && !u5.shattered && ["shangqiu", "lanfeng", "minquan"].includes(u5.location)) {
      score += 14;
      details.push("第5军主力还在铁路上。");
    } else if (u5?.shattered) {
      score -= 22;
      details.push("第5军被打残。");
    }
    if (qu?.alive && !qu.shattered) {
      score += 10;
      details.push("区寿年兵团还在。");
    } else {
      score -= 16;
      details.push("区兵团被歼。");
    }
    if (gate) {
      score += 8;
      details.push("兰封还在。");
    } else details.push("兰封被卡。");
    return { ...scratch, score, details };
  },
  finishEarly: (s, c) => s.turn >= 5 && (!!s.units["cn-5"]?.shattered || (!!s.units["cn-72"]?.shattered && occupiers(s, c, "lanfeng", "cn").length === 0)),
};
