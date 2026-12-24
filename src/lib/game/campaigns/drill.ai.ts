import { nodeName } from "../graph";
import type { CampaignDef, Dispatch, GameState, UnitState } from "../types";
import type { CampaignModule } from "./module";
import { go } from "./tactics";
import type { Rng } from "../rng";

const CUT_NODES = new Set(["station", "bridge", "qinghe", "valley", "roadgate"]);

function mine(s: GameState) {
  return Object.values(s.units).filter((u) => u.alive && u.id.startsWith("cn"));
}

function wire(s: GameState, id: string, title: string, body: string, nodeId?: string) {
  if (s.dispatches.some((d) => d.id === id)) return;
  const row: Dispatch = {
    id,
    turn: s.turn,
    source: "hq",
    from: "作业指导官",
    title,
    body,
    nodeId,
    confidence: "confirmed",
  };
  s.dispatches.unshift(row);
}

function place(c: CampaignDef, u: UnitState | undefined) {
  return u ? nodeName(c, u.location) : "不明";
}

function holdOr(u: UnitState | undefined, target: string, rng: Rng) {
  if (!u?.alive || u.shattered) return;
  if (u.inContact || u.location === target) go(u, "hold", u.location, rng);
  else go(u, "move", target, rng);
}

export const drillModule: CampaignModule = {
  id: "drill",
  planJapanese: (s, _c, rng) => {
    const scout = s.units["jp-scout"];
    const train = s.units["jp-train"];
    if (s.turn <= 2) {
      s.jpIntent = "先头今天只到公路口。辎重留在东镇，不跟上来。";
      holdOr(scout, "roadgate", rng);
      holdOr(train, "east", rng);
      return;
    }
    if (s.turn === 3) {
      s.jpIntent = "先头在公路口停一夜。辎重仍在东镇。明天再进谷。";
      holdOr(scout, "roadgate", rng);
      holdOr(train, "east", rng);
      return;
    }
    if (s.turn === 4) {
      s.jpIntent = s.flags.lesson2
        ? "先头按公路进谷，不绕开。辎重随后来到公路口。"
        : "河谷昨夜没有伏兵。先头照样进谷。辎重到公路口。";
      holdOr(scout, "valley", rng);
      holdOr(train, "roadgate", rng);
      return;
    }
    s.jpIntent = "作业将结束。先头若未被堵住，就穿过河谷去车站。辎重停住。";
    if (scout?.inContact) holdOr(scout, scout.location, rng);
    else if (scout?.location === "valley") holdOr(scout, "station", rng);
    else holdOr(scout, scout?.location ?? "east", rng);
    holdOr(train, train?.location ?? "east", rng);
  },
  staffHint: (s, c) => {
    const scout = s.units["jp-scout"];
    const train = s.units["jp-train"];
    const scoutAt = place(c, scout);
    const trainAt = place(c, train);
    if (s.turn === 2) {
      const found = s.sightings.some((sg) => sg.nodeId === "roadgate" && sg.source === "scout" && sg.receivedTurn === s.turn);
      s.flags.lesson1 = found ? 1 : 0;
      if (found) {
        wire(
          s,
          "drill-l1",
          "课目一：完成",
          `搜索令已到。公路口收成近确，那是搜索队。东镇尘土仍是风闻。实际：搜索队在${scoutAt}，辎重还在${trainAt}。情况图不会自动把这两支分开。`,
          "roadgate",
        );
      } else {
        wire(
          s,
          "drill-l1",
          "课目一：未完成",
          `公路口没有搜索所得。情况图上仍只有东镇尘土，那是风闻。实际：搜索队已到${scoutAt}，辎重还在${trainAt}。要2营在北岗写搜索，补充连在县城看不到公路口。`,
          "east",
        );
      }
      return {
        text: found
          ? "指导官：课目一完成。近确在公路口，风闻还在东镇。辎重没有跟上来。"
          : "指导官：课目一未完成。你没搜到公路口，图上仍是东镇那封民报。",
        suggested: "点1营，设伏，目标清河谷。",
      };
    }
    if (s.turn === 3) {
      const waiting = mine(s).filter((u) => u.location === "valley" && u.currentOrder?.kind === "ambush");
      s.flags.lesson2 = waiting.length ? 1 : 0;
      const who = waiting.map((u) => c.units.find((t) => t.id === u.id)?.short ?? u.id).join("、");
      if (waiting.length) {
        wire(
          s,
          "drill-l2",
          "课目二：完成",
          `设伏令昨夜已执行。${who}已在清河谷张开，搜索队还在${scoutAt}，今夜才会进谷。辎重仍在${trainAt}。写晚一夜，就不是预伏。`,
          "valley",
        );
      } else {
        wire(
          s,
          "drill-l2",
          "课目二：未完成",
          `清河谷还没有张开的伏兵。搜索队在${scoutAt}，辎重在${trainAt}。现在才写设伏，今夜先头进谷时你的人还在路上，那是遭遇，不是预伏。`,
          "valley",
        );
      }
      return {
        text: waiting.length
          ? "指导官：课目二完成。伏兵已在河谷。搜索队仍在公路口。"
          : "指导官：课目二未完成。河谷没有预伏。今夜先头会照样进谷。",
        suggested: "点补充连，切断，目标清河车站。",
      };
    }
    if (s.turn === 4) {
      const hit = mine(s).find((u) => u.currentOrder?.kind === "cutline" && CUT_NODES.has(u.location));
      s.flags.lesson3 = hit ? 1 : 0;
      if (hit && train) train.supply = Math.min(train.supply, 42);
      const fought = s.gunfireNodes.includes("valley") || !!scout?.inContact;
      const ambushLine = s.flags.lesson2
        ? "搜索队昨夜进了清河谷，撞上已经张开的伏击。先头还在，没有被要求歼灭。"
        : fought
          ? "设伏昨夜才到。搜索队进谷时和你的人撞上，这是遭遇，不是预伏。"
          : "搜索队昨夜进入清河谷。当时谷里没有伏兵。";
      const where = hit ? nodeName(c, hit.location) : "";
      const cutLine = hit
        ? `切断打在${where}。辎重补给由充足落到不足，人还在${trainAt}，没有被歼。`
        : `没有把切断打在公路或铁路上。辎重在${trainAt}，补给仍充足。`;
      wire(s, "drill-l3", s.flags.lesson3 ? "课目三：完成" : "课目三：未完成", `${ambushLine}${cutLine}`, hit?.location ?? "station");
      const done = [s.flags.lesson1, s.flags.lesson2, s.flags.lesson3].filter(Boolean).length;
      return {
        text: `指导官：三课完成 ${done}/3。${s.flags.lesson3 ? "切断打到了辎重的补给。" : "辎重的路还通。"}`,
        suggested: "其余写固守，交令结束。",
      };
    }
    return { text: "指导官：判语已经下过。交令后看复盘。", suggested: "固守，交令。" };
  },
  evaluateExtra: (s, c, scratch) => {
    const details = [...scratch.details];
    let score = 18;
    const townHeld = !Object.values(s.units).some((u) => u.alive && u.id.startsWith("jp") && u.location === c.hqNode);
    if (townHeld) score += 8;
    else {
      score -= 12;
      details.push("搜索队进了县城。");
    }
    if (s.flags.lesson1) {
      score += 24;
      details.push("课目一完成：搜索把公路口收成近确，东镇尘土仍是风闻。");
    } else details.push("课目一未完成：情况图上只有东镇民报。");
    if (s.flags.lesson2) {
      score += 24;
      details.push("课目二完成：先头进谷之前，伏兵已经在清河谷。");
    } else details.push("课目二未完成：设伏没有在进谷前张开。");
    if (s.flags.lesson3) {
      score += 22;
      details.push("课目三完成：切断打在辎重补给上，人还在。");
    } else details.push("课目三未完成：辎重补给没有紧。");
    const scout = s.units["jp-scout"];
    const train = s.units["jp-train"];
    if (scout && train) {
      details.push(`终局：搜索队在${place(c, scout)}，辎重在${place(c, train)}。`);
    }
    return { ...scratch, score, details };
  },
};
