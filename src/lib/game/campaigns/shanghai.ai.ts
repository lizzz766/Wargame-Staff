import type { CampaignModule, JpPicture } from "./module";
import { broken, go, nextOn } from "./tactics";
import { isAllyTemplate, isControllableUnit } from "../roster";
import { occupiers } from "../umpire";
import { hopCount } from "../graph";

export function planShanghai(s: Parameters<NonNullable<CampaignModule["planJapanese"]>>[0], _c: unknown, rng: Parameters<NonNullable<CampaignModule["planJapanese"]>>[2], pic: JpPicture) {
  const marines = s.units["jp-marines"]!;
  const d3 = s.units["jp-3"];
  const d11 = s.units["jp-11"];
  const land = !!(d3?.alive || d11?.alive);
  s.jpIntent = land
    ? "陆战队固守虹口待援。第11师团优先夺罗店切断吴淞—闸北，第3师团压杨行。空着的铰链先占。"
    : "陆战队固守公大、虹口，待船上的师团。不在市区添油。";

  if (marines.alive) {
    if (broken(marines)) go(marines, "hold", marines.location, rng);
    else if (land) go(marines, "hold", marines.location === "gongda" ? "gongda" : "hongkou", rng);
    else go(marines, "attack", marines.location === "gongda" ? "hongkou" : "gongda", rng);
  }
  if (d3?.alive) {
    if (broken(d3)) go(d3, "hold", d3.location, rng);
    else {
      const luodianOpen = pic.at("luodian") < 14 && (!d11?.alive || d11.location !== "luodian");
      if (luodianOpen && ["wusong", "yanghang", "shidongkou"].includes(d3.location)) go(d3, "attack", "yanghang", rng);
      else {
        const path = ["wusong", "yanghang", "jiangwan", "zhabei"];
        const next = nextOn(path, d3.location);
        if (pic.at(next) > 50 && next === "zhabei") go(d3, "hold", "jiangwan", rng);
        else go(d3, "attack", next, rng);
      }
    }
  }
  if (d11?.alive) {
    if (broken(d11)) go(d11, "hold", d11.location, rng);
    else if (pic.at("luodian") < 42) go(d11, "attack", d11.location === "luodian" ? "yanghang" : "luodian", rng);
    else go(d11, "attack", "jiading", rng);
  }
}

export const shanghaiModule: CampaignModule = {
  id: "shanghai",
  planJapanese: planShanghai,
  staffHint: (s) => ({
    text: s.gunfireNodes.length ? "登陆已开始。罗店和杨行哪一处空着，哪一处就是缺口。师团会先抢空着的铰链。" : "陆战队还在市区。江上的船还没有把登陆点告诉你。",
    suggested: "87、88继续压虹口。11师看罗店，不要让它空。",
  }),
  evaluateExtra: (s, _c, scratch) => {
    const details = [...scratch.details];
    let score = scratch.score;
    const zb = Object.values(s.units).some((u) => u.id.startsWith("cn") && u.alive && u.location === "zhabei");
    const ld = Object.values(s.units).some((u) => u.id.startsWith("cn") && u.alive && u.location === "luodian");
    if (zb) {
      score += 12;
      details.push("闸北仍在。");
    } else {
      score -= 16;
      details.push("闸北失守。");
    }
    if (ld) {
      score += 8;
      details.push("罗店铰链还在。");
    } else if (s.turn >= 4) {
      score -= 10;
      details.push("罗店丢掉，吴淞与闸北失联。");
    }
    return { ...scratch, score, details };
  },
};

function attitudeOf(s: Parameters<NonNullable<CampaignModule["planAllies"]>>[0], allyId: string, fallback = 50) {
  const v = s.flags[`ally:${allyId}:attitude`];
  return typeof v === "number" ? v : fallback;
}

export function planShanghaiFullAllies(
  s: Parameters<NonNullable<CampaignModule["planAllies"]>>[0],
  c: Parameters<NonNullable<CampaignModule["planAllies"]>>[1],
  rng: Parameters<NonNullable<CampaignModule["planAllies"]>>[2],
  _pic: JpPicture,
) {
  const att15 = attitudeOf(s, "15ga", 52);
  const att3 = attitudeOf(s, "warzone3", 55);
  for (const t of c.units) {
    if (t.faction !== "cn" || !isAllyTemplate(t) || isControllableUnit(s, c, t)) continue;
    const u = s.units[t.id];
    if (!u?.alive || u.shattered) continue;
    const att = t.allyId === "15ga" ? att15 : t.allyId === "warzone3" ? att3 : 50;
    // cn-67c rear guard pins the 10th army from T16.
    if (t.id === "cn-67c" && s.turn >= 16) {
      if (u.location !== "songjiang") go(u, "move", "songjiang", rng);
      else go(u, "hold", "songjiang", rng);
      continue;
    }
    if (u.strength < u.maxStrength * 0.32 || u.cohesion < 32) {
      go(u, "withdraw", c.hqNode, rng);
      continue;
    }
    if (att < 28) {
      go(u, "hold", u.location, rng);
      continue;
    }
    // T11 Guangxi army counterattacks toward Dachang/Miaohang.
    if (t.id === "cn-21g" && s.turn >= 11) {
      const target = occupiers(s, c, "dachang", "jp").length > 0
        ? "dachang"
        : occupiers(s, c, "miaohang", "jp").length > 0
          ? "miaohang"
          : "dachang";
      go(u, "attack", target, rng);
      continue;
    }
    const hinge = ["luodian", "jiading", "dachang"].find(
      (h) => occupiers(s, c, h, "cn").length === 0 && hopCount(c, u.location, h) <= 3,
    );
    if (hinge && att >= 40) {
      go(u, att >= 60 ? "attack" : "move", hinge, rng);
      continue;
    }
    go(u, "hold", u.location, rng);
  }
}

export const shanghaiFullModule: CampaignModule = {
  id: "shanghai-full",
  planAllies: planShanghaiFullAllies,
  staffHint: (s, c) => ({
    text: `第${s.turn}回合 · ${c.dates[s.turn] ?? ""}。以已收到的电报与回执为准；尚未证实的情况保留疑问。`,
    suggested: "检查新收到的报告、各部回报时间和待确认命令。",
  }),
};
