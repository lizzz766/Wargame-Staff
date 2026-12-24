import type { CallResponse, CommanderStyle, Confidence, OrderKind, OrderStance, Outcome, Source, StrengthBand, Weather } from "./types";

export const ORDER_LABEL: Record<OrderKind, string> = {
  hold: "固守",
  move: "开进",
  attack: "攻击",
  recon: "搜索敌情",
  ambush: "设伏",
  withdraw: "转进",
  reserve: "为预备队",
  cutline: "切断交通",
  resupply: "补充",
};

export const ORDER_HINT: Record<OrderKind, string> = {
  hold: "就地构筑工事，无令不得退",
  move: "沿道路向指定地点开进，力避决战",
  attack: "向指定地点攻击前进",
  recon: "以一部搜索附近敌情，主力暂不投入",
  ambush: "隐蔽于指定地点，待敌进入后再打",
  withdraw: "脱离接触，向指定地点转进",
  reserve: "集结待命，非令不得擅动",
  cutline: "破坏道路或铁路。切在铁路上，敌方补给可能受影响；不直接决定无线电联络",
  resupply: "就地整顿：补弹药、收容伤兵。交战中效果差",
};

export const BAND_LABEL: Record<StrengthBand, string> = {
  unknown: "不明",
  remnant: "残部",
  detachment: "小股",
  battalion: "一部",
  regiment: "大队",
  main: "主力",
  heavy: "重兵",
};

export const CONF_LABEL: Record<Confidence, string> = {
  confirmed: "已证实",
  probable: "近确",
  possible: "或然",
  rumor: "风闻",
};

export const SOURCE_LABEL: Record<Source, string> = {
  courier: "传令",
  radio: "无线电",
  telegraph: "电报",
  scout: "侦察",
  civilian: "民报",
  prisoner: "俘供",
  gunfire: "炮声",
  hq: "司令部",
  aerial: "空情",
};

export const WEATHER_LABEL: Record<Weather, string> = {
  clear: "晴",
  overcast: "阴",
  rain: "雨",
  mud: "泥泞",
};

export const RANK_LABEL: Record<Outcome["rank"], string> = {
  complete: "完胜",
  victory: "战役胜利",
  tactical: "战术成功",
  pyrrhic: "苦战",
  defeat: "失利",
};

export const STYLE_LABEL: Record<CommanderStyle, string> = {
  steady: "稳健",
  proactive: "主动",
  obedient: "服从",
  independent: "独立",
};

export const STANCE_LABEL: Record<OrderStance, string> = {
  strict: "严格",
  flexible: "相机",
};

export const CALL_RESPONSE_LABEL: Record<CallResponse, string> = {
  maintain: "维持原任务",
  approve_resupply: "批准整顿",
  delegate: "授权相机处置",
  clarify: "要求补充报告",
  acknowledge: "收到归档",
};
