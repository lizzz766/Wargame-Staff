import type {CampaignDef,CampaignMode,CampaignRules,OrderKind} from "./types";

export interface CampaignStage {
  id:string;title:string;first:number;goal:string;
  objectiveKind?:"hold"|"evacuate"|"survive";
  objectiveNodes?:string[];
  rearguardUnitIds?:string[];
  rearguardNodes?:string[];
  evacUnitIds?:string[];
  keyUnitIds?:string[];
}
export interface ScriptTask {id:string;unitId:string;from:number;kind:OrderKind;targetNode?:string;route?:string[];flankRoute?:string[];until?:number}
export interface ScriptPlan {id:string;title:string;tasks:ScriptTask[]}
export interface CampaignSector {id:string;title:string;nodes:string[]}
export interface CampaignPlanDef {campaignId:string;stages:CampaignStage[];plans:ScriptPlan[];objectiveNodes:string[];sectors:CampaignSector[];rules?:CampaignRules}

/** Authored abstract board-game scripts, not a historical operational reconstruction. */
const baseTasks:ScriptTask[]=[
  {id:"opening",unitId:"jp-marines",from:1,kind:"attack",targetNode:"hongkou"},
  {id:"opening-hold",unitId:"jp-marines",from:6,kind:"hold"},
  {id:"counter-a",unitId:"jp-3",from:6,kind:"attack",targetNode:"yanghang"},
  {id:"counter-b",unitId:"jp-11",from:6,kind:"attack",targetNode:"luodian"},
  {id:"late-counter",unitId:"jp-late",from:11,kind:"move",targetNode:"yuepu"},
  {id:"final-counter",unitId:"jp-tenth",from:16,kind:"move",targetNode:"songjiang"},
];

/** Frozen version-1 plan: exact old 5 stages, standard/staggered plans, old 6 tasks. */
export const SHANGHAI_V1_PLAN:CampaignPlanDef={
  campaignId:"shanghai-full",
  stages:[
  {id:"opening",title:"初始交战",first:1,goal:"建立态势记录，维持部队完整"},
  {id:"reinforcement",title:"双方增援",first:6,goal:"接收增援，保持指挥连续"},
  {id:"sustained",title:"持续会战",first:9,goal:"兼顾既定地点与部队状态"},
  {id:"late",title:"后期局势变化",first:16,goal:"重新评估任务，避免部队严重损耗"},
  {id:"conclusion",title:"战役终局",first:17,goal:"综合评价任务与部队保全"},
  ],
  plans:[
  {id:"standard",title:"标准剧本",tasks:baseTasks},
  {id:"staggered",title:"错峰剧本（架空）",tasks:baseTasks.map(t=>({...t,from:t.id==="counter-b"||t.id==="late-counter"?t.from+1:t.from}))}
  ],
  objectiveNodes:["zhabei","luodian"],
  sectors:[
  {id:"north",title:"北部区域",nodes:["luodian","shidongkou","wusong","yanghang","liuhe","baoshan","yuepu","miaohang"]},
  {id:"city",title:"市区",nodes:["jiangwan","gongda","hongkou","zhabei","beizhan","huishan"]},
  {id:"west",title:"西部区域",nodes:["jiading","dachang","nanxiang","zhenru","west"]},
  {id:"south",title:"南部区域",nodes:["suzhou","qingpu","songjiang","bay"]}
  ]
};

const task=(id:string,from:number,route:string[],opts:{flankRoute?:string[];kind?:OrderKind;until?:number}={}):ScriptTask=>({
  id,unitId:id,from,kind:opts.kind??"attack",targetNode:route[route.length-1],route,
  ...(opts.flankRoute?{flankRoute:opts.flankRoute}:{}),...(opts.until?{until:opts.until}:{}),
});

const standardTasks:ScriptTask[]=[
  task("jp-marines",1,["gongda","hongkou"]),
  task("jp-3",6,["wusong","yanghang","miaohang","dachang"]),
  task("jp-9",9,["baoshan","yuepu","yanghang","miaohang","dachang"]),
  task("jp-11",6,["shidongkou","luodian","yuepu","yanghang","miaohang","dachang"],{flankRoute:["shidongkou","luodian","liuhe","jiading"]}),
  task("jp-13",11,["shidongkou","luodian","yuepu","yanghang","miaohang"]),
  task("jp-late",11,["huishan","hongkou","beizhan","zhabei"]),
  task("jp-tenth",16,["bay","songjiang","qingpu","west"],{flankRoute:["bay","songjiang","suzhou","zhenru"]}),
];

const northFlankTasks:ScriptTask[]=[
  task("jp-marines",1,["gongda","hongkou"]),
  task("jp-3",6,["wusong","baoshan","yuepu","yanghang","miaohang","dachang"]),
  task("jp-9",9,["baoshan","yuepu","yanghang","miaohang","dachang"]),
  task("jp-11",6,["shidongkou","luodian","liuhe","jiading","nanxiang","west"]),
  task("jp-13",11,["shidongkou","luodian","liuhe","jiading","nanxiang"]),
  task("jp-late",11,["huishan","hongkou","jiangwan"]),
  task("jp-tenth",16,["bay","songjiang","suzhou","zhenru"],{flankRoute:["bay","songjiang","qingpu","west"]}),
];

const urbanThrustTasks:ScriptTask[]=[
  task("jp-marines",1,["gongda","hongkou","beizhan","zhabei","zhenru"]),
  task("jp-late",11,["huishan","hongkou","beizhan","zhabei","zhenru"]),
  task("jp-9",9,["baoshan","wusong","gongda","huishan","hongkou"]),
  task("jp-3",6,["wusong","yanghang","jiangwan","zhabei"]),
  task("jp-11",6,["shidongkou","luodian"]),
  task("jp-13",11,["shidongkou","luodian","yuepu"]),
  task("jp-tenth",16,["bay","songjiang","qingpu","west"],{flankRoute:["bay","songjiang","suzhou","zhenru"]}),
];

/** Version-2 plan: 5 dynamic stages, 3 distinct plans covering all 7 JP units. */
export const SHANGHAI_V2_PLAN:CampaignPlanDef={
  campaignId:"shanghai-full",
  stages:[
  {id:"opening",title:"初始交战",first:1,goal:"压制市区敌军，控制闸北与虹口",objectiveKind:"hold",objectiveNodes:["zhabei","hongkou"]},
  {id:"reinforcement",title:"滨海抢滩",first:6,goal:"守住闸北与罗店铰链",objectiveKind:"hold",objectiveNodes:["zhabei","luodian"]},
  {id:"sustained",title:"大场防线",first:9,goal:"维持闸北、大场、罗店三角",objectiveKind:"hold",objectiveNodes:["zhabei","dachang","luodian"]},
  {id:"west-shift",title:"战线西移",first:13,goal:"大场、南翔、闸北且战且退",objectiveKind:"hold",objectiveNodes:["dachang","nanxiang","zhabei"]},
  {id:"conclusion",title:"总撤退与断后",first:16,goal:"组织撤离，后卫掩护",objectiveKind:"evacuate",objectiveNodes:["west","nanxiang","qingpu","suzhou","zhenru"],rearguardUnitIds:["cn-67c"],rearguardNodes:["songjiang","qingpu"]},
  ],
  plans:[
  {id:"standard",title:"标准主轴（史实）",tasks:standardTasks},
  {id:"north-flank",title:"北翼大迂回",tasks:northFlankTasks},
  {id:"urban-thrust",title:"市区强突",tasks:urbanThrustTasks},
  ],
  objectiveNodes:["zhabei","luodian"],
  sectors:SHANGHAI_V1_PLAN.sectors,
};

// ---------------------------------------------------------------------------
// Hengyang (衡阳保卫战) v2: 3 stages, 3 sectors, 3 plans covering all 4 JP units.
// ---------------------------------------------------------------------------
const hySectors:CampaignSector[]=[
  {id:"north",title:"北路",nodes:["xiangtan","hengshan","nanyue"]},
  {id:"city",title:"城厢",nodes:["hengyang","zhuhui"]},
  {id:"south",title:"南路",nodes:["leiyang","changning","qidong"]},
];

const hyStandardTasks:ScriptTask[]=[
  task("jp-68",1,["xiangtan","hengshan","hengyang"]),
  task("jp-116",1,["xiangtan","hengshan","nanyue","zhuhui","hengyang"]),
  task("jp-58",3,["xiangtan","hengshan","hengyang","leiyang"],{flankRoute:["hengyang","qidong","changning"]}),
  task("jp-40",4,["xiangtan","hengshan","hengyang","qidong"]),
];
const hyEastTasks:ScriptTask[]=[
  task("jp-68",1,["xiangtan","hengshan","nanyue","zhuhui","leiyang"]),
  task("jp-116",1,["xiangtan","hengshan","hengyang"]),
  task("jp-58",3,["xiangtan","hengshan","nanyue","zhuhui","hengyang"]),
  task("jp-40",4,["xiangtan","hengshan","hengyang","leiyang"]),
];
const hyWestTasks:ScriptTask[]=[
  task("jp-68",1,["xiangtan","hengshan","hengyang","qidong","changning"]),
  task("jp-116",1,["xiangtan","hengshan","hengyang"]),
  task("jp-58",3,["xiangtan","hengshan","nanyue","zhuhui","leiyang"]),
  task("jp-40",4,["xiangtan","hengshan","hengyang","zhuhui"]),
];

export const HENGYANG_V2_PLAN:CampaignPlanDef={
  campaignId:"hengyang",
  stages:[
  {id:"opening",title:"北线接敌",first:1,goal:"保住衡山与衡阳",objectiveKind:"hold",objectiveNodes:["hengshan","hengyang"]},
  {id:"siege",title:"围城断粮",first:3,goal:"死守衡阳并保住耒阳通路",objectiveKind:"hold",objectiveNodes:["hengyang","leiyang"]},
  {id:"relief",title:"孤城待援",first:6,goal:"保住衡阳并保全第3、第10师主力",objectiveKind:"survive",objectiveNodes:["hengyang"],keyUnitIds:["cn-3","cn-10"]},
  ],
  plans:[
  {id:"standard",title:"粤汉正攻（史实）",tasks:hyStandardTasks},
  {id:"east-envelop",title:"珠晖断耒阳",tasks:hyEastTasks},
  {id:"west-cut",title:"西路合围",tasks:hyWestTasks},
  ],
  objectiveNodes:["hengshan","hengyang"],
  sectors:hySectors,
  rules:{encirclementBonus:true,besiegedSupply:true,radioQuota:3},
};

// ---------------------------------------------------------------------------
// Menglianggu (孟良崮) v2: 3 stages, 3 sectors, 3 plans covering all 5 JP units.
// ---------------------------------------------------------------------------
const mlgSectors:CampaignSector[]=[
  {id:"hill",title:"崮区",nodes:["menglianggu","tancheng"]},
  {id:"corridor",title:"走廊",nodes:["duozhuang","qingtuo","linyi"]},
  {id:"flanks",title:"两翼",nodes:["mengyin","yishui","junan"]},
];

const mlgStandardTasks:ScriptTask[]=[
  task("jp-6",1,["duozhuang","menglianggu"],{flankRoute:["duozhuang","qingtuo"]}),
  task("jp-1",1,["mengyin","duozhuang","menglianggu"]),
  task("jp-4",1,["yishui","tancheng","menglianggu"]),
  task("jp-8",1,["junan","menglianggu"],{flankRoute:["junan","tancheng"]}),
  task("jp-9v",2,["yishui","tancheng","menglianggu"]),
];
const mlgCutSouthTasks:ScriptTask[]=[
  task("jp-6",1,["duozhuang","qingtuo","linyi"]),
  task("jp-1",1,["mengyin","qingtuo","duozhuang"]),
  task("jp-4",1,["yishui","tancheng","menglianggu"]),
  task("jp-8",1,["junan","menglianggu"]),
  task("jp-9v",2,["yishui","tancheng","mengyin"]),
];
const mlgEastCrushTasks:ScriptTask[]=[
  task("jp-4",1,["yishui","tancheng","menglianggu"]),
  task("jp-9v",2,["yishui","tancheng","junan","menglianggu"]),
  task("jp-8",1,["junan","menglianggu","duozhuang"]),
  task("jp-1",1,["mengyin","tancheng","menglianggu"]),
  task("jp-6",1,["duozhuang","menglianggu"]),
];

export const MENGLIANGGU_V2_PLAN:CampaignPlanDef={
  campaignId:"menglianggu",
  stages:[
  {id:"contact",title:"接敌",first:1,goal:"守住垛庄与孟良崮",objectiveKind:"hold",objectiveNodes:["duozhuang","menglianggu"]},
  {id:"pocket",title:"合围",first:3,goal:"守住垛庄与青驼寺",objectiveKind:"hold",objectiveNodes:["duozhuang","qingtuo"]},
  {id:"breakout",title:"突围转进",first:5,goal:"74师撤出崮顶，83师断后",objectiveKind:"evacuate",objectiveNodes:["duozhuang","qingtuo","linyi"],evacUnitIds:["cn-74"],rearguardUnitIds:["cn-83"],rearguardNodes:["tancheng","duozhuang"]},
  ],
  plans:[
  {id:"standard",title:"断垛庄合围（史实）",tasks:mlgStandardTasks},
  {id:"cut-south",title:"先截青驼寺",tasks:mlgCutSouthTasks},
  {id:"east-crush",title:"坦埠—莒南强攻",tasks:mlgEastCrushTasks},
  ],
  objectiveNodes:["duozhuang","menglianggu"],
  sectors:mlgSectors,
  rules:{encirclementBonus:true,besiegedSupply:true,radioQuota:3},
};

// ---------------------------------------------------------------------------
// Xubeng (徐蚌/淮海) v2: 3 stages, 3 sectors, 3 plans covering all 4 JP units.
// ---------------------------------------------------------------------------
const xbSectors:CampaignSector[]=[
  {id:"east",title:"东路",nodes:["nianzhuang","suining"]},
  {id:"rail",title:"津浦",nodes:["xuzhou","suxian","bengbu"]},
  {id:"west",title:"西路",nodes:["chenguanzhuang","yongcheng","shuangduiji"]},
];

const xbStandardTasks:ScriptTask[]=[
  task("jp-z",1,["yongcheng","suxian","shuangduiji"],{flankRoute:["yongcheng","shuangduiji","suxian"]}),
  task("jp-z6",3,["yongcheng","shuangduiji","suxian"]),
  task("jp-1",1,["suining","nianzhuang","xuzhou"]),
  task("jp-e",1,["suining","nianzhuang","suxian"]),
];
const xbEastFirstTasks:ScriptTask[]=[
  task("jp-1",1,["suining","nianzhuang","xuzhou"]),
  task("jp-e",1,["suining","nianzhuang","xuzhou"]),
  task("jp-z",1,["yongcheng","chenguanzhuang","xuzhou"]),
  task("jp-z6",3,["yongcheng","suxian","shuangduiji"]),
];
const xbSouthPocketTasks:ScriptTask[]=[
  task("jp-z",1,["yongcheng","shuangduiji","bengbu"]),
  task("jp-z6",3,["yongcheng","suxian","shuangduiji"]),
  task("jp-1",1,["suining","nianzhuang","suxian"]),
  task("jp-e",1,["suining","nianzhuang","xuzhou"]),
];

export const XUBENG_V2_PLAN:CampaignPlanDef={
  campaignId:"xubeng",
  stages:[
  {id:"east-clash",title:"东线接战",first:1,goal:"守住徐州与宿县",objectiveKind:"hold",objectiveNodes:["xuzhou","suxian"]},
  {id:"dual-pocket",title:"双口袋",first:4,goal:"兼顾徐州、宿县与双堆集",objectiveKind:"hold",objectiveNodes:["xuzhou","suxian","shuangduiji"]},
  {id:"breakout",title:"总撤退",first:7,goal:"保住徐州宿县枢纽并保全第7、第2兵团",objectiveKind:"survive",objectiveNodes:["xuzhou","suxian"],keyUnitIds:["cn-7","cn-2"]},
  ],
  plans:[
  {id:"standard",title:"先截宿县（史实）",tasks:xbStandardTasks},
  {id:"east-first",title:"速吃碾庄",tasks:xbEastFirstTasks},
  {id:"south-pocket",title:"南下双堆集",tasks:xbSouthPocketTasks},
  ],
  objectiveNodes:["xuzhou","suxian"],
  sectors:xbSectors,
  rules:{encirclementBonus:true,besiegedSupply:true,radioQuota:3},
};

type PlanLookup = (version: 1 | 2) => CampaignPlanDef | undefined;
const CAMPAIGN_PLAN_REGISTRY: Record<string, PlanLookup> = {
  "shanghai-full": (version) => (version === 1 ? SHANGHAI_V1_PLAN : SHANGHAI_V2_PLAN),
  hengyang: (version) => (version === 2 ? HENGYANG_V2_PLAN : undefined),
  menglianggu: (version) => (version === 2 ? MENGLIANGGU_V2_PLAN : undefined),
  xubeng: (version) => (version === 2 ? XUBENG_V2_PLAN : undefined),
};

export function campaignPlan(c:CampaignDef,version:1|2=2):CampaignPlanDef|undefined{
  if(c.campaignPlan)return version===2?c.campaignPlan:undefined;
  return CAMPAIGN_PLAN_REGISTRY[c.id]?.(version);
}
export function stageAt(def:CampaignPlanDef,turn:number):CampaignStage{return [...def.stages].reverse().find(s=>s.first<=turn)??def.stages[0];}
export function selectPlan(def:CampaignPlanDef,mode:CampaignMode,seed:number):ScriptPlan{
  // Separate deterministic choice: never consumes the existing engine RNG.
  if(mode==="historical")return def.plans[0];
  return def.plans[(Math.imul(seed^0x6d2b79f5,1664525)>>>0)%def.plans.length];
}

export function validateCampaignPlan(def:CampaignPlanDef,c:CampaignDef,version:1|2=2):string[]{
  const errors:string[]=[];
  if(def.campaignId!==c.id||def.stages[0]?.first!==1||!def.stages.length||!def.plans.length)errors.push("invalid campaign/stages/plans");
  if(new Set(def.stages.map(s=>s.id)).size!==def.stages.length||new Set(def.plans.map(p=>p.id)).size!==def.plans.length)errors.push("duplicate stage/plan");
  if(def.stages.some((s,i)=>!Number.isInteger(s.first)||s.first<1||s.first>c.maxTurns||(i>0&&s.first<=def.stages[i-1].first)))errors.push("stage order");
  if(def.objectiveNodes.some(n=>!c.nodes.some(x=>x.id===n)))errors.push("objective node");
  if(version===2){
    if(def.stages.some(s=>(s.objectiveNodes??[]).some(n=>!c.nodes.some(x=>x.id===n))))errors.push("stage objective node");
    if(def.stages.some(s=>(s.rearguardNodes??[]).some(n=>!c.nodes.some(x=>x.id===n))))errors.push("rearguard node");
    if(def.stages.some(s=>(s.rearguardUnitIds??[]).some(id=>!c.units.some(t=>t.id===id))))errors.push("rearguard unit");
    if(def.stages.some(s=>(s.evacUnitIds??[]).some(id=>!c.units.some(t=>t.id===id))))errors.push("evac unit");
    if(def.stages.some(s=>(s.keyUnitIds??[]).some(id=>!c.units.some(t=>t.id===id))))errors.push("key unit");
    if(def.stages.some(s=>s.objectiveKind!==undefined&&!["hold","evacuate","survive"].includes(s.objectiveKind)))errors.push("stage objective kind");
  }
  const sectorNodes=def.sectors.flatMap(s=>s.nodes);
  if(new Set(def.sectors.map(s=>s.id)).size!==def.sectors.length||new Set(sectorNodes).size!==sectorNodes.length||sectorNodes.length!==c.nodes.length||sectorNodes.some(n=>!c.nodes.some(x=>x.id===n)))errors.push("sector coverage");
  const adj=(a:string,b:string)=>c.edges.some(e=>(e.from===a&&e.to===b)||(e.from===b&&e.to===a));
  for(const p of def.plans){
    if(new Set(p.tasks.map(t=>t.id)).size!==p.tasks.length)errors.push(p.id+": duplicate task");
    for(const t of p.tasks){
      const unit=c.units.find(u=>u.id===t.unitId&&u.faction==="jp");
      if(!unit||!Number.isInteger(t.from)||t.from<(unit.arrivesTurn??1)||t.from>c.maxTurns||!["hold","move","attack"].includes(t.kind)||((t.kind!=="hold")&&!t.targetNode)||(t.targetNode!==undefined&&!c.nodes.some(n=>n.id===t.targetNode)))errors.push(p.id+": invalid task "+t.id);
      if(version===2){
        for(const r of [t.route,t.flankRoute])if(r!==undefined){
          if(r.length<2)errors.push(p.id+": route too short "+t.id);
          for(let i=0;i<r.length-1;i++)if(!adj(r[i],r[i+1]))errors.push(p.id+": non-adjacent route step "+t.id+" "+r[i]+"-"+r[i+1]);
          if(r.some(n=>!c.nodes.some(x=>x.id===n)))errors.push(p.id+": unknown route node "+t.id);
        }
      }
    }
    for(const u of c.units.filter(t=>t.faction==="jp"&&(version===2||!t.v2Only)))if(!p.tasks.some(t=>t.unitId===u.id))errors.push(p.id+": unregistered "+u.id);
  }
  return errors;
}
