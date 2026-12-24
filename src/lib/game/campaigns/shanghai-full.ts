import {shanghai} from "./shanghai";
import type {CampaignDef,MapNode,MapEdge,UnitTemplate} from "../types";

// Extended historical board game. Positions, connections, ratings and arrival slots
// are deliberately schematic, not a reconstruction of real operational routes.
const extraNodes:MapNode[]=[
  {id:"liuhe",name:"浏河",x:100,y:105,terrain:"town"},
  {id:"baoshan",name:"宝山",x:690,y:335,terrain:"town"},
  {id:"yuepu",name:"月浦",x:515,y:260,terrain:"village"},
  {id:"miaohang",name:"庙行",x:355,y:410,terrain:"village"},
  {id:"dachang",name:"大场",x:290,y:505,terrain:"town"},
  {id:"nanxiang",name:"南翔",x:120,y:505,terrain:"town"},
  {id:"zhenru",name:"真如",x:205,y:625,terrain:"town"},
  {id:"beizhan",name:"北站",x:480,y:665,terrain:"city"},
  {id:"huishan",name:"汇山",x:765,y:590,terrain:"city"},
  {id:"suzhou",name:"苏州河区",x:380,y:765,terrain:"plain"},
  {id:"qingpu",name:"青浦",x:105,y:820,terrain:"town"},
  {id:"songjiang",name:"松江",x:270,y:950,terrain:"town"},
  {id:"bay",name:"杭州湾区",x:550,y:1005,terrain:"plain"},
  {id:"west",name:"西部后方",x:70,y:670,terrain:"plain"},
];
const extraEdges:MapEdge[]=[
 ["jiading","liuhe"],["liuhe","luodian"],["luodian","yuepu"],["yuepu","baoshan"],["baoshan","wusong"],["yuepu","yanghang"],["yanghang","miaohang"],["miaohang","jiangwan"],["miaohang","dachang"],["jiading","nanxiang"],["nanxiang","dachang"],["dachang","zhenru"],["zhenru","zhabei"],["zhabei","beizhan"],["beizhan","hongkou"],["hongkou","huishan"],["huishan","gongda"],["beizhan","suzhou"],["suzhou","zhenru"],["west","nanxiang"],["west","qingpu"],["qingpu","songjiang"],["songjiang","bay"],["songjiang","suzhou"],["qingpu","zhenru"]
].map(([from,to])=>({from,to,kind:"road",cost:1}));
const flankTrails:MapEdge[]=[
 {from:"beizhan",to:"jiangwan",kind:"trail",cost:2},
 {from:"dachang",to:"jiangwan",kind:"trail",cost:2},
 {from:"luodian",to:"miaohang",kind:"trail",cost:2},
 {from:"baoshan",to:"yanghang",kind:"trail",cost:2},
 {from:"nanxiang",to:"qingpu",kind:"trail",cost:2},
];

const coastalNodes=new Set(["wusong","shidongkou","liuhe","baoshan","bay"]);

const reinforcements:UnitTemplate[]=[
  {id:"cn-98",name:"第98师",short:"98师",faction:"cn",control:"ally",allyId:"15ga",commander:"夏楚中",strength:45,quality:0.92,cohesion:80,defaultNode:"nanxiang",deployNodes:[],tags:[],arrivesTurn:6},
  {id:"cn-67d",name:"第67师",short:"67师",faction:"cn",control:"ally",allyId:"15ga",commander:"李树森",strength:45,quality:0.88,cohesion:80,defaultNode:"jiading",deployNodes:[],tags:[],arrivesTurn:6},
  {id:"cn-14",name:"第14师",short:"14师",faction:"cn",control:"ally",allyId:"15ga",commander:"霍揆彰",strength:45,quality:0.90,cohesion:80,defaultNode:"nanxiang",deployNodes:[],tags:[],arrivesTurn:6},
  {id:"cn-late",name:"税警总团",short:"税警总团",faction:"cn",control:"ally",allyId:"warzone3",commander:"黄杰",strength:60,quality:1.02,cohesion:80,defaultNode:"west",deployNodes:[],tags:[],arrivesTurn:10},
  {id:"cn-67c",name:"第67军",short:"67军",faction:"cn",control:"ally",allyId:"warzone3",commander:"吴克仁",strength:50,quality:0.88,cohesion:80,defaultNode:"qingpu",deployNodes:[],tags:[],arrivesTurn:16},
  {id:"jp-late",name:"第101师团",short:"101师团",faction:"jp",commander:"伊东政喜",strength:70,quality:1.2,cohesion:85,defaultNode:"huishan",deployNodes:[],tags:[],arrivesTurn:11},
  {id:"jp-tenth",name:"第10军（第6师团先头）",short:"第10军",faction:"jp",commander:"第10军",strength:80,quality:1.2,cohesion:85,defaultNode:"bay",deployNodes:[],tags:["rapid"],arrivesTurn:16},
];
const v2Only:UnitTemplate[]=[
  {id:"cn-56",name:"第56师",short:"56师",faction:"cn",commander:"刘尚志",strength:52,quality:0.90,cohesion:76,defaultNode:"suzhou",deployNodes:[],tags:[],arrivesTurn:3,v2Only:true},
  {id:"cn-51",name:"第51师",short:"51师",faction:"cn",control:"ally",allyId:"15ga",commander:"王耀武",strength:52,quality:0.96,cohesion:80,defaultNode:"jiading",deployNodes:[],tags:[],arrivesTurn:8,v2Only:true},
  {id:"cn-21g",name:"第21集团军（桂军）",short:"21集团军",faction:"cn",control:"ally",allyId:"warzone3",commander:"廖磊",strength:62,quality:0.84,cohesion:86,defaultNode:"west",deployNodes:[],tags:[],arrivesTurn:11,v2Only:true},
  {id:"jp-9",name:"第9师团",short:"第9师团",faction:"jp",commander:"吉住良辅",strength:74,quality:1.42,cohesion:88,defaultNode:"baoshan",deployNodes:[],tags:["main"],arrivesTurn:9,v2Only:true},
  {id:"jp-13",name:"第13师团",short:"第13师团",faction:"jp",commander:"荻洲立兵",strength:72,quality:1.40,cohesion:88,defaultNode:"shidongkou",deployNodes:[],tags:["main"],arrivesTurn:11,v2Only:true},
];
const dates=["八月十三日","八月十四日","八月十五日","八月十七日","八月二十日","八月二十三日","八月二十七日","九月一日","九月六日","九月十四日","九月下旬","十月上旬","十月中旬","十月下旬","十一月一日","十一月五日","十一月八日","十一月十二日"];
export const shanghaiFull:CampaignDef={
 ...shanghai,id:"shanghai-full",title:"淞沪 · 全会战",datesLabel:"八月十三日至十一月十二日 · 18回合",
 summary:"从八月市区战事到十一月结束，18个历史时间节点；分批增援、友军独立指挥和战区阶段电报。",
 briefing:["这是扩展版历史题材抽象兵棋，覆盖1937年8月至11月。地图节点是示意，回合并非等长日历日。","87、88师初始可控，36师于八月二十日代表性回合加入。第15集团军等友军随后出现，但不归你直接指挥。","后期阶段以历史日期触发。合成棋子不等于完整历史编制，数值仅用于游戏平衡。"],
 doctrine:["区分直辖部队与友军。","以收到的回报为准，未确认的记录仍有不确定性。"],
 tutorial:undefined,
 maxTurns:18,dates:Object.fromEntries(dates.map((d,i)=>[i+1,d])),
 weatherByTurn:{...shanghai.weatherByTurn,9:"overcast",10:"clear",11:"rain",12:"overcast",13:"clear",14:"rain",15:"overcast",16:"overcast",17:"rain",18:"clear"},
 nodes:[...shanghai.nodes,...extraNodes].map(n=>coastalNodes.has(n.id)?{...n,coastal:true}:n),
 edges:[...shanghai.edges,...extraEdges,...flankTrails],
 entryNodesJp:["wusong","shidongkou","bay"],
 allies:[
  {id:"15ga",commander:"陈诚",formation:"第15集团军",doctrine:"北线协防罗店、嘉定与大场，视协同态度与战损进退。",defaultAttitude:52},
  {id:"warzone3",commander:"第三战区",formation:"战区增援部队",doctrine:"中后期增援大场、南翔并在杭州湾方向断后掩护。",defaultAttitude:55},
 ],
 art:{
  ...shanghai.art,
  viewBox:"0 0 1080 1120",
  sea:[{d:"M 0 0 L 1080 0 L 1080 1120 L 620 1120 L 575 1005 L 625 905 L 800 640 L 850 500 L 830 360 L 800 250 L 700 165 L 560 115 L 320 85 L 0 68 Z"}],
  shore:[{d:"M 0 68 C 220 78, 470 108, 660 150 C 770 175, 815 225, 825 320 C 833 400, 845 470, 858 560 C 866 660, 830 760, 720 850 C 660 900, 612 950, 585 1005 C 595 1060, 605 1100, 620 1120"}],
  rivers:[
   {d:"M 20 740 C 220 718, 460 710, 680 732 C 800 748, 840 700, 848 650",width:7},
   {d:"M 620 905 C 560 900, 500 920, 430 940 C 350 962, 280 990, 270 1010",width:5},
  ],
  captions:[
   {x:430,y:46,text:"长江",onWater:true},
   {x:900,y:460,text:"黄浦江",onWater:true},
   {x:200,y:748,text:"苏州河"},
   {x:640,y:330,text:"淞沪铁路"},
   {x:600,y:1030,text:"杭州湾",onWater:true},
  ],
  notes:[{x:540,y:1090,text:"全会战示意图 · 非比例 · 日期为阶段节点"}],
  sheet:{x:850,y:835,title:"淞沪全会战",sub:"阶段示意图"},
 },
 rules:{coastalSupport:true,radioQuota:3},
 units:[...shanghai.units.map(t=>t.id==="cn-36"?{...t,arrivesTurn:5,deployNodes:["hongkou"]}:t.id==="cn-11"?{...t,arrivesTurn:6,control:"ally" as const,deployNodes:[],v2Controllable:true}:t.id==="jp-3"||t.id==="jp-11"?{...t,arrivesTurn:6}:t),...reinforcements,...v2Only],
 crises:[
  {id:"crisis-artillery",title:"空炮支援配属",from:"参谋处",body:"空军与炮兵可优先支援一处：压制公大纱厂方向，还是警戒吴淞江防登陆？",trigger:{kind:"turnEquals",turn:3},choices:[
   {id:"gongda",label:"压制公大",effects:[{type:"cohesion",unitId:"jp-marines",delta:-8}]},
   {id:"wusong",label:"警戒吴淞江防",effects:[{type:"flag",key:"wusongAlert",value:true},{type:"cohesion",unitId:"cn-87",delta:3},{type:"cohesion",unitId:"cn-88",delta:3}]},
  ]},
  {id:"crisis-luodian",title:"罗店铰链告急",from:"第15集团军",body:"罗店方向日军压力增大。是否催促第15集团军北顶，还是保全主力稳守二线？",trigger:{kind:"turnEquals",turn:7},choices:[
   {id:"urge",label:"催促15集团军北顶",effects:[{type:"flagDelta",key:"ally:15ga:attitude",delta:12},{type:"fatigue",unitId:"cn-98",delta:12}]},
   {id:"hold",label:"保全主力稳守二线",effects:[{type:"cohesion",unitId:"cn-98",delta:4},{type:"cohesion",unitId:"cn-14",delta:4}]},
  ]},
  {id:"crisis-supply",title:"战区补给倾斜",from:"战区",body:"补给有限，优先补给市区精锐，还是北线大场？",trigger:{kind:"turnEquals",turn:10},choices:[
   {id:"city",label:"补给市区精锐",effects:[{type:"supply",unitId:"cn-87",delta:20},{type:"supply",unitId:"cn-88",delta:20},{type:"supply",unitId:"cn-36",delta:20}]},
   {id:"north",label:"补给北线大场",effects:[{type:"supply",unitId:"cn-11",delta:20},{type:"supply",unitId:"cn-56",delta:20}]},
  ]},
  {id:"crisis-hq",title:"大场危局与司令部预案",from:"参谋处",body:"大场方向压力增大。死守闸北—大场，还是提前转移司令部后方机关？",trigger:{kind:"turnEquals",turn:14},choices:[
   {id:"defend",label:"死守闸北—大场",effects:[{type:"cohesion",unitId:"cn-11",delta:6},{type:"cohesion",unitId:"cn-87",delta:6},{type:"cohesion",unitId:"cn-88",delta:6},{type:"cohesion",unitId:"cn-36",delta:6}]},
   {id:"relocate",label:"提前转移司令部",effects:[{type:"flag",key:"hqRelocated",value:true}]},
  ]},
  {id:"crisis-hangzhou",title:"杭州湾风闻急电",from:"战区",body:"杭州湾方向有登陆风闻。是否提前下达西撤准备令，还是等待确认电报？",trigger:{kind:"turnEquals",turn:15},choices:[
   {id:"withdraw",label:"提前下达西撤准备令",effects:[{type:"flag",key:"earlyWithdrawOrder",value:true}]},
   {id:"wait",label:"等待确认电报",effects:[{type:"cohesion",unitId:"cn-11",delta:6},{type:"cohesion",unitId:"cn-87",delta:6},{type:"cohesion",unitId:"cn-88",delta:6}]},
  ]},
 ],
 events:[
  {id:"phase-aug20",trigger:{kind:"turnEquals",turn:5},dispatch:{source:"hq",from:"战区",title:"第36师增援",body:"第36师进入本阶段编制，可在部队列表确认回报。",confidence:"confirmed"}},
  {id:"phase-aug23",trigger:{kind:"turnEquals",turn:6},dispatch:{source:"hq",from:"战区",title:"八月二十三日",body:"会战进入大规模增援阶段；第15集团军等友军陆续加入。敌方增援报告仍需核实。",confidence:"confirmed"}},
  {id:"phase-sep",trigger:{kind:"turnEquals",turn:9},dispatch:{source:"hq",from:"战区",title:"九月阶段",body:"战事进入持续防御阶段。各部报告与指挥关系以当前档案为准。",confidence:"confirmed"}},
  {id:"phase-oct",trigger:{kind:"turnEquals",turn:11},dispatch:{source:"hq",from:"战区",title:"九月下旬至十月",body:"双方后续增援陆续出现。战区进入新的长期阶段。",confidence:"confirmed"}},
  {id:"phase-nov",trigger:{kind:"turnEquals",turn:16},dispatch:{source:"hq",from:"战区",title:"十一月五日·杭州湾消息",body:"战区收到杭州湾方向新一轮登陆报告，历史阶段发生变化。",confidence:"probable"}},
  {id:"phase-end",trigger:{kind:"turnEquals",turn:17},dispatch:{source:"hq",from:"战区",title:"十一月八日",body:"历史会战进入最后阶段。结算时将对照整个时间轴。",confidence:"confirmed"}},
 ],
 historicalPlan:{title:"淞沪会战历史阶段",summary:"八月十三日开始，八月二十三日双方增援阶段，九月至十月持续战事，十一月五日第10军登陆，十一月八日起撤离，十一月十二日会战结束。游戏采用抽象合成编制。",beats:[]}
};
