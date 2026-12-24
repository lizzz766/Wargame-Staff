import type { CampaignDef } from "../types";
import {buildScenario,scenarioId,validateScenario,type ScenarioSpec} from "../workshop";
import { blitz } from "./blitz";
import { changsha } from "./changsha";
import { drill } from "./drill";
import { hengyang } from "./hengyang";
import { hewei } from "./hewei";
import { laiwu } from "./laiwu";
import { menglianggu } from "./menglianggu";
import { pingxingguan } from "./pingxingguan";
import { qijie } from "./qijie";
import { shanghai } from "./shanghai";
import { shanghaiFull } from "./shanghai-full";
import { siping2 } from "./siping2";
import { siping3 } from "./siping3";
import { suzhong } from "./suzhong";
import { taierzhuang } from "./taierzhuang";
import { weijian } from "./weijian";
import { xubeng } from "./xubeng";
import { yudong } from "./yudong";

export const CAMPAIGNS: CampaignDef[] = [
  drill,
  blitz,
  pingxingguan,
  shanghai,
  shanghaiFull,
  taierzhuang,
  changsha,
  hengyang,
  qijie,
  suzhong,
  siping2,
  siping3,
  weijian,
  laiwu,
  hewei,
  menglianggu,
  yudong,
  xubeng,
];

const custom = new Map<string,{spec:ScenarioSpec;campaign:CampaignDef}>();
export function registerScenario(raw:unknown):string {
  const {spec,errors}=validateScenario(raw);if(!spec)throw Error(errors.join("；"));
  const id=scenarioId(spec),existing=custom.get(id);
  if(existing&&JSON.stringify(existing.spec)!==JSON.stringify(spec))throw Error("剧本 ID 冲突。");
  if(!existing)custom.set(id,{spec,campaign:buildScenario(spec)});
  return id;
}
export function getScenarioSpec(id:string){return custom.get(id)?.spec;}
export function getCampaign(id: string): CampaignDef {
  const c = CAMPAIGNS.find((x) => x.id === id) ?? custom.get(id)?.campaign;
  if (!c) throw new Error(`unknown campaign ${id}`);
  return c;
}
