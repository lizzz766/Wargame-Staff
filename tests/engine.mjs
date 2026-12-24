import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const out=mkdtempSync(join(tmpdir(),"radio-engine-"));
try {
  execFileSync(process.execPath,["node_modules/typescript/bin/tsc","--target","ES2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--outDir",out,"src/lib/game/campaigns/index.ts","src/lib/game/umpire.ts","src/lib/game/commander-view.ts","src/lib/game/save.ts","src/lib/game/labels.ts","src/lib/game/combat.ts"],{stdio:"inherit"});
  const require=createRequire(import.meta.url);
  const {CAMPAIGNS}=require(join(out,"campaigns/index.js"));
  const {createGame,defaultDeployment,commitOrders,applyCrisisChoice}=require(join(out,"umpire.js"));
  const {commanderView}=require(join(out,"commander-view.js"));
  const {telegraphPathClear}=require(join(out,"graph.js"));
  const {edgeMoveCost,shortestPathWeighted,stepTowardWeighted,enemyZocSet}=require(join(out,"graph.js"));
  const {requestContact,requestSitrep,replyCommanderCall,requestAllyCoordination}=require(join(out,"umpire.js"));
  const {parseSave}=require(join(out,"save.js"));
  const {getCampaign}=require(join(out,"campaigns/catalog.js"));
  const {isActiveUnitTemplate,isControllableUnit}=require(join(out,"roster.js"));
  const {
    CRT_COLUMNS,
    CRT_TABLE,
    CRT_RESULT_STATS,
    oddsColumnFromRatio,
    terrainDefenseDrm,
    computeCombatDrms,
    resolveCombatRoll,
    toPublicCombatReport,
  }=require(join(out,"combat.js"));

  // Bounded helpers that resolve pending crises (shanghai-full v2 now has 5 timed crises).
  const advanceTo=(s,targetTurn)=>{
    let g=s;
    for(let guard=0;g.turn<targetTurn&&!g.outcome&&guard<200;guard++){
      if(g.pendingCrisisId){
        const c=getCampaign(g.campaignId);
        const cr=c.crises.find(x=>x.id===g.pendingCrisisId);
        g=applyCrisisChoice(g,cr.choices[0].id);
      }else g=commitOrders(g);
    }
    return g;
  };
  const runToEnd=(s,maxTurns)=>{
    let g=s;
    for(let i=0;i<maxTurns*2+6&&!g.outcome&&g.turn<=maxTurns;i++){
      if(g.pendingCrisisId){
        const c=getCampaign(g.campaignId);
        const cr=c.crises.find(x=>x.id===g.pendingCrisisId);
        g=applyCrisisChoice(g,cr.choices[0].id);
      }else g=commitOrders(g);
    }
    return g;
  };

  // ---- 1. Deterministic smoke for every built-in campaign ----
  for(const c of CAMPAIGNS){
    const run=()=>{
      let s=createGame(c.id,12345,defaultDeployment(c));
      s=runToEnd(s,c.maxTurns);
      assert.ok(s.outcome,c.id+" should finish");
      return s;
    };
    const completed=run();
    assert.deepEqual(completed,run(),c.id+" deterministic");
    assert.ok(completed.decisionFrames?.length);
    assert.equal(completed.decisionFrames[0].turn,1);
    assert.ok(completed.decisionFrames.every(f=>f.sightings.every(s=>s.receivedTurn<=f.turn)));
    assert.ok(completed.decisionFrames.every(f=>f.knownUnits.every(u=>u.lastKnownTurn<=f.turn)));
    assert.ok(!("decisionFrames" in commanderView(completed,c)));
    const s=createGame(c.id,42,defaultDeployment(c));
    const view=commanderView(s,c);
    assert.ok(c.units.filter(t=>t.faction==="jp").every(t=>!(t.id in view.units)));
    assert.ok(!("reconstruction" in view));
    const own=c.units.find(t=>t.faction==="cn"&&s.units[t.id]?.alive);
    if(own){
      const u=s.units[own.id];u.lastKnownStrength=0;u.strength=99;
      assert.equal(commanderView(s,c).units[own.id].strength,0);
      assert.equal(commanderView(s,c).units[own.id].location,u.lastKnownNode);
    }
    const old={version:2,phase:"command",campaignId:c.id,state:s,selectedNodeId:null,selectedUnitId:null,savedAt:0};
    const migrated=parseSave(JSON.stringify(old));
    assert.equal(migrated?.version,3);
    assert.equal(parseSave(JSON.stringify({...old,version:999})),null);
    if(own){
      const held=createGame(c.id,91,defaultDeployment(c));
      held.flags.forceCollapse=true;
      const before=held.units[own.id];
      before.lastKnownStrength=0;
      before.currentOrder={id:"test-order",kind:"hold",issuedTurn:1,arriveTurn:1,arrived:true,text:"hold"};
      const next=commitOrders(held);
      assert.equal(next.units[own.id].lastKnownStrength,0,"disconnected report stays stale");
      assert.equal(next.units[own.id].lastKnownTurn,before.lastKnownTurn);
      assert.equal(next.units[own.id].currentOrder?.id,"test-order","no new order preserves old order");
      assert.equal(next.orderHistory?.length,0);
    }
    console.log("PASS",c.id);
  }

  // The instructor grades the actual board after the turn, exclusively in the drill.
  {
    const drill = getCampaign("drill");
    const begin = () => createGame(drill.id, 2800, defaultDeployment(drill));
    const missed = commitOrders(begin());
    assert.equal(missed.flags.lesson1, 0);
    assert.ok(missed.dispatches.some(d => d.id === "drill-l1" && d.title.includes("未完成")));
    let g = begin();
    const lessons = [
      ["cn-2", "recon", "beigang"],
      ["cn-1", "ambush", "valley"],
      ["cn-3", "cutline", "station"],
    ];
    for (const [i, [unit, kind, targetNode]] of lessons.entries()) {
      g.draftOrders[unit] = { kind, targetNode, text: "" };
      g = commitOrders(g);
      assert.equal(g.flags["lesson" + (i + 1)], 1, "lesson " + (i + 1));
      assert.equal(g.dispatches.filter(d => d.id === "drill-l" + (i + 1)).length, 1);
    }
    assert.ok(g.staffEstimate.text.includes("3/3"));
    for (const other of CAMPAIGNS.filter(c => c.id !== "drill")) {
      const regular = commitOrders(createGame(other.id, 2800, defaultDeployment(other)));
      assert.equal(regular.flags.lesson1, undefined);
      assert.ok(!regular.dispatches.some(d => d.id.startsWith("drill-l")));
    }
    console.log("PASS drill grading, missing order and non-drill isolation");
  }

  // Keep the copy-and-paste example in the authoring guide playable.
  {
    const spec = JSON.parse(readFileSync(new URL("../docs/scenarios/fog-ferry.json", import.meta.url), "utf8"));
    const { registerScenario } = require(join(out, "campaigns/catalog.js"));
    const id = registerScenario(spec);
    const scenario = getCampaign(id);
    for (const [campaignMode, plan] of [["historical", "north"], ["variant", "south"]]) {
      const g = createGame(id, spec.seed, { ...defaultDeployment(scenario), campaignMode });
      assert.equal(g.campaignRuntime.planId, plan);
      const final = runToEnd(g, scenario.maxTurns);
      assert.ok(final.outcome);
      assert.equal(final.campaignRuntime.rounds.at(-1).stageId, "last");
    }
    console.log("PASS workshop example, both plans and final stage");
  }

  // ---- 2. Shanghai-full data, v2 roster, coastal & entries ----
  const full=getCampaign("shanghai-full");
  assert.equal(full.maxTurns,18);
  assert.equal(full.units.find(t=>t.id==="jp-tenth").arrivesTurn,16);
  assert.equal(full.units.find(t=>t.id==="cn-36").arrivesTurn,5);
  assert.deepEqual(full.entryNodesJp,["wusong","shidongkou","bay"]);
  for(const id of ["wusong","shidongkou","liuhe","baoshan","bay"])assert.equal(full.nodes.find(n=>n.id===id).coastal,true);
  const v2ids=["cn-56","cn-51","cn-21g","jp-9","jp-13"];
  assert.ok(full.units.filter(t=>t.v2Only).every(t=>v2ids.includes(t.id)));
  assert.equal(full.units.filter(t=>t.v2Only).length,5);
  assert.equal(full.units.find(t=>t.id==="cn-56").quality,0.90);
  assert.equal(full.units.find(t=>t.id==="cn-21g").quality,0.84);
  assert.equal(full.units.find(t=>t.id==="jp-9").quality,1.42);
  assert.equal(full.units.find(t=>t.id==="jp-tenth").tags.includes("rapid"),true);
  assert.equal(full.units.find(t=>t.id==="cn-67c").allyId,"warzone3");
  assert.equal(full.units.find(t=>t.id==="cn-98").allyId,"15ga");
  assert.equal(full.allies.length,2);
  assert.equal(full.crises.length,5);
  assert.equal(full.crises.map(cr=>cr.trigger.turn).join(","),"3,7,10,14,15");

  const sh=getCampaign("shanghai");
  assert.equal(telegraphPathClear(sh,new Set(["hongkou"]),"zhabei","jiangwan"),true);
  assert.equal(telegraphPathClear(sh,new Set(["hongkou","jiangwan"]),"zhabei","luodian"),false);

  // ---- 3. Contact/sitrep radio quota ----
  let contact=createGame("shanghai-full",42,defaultDeployment(full));
  contact=requestContact(contact,"cn-87");
  assert.equal(contact.contactRequests.length,1);
  assert.equal(requestContact(contact,"cn-87").contactRequests.length,1);
  contact=commitOrders(contact);contact=commitOrders(contact);
  assert.equal(contact.contactRequests.length,0);
  assert.ok(contact.dispatches.some(d=>d.title==="无线电回报收到"));

  // ---- 4. v1 legacy save compatibility ----
  const pack=(game)=>({version:3,phase:game.outcome?"debrief":"command",campaignId:game.campaignId,state:game,selectedNodeId:null,selectedUnitId:null,savedAt:0});
  const makeV1Legacy=()=>{
    let s=createGame(full.id,42,defaultDeployment(full),true);
    for(const t of full.units.filter(t=>t.v2Only))delete s.units[t.id];
    s.campaignRuntime={version:1,mode:"historical",planId:"standard",rounds:[]};
    return s;
  };
  const v1state=makeV1Legacy();
  const migratedV1=parseSave(JSON.stringify(pack(v1state))).state;
  assert.equal(migratedV1.campaignRuntime.version,1);
  assert.equal(migratedV1.units["cn-56"].alive,false);
  assert.equal(migratedV1.units["cn-56"].lastKnownAlive,false);
  assert.equal(migratedV1.units["cn-56"].strength,full.units.find(t=>t.id==="cn-56").strength);
  assert.ok(!("cn-56" in commanderView(migratedV1,full).units),"v2Only stays hidden in v1 view");
  const cn11=full.units.find(t=>t.id==="cn-11");
  assert.equal(isControllableUnit(migratedV1,full,cn11),false,"cn-11 stays ally in v1");
  assert.equal(commanderView(migratedV1,full).units["cn-11"].controllable,false);
  assert.equal(isActiveUnitTemplate(migratedV1,full.units.find(t=>t.id==="cn-56")),false);
  // v2 still rejects missing v2Only units.
  let v2missing=createGame(full.id,42,defaultDeployment(full));
  delete v2missing.units["cn-56"];
  assert.equal(parseSave(JSON.stringify(pack(v2missing))),null);
  // v2 flags cn-11 as controllable.
  let v2state=createGame(full.id,42,defaultDeployment(full));
  assert.equal(isControllableUnit(v2state,full,cn11),true);
  assert.equal(isActiveUnitTemplate(v2state,full.units.find(t=>t.id==="cn-56")),true);
  console.log("PASS v1 legacy save: v2Only backfill, cn-11 stays ally, v1 preservation");

  // ---- 5. v2 3-plan divergence ----
  const {campaignPlan,validateCampaignPlan,selectPlan}=require(join(out,"campaign-plan.js"));
  const {campaignDecisions}=require(join(out,"campaign-runtime.js"));
  const {opponentView}=require(join(out,"opponent-view.js"));
  const {scriptDecisions}=require(join(out,"plan-runner.js"));
  const v2def=campaignPlan(full,2);
  const v1def=campaignPlan(full,1);
  assert.deepEqual(validateCampaignPlan(v1def,full,1),[]);
  assert.deepEqual(validateCampaignPlan(v2def,full,2),[]);
  assert.equal(selectPlan(v2def,"historical",42).id,"standard");
  const variantIds=new Set(Array.from({length:64},(_,i)=>selectPlan(v2def,"variant",i+1).id));
  assert.equal(variantIds.size,3);
  assert.deepEqual([...variantIds].sort(),["north-flank","standard","urban-thrust"]);
  const runV2=(mode,seed)=>{
    let game=createGame(full.id,seed,{...defaultDeployment(full),campaignMode:mode});
    assert.equal(game.campaignRuntime.version,2);
    game=runToEnd(game,full.maxTurns);
    assert.ok(game.outcome);
    assert.equal(game.turn,18);
    assert.equal(game.campaignRuntime.rounds.length,18);
    assert.equal(new Set(game.campaignRuntime.rounds.map(r=>r.stageId)).size,5);
    assert.ok(game.campaignRuntime.rounds.find(r=>r.turn===11).decisions.some(d=>d.unitId==="jp-late"));
    assert.ok(game.campaignRuntime.rounds.find(r=>r.turn===16).decisions.some(d=>d.unitId==="jp-tenth"));
    return game;
  };
  const nonStdSeed=Array.from({length:64},(_,i)=>i+1).find(s=>selectPlan(v2def,"variant",s).id!=="standard");
  const stdGame=runV2("historical",nonStdSeed);
  const varGame=runV2("variant",nonStdSeed);
  assert.equal(stdGame.campaignRuntime.planId,"standard");
  assert.notEqual(varGame.campaignRuntime.planId,"standard");
  assert.notDeepEqual(stdGame.campaignRuntime.rounds.find(r=>r.turn===6).decisions,varGame.campaignRuntime.rounds.find(r=>r.turn===6).decisions);
  assert.deepEqual(varGame,runV2("variant",nonStdSeed));
  // isolation: moving a far CN unit / editing drafts does not change opponent view or decisions
  let isolated=createGame(full.id,nonStdSeed,{...defaultDeployment(full),campaignMode:"variant"});
  const beforeOpponent=opponentView(isolated,full),beforeDecisions=campaignDecisions(isolated,full);
  isolated.units["cn-87"].location="bay";isolated.units["cn-87"].strength=1;
  isolated.draftOrders["cn-87"]={kind:"move",targetNode:"bay",text:"hidden"};
  assert.deepEqual(opponentView(isolated,full),beforeOpponent);
  assert.deepEqual(campaignDecisions(isolated,full),beforeDecisions);
  const ownView=opponentView(isolated,full);ownView.own[0].fatigue=100;
  assert.equal(scriptDecisions(ownView,v2def.plans[0])[0].status,"paused");
  console.log("PASS v2 3-plan divergence, stage timeline, reinforcement registration, isolation");

  // ---- 5b. Post-review regressions: plan-runner attack, v1 save stepping, hqFledEarly ----
  // Item 1 (BLOCKER): scripted JP divisions ATTACK CN-held nodes, never freeze on hold.
  {
    const g=createGame(full.id,42,defaultDeployment(full));
    g.turn=6;
    for(const j of ["jp-marines","jp-3","jp-11"]){const u=g.units[j];u.alive=true;u.shattered=false;}
    g.units["jp-marines"].location="gongda";
    g.units["jp-3"].location="wusong";
    g.units["jp-11"].location="shidongkou";
    for(const [id,node] of [["cn-88","hongkou"],["cn-11","luodian"],["cn-87","yanghang"]]){
      const u=g.units[id];u.alive=true;u.shattered=false;u.location=node;
    }
    const decs=scriptDecisions(opponentView(g,full),v2def.plans[0],full);
    const byId=Object.fromEntries(decs.map(d=>[d.unitId,d]));
    assert.equal(byId["jp-marines"].kind,"attack","marines attack CN-held hongkou");
    assert.equal(byId["jp-marines"].targetNode,"hongkou");
    assert.equal(byId["jp-3"].kind,"attack","jp-3 attacks CN-held yanghang");
    assert.equal(byId["jp-3"].targetNode,"yanghang");
    assert.equal(byId["jp-11"].kind,"attack","jp-11 attacks CN-held luodian");
    assert.equal(byId["jp-11"].targetNode,"luodian");
  }
  console.log("PASS plan-runner: JP divisions attack CN-held nodes, never freeze on hold");

  // Item 2 (HIGH): stepping a damaged v1 save through combat never leaks v2 decisions.
  {
    const v1game=makeV1Legacy();
    const jp=v1game.units["jp-marines"];
    jp.alive=true;jp.strength=20;jp.cohesion=25;jp.location="gongda";
    v1game.units["cn-87"].alive=true;v1game.units["cn-87"].location="gongda";
    const stepped=commitOrders(v1game);
    assert.ok(parseSave(JSON.stringify(pack(stepped))),"v1 save survives combat stepping");
    assert.equal(stepped.campaignRuntime.version,1);
    assert.ok(stepped.campaignRuntime.rounds.every(r=>r.decisions.every(d=>["hold","move","attack"].includes(d.kind))),"v1 never records withdraw");
  }
  console.log("PASS v1 save: combat stepping never leaks v2 withdraw/routing decisions");

  // Item 3 (HIGH): hqFledEarly deducts 10 only when HQ was not relocated before T16.
  {
    const {evaluateCampaign}=require(join(out,"campaign-runtime.js"));
    const scratch=()=>({score:0,details:[],cnS:0,cnMax:1});
    const mk=(flags)=>{const g=createGame(full.id,42,defaultDeployment(full));Object.assign(g.flags,flags);return g;};
    const penaltyOf=(scr)=>Number(scr.details.find(d=>d.startsWith("通信与司令部扣分：")).slice("通信与司令部扣分：".length));
    const fled=penaltyOf(evaluateCampaign(mk({hqFled:true,hqFledEarly:true}),full,scratch()));
    const relocated=penaltyOf(evaluateCampaign(mk({hqFled:true,hqFledEarly:true,hqRelocated:true}),full,scratch()));
    assert.equal(fled,10,"hqFledEarly without relocation deducts 10");
    assert.equal(relocated,0,"hqRelocated waives the hqFledEarly penalty");
  }
  console.log("PASS hqFledEarly: -10 when !hqRelocated, 0 when relocated");

  // ---- 6. 128-seed Shanghai radio invariants (incl. v2Only arrivals) ----
  for(const c of [sh,full])for(let seed=1;seed<=64;seed++){
    let s=createGame(c.id,seed,defaultDeployment(c));
    s=commitOrders(s);
    for(const u of Object.values(s.units).filter(u=>u.alive&&u.id.startsWith("cn-"))){assert.equal(u.radioStatus,"normal",c.id+" day 2 "+u.id);assert.equal(u.lastKnownTurn,2);}
    for(let i=0;i<c.maxTurns+2&&!s.outcome;i++){
      if(s.pendingCrisisId)s=applyCrisisChoice(s,c.crises.find(cr=>cr.id===s.pendingCrisisId).choices[0].id);
      s=commitOrders(s);
      for(const t of c.units.filter(t=>t.faction==="cn")){
        const u=s.units[t.id];if(!u.alive||s.flags.forceCollapse)continue;
        assert.notEqual(u.radioStatus,"silent",c.id+" live unit permanently silent");
        assert.ok(s.turn-u.lastKnownTurn<=1,c.id+" missed more than one report");
        if(t.arrivesTurn===s.turn){assert.equal(u.radioStatus,"normal");assert.equal(u.lastKnownTurn,s.turn);}
      }
    }
  }
  console.log("PASS radio: Shanghai 128 seeded games incl cn-56/cn-51/cn-21g arrivals");

  // ---- 7. P0 combat & order closure ----
  // stance propagation & save validation
  let stance=createGame(full.id,42,defaultDeployment(full));
  stance.draftOrders["cn-87"]={kind:"move",targetNode:"hongkou",text:"",stance:"flexible"};
  const stanceRes=commitOrders(stance);
  assert.equal(stanceRes.units["cn-87"].currentOrder?.stance,"flexible");
  assert.ok(parseSave(JSON.stringify(pack(stanceRes))));
  const badStance=structuredClone(stanceRes);badStance.units["cn-87"].currentOrder.stance="weird";
  assert.equal(parseSave(JSON.stringify(pack(badStance))),null);
  // ambush first-strike flag
  let amb=createGame(full.id,42,defaultDeployment(full));
  amb.units["cn-87"].location="hongkou";
  amb.units["cn-87"].currentOrder={id:"amb1",kind:"ambush",targetNode:"hongkou",issuedTurn:1,arriveTurn:1,arrived:true,text:"ambush"};
  amb.units["jp-marines"].location="hongkou";
  const ambRes=commitOrders(amb);
  assert.equal(ambRes.flags["ambushUsed:cn-87:amb1"],true);
  // reserve flag + rest recovery
  let res=createGame(full.id,42,defaultDeployment(full));
  res.units["cn-87"].fatigue=40;
  res.draftOrders["cn-87"]={kind:"reserve",text:""};
  const res1=commitOrders(res);
  assert.equal(res1.flags["reserveReady:cn-87"],res1.turn);
  assert.ok(res1.units["cn-87"].fatigue<40,"reserve recovers fatigue");
  // cutline flag
  let cut=createGame(full.id,42,defaultDeployment(full));
  cut.draftOrders["cn-87"]={kind:"cutline",targetNode:"jiangwan",text:""};
  const cut1=commitOrders(cut);
  assert.equal(cut1.flags["cut:jiangwan"],true);
  // flexible auto-withdraw requires in-contact combat; a low-cohesion unit relocates to hold
  let flex=createGame(full.id,42,defaultDeployment(full));
  flex.units["cn-87"].location="hongkou";
  flex.units["cn-87"].cohesion=20;
  flex.units["cn-87"].currentOrder={id:"f1",kind:"hold",targetNode:"hongkou",issuedTurn:1,arriveTurn:1,arrived:true,text:"x",stance:"flexible"};
  flex.units["jp-marines"].location="hongkou"; // at its route end, holds in place -> combat contact
  const flexRes=commitOrders(flex);
  assert.equal(flexRes.units["cn-87"].currentOrder.kind,"hold");
  assert.notEqual(flexRes.units["cn-87"].location,"hongkou");
  // a flexible low-cohesion unit NOT in contact stays put (no free auto-withdraw)
  let flexIdle=createGame(full.id,42,defaultDeployment(full));
  flexIdle.units["cn-87"].cohesion=20;
  flexIdle.units["cn-87"].currentOrder={id:"f2",kind:"hold",targetNode:"jiangwan",issuedTurn:1,arriveTurn:1,arrived:true,text:"x",stance:"flexible"};
  const flexIdleRes=commitOrders(flexIdle);
  assert.equal(flexIdleRes.units["cn-87"].location,"jiangwan","no auto-withdraw without contact");
  // combat reduces strength
  let fight=createGame(full.id,42,defaultDeployment(full));
  fight.units["cn-87"].location="hongkou";
  fight.units["jp-marines"].location="hongkou";
  const beforeStr=fight.units["cn-87"].strength;
  const fightRes=commitOrders(fight);
  assert.ok(fightRes.units["cn-87"].strength<beforeStr,"combat causes casualties");
  console.log("PASS P0 combat & order closure: stance, ambush, reserve, cutline, flexible, attrition");

  // ---- 8. 4-case OpponentView local fog isolation ----
  let fog=createGame(full.id,7,defaultDeployment(full));
  const fogBase=opponentView(fog,full);
  // case 1: far move to bay does not change the view
  let far=structuredClone(fog);far.units["cn-87"].location="bay";
  assert.deepEqual(opponentView(far,full),fogBase);
  // case 2: neighbor observation
  let vis=structuredClone(fog);vis.units["cn-87"].location="hongkou";
  assert.ok(opponentView(vis,full).observed.some(o=>o.nodeId==="hongkou"));
  // case 3: non-contact ambush hidden
  let hid=structuredClone(fog);hid.units["cn-87"].location="hongkou";
  hid.units["cn-87"].currentOrder={id:"a",kind:"ambush",targetNode:"hongkou",issuedTurn:1,arriveTurn:1,arrived:true,text:"x"};
  hid.units["cn-87"].inContact=false;
  assert.ok(!opponentView(hid,full).observed.some(o=>o.nodeId==="hongkou"));
  // case 4: in-contact ambush revealed
  let spr=structuredClone(hid);spr.units["cn-87"].inContact=true;
  assert.ok(opponentView(spr,full).observed.some(o=>o.nodeId==="hongkou"));
  console.log("PASS OpponentView 4-case local fog isolation");

  // ---- 9. Stage 5 evacuation vs holding scoring ----
  const {recordCampaignRound}=require(join(out,"campaign-runtime.js"));
  const stage5Score=(state)=>{
    const s=structuredClone(state);
    recordCampaignRound(s,full,[]);
    const round=s.campaignRuntime.rounds.find(r=>r.turn===s.turn);
    return round.stageScore;
  };
  let evacState=advanceTo(createGame(full.id,11,defaultDeployment(full)),16);
  let holdState=structuredClone(evacState);
  for(const t of full.units){
    const eu=evacState.units[t.id],hu=holdState.units[t.id];
    if(eu?.alive){if(t.faction==="cn"&&t.id!=="cn-67c"){eu.location="west";eu.lastKnownNode="west";}else if(t.faction==="jp"){eu.location="zhabei";}}
    if(hu?.alive){if(t.faction==="cn"){hu.location="zhabei";hu.lastKnownNode="zhabei";}else if(t.faction==="jp"){hu.location="shidongkou";}}
  }
  const evacScore=stage5Score(evacState);
  const holdScore=stage5Score(holdState);
  assert.ok(evacScore>holdScore,`evacuation ${evacScore} should beat holding ${holdScore}`);
  console.log("PASS Stage 5 evacuation beats holding scoring");

  // ---- 10. STACK_CAP reinforcement spawn safety ----
  let spawn=createGame(full.id,5,defaultDeployment(full));
  spawn.units["cn-87"].location="suzhou";
  spawn.units["cn-88"].location="suzhou";
  spawn=advanceTo(spawn,3);
  const cn56=spawn.units["cn-56"];
  assert.ok(cn56.alive);
  assert.notEqual(cn56.location,"suzhou");
  assert.ok(full.edges.some(e=>(e.from==="suzhou"&&e.to===cn56.location)||(e.from===cn56.location&&e.to==="suzhou")));
  console.log("PASS STACK_CAP reinforcement spawn safety");

  // ---- 11. Subordinate autonomy: 4 styles zero combat bonus + no fabrication ----
  const {applySubordinateAutonomy,collectCommanderCalls}=require(join(out,"subordinate.js"));
  const {createRng}=require(join(out,"rng.js"));
  // no historical personality fabrication
  for(const c of CAMPAIGNS){
    if(c.id.startsWith("custom-"))continue;
    assert.ok(c.units.every(t=>t.commanderStyle===undefined),c.id+" must not fabricate commander styles");
  }
  // autonomy never alters combat stats
  let auto=createGame(full.id,42,defaultDeployment(full));
  auto.turn=4;
  auto.units["cn-87"].delegatedUntilTurn=4;
  auto.units["cn-87"].cohesion=20;
  auto.units["cn-87"].strength=10;
  auto.units["cn-87"].supply=20;
  auto.units["cn-87"].fatigue=40;
  const statBefore={strength:auto.units["cn-87"].strength,cohesion:auto.units["cn-87"].cohesion,supply:auto.units["cn-87"].supply,fatigue:auto.units["cn-87"].fatigue};
  applySubordinateAutonomy(auto,full,createRng(auto.rngState));
  assert.deepEqual({strength:auto.units["cn-87"].strength,cohesion:auto.units["cn-87"].cohesion,supply:auto.units["cn-87"].supply,fatigue:auto.units["cn-87"].fatigue},statBefore,"autonomy never alters combat stats");
  assert.ok(auto.units["cn-87"].currentOrder,"autonomy sets an order");
  // state-triggered 0-2/turn calls
  let cg=createGame(full.id,42,defaultDeployment(full));
  cg.turn=3;
  for(const id of ["cn-87","cn-88","cn-36"]){
    cg.units[id].alive=true;cg.units[id].inContact=true;cg.units[id].cohesion=20;cg.units[id].radioStatus="normal";
  }
  cg.commanderCalls=[];
  collectCommanderCalls(cg,full,new Set());
  assert.ok(cg.commanderCalls.length>=1&&cg.commanderCalls.length<=2);
  const kinds=cg.commanderCalls.map(x=>x.kind);
  assert.ok(kinds.every(k=>["fatigue","pressure","supply","report"].includes(k)));
  // cap to 0 when >=3 unresolved
  let cg2=createGame(full.id,42,defaultDeployment(full));
  cg2.turn=3;
  cg2.units["cn-87"].alive=true;cg2.units["cn-87"].inContact=true;cg2.units["cn-87"].cohesion=20;cg2.units["cn-87"].radioStatus="normal";
  cg2.commanderCalls=[{id:"a",unitId:"cn-98",turn:1,body:"x"},{id:"b",unitId:"cn-14",turn:1,body:"x"},{id:"c",unitId:"cn-67d",turn:1,body:"x"}];
  const lenBefore=cg2.commanderCalls.length;
  collectCommanderCalls(cg2,full,new Set());
  assert.equal(cg2.commanderCalls.length,lenBefore);
  // staffNote invariance to hidden state
  let inv1=createGame(full.id,42,defaultDeployment(full));
  inv1.turn=3;
  inv1.units["cn-87"].alive=true;inv1.units["cn-87"].inContact=true;inv1.units["cn-87"].cohesion=30;inv1.units["cn-87"].radioStatus="normal";
  inv1.units["cn-87"].lastKnownStrength=50;inv1.units["cn-87"].lastKnownNode="zhabei";inv1.units["cn-87"].lastKnownObservedTurn=2;inv1.units["cn-87"].reportCoverage="complete";
  let inv2=structuredClone(inv1);inv2.units["cn-87"].strength=1;inv2.units["cn-87"].cohesion=5;
  inv1.commanderCalls=[];inv2.commanderCalls=[];
  collectCommanderCalls(inv1,full,new Set());collectCommanderCalls(inv2,full,new Set());
  assert.equal(inv1.commanderCalls.find(x=>x.unitId==="cn-87").staffNote,inv2.commanderCalls.find(x=>x.unitId==="cn-87").staffNote);
  console.log("PASS subordinate autonomy: 4 styles, no fabrication, no combat bonus, 0-2 calls, staffNote invariance");

  // ---- 12. All 4 real-effect call responses ----
  let rg=createGame(full.id,42,defaultDeployment(full));
  rg.turn=4;
  rg.units["cn-87"].lastKnownNode="zhabei";
  rg.commanderCalls=[{id:"call-x",unitId:"cn-87",turn:3,body:"压力",kind:"pressure"}];
  assert.equal(replyCommanderCall(rg,"call-x","maintain").units["cn-87"].reassessTurn,5);
  const ar=replyCommanderCall(rg,"call-x","approve_resupply");
  assert.equal(ar.draftOrders["cn-87"].kind,"resupply");
  assert.equal(ar.draftOrders["cn-87"].targetNode,"zhabei");
  assert.equal(replyCommanderCall(rg,"call-x","delegate").units["cn-87"].delegatedUntilTurn,6);
  assert.equal(replyCommanderCall(rg,"call-x","clarify").contactRequests[0].topic,"clarify");
  assert.equal(replyCommanderCall(rg,"call-x","acknowledge").commanderCalls[0].response,"acknowledge");
  console.log("PASS 4 real-effect call responses + clarify");

  // ---- 13. radioOps 3/turn quota + ally coordination ----
  let quota=createGame(full.id,42,defaultDeployment(full));
  quota.turn=5;
  let q1=requestContact(quota,"cn-87");
  let q2=requestContact(q1,"cn-88");
  let q3=requestSitrep(q2,"zhabei");
  assert.equal(commanderView(q3,full).radioBudget.used,3);
  assert.equal(commanderView(q3,full).radioBudget.max,3);
  assert.equal(requestSitrep(q3,"jiangwan"),q3,"quota exhausted blocks 4th op");
  let ally=createGame(full.id,42,defaultDeployment(full));
  ally.turn=6;ally.units["cn-98"].alive=true;
  const a1=requestAllyCoordination(ally,"cn-98");
  assert.equal(a1.flags["ally:15ga:attitude"],60);
  assert.equal(requestAllyCoordination(a1,"cn-98"),a1,"one coordination per ally group per turn");
  console.log("PASS radioOps 3/turn quota + ally coordination");

  // ---- 14. workshop/career generic AI + labels ----
  const {STYLE_LABEL,STANCE_LABEL,CALL_RESPONSE_LABEL}=require(join(out,"labels.js"));
  assert.equal(STANCE_LABEL.flexible,"相机");
  assert.deepEqual(Object.keys(STYLE_LABEL),["steady","proactive","obedient","independent"]);
  assert.deepEqual(Object.keys(CALL_RESPONSE_LABEL).sort(),["acknowledge","approve_resupply","clarify","delegate","maintain"]);
  const {generateScenario,generateScenarioV2,buildScenario,validateScenario,scenarioId}=require(join(out,"workshop.js"));
  const {registerScenario}=require(join(out,"campaigns/catalog.js"));
  const {newCareer,careerScenario,completeChapter,advanceCareer}=require(join(out,"career.js"));
  const spec=generateScenario(12345);
  assert.deepEqual(spec,generateScenario(12345));
  assert.ok(validateScenario(spec).spec);
  assert.equal(validateScenario({...spec,edges:[]}).spec,null);
  const customId=registerScenario(spec);
  assert.equal(customId,scenarioId(spec));
  const cc=getCampaign(customId);
  assert.ok(cc.units.every(t=>["steady","proactive","obedient","independent"].includes(t.commanderStyle)),"workshop assigns styles");
  let custom=createGame(customId,42,defaultDeployment(cc));
  const jpBefore=custom.units["jp-a"].location;
  custom=commitOrders(custom);
  assert.notEqual(custom.units["jp-a"].location,jpBefore,"generic AI advances toward hq");
  assert.ok(parseSave(JSON.stringify({version:3,phase:"command",campaignId:customId,scenario:spec,state:custom,selectedNodeId:null,selectedUnitId:null,savedAt:0})));
  // career smoke
  let career=newCareer(100);
  for(let chapter=0;chapter<3;chapter++){
    const cspec=careerScenario(career),cid=registerScenario(cspec),cc2=getCampaign(cid);
    let state=createGame(cid,cspec.seed,defaultDeployment(cc2));state.career=career;
    state=runToEnd(state,cc2.maxTurns);
    assert.ok(state.outcome);
    const result=completeChapter(state);
    assert.equal(result.history.length,chapter+1);
    assert.ok(parseSave(JSON.stringify({version:3,phase:"debrief",campaignId:cid,scenario:cspec,state,selectedNodeId:null,selectedUnitId:null,savedAt:0})));
    const next=advanceCareer(result);if(chapter<2){assert.ok(next);career=next;}else assert.equal(next,null);
  }
  console.log("PASS workshop/career generic AI, labels, styles");

  // ---- 15. map marks isolation & save round-trip ----
  const {newMapMark,replaceMapMarks,mapBounds}=require(join(out,"map-marks.js"));
  const mbase=createGame(full.id,42,defaultDeployment(full));
  const {x,y,w,h}=mapBounds(full);
  const a={x:x+w*.2,y:y+h*.2},b={x:x+w*.4,y:y+h*.4};
  const m=newMapMark("arrow","enemy","假设",a,b,mbase.turn,[]);
  const marked=replaceMapMarks(mbase,full,[m]);
  assert.deepEqual(marked.units,mbase.units);
  assert.equal(marked.rngState,mbase.rngState);
  const nextMarked=commitOrders(marked),nextBase=commitOrders(mbase);
  assert.deepEqual(nextMarked.units,nextBase.units);
  assert.equal(nextMarked.rngState,nextBase.rngState);
  console.log("PASS map marks: projection, simulation isolation");

  // ---- 16. field reports + partial reports + commander call ----
  const {reportCoverage,createFieldReport,recordFieldReport,maybeCommanderCall,differingObservations}=require(join(out,"field-reports.js"));
  let reportGame=createGame(full.id,42,defaultDeployment(full));reportGame.turn=3;
  const unit=reportGame.units["cn-87"];unit.cohesion=20;unit.lastKnownObservedTurn=1;unit.lastKnownTurn=3;unit.reportCoverage="partial";
  const partial=createFieldReport(reportGame,full,unit,"status","partial");
  assert.equal(partial.coverage,"partial");
  assert.equal(reportCoverage(reportGame,unit,"status"),"complete");
  recordFieldReport(reportGame,partial);maybeCommanderCall(reportGame,full,partial);
  assert.equal(reportGame.commanderCalls.length,1);
  const answered=replyCommanderCall(reportGame,reportGame.commanderCalls[0].id,"clarify");
  assert.equal(answered.commanderCalls[0].response,"clarify");
  const evidence=[{id:"a",nodeId:"zhabei",observedTurn:3,receivedTurn:3,observerId:"cn-87",band:"regiment"},{id:"b",nodeId:"zhabei",observedTurn:3,receivedTurn:3,observerId:"cn-88",band:"main"}];
  assert.equal(differingObservations(evidence).length,1);
  console.log("PASS report observation dates, partial reports, commander call, reply, differing sources");

  // ---- 17. 6-phase pipeline & 0-delay vs 1-delay separation ----
  const {resolveTurn}=require(join(out,"umpire.js"));
  const {maxRadioOps}=require(join(out,"roster.js"));
  {
    // 0-delay move executes on T1->T2 (Phase 3 of turn 2)
    let g0=createGame(full.id,42,defaultDeployment(full));
    g0.units["cn-87"].location="jiangwan";g0.units["cn-87"].lastKnownNode="jiangwan";
    g0.units["cn-87"].currentOrder={id:"old",kind:"hold",targetNode:"jiangwan",issuedTurn:1,arriveTurn:1,arrived:true,text:"hold"};
    g0.draftOrders["cn-87"]={kind:"move",targetNode:"luodian",text:""};
    const r0=commitOrders(g0);
    assert.equal(r0.turn,2);
    assert.equal(r0.units["cn-87"].location,"yanghang","0-delay move executes on T1->T2");
    assert.deepEqual(r0.lastTurnTrace.phases,["comms_arrivals","planning_autonomy","movement","combat","logistics_delayed_orders","intel_stage"]);
    assert.equal(r0.lastTurnTrace.immediateOrders,1);
    assert.equal(r0.lastTurnTrace.delayedArrivals,0);

    // 1-delay move keeps OLD order during T1->T2, delivers in Phase 5, moves T2->T3
    let g1=createGame(full.id,42,defaultDeployment(full));
    g1.units["cn-87"].location="jiangwan";g1.units["cn-87"].lastKnownNode="jiangwan";
    g1.units["cn-87"].currentOrder={id:"old",kind:"hold",targetNode:"jiangwan",issuedTurn:1,arriveTurn:1,arrived:true,text:"hold"};
    g1.units["cn-87"].radioStatus="delayed";
    g1.units["cn-87"].delegatedUntilTurn=1;
    g1.draftOrders["cn-87"]={kind:"move",targetNode:"luodian",text:""};
    const r1=commitOrders(g1);
    assert.equal(r1.turn,2);
    assert.equal(r1.units["cn-87"].location,"jiangwan","1-delay keeps old order on T1->T2");
    assert.equal(r1.units["cn-87"].currentOrder.kind,"move");
    assert.equal(r1.units["cn-87"].currentOrder.arriveTurn,2);
    assert.equal(r1.units["cn-87"].currentOrder.issuedTurn,1);
    assert.equal(r1.units["cn-87"].orderDurationTurns,0);
    assert.ok(!("delegatedUntilTurn" in r1.units["cn-87"]),"delegatedUntilTurn cleared on delivery");
    const rec1=r1.orderHistory.find(x=>x.unitId==="cn-87"&&x.issuedTurn===1);
    assert.equal(rec1.receivedTurn,2);
    assert.notEqual(rec1.status,"completed","delayed order not prematurely completed");
    assert.equal(r1.lastTurnTrace.immediateOrders,0);
    assert.equal(r1.lastTurnTrace.delayedArrivals,1);
    const r1b=commitOrders(r1);
    assert.equal(r1b.turn,3);
    assert.equal(r1b.units["cn-87"].location,"yanghang","1-delay order moves on T2->T3");

    // move to own location is never prematurely "completed" on the delivery turn
    let g3=createGame(full.id,42,defaultDeployment(full));
    g3.units["cn-87"].currentOrder={id:"old",kind:"hold",targetNode:"jiangwan",issuedTurn:1,arriveTurn:1,arrived:true,text:"hold"};
    g3.units["cn-87"].radioStatus="delayed";
    g3.draftOrders["cn-87"]={kind:"move",targetNode:"jiangwan",text:""};
    const r3=commitOrders(g3);
    const rec3=r3.orderHistory.find(x=>x.unitId==="cn-87"&&x.issuedTurn===1);
    assert.equal(rec3.status,"received","move to current location not prematurely completed");

    // forceCollapse delay=2: arrives T+2, moves T+3
    let g2=createGame(full.id,42,defaultDeployment(full));
    g2.flags.forceCollapse=true;
    g2.units["cn-87"].location="jiangwan";g2.units["cn-87"].lastKnownNode="jiangwan";
    g2.units["cn-87"].currentOrder={id:"old",kind:"hold",targetNode:"jiangwan",issuedTurn:1,arriveTurn:1,arrived:true,text:"hold"};
    g2.units["cn-87"].orderQueue.push({id:"m2",kind:"move",targetNode:"luodian",issuedTurn:1,arriveTurn:3,arrived:false,text:"move"});
    let g2r=resolveTurn(g2);
    assert.equal(g2r.turn,2);
    assert.equal(g2r.units["cn-87"].currentOrder.kind,"hold","delay-2 not delivered at T+1");
    assert.equal(g2r.units["cn-87"].location,"jiangwan");
    g2r=resolveTurn(g2r);
    assert.equal(g2r.turn,3);
    assert.equal(g2r.units["cn-87"].currentOrder.kind,"move","delay-2 delivered at T+2");
    assert.equal(g2r.units["cn-87"].location,"jiangwan","delivered after movement, moves next turn");
    g2r=resolveTurn(g2r);
    assert.equal(g2r.turn,4);
    assert.equal(g2r.units["cn-87"].location,"yanghang","delay-2 moves at T+3");

    // autoWithdraw stamps emergency retreat with issuedTurn 0 (never supersedes in-flight delay-1)
    let ga=createGame(full.id,42,defaultDeployment(full));
    ga.units["cn-87"].location="hongkou";ga.units["cn-87"].lastKnownNode="hongkou";
    ga.units["cn-87"].cohesion=34;ga.units["cn-87"].strength=60;ga.units["cn-87"].supply=80;
    ga.units["cn-87"].currentOrder={id:"f0",kind:"hold",targetNode:"hongkou",issuedTurn:1,arriveTurn:1,arrived:true,text:"x",stance:"flexible"};
    ga.units["cn-87"].radioStatus="delayed";
    ga.units["jp-marines"].location="hongkou";ga.units["jp-marines"].lastKnownNode="hongkou";
    ga.units["jp-marines"].strength=12;
    ga.draftOrders["cn-87"]={kind:"move",targetNode:"jiangwan",text:""};
    const ra=commitOrders(ga);
    assert.equal(ra.units["cn-87"].currentOrder.kind,"move","autoWithdraw must not supersede in-flight delay-1 order");
    assert.equal(ra.units["cn-87"].currentOrder.targetNode,"jiangwan");
  }
  console.log("PASS 6-phase pipeline, 0/1/2-delay separation, autoWithdraw issuedTurn 0");

  // ---- 18. Reusable CampaignRules: encirclementBonus, besiegedSupply, radioQuota ----
  {
    const base=getCampaign("shanghai-full");
    const savedRules=base.rules;
    const buildCombat=(encircle,besiege)=>{
      base.rules={...savedRules,encirclementBonus:encircle,besiegedSupply:besiege};
      const g=createGame("shanghai-full",42,defaultDeployment(base),true);
      for(const id of Object.keys(g.units)){
        const u=g.units[id];const t=base.units.find(x=>x.id===id);
        if(!u.alive)continue;
        u.location=t.faction==="cn"?"jiading":"wusong";
        u.lastKnownNode=u.location;
      }
      const cn=g.units["cn-87"];
      cn.location="hongkou";cn.lastKnownNode="hongkou";cn.strength=60;cn.cohesion=80;cn.supply=60;cn.fatigue=10;
      const jp=g.units["jp-marines"];
      jp.location="hongkou";jp.lastKnownNode="hongkou";jp.strength=30;jp.cohesion=80;jp.supply=60;jp.fatigue=10;
      for(const id of ["jp-3","jp-11"]){
        const ju=g.units[id];
        ju.alive=true;ju.shattered=false;ju.strength=30;
        ju.location=encircle?(id==="jp-3"?"zhabei":"jiangwan"):"wusong";
        ju.lastKnownNode=ju.location;
      }
      return g;
    };
    try{
      const enc=commitOrders(buildCombat(true,false));
      const plain=commitOrders(buildCombat(false,false));
      assert.ok(enc.units["cn-87"].strength<plain.units["cn-87"].strength,"encirclementBonus increases damage");
      assert.ok(enc.units["cn-87"].cohesion<plain.units["cn-87"].cohesion,"encirclementBonus adds cohesion loss");

      const besieged=commitOrders(buildCombat(false,true));
      const unbesieged=commitOrders(buildCombat(false,false));
      assert.ok(besieged.units["cn-87"].supply<unbesieged.units["cn-87"].supply,"besiegedSupply drains extra supply");
      assert.ok(besieged.units["cn-87"].cohesion<unbesieged.units["cn-87"].cohesion,"besiegedSupply drains extra cohesion");

      // custom radioQuota reflected in both maxRadioOps and commanderView
      base.rules={...savedRules,radioQuota:5};
      assert.equal(maxRadioOps(base),5);
      const qg=createGame("shanghai-full",42,defaultDeployment(base));
      assert.equal(commanderView(qg,base).radioBudget.max,5);
      base.rules={...savedRules};
      assert.equal(maxRadioOps(base),3);
    }finally{
      base.rules=savedRules;
    }
  }
  console.log("PASS reusable CampaignRules: encirclementBonus, besiegedSupply, radioQuota");

  // ---- 19. Hengyang / Menglianggu / Xubeng v2 remakes ----
  {
    for(const cid of ["hengyang","menglianggu","xubeng"]){
      const c=getCampaign(cid);
      const def=campaignPlan(c,2);
      assert.ok(def,cid+" has v2 plan");
      assert.equal(campaignPlan(c,1),undefined,cid+" has no v1 plan");
      assert.deepEqual(validateCampaignPlan(def,c,2),[],cid+" plan validates");
      assert.equal(def.plans.length,3);
      assert.equal(def.stages.length,3);
      assert.equal(def.sectors.length,3);
      assert.equal(c.rules.encirclementBonus,true);
      assert.equal(c.rules.besiegedSupply,true);
      assert.equal(c.rules.radioQuota,3);
      assert.ok(c.units.filter(t=>t.v2Only).length>=2,cid+" has v2Only units");
      assert.ok(c.units.every(t=>t.commanderStyle===undefined),cid+" must not fabricate commander styles");
      const variantIds=new Set(Array.from({length:64},(_,i)=>selectPlan(def,"variant",i+1).id));
      assert.equal(variantIds.size,3,cid+" 3 variant plans diverge");
      assert.equal(selectPlan(def,"historical",1).id,def.plans[0].id);
      // full stages complete, never truncated by legacy finishEarly
      const done=runToEnd(createGame(cid,12345,{...defaultDeployment(c),campaignMode:"historical"}),c.maxTurns);
      assert.ok(done.outcome,cid+" finishes");
      assert.equal(done.turn,c.maxTurns,cid+" plays through final stage");
      assert.equal(done.campaignRuntime.rounds.length,c.maxTurns);
    }
    // real divergence between historical and variant decisions (hengyang)
    const hy=getCampaign("hengyang"),hyDef=campaignPlan(hy,2);
    const nonStd=Array.from({length:64},(_,i)=>i+1).find(s=>selectPlan(hyDef,"variant",s).id!=="standard");
    const hStd=runToEnd(createGame("hengyang",nonStd,{...defaultDeployment(hy),campaignMode:"historical"}),hy.maxTurns);
    const hVar=runToEnd(createGame("hengyang",nonStd,{...defaultDeployment(hy),campaignMode:"variant"}),hy.maxTurns);
    assert.equal(hStd.campaignRuntime.planId,"standard");
    assert.notEqual(hVar.campaignRuntime.planId,"standard");
    const decLine=(g)=>g.campaignRuntime.rounds.map(r=>r.decisions.map(d=>d.unitId+":"+d.kind+":"+d.targetNode).join("|")).join("\n");
    assert.notEqual(decLine(hStd),decLine(hVar),"variant decisions really diverge");
  }
  console.log("PASS hengyang/menglianggu/xubeng v2 remakes: plans, stages, divergence, no truncation");

  // ---- 20. "survive" & Menglianggu "evacuate" scoring ----
  {
    // menglianggu evacuate: cn-74 evac + cn-83 rearguard
    const mlg=getCampaign("menglianggu");
    const mlgDef=campaignPlan(mlg,2);
    const evacStage=mlgDef.stages.find(s=>s.objectiveKind==="evacuate");
    assert.equal(evacStage.evacUnitIds[0],"cn-74");
    assert.deepEqual(evacStage.rearguardUnitIds,["cn-83"]);
    const evacScore=(cn74alive,cn74node,cn83alive,cn83node)=>{
      let g=createGame("menglianggu",11,defaultDeployment(mlg));
      g.turn=5;
      for(const j of mlg.units.filter(t=>t.faction==="jp"))g.units[j.id].alive=false;
      const u74=g.units["cn-74"];u74.alive=cn74alive;u74.shattered=false;u74.strength=58;u74.location=cn74node;u74.lastKnownNode=cn74node;
      const u83=g.units["cn-83"];u83.alive=cn83alive;u83.shattered=false;u83.location=cn83node;u83.lastKnownNode=cn83node;
      recordCampaignRound(g,mlg,[]);
      return g.campaignRuntime.rounds.find(r=>r.turn===5).stageScore;
    };
    assert.equal(evacScore(true,"duozhuang",true,"tancheng"),1,"74师撤出 + 83师断后 = 满分");
    assert.equal(evacScore(false,"duozhuang",true,"tancheng"),0.3,"74师被歼 -> 仅后卫 0.3");
    assert.equal(evacScore(true,"duozhuang",true,"qingtuo"),0.7,"后卫不在指定节点 -> 0.7");

    // hengyang survive: 50% node hold + 50% key-unit strength ratio
    const hy=getCampaign("hengyang");
    const hyDef=campaignPlan(hy,2);
    const survStage=hyDef.stages.find(s=>s.objectiveKind==="survive");
    assert.deepEqual(survStage.keyUnitIds,["cn-3","cn-10"]);
    const surviveScore=(cn3str,cn10str,held)=>{
      let g=createGame("hengyang",11,defaultDeployment(hy));
      g.turn=6;
      for(const j of hy.units.filter(t=>t.faction==="jp"))g.units[j.id].alive=false;
      const u3=g.units["cn-3"];u3.alive=true;u3.shattered=false;u3.strength=cn3str;u3.location=held?"hengyang":"leiyang";u3.lastKnownNode=u3.location;
      const u10=g.units["cn-10"];u10.alive=true;u10.shattered=false;u10.strength=cn10str;u10.location=held?"hengyang":"leiyang";u10.lastKnownNode=u10.location;
      recordCampaignRound(g,hy,[]);
      return g.campaignRuntime.rounds.find(r=>r.turn===6).stageScore;
    };
    assert.equal(surviveScore(50,52,true),1,"满员且守住 -> 满分");
    assert.equal(surviveScore(25,26,true),0.75,"一半兵力且守住 -> 0.75");
    assert.equal(surviveScore(50,52,false),0.5,"满员但未守住 -> 0.5");
  }
  console.log("PASS survive & evacuate scoring generalization");

  // ---- 21. Legacy saves without campaignRuntime / v2Only units ----
  {
    for(const cid of ["hengyang","menglianggu","xubeng"]){
      const c=getCampaign(cid);
      let s=createGame(cid,42,defaultDeployment(c),true);
      assert.equal(s.campaignRuntime,undefined);
      for(const t of c.units.filter(t=>t.v2Only))delete s.units[t.id];
      s=runToEnd(s,c.maxTurns);
      assert.ok(s.outcome,cid+" legacy runs on legacy AI to outcome");
      assert.ok(parseSave(JSON.stringify({version:3,phase:s.outcome?"debrief":"command",campaignId:cid,state:s,selectedNodeId:null,selectedUnitId:null,savedAt:0})),cid+" legacy save round-trips");
    }
  }
  console.log("PASS legacy saves without campaignRuntime / v2Only units run on legacy AI");

  // ---- 22. Reinforcement pending-retry & STACK_CAP safety ----
  {
    const blockAll=createGame(full.id,5,defaultDeployment(full));
    blockAll.turn=2;
    const block=["suzhou","beizhan","zhenru","songjiang"];
    const jpPool=["jp-marines","jp-3","jp-11","jp-late"];
    jpPool.forEach((id,i)=>{const u=blockAll.units[id];u.alive=true;u.shattered=false;u.strength=40;u.location=block[i];u.lastKnownNode=block[i];});
    const pending=resolveTurn(blockAll);
    assert.equal(pending.turn,3);
    assert.equal(pending.units["cn-56"].alive,false,"cn-56 stays pending when all spawn candidates blocked");

    const oneOpen=createGame(full.id,5,defaultDeployment(full));
    oneOpen.turn=2;
    const block2=["beizhan","zhenru","songjiang"];
    const jpPool2=["jp-marines","jp-3","jp-11"];
    jpPool2.forEach((id,i)=>{const u=oneOpen.units[id];u.alive=true;u.shattered=false;u.strength=40;u.location=block2[i];u.lastKnownNode=block2[i];});
    const spawned=resolveTurn(oneOpen);
    assert.equal(spawned.turn,3);
    assert.equal(spawned.units["cn-56"].alive,true,"cn-56 spawns once a spot opens");
    assert.equal(spawned.units["cn-56"].location,"suzhou");
  }
  console.log("PASS reinforcement pending-retry & STACK_CAP safety");

  // ---- 23. Workshop Schema v2: backward-compatible, plan-bearing sandbox ----
  {
    // v1 hash & normalization remain byte-identical.
    const v1spec = generateScenario(12345);
    assert.equal(v1spec.version, 1);
    assert.deepEqual(v1spec, generateScenario(12345));
    assert.ok(validateScenario(v1spec).spec);
    assert.equal(scenarioId(v1spec), "custom-" + (() => { let h = 2166136261; for (const ch of JSON.stringify(validateScenario(v1spec).spec)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0).toString(16).padStart(8, "0"); })());

    // generateScenarioV2 validates cleanly, builds a plan-bearing CampaignDef.
    const v2spec = generateScenarioV2(12345);
    assert.equal(v2spec.version, 2);
    const v2checked = validateScenario(v2spec);
    assert.ok(v2checked.spec, "v2 sandbox validates");
    assert.deepEqual(v2checked.errors, []);
    // idempotent & deterministic scenarioId.
    assert.equal(scenarioId(v2spec), scenarioId(v2checked.spec));
    assert.equal(scenarioId(JSON.parse(JSON.stringify(v2spec))), scenarioId(v2spec));

    const v2c = buildScenario(v2spec);
    assert.ok(v2c.campaignPlan, "v2 custom attaches campaignPlan");
    assert.deepEqual(v2c.rules, { encirclementBonus: true, besiegedSupply: false, coastalSupport: false, radioQuota: 3 });
    assert.equal(v2c.orderKinds.length, 9);
    assert.equal(v2c.units.length, 5);
    assert.deepEqual(validateCampaignPlan(v2c.campaignPlan, v2c, 2), []);
    assert.equal(v2c.entryNodesJp.length, 1);
    assert.equal(v2c.nodes.filter((n) => n.coastal).length, 1);
    assert.equal(v2c.units.filter((t) => t.faction === "cn" && (t.arrivesTurn ?? 1) > 1).length, 1);

    // registerScenario stays idempotent & safe.
    const v2id = registerScenario(v2spec);
    assert.equal(v2id, scenarioId(v2spec));
    assert.equal(registerScenario(v2spec), v2id);

    // runs to completion in both historical & variant modes with real divergence.
    const v2def = campaignPlan(v2c, 2);
    assert.equal(selectPlan(v2def, "historical", 12345).id, "standard");
    const nonStd = Array.from({ length: 64 }, (_, i) => i + 1).find((s) => selectPlan(v2def, "variant", s).id !== "standard");
    const runV2 = (mode, seed) => runToEnd(createGame(v2id, seed, { ...defaultDeployment(v2c), campaignMode: mode }), v2c.maxTurns);
    const v2hist = runV2("historical", nonStd);
    const v2var = runV2("variant", nonStd);
    assert.ok(v2hist.outcome && v2var.outcome);
    assert.equal(v2hist.campaignRuntime.version, 2);
    assert.equal(v2hist.campaignRuntime.planId, "standard");
    assert.notEqual(v2var.campaignRuntime.planId, "standard");
    const decLine = (g) => g.campaignRuntime.rounds.map((r) => r.decisions.map((d) => `${d.unitId}:${d.kind}:${d.targetNode}`).join("|")).join("\n");
    assert.notEqual(decLine(v2hist), decLine(v2var), "variant decisions really diverge");

    // parseSave round-trip (state + campaignRuntime), with fresh scenarioId cold-start check.
    const v2blob = { version: 3, phase: "command", campaignId: v2id, scenario: v2spec, state: v2var, selectedNodeId: null, selectedUnitId: null, savedAt: 0 };
    const v2parsed = parseSave(JSON.stringify(v2blob));
    assert.ok(v2parsed?.state);
    assert.equal(v2parsed.state.campaignRuntime.planId, v2var.campaignRuntime.planId);

    // invalid v2 specs are rejected cleanly.
    const nonAdj = structuredClone(v2spec);
    nonAdj.plans[0].tasks[0].route = ["east", "home"];
    assert.equal(validateScenario(nonAdj).spec, null, "non-adjacent route rejected");

    const stackBad = structuredClone(v2spec);
    stackBad.units.push(
      { id: "cn-d", name: "白方丁部", short: "丁", faction: "cn", commander: "丁", arrivesTurn: 1, defaultNode: "home", strength: 40, quality: 1, cohesion: 80 },
      { id: "cn-e", name: "白方戊部", short: "戊", faction: "cn", commander: "戊", arrivesTurn: 1, defaultNode: "home", strength: 40, quality: 1, cohesion: 80 },
    );
    assert.equal(validateScenario(stackBad).spec, null, "T1 stacking > 2 rejected");
    assert.ok(validateScenario(stackBad).errors.some((e) => e.includes("同格同阵营")));

    const jpHq = structuredClone(v2spec);
    jpHq.units.find((u) => u.id === "jp-a").defaultNode = "home";
    assert.equal(validateScenario(jpHq).spec, null, "T1 JP on HQ rejected");

    const sectBad = structuredClone(v2spec);
    sectBad.sectors[0].nodes = sectBad.sectors[0].nodes.slice(0, 2);
    assert.equal(validateScenario(sectBad).spec, null, "incomplete sector coverage rejected");

    const quotaBad = structuredClone(v2spec);
    quotaBad.rules.radioQuota = 7;
    assert.equal(validateScenario(quotaBad).spec, null, "invalid radioQuota rejected");

    // a plans-less v2 scenario still builds (generic AI) with rules preserved.
    const noPlan = structuredClone(v2spec);
    delete noPlan.plans;
    delete noPlan.stages;
    delete noPlan.sectors;
    const noPlanCampaign = buildScenario(noPlan);
    assert.equal(noPlanCampaign.campaignPlan, undefined, "no plans -> no campaignPlan");
    assert.equal(noPlanCampaign.rules.encirclementBonus, true);
  }
  console.log("PASS workshop Schema v2: v1 hash stable, v2 build/validate, divergence, save round-trip, invalid rejection");

  // ---- 24. Post-review regressions: true cold-start parseSave, malformed v2 evac ids, encircled hq besiegedSupply ----
  {
    const { getScenarioSpec } = require(join(out, "campaigns/catalog.js"));

    // (a) True cold-start parseSave: seed 99991 was never registered before this point.
    const cold = generateScenarioV2(99991);
    const coldId = scenarioId(cold);
    assert.equal(getScenarioSpec(coldId), undefined, "cold scenario must not be registered yet");
    registerScenario(cold);
    const coldCampaign = getCampaign(coldId);
    let coldState = runToEnd(createGame(coldId, 7, defaultDeployment(coldCampaign)), coldCampaign.maxTurns);
    assert.ok(coldState.outcome, "cold scenario runs to outcome");
    const coldBlob = { version: 3, phase: "debrief", campaignId: coldId, scenario: cold, state: coldState, selectedNodeId: null, selectedUnitId: null, savedAt: 0 };
    const coldParsed = parseSave(JSON.stringify(coldBlob));
    assert.ok(coldParsed?.state, "cold-start parseSave reconstructs the state");
    assert.equal(coldParsed.state.campaignId, coldId);
    assert.equal(coldParsed.state.campaignRuntime.planId, coldState.campaignRuntime.planId);
    console.log("PASS parseSave true cold-start scenario reconstruction (seed 99991)");

    // (b) Malformed v2 with omitted units but a non-array evacUnitIds fails cleanly, never throws.
    const badEvac = structuredClone(generateScenarioV2(12345));
    delete badEvac.units;
    badEvac.stages[0] = { ...badEvac.stages[0], evacUnitIds: "bad" };
    const badEvacRes = validateScenario(badEvac);
    assert.equal(badEvacRes.spec, null, "malformed evacUnitIds rejected cleanly");
    assert.ok(badEvacRes.errors.some((e) => e.includes("阶段编制 ID 无效")));
    console.log("PASS malformed v2 evacUnitIds rejected without throwing");
  }

  // (c) besiegedSupply drains extra supply/cohesion on an encircled hqNode garrison (hengyang cn-10 at hengyang).
  {
    const hy = getCampaign("hengyang");
    const savedHyRules = hy.rules;
    const buildHySiege = (besiege) => {
      hy.rules = { ...savedHyRules, besiegedSupply: besiege };
      const g = createGame("hengyang", 11, defaultDeployment(hy), true);
      for (const t of hy.units) {
        const u = g.units[t.id];
        if (t.faction === "cn") {
          if (t.id === "cn-10") {
            u.alive = true; u.shattered = false; u.strength = 50; u.cohesion = 86; u.supply = 85; u.fatigue = 10;
            u.location = "hengyang"; u.lastKnownNode = "hengyang";
          } else { u.alive = false; u.shattered = false; }
        } else { u.alive = false; u.shattered = false; }
      }
      for (const [id, node] of [["jp-68", "hengyang"], ["jp-116", "hengshan"], ["jp-58", "leiyang"]]) {
        const u = g.units[id];
        u.alive = true; u.shattered = false; u.strength = 60; u.location = node; u.lastKnownNode = node;
      }
      // Low cohesion (not shattered) keeps jp-68/jp-116 counted as occupiers while forcing
      // planHengyang's broken branch to issue hold orders, so nothing moves off its node.
      g.units["jp-68"].cohesion = 25;
      g.units["jp-116"].cohesion = 25;
      return g;
    };
    try {
      const besieged = commitOrders(buildHySiege(true));
      const open = commitOrders(buildHySiege(false));
      assert.ok(besieged.units["cn-10"].supply < open.units["cn-10"].supply, "encircled hq garrison loses extra supply");
      assert.ok(besieged.units["cn-10"].cohesion < open.units["cn-10"].cohesion, "encircled hq garrison loses extra cohesion");
    } finally {
      hy.rules = savedHyRules;
    }
  }
  console.log("PASS besiegedSupply drains an encircled hqNode garrison (hengyang cn-10)");

  // ---- 25. P0 baseline: cn-36 movement/ZOC/contact behavior ----
  {
    // (a) shanghai-full historical mode (seed 42): cn-36 arrives T5 at zhabei because jp-marines holds hongkou.
    const p0Base = advanceTo(createGame("shanghai-full", 42, defaultDeployment(full)), 5);
    assert.equal(p0Base.turn, 5);
    assert.equal(p0Base.units["cn-36"].alive, true, "cn-36 arrives T5");
    assert.equal(p0Base.units["cn-36"].location, "zhabei", "cn-36 deploys at zhabei (hongkou held by jp-marines)");
    assert.equal(p0Base.units["jp-marines"].location, "hongkou", "jp-marines holds hongkou");

    let p0Move = structuredClone(p0Base);
    p0Move.draftOrders["cn-36"] = { kind: "move", targetNode: "jiangwan", text: "" };
    p0Move = commitOrders(p0Move);
    assert.equal(p0Move.units["cn-36"].location, "zhabei", "move to jiangwan blocked by zocCork via hongkou");

    let p0Attack = structuredClone(p0Base);
    p0Attack.draftOrders["cn-36"] = { kind: "attack", targetNode: "jiangwan", text: "" };
    p0Attack = commitOrders(p0Attack);
    assert.equal(p0Attack.units["cn-36"].location, "hongkou", "attack on jiangwan redirects into cork hongkou");

    let p0Withdraw = structuredClone(p0Base);
    p0Withdraw.draftOrders["cn-36"] = { kind: "withdraw", targetNode: "jiangwan", text: "" };
    p0Withdraw = commitOrders(p0Withdraw);
    assert.equal(p0Withdraw.units["cn-36"].location, "jiangwan", "withdraw bypasses zocCork to jiangwan");

    // (b) shanghai short campaign (seed 3), T2 in-contact pin at hongkou.
    // Seed 3 rolls non-retreat results on T2/T3 so both sides stay locked at hongkou.
    let p0Sh = createGame("shanghai", 3, defaultDeployment(sh));
    p0Sh = commitOrders(p0Sh);
    assert.equal(p0Sh.turn, 2);
    assert.equal(p0Sh.units["cn-36"].location, "hongkou", "cn-36 at hongkou on T2");
    assert.equal(p0Sh.units["jp-marines"].location, "hongkou", "jp-marines enters hongkou on T2");
    p0Sh.draftOrders["cn-36"] = { kind: "attack", targetNode: "gongda", text: "" };
    p0Sh = commitOrders(p0Sh);
    assert.equal(p0Sh.units["cn-36"].location, "hongkou", "cn-36 pinned in contact cannot leave hongkou to attack gongda");
  }
  console.log("PASS P0 baseline: cn-36 ZOC block, attack redirect, withdraw, and in-contact pin");

  // ---- 26. P2: fog-safe, order-bound movement block & attack redirect feedback ----
  {
    const p2Base = advanceTo(createGame("shanghai-full", 42, defaultDeployment(full)), 5);
    assert.equal(p2Base.turn, 5);
    assert.equal(p2Base.units["cn-36"].location, "zhabei");

    // (a) move -> jiangwan blocked by ZOC; fog-safe report/dispatch and view projection.
    let p2Move = structuredClone(p2Base);
    p2Move.draftOrders["cn-36"] = { kind: "move", targetNode: "jiangwan", text: "" };
    p2Move = commitOrders(p2Move);
    assert.equal(p2Move.units["cn-36"].location, "zhabei", "move remains blocked by ZOC");
    assert.equal(p2Move.units["cn-36"].lastMoveBlock?.reason, "zoc");
    assert.equal(p2Move.units["cn-36"].lastMoveBlock?.attemptedTarget, "jiangwan");
    assert.equal(p2Move.units["cn-36"].lastMoveBlock?.turn, 6);
    const p2View = commanderView(p2Move, full);
    assert.equal(p2View.units["cn-36"].lastKnownMoveBlock?.reason, "zoc");
    assert.equal(p2View.units["cn-36"].lastKnownMoveBlock?.attemptedTarget, "jiangwan");
    assert.ok(!("lastMoveBlock" in p2View.units["cn-36"]), "commanderView never exposes raw lastMoveBlock");
    const p2Report = (p2Move.fieldReports ?? []).find(r => r.unitId === "cn-36" && r.topic === "status" && r.receivedTurn === 6);
    assert.ok(p2Report, "complete field report generated for cn-36");
    assert.ok(p2Report.summary.includes("控制区阻滞"), "field report mentions ZOC block");
    assert.ok(!p2Report.summary.includes("虹口"), "field report does not leak hidden cork node");
    const p2Dispatch = p2Move.dispatches.find(d => d.id === "mvblk-6-cn-36");
    assert.ok(p2Dispatch, "deterministic block dispatch generated without extra RNG");
    assert.equal(p2Dispatch.title, "机动受阻回报");
    assert.ok(p2Dispatch.body.includes("控制区阻滞"), "dispatch mentions ZOC block");
    assert.ok(!p2Dispatch.body.includes("虹口"), "dispatch does not leak hidden cork node");

    // (b) attack -> jiangwan redirects into the cork and records "redirected".
    let p2Attack = structuredClone(p2Base);
    p2Attack.draftOrders["cn-36"] = { kind: "attack", targetNode: "jiangwan", text: "" };
    p2Attack = commitOrders(p2Attack);
    assert.equal(p2Attack.units["cn-36"].location, "hongkou");
    assert.equal(p2Attack.units["cn-36"].lastMoveBlock?.reason, "redirected");
    assert.equal(p2Attack.units["cn-36"].lastMoveBlock?.attemptedTarget, "jiangwan");

    // (c) shanghai T2 attack -> gongda remains pinned in contact at hongkou.
    // Seed 3 avoids a CRT forced retreat out of hongkou on T2/T3.
    let p2Sh = createGame("shanghai", 3, defaultDeployment(sh));
    p2Sh = commitOrders(p2Sh);
    assert.equal(p2Sh.turn, 2);
    p2Sh.draftOrders["cn-36"] = { kind: "attack", targetNode: "gongda", text: "" };
    p2Sh = commitOrders(p2Sh);
    assert.equal(p2Sh.units["cn-36"].location, "hongkou");
    assert.equal(p2Sh.units["cn-36"].lastMoveBlock?.reason, "contact");
    assert.equal(p2Sh.units["cn-36"].lastMoveBlock?.attemptedTarget, "gongda");

    // (d) STACK_CAP block: two CN units at jiangwan block a withdrawing cn-36.
    let p2Stack = structuredClone(p2Base);
    for (const id of ["cn-87", "cn-88"]) {
      const u = p2Stack.units[id];
      u.alive = true;
      u.shattered = false;
      u.strength = Math.max(u.strength, 40);
      u.location = "jiangwan";
      u.lastKnownNode = "jiangwan";
      u.orderQueue = [];
      delete u.delegatedUntilTurn;
      u.currentOrder = { id: `hold-${id}`, kind: "hold", targetNode: "jiangwan", issuedTurn: 4, arriveTurn: 4, arrived: true, text: "hold" };
    }
    p2Stack.draftOrders["cn-36"] = { kind: "withdraw", targetNode: "jiangwan", text: "" };
    p2Stack = commitOrders(p2Stack);
    assert.equal(p2Stack.units["cn-36"].location, "zhabei", "withdraw blocked only by STACK_CAP");
    assert.equal(p2Stack.units["cn-36"].lastMoveBlock?.reason, "stack");
    assert.equal(p2Stack.units["cn-36"].lastMoveBlock?.attemptedTarget, "jiangwan");

    // (e) delayed new order: Phase 3 block binds to old order; Phase 5 delivers new order.
    let p2Delay = structuredClone(p2Base);
    const d36 = p2Delay.units["cn-36"];
    d36.location = "zhabei";
    d36.lastKnownNode = "zhabei";
    d36.orderQueue = [];
    d36.currentOrder = { id: "old-mv", kind: "move", targetNode: "jiangwan", issuedTurn: 4, arriveTurn: 4, arrived: true, text: "old" };
    d36.radioStatus = "delayed";
    p2Delay.draftOrders["cn-36"] = { kind: "withdraw", targetNode: "beizhan", text: "" };
    p2Delay = commitOrders(p2Delay);
    assert.equal(p2Delay.units["cn-36"].lastMoveBlock?.orderId, "old-mv");
    assert.equal(p2Delay.units["cn-36"].lastMoveBlock?.reason, "zoc");
    assert.equal(p2Delay.units["cn-36"].currentOrder?.kind, "withdraw", "new delayed withdraw delivered in Phase 5");
    assert.equal(p2Delay.units["cn-36"].currentOrder?.targetNode, "beizhan");
    const p2DelayReport = (p2Delay.fieldReports ?? []).find(r => r.unitId === "cn-36" && r.topic === "status" && r.receivedTurn === 6);
    if (p2DelayReport) {
      assert.ok(p2DelayReport.summary.includes("（执行前令时）"), "report attributes block to the old order");
      assert.ok(!p2DelayReport.summary.includes("北站"), "report does not blame the new withdraw target");
    } else {
      const direct = createFieldReport(p2Delay, full, p2Delay.units["cn-36"], "status", "complete");
      assert.ok(direct.summary.includes("（执行前令时）"), "direct report attributes block to the old order");
      assert.ok(!direct.summary.includes("北站"), "direct report does not blame the new withdraw target");
    }

    // (f) parseSave round-trip validates move blocks and rejects unknown reasons.
    const p2Parsed = parseSave(JSON.stringify(pack(p2Move)));
    assert.ok(p2Parsed?.state, "save with valid move blocks parses");
    assert.equal(p2Parsed.state.units["cn-36"].lastMoveBlock?.reason, "zoc");
    assert.equal(p2Parsed.state.units["cn-36"].lastMoveBlock?.attemptedTarget, "jiangwan");
    assert.equal(p2Parsed.state.units["cn-36"].lastKnownMoveBlock?.reason, "zoc");
    const p2BadReason = structuredClone(p2Move);
    p2BadReason.units["cn-36"].lastMoveBlock.reason = "bogus";
    assert.equal(parseSave(JSON.stringify(pack(p2BadReason))), null, "invalid lastMoveBlock reason rejected");
    const p2BadKnown = structuredClone(p2Move);
    p2BadKnown.units["cn-36"].lastKnownMoveBlock.reason = "bogus";
    assert.equal(parseSave(JSON.stringify(pack(p2BadKnown))), null, "invalid lastKnownMoveBlock reason rejected");
  }
  console.log("PASS P2 fog-safe movement block feedback and order binding");

  // ---- 27. P3 shattered intel exclusion, node clearance, and bilateral fog ----
  {
    const {latestSightingByNode,isSightingCleared}=require(join(out,"umpire.js"));
    const deactivateAllExcept=(g,keep)=>{
      for(const id of Object.keys(g.units)){
        if(keep.includes(id))continue;
        const u=g.units[id];
        u.alive=false;u.strength=0;u.shattered=false;u.currentOrder=null;u.orderQueue=[];
      }
    };
    const orderOf=(kind,targetNode,id="p3-order")=>({id,kind,targetNode,issuedTurn:1,arriveTurn:1,arrived:true,text:kind});
    let clearedState;

    // (a) Shattered CN unit produces ZERO enemy sightings, but its own status still updates.
    {
      const base=createGame(full.id,42,defaultDeployment(full),true);
      deactivateAllExcept(base,["cn-87","jp-marines"]);
      const cn=base.units["cn-87"],jp=base.units["jp-marines"];
      cn.alive=true;cn.shattered=true;cn.strength=3;cn.cohesion=15;
      cn.location="hongkou";cn.lastKnownNode="hongkou";cn.radioStatus="normal";
      cn.lastKnownShattered=false;cn.currentOrder=orderOf("recon","hongkou");
      jp.alive=true;jp.shattered=false;jp.strength=34;jp.location="gongda";jp.lastKnownNode="gongda";
      const res=commitOrders(base);
      const fresh=res.sightings.slice(base.sightings.length);
      assert.equal(res.units["cn-87"].lastKnownShattered,true,"shattered CN status still reported when radio normal");
      assert.equal(res.units["cn-87"].lastKnownTurn,res.turn,"shattered CN still updates lastKnownTurn");
      assert.ok(!fresh.some(s=>s.source==="scout"||s.source==="telegraph"),"shattered CN recon emits no scout/telegraph sighting");
      assert.ok(!fresh.some(s=>s.observerId==="cn-87"),"shattered CN emits no observer sighting");
      assert.ok(!res.clearedNodes?.["hongkou"],"shattered CN does not create node clearance");
    }
    {
      const base=createGame(full.id,42,defaultDeployment(full),true);
      deactivateAllExcept(base,["cn-87","jp-marines"]);
      const cn=base.units["cn-87"],jp=base.units["jp-marines"];
      cn.alive=true;cn.shattered=true;cn.strength=3;cn.cohesion=15;
      cn.location="hongkou";cn.lastKnownNode="hongkou";cn.radioStatus="normal";
      cn.currentOrder=orderOf("hold","hongkou");
      jp.alive=true;jp.shattered=false;jp.strength=34;jp.location="hongkou";jp.lastKnownNode="hongkou";
      base.sitrepQueue=["hongkou"];
      const res=commitOrders(base);
      const fresh=res.sightings.slice(base.sightings.length);
      assert.ok(!fresh.some(s=>s.source==="telegraph"||s.label==="点验所见"),"shattered sitrep emits no enemy sighting");
      const sr=res.dispatches.find(d=>d.source==="telegraph"&&d.nodeId==="hongkou");
      assert.ok(sr&&sr.body.includes("（已溃）")&&sr.body.includes("无力查明当面敌情"),"shattered sitrep body reports inability");
      assert.ok(!res.clearedNodes?.["hongkou"],"shattered sitrep does not create node clearance");
    }
    {
      const hw=getCampaign("hewei");
      const g=createGame("hewei",42,defaultDeployment(hw),true);
      deactivateAllExcept(g,["cn-1","jp-74"]);
      const cn=g.units["cn-1"],jp=g.units["jp-74"];
      cn.alive=true;cn.shattered=true;cn.strength=2;cn.cohesion=15;
      cn.location="menglianggu";cn.lastKnownNode="menglianggu";cn.radioStatus="normal";
      jp.alive=true;jp.shattered=false;jp.strength=58;jp.location="menglianggu";jp.lastKnownNode="menglianggu";
      const res=commitOrders(g);
      const fresh=res.sightings.slice(g.sightings.length);
      assert.ok(!fresh.some(s=>s.label==="内线"&&s.nodeId==="menglianggu"),"shattered PLA unit emits no inner-line sighting");
      assert.ok(!fresh.some(s=>s.source==="scout"||s.source==="telegraph"),"shattered PLA unit emits no enemy sightings");
      assert.equal(res.units["cn-1"].lastKnownShattered,true,"shattered PLA status still updates");
    }

    // (b) Shattered / sub-threshold JP unit NOT reported as active enemy; opponentView excludes shattered CN.
    {
      const base=createGame(full.id,42,defaultDeployment(full),true);
      deactivateAllExcept(base,["cn-87","jp-marines"]);
      const cn=base.units["cn-87"],jp=base.units["jp-marines"];
      cn.alive=true;cn.shattered=false;cn.strength=60;cn.cohesion=86;
      cn.location="hongkou";cn.lastKnownNode="hongkou";cn.radioStatus="normal";
      cn.currentOrder=orderOf("recon","hongkou");
      jp.alive=true;jp.shattered=true;jp.strength=34;jp.cohesion=10;
      jp.location="gongda";jp.lastKnownNode="gongda";
      base.sitrepQueue=["hongkou"];
      const res=commitOrders(base);
      const fresh=res.sightings.slice(base.sightings.length);
      assert.ok(!fresh.some(s=>s.source==="scout"||s.source==="telegraph"),"shattered JP at gongda produces no sightings");
      assert.ok(!fresh.some(s=>s.nodeId==="gongda"||s.nodeId==="hongkou"),"shattered JP not sighted on recon/sitrep");
      assert.equal(res.clearedNodes?.["hongkou"]?.source,"sitrep","effective CN with zero effective JP clears node via sitrep");
    }
    {
      const base=createGame(full.id,42,defaultDeployment(full),true);
      deactivateAllExcept(base,["cn-87","jp-marines"]);
      const cn=base.units["cn-87"],jp=base.units["jp-marines"];
      cn.alive=true;cn.shattered=false;cn.strength=60;cn.cohesion=86;
      cn.location="hongkou";cn.lastKnownNode="hongkou";cn.radioStatus="normal";
      cn.currentOrder=orderOf("recon","hongkou");
      jp.alive=true;jp.shattered=false;jp.strength=5;jp.cohesion=90;
      jp.location="gongda";jp.lastKnownNode="gongda";
      const res=commitOrders(base);
      const fresh=res.sightings.slice(base.sightings.length);
      assert.ok(!fresh.some(s=>s.source==="scout"||s.source==="telegraph"),"sub-threshold JP (strength 5) produces no sightings");
    }
    {
      const hw=getCampaign("hewei");
      const g=createGame("hewei",42,defaultDeployment(hw),true);
      deactivateAllExcept(g,["cn-1","jp-74"]);
      const cn=g.units["cn-1"],jp=g.units["jp-74"];
      cn.alive=true;cn.shattered=false;cn.strength=54;cn.cohesion=88;
      cn.location="menglianggu";cn.lastKnownNode="menglianggu";cn.radioStatus="normal";
      jp.alive=true;jp.shattered=true;jp.strength=58;jp.cohesion=10;
      jp.location="menglianggu";jp.lastKnownNode="menglianggu";
      const res=commitOrders(g);
      const fresh=res.sightings.slice(g.sightings.length);
      assert.ok(!fresh.some(s=>s.label==="内线"),"shattered JP unit emits no inner-line sighting");
      assert.ok(!fresh.some(s=>s.source==="scout"||s.source==="telegraph"),"shattered JP emits no sightings");
    }
    {
      const g=createGame(full.id,7,defaultDeployment(full),true);
      const jp=g.units["jp-marines"],cn=g.units["cn-87"];
      jp.alive=true;jp.shattered=false;jp.strength=34;jp.location="gongda";jp.lastKnownNode="gongda";
      cn.alive=true;cn.strength=50;cn.shattered=true;cn.location="hongkou";cn.lastKnownNode="hongkou";
      assert.ok(!opponentView(g,full).observed.some(o=>o.nodeId==="hongkou"),"opponentView excludes shattered CN");
      cn.shattered=false;
      assert.ok(opponentView(g,full).observed.some(o=>o.nodeId==="hongkou"),"opponentView observes effective CN");
      jp.shattered=true;
      assert.ok(!opponentView(g,full).own.some(x=>x.id==="jp-marines"),"opponentView own excludes shattered JP");
      jp.shattered=false;jp.strength=5;
      assert.ok(!opponentView(g,full).own.some(x=>x.id==="jp-marines"),"opponentView own excludes sub-threshold JP");
    }

    // (c) Mid-turn combat shatter: Phase 6 generateIntel does not emit sightings from the newly shattered unit.
    {
      const base=createGame(full.id,42,defaultDeployment(full),true);
      deactivateAllExcept(base,["cn-87","jp-marines"]);
      const cn=base.units["cn-87"],jp=base.units["jp-marines"];
      cn.alive=true;cn.shattered=false;cn.strength=10;cn.cohesion=20;cn.supply=80;cn.fatigue=10;
      cn.location="hongkou";cn.lastKnownNode="hongkou";cn.radioStatus="normal";
      cn.currentOrder=orderOf("recon","hongkou");
      jp.alive=true;jp.shattered=false;jp.strength=34;jp.cohesion=92;jp.supply=90;jp.fatigue=18;
      jp.location="hongkou";jp.lastKnownNode="hongkou";
      const res=commitOrders(base);
      assert.equal(res.units["cn-87"].shattered,true,"CN unit shatters during Phase 4 combat");
      assert.equal(res.units["cn-87"].alive,true,"shattered CN unit remains alive");
      assert.equal(res.units["cn-87"].lastKnownShattered,true,"newly shattered status reported after combat");
      assert.ok(res.gunfireNodes.includes("hongkou"),"combat occurred at hongkou");
      const fresh=res.sightings.slice(base.sightings.length);
      assert.ok(!fresh.some(s=>s.observerId==="cn-87"||(s.source==="scout"&&(s.label==="搜索所得"||s.label==="邻接接触"))),"newly shattered CN emits no recon/neighbor sightings");
    }

    // (d) Temporal clearedNodes semantics.
    {
      const base=createGame(full.id,42,defaultDeployment(full),true);
      deactivateAllExcept(base,["cn-87"]);
      const cn=base.units["cn-87"];
      cn.alive=true;cn.shattered=false;cn.strength=62;cn.cohesion=86;
      cn.location="hongkou";cn.lastKnownNode="hongkou";cn.radioStatus="normal";
      cn.currentOrder=orderOf("hold","hongkou");
      base.sightings.push({id:"old-hongkou",nodeId:"hongkou",band:"regiment",label:"旧报",receivedTurn:1,observedTurn:1,confidence:"probable",source:"scout"});
      const res=commitOrders(base);
      assert.ok(res.clearedNodes?.["hongkou"],"clearance recorded for effective CN at empty node");
      assert.equal(res.clearedNodes["hongkou"].observedTurn,res.turn);
      assert.equal(res.clearedNodes["hongkou"].receivedTurn,res.turn);
      assert.equal(res.clearedNodes["hongkou"].source,"status");
      assert.ok(res.sightings.some(s=>s.id==="old-hongkou"),"historical sightings retained");
      assert.equal(latestSightingByNode(res).has("hongkou"),false,"prior-turn sighting hidden by clearance");
      const lastFrame=res.reconstruction[res.reconstruction.length-1];
      assert.ok(!lastFrame.believed.some(b=>b.nodeId==="hongkou"),"reconstruction belief matches cleared map");
      clearedState=res;
    }
    {
      const sameTurn=structuredClone(clearedState);
      sameTurn.sightings.push({id:"gf-same",nodeId:"hongkou",band:"regiment",label:"炮声方向",receivedTurn:sameTurn.turn,observedTurn:sameTurn.turn,confidence:"possible",source:"gunfire"});
      assert.ok(isSightingCleared(sameTurn.sightings.find(s=>s.id==="gf-same"),sameTurn.clearedNodes),"same-turn gunfire is cleared");
      assert.equal(latestSightingByNode(sameTurn).has("hongkou"),false,"same-turn gunfire sighting hidden on map");
      const later=structuredClone(clearedState);
      later.turn+=1;
      later.sightings.push({id:"fresh-later",nodeId:"hongkou",band:"main",label:"新报",receivedTurn:later.turn,observedTurn:later.turn,confidence:"probable",source:"scout"});
      assert.equal(latestSightingByNode(later).get("hongkou")?.id,"fresh-later","later-turn fresh sighting reappears");
    }
    {
      const base=createGame(full.id,42,defaultDeployment(full),true);
      deactivateAllExcept(base,["cn-87","jp-marines"]);
      const cn=base.units["cn-87"],jp=base.units["jp-marines"];
      cn.alive=true;cn.shattered=false;cn.strength=62;cn.cohesion=86;
      cn.location="hongkou";cn.lastKnownNode="hongkou";cn.radioStatus="normal";
      cn.currentOrder=orderOf("recon","hongkou");
      jp.alive=true;jp.shattered=true;jp.strength=5;jp.cohesion=10;
      jp.location="gongda";jp.lastKnownNode="gongda";
      base.sitrepQueue=["gongda"];
      const res=commitOrders(base);
      assert.ok(res.clearedNodes?.["hongkou"],"CN-held node cleared");
      assert.ok(!res.clearedNodes?.["gongda"],"shattered enemy at unoccupied node does not create clearance");
      const fresh=res.sightings.slice(base.sightings.length);
      assert.ok(!fresh.some(s=>s.nodeId==="gongda"),"shattered enemy at gongda not sighted");
    }

    // (e) CommanderView hidden-enemy isolation.
    {
      const base=createGame(full.id,42,defaultDeployment(full));
      const mutated=structuredClone(base);
      mutated.units["jp-marines"].location="qingpu";
      mutated.units["jp-marines"].strength=3;
      assert.deepEqual(commanderView(mutated,full),commanderView(base,full),"commanderView hides far-away hidden enemy mutations");
    }

    // (f) parseSave validation for clearedNodes.
    {
      const parsed=parseSave(JSON.stringify(pack(clearedState)));
      assert.ok(parsed?.state,"valid clearedNodes save parses");
      assert.deepEqual(parsed.state.clearedNodes,clearedState.clearedNodes,"clearedNodes round-trips");
      const badUnknown=structuredClone(clearedState);
      badUnknown.clearedNodes={...badUnknown.clearedNodes,no_such_node:{observedTurn:badUnknown.turn,receivedTurn:badUnknown.turn,source:"status"}};
      assert.equal(parseSave(JSON.stringify(pack(badUnknown))),null,"unknown cleared node rejected");
      const badTurn=structuredClone(clearedState);
      badTurn.clearedNodes={...badTurn.clearedNodes,hongkou:{observedTurn:badTurn.turn+5,receivedTurn:badTurn.turn+5,source:"status"}};
      assert.equal(parseSave(JSON.stringify(pack(badTurn))),null,"clearedNodes observedTurn > s.turn rejected");
    }
    console.log("PASS P3 shattered intel exclusion, temporal node clearance, and bilateral fog");
  }

  // ---- 28. P4 deterministic weighted pathfinding ----
  {
    const nodes=[
      {id:"a",name:"A",x:0,y:0,terrain:"plain"},
      {id:"b",name:"B",x:1,y:0,terrain:"plain"},
      {id:"c",name:"C",x:2,y:0,terrain:"plain"},
      {id:"d",name:"D",x:1,y:1,terrain:"plain"},
      {id:"e",name:"E",x:1,y:-1,terrain:"plain"},
    ];
    const edges=[
      {from:"a",to:"b",kind:"rail",cost:1},
      {from:"b",to:"c",kind:"rail",cost:1},
      {from:"a",to:"d",kind:"road",cost:1},
      {from:"d",to:"c",kind:"road",cost:1},
      {from:"a",to:"e",kind:"trail",cost:2},
      {from:"e",to:"c",kind:"trail",cost:2},
      {from:"b",to:"d",kind:"river",cost:2},
    ];
    const camp={nodes,edges};

    // edgeMoveCost across weather and unit tags.
    for(const tags of [[],["motor"],["armor"],["motor","armor"]]){
      assert.equal(edgeMoveCost(camp,"a","b","clear",tags),1,"rail clear cost");
      assert.equal(edgeMoveCost(camp,"a","b","rain",tags),1,"rail rain cost");
      assert.equal(edgeMoveCost(camp,"a","b","mud",tags),2,"rail mud cost");
      assert.equal(edgeMoveCost(camp,"a","d","clear",tags),2,"road clear cost");
      assert.equal(edgeMoveCost(camp,"a","d","rain",tags),2,"road rain cost");
      assert.equal(edgeMoveCost(camp,"a","d","mud",tags),3,"road mud cost");
    }
    assert.equal(edgeMoveCost(camp,"a","e"),4,"trail base cost >=2 in clear weather");
    assert.equal(edgeMoveCost(camp,"a","e","clear",["motor"]),4,"motor allowed on trail in clear weather");
    assert.equal(edgeMoveCost(camp,"a","e","clear",["armor"]),4,"armor trail clear cost");
    assert.equal(edgeMoveCost(camp,"a","e","rain",[]),4,"trail rain cost for infantry");
    assert.equal(edgeMoveCost(camp,"a","e","rain",["motor"]),Infinity,"motor banned from trail in rain");
    assert.equal(edgeMoveCost(camp,"a","e","rain",["armor"]),4,"armor not banned from trail in rain");
    assert.equal(edgeMoveCost(camp,"a","e","rain",["motor","armor"]),4,"armor overrides motor trail ban in rain");
    assert.equal(edgeMoveCost(camp,"a","e","mud",[]),5,"trail mud cost for infantry");
    assert.equal(edgeMoveCost(camp,"a","e","mud",["motor"]),Infinity,"motor banned from trail in mud");
    assert.equal(edgeMoveCost(camp,"a","e","mud",["motor","armor"]),5,"armor overrides motor trail ban in mud");
    assert.equal(edgeMoveCost(camp,"b","d","clear",[]),4,"river base cost >=2 in clear weather");
    assert.equal(edgeMoveCost(camp,"b","d","clear",["motor"]),4,"motor allowed on river in clear weather");
    assert.equal(edgeMoveCost(camp,"b","d","rain",[]),4,"river rain cost for infantry");
    assert.equal(edgeMoveCost(camp,"b","d","rain",["motor"]),Infinity,"motor banned from river in rain");
    assert.equal(edgeMoveCost(camp,"b","d","rain",["armor"]),4,"armor not banned from river in rain");
    assert.equal(edgeMoveCost(camp,"b","d","mud",[]),5,"river mud cost for infantry");
    assert.equal(edgeMoveCost(camp,"b","d","mud",["motor"]),Infinity,"motor banned from river in mud");
    assert.equal(edgeMoveCost(camp,"b","d","mud",["armor"]),5,"armor not banned from river in mud");
    assert.equal(edgeMoveCost(camp,"a","c"),Infinity,"non-adjacent nodes return Infinity");

    // Rock-paper-scissors route costs: rail 2 < road 4 < trail 8.
    assert.deepEqual(shortestPathWeighted(camp,"a","c"),["a","b","c"],"rail beats road and trail");
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{weather:"clear"}),["a","b","c"],"clear weather prefers rail");
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{weather:"mud"}),["a","b","c"],"mud rail cost 4 still beats road 6");
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{weather:"rain",tags:["motor"]}),["a","b","c"],"motor keeps rail access in rain");
    assert.equal(stepTowardWeighted(camp,"a","c"),"b","weighted step follows rail");
    assert.equal(stepTowardWeighted(camp,"a","a"),"a","from === to returns from");
    assert.deepEqual(shortestPathWeighted(camp,"a","a"),["a"],"from === to returns [from]");
    assert.equal(shortestPathWeighted(camp,"a","zzz"),null,"unknown target returns null");
    assert.equal(shortestPathWeighted(camp,"zzz","c"),null,"unknown source returns null");
    assert.equal(stepTowardWeighted(camp,"a","zzz"),null,"unknown target step returns null");

    // Deterministic tie-break by node index.
    const tie={
      nodes:[
        {id:"p",name:"P",x:0,y:0,terrain:"plain"},
        {id:"q",name:"Q",x:1,y:0,terrain:"plain"},
        {id:"r",name:"R",x:1,y:1,terrain:"plain"},
        {id:"t",name:"T",x:2,y:0,terrain:"plain"},
      ],
      edges:[
        {from:"p",to:"q",kind:"rail",cost:1},
        {from:"p",to:"r",kind:"rail",cost:1},
        {from:"q",to:"t",kind:"rail",cost:1},
        {from:"r",to:"t",kind:"rail",cost:1},
      ],
    };
    assert.deepEqual(shortestPathWeighted(tie,"p","t"),["p","q","t"],"equal-cost tie breaks by node index");

    // Blocked nodes force detour.
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{blockedNodes:new Set(["b","d"])}),["a","e","c"],"blocked rail/road forces slow trail");
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{blockedNodes:new Set(["b","d"]),weather:"mud"}),["a","e","c"],"mud still detours via trail");
    assert.equal(stepTowardWeighted(camp,"a","c",{blockedNodes:new Set(["b","d"])}),"e","weighted step takes trail detour");
    assert.equal(shortestPathWeighted(camp,"a","c",{blockedNodes:new Set(["b","d","e"])}),null,"all routes blocked returns null without fallback");
    assert.equal(shortestPathWeighted(camp,"a","c",{blockedNodes:new Set(["b","d"]),weather:"rain",tags:["motor"]}),null,"motor cannot take trail detour in rain");
    assert.equal(stepTowardWeighted(camp,"a","c",{blockedNodes:new Set(["b","d","e"])}),null,"no fallback step when all routes blocked");

    // allowTargetBlocked semantics.
    assert.equal(shortestPathWeighted(camp,"a","c",{blockedNodes:new Set(["c"])}),null,"blocked target rejected by default");
    assert.equal(shortestPathWeighted(camp,"a","c",{blockedNodes:new Set(["c"]),allowTargetBlocked:false}),null,"allowTargetBlocked false rejects blocked target");
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{blockedNodes:new Set(["c"]),allowTargetBlocked:true}),["a","b","c"],"allowTargetBlocked true reaches blocked target");

    // Soft avoidance of nodes.
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{avoidNodes:new Set(["b","d"])}),["a","e","c"],"avoid penalty 12 makes trail cheaper than avoided rail");
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{avoidNodes:new Set(["b","d"]),blockedNodes:new Set(["e"])}),["a","b","c"],"routes through avoided node rather than failing");
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{avoidNodes:new Set(["b","d"]),avoidPenalty:1}),["a","b","c"],"custom small avoidPenalty keeps rail");

    // Directed blockedEdge and strict no-fallback behavior.
    const blockBC=(f,t)=>f==="b"&&t==="c";
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{blockedEdge:blockBC}),["a","d","c"],"blockedEdge forbids b->c and diverts to road");
    assert.deepEqual(shortestPathWeighted(camp,"c","a",{blockedEdge:blockBC}),["c","b","a"],"blockedEdge is directed");
    assert.equal(shortestPathWeighted(camp,"a","c",{blockedEdge:(f,t)=>t==="c"}),null,"blockedEdge blocks all incoming edges with no fallback");
    assert.deepEqual(shortestPathWeighted(camp,"a","c",{blockedEdge:(f,t)=>f==="a"&&t==="d"}),["a","b","c"],"blocking one road edge leaves rail optimal");

    // enemyZocSet: adjacent non-offmap nodes excluding enemy-held nodes.
    const z1=enemyZocSet(camp,new Set(["b"]));
    assert.deepEqual([...z1].sort(),["a","c","d"],"ZOC of b is its non-held neighbors");
    assert.ok(!z1.has("b"),"enemy-held node excluded from its own ZOC");
    assert.deepEqual([...enemyZocSet(camp,new Set(["b","d"]))].sort(),["a","c"],"ZOC excludes all enemy-held nodes");
    assert.equal(enemyZocSet(camp,new Set()).size,0,"empty enemyHeld yields empty ZOC");
    const campOff={
      nodes:[...nodes,{id:"off",name:"Off",x:0,y:1,terrain:"plain",offmap:true}],
      edges:[...edges,{from:"b",to:"off",kind:"road",cost:1}],
    };
    const zOff=enemyZocSet(campOff,new Set(["b"]));
    assert.ok(!zOff.has("off"),"offmap neighbor excluded from ZOC");
    assert.equal(enemyZocSet(campOff,new Set(["off"])).size,0,"offmap held node does not project ZOC");
    assert.deepEqual([...enemyZocSet(campOff,new Set(["off","b"]))].sort(),["a","c","d"],"non-offmap held nodes still project ZOC");

    console.log("PASS P4 deterministic weighted pathfinding, edge costs, and ZOC sets");
  }

  // ---- 29. P5 MP budget, multi-turn slow march, save continuity, and contact withdraw ----
  {
    const {nodeName}=require(join(out,"graph.js"));
    const {unitMovePoints}=require(join(out,"umpire.js"));
    const deactivateAllExcept=(g,keep)=>{
      for(const id of Object.keys(g.units)){
        if(keep.includes(id))continue;
        const u=g.units[id];
        u.alive=false;u.strength=0;u.shattered=false;u.currentOrder=null;u.orderQueue=[];
        delete u.moveProgress;delete u.lastKnownMoveProgress;
      }
    };
    const orderOf=(kind,targetNode,id="p5-order")=>({id,kind,targetNode,issuedTurn:1,arriveTurn:1,arrived:true,text:kind});
    const prepTrailUnit=(unitId="cn-87",origin="jiangwan")=>{
      const g=createGame(full.id,42,defaultDeployment(full),true);
      deactivateAllExcept(g,[unitId]);
      const u=g.units[unitId];
      u.alive=true;u.shattered=false;u.strength=62;u.cohesion=86;u.supply=85;u.fatigue=18;
      u.location=origin;u.lastKnownNode=origin;u.prevLocation=origin;
      u.radioStatus="normal";u.lostContact=false;
      u.currentOrder=null;u.orderQueue=[];
      delete u.delegatedUntilTurn;
      delete u.moveProgress;delete u.lastKnownMoveProgress;
      g.weather="clear";
      return g;
    };
    const edgeIdx=full.edges.findIndex(e=>(e.from==="hongkou"&&e.to==="jiangwan")||(e.from==="jiangwan"&&e.to==="hongkou"));
    assert.ok(edgeIdx>=0,"shanghai-full exposes hongkou-jiangwan edge for P5 trail test");
    const origEdge=full.edges[edgeIdx];
    const cn87TplIdx=full.units.findIndex(t=>t.id==="cn-87");
    const origCn87Tpl=full.units[cn87TplIdx];
    const canonical=(v)=>JSON.parse(JSON.stringify(v));
    try {
      full.edges[edgeIdx]={...origEdge,kind:"trail",cost:2};
      const cn87Template=()=>full.units.find(t=>t.id==="cn-87");
      const cn87Tpl=cn87Template();

      // (a) Standard infantry (2 MP) takes two turns across a cost-2 trail (edgeMoveCost 4).
      const startA=prepTrailUnit();
      startA.units["cn-87"].currentOrder=orderOf("move","hongkou","p5-a");
      assert.equal(unitMovePoints(startA,startA.units["cn-87"],cn87Tpl,startA.units["cn-87"].currentOrder),2,"infantry base MP is 2");
      const mid=commitOrders(startA);
      const midU=mid.units["cn-87"];
      assert.equal(mid.turn,2);
      assert.equal(midU.location,"jiangwan","infantry still at origin after first slow-march turn");
      assert.equal(midU.moveProgress?.from,"jiangwan");
      assert.equal(midU.moveProgress?.to,"hongkou");
      assert.equal(midU.moveProgress?.targetNode,"hongkou");
      assert.equal(midU.moveProgress?.kind,"move");
      assert.equal(midU.moveProgress?.spent,2,"first turn spends 2 MP");
      assert.equal(midU.moveProgress?.required,4,"cost-2 trail requires 4 MP");
      assert.equal(midU.moveProgress?.startedTurn,mid.turn);
      assert.equal(midU.lastMoveBlock?.reason,"in_transit");
      assert.equal(midU.lastKnownMoveBlock?.reason,"in_transit");
      assert.deepEqual(midU.lastKnownMoveProgress,midU.moveProgress,"markKnown copies moveProgress");
      const midView=commanderView(mid,full).units["cn-87"];
      assert.deepEqual(midView.lastKnownMoveProgress,midU.moveProgress,"commanderView projects lastKnownMoveProgress");
      assert.ok(!("moveProgress" in midView),"commanderView never exposes raw moveProgress");
      const transitReport=(mid.fieldReports??[]).find(r=>r.unitId==="cn-87"&&r.topic==="status"&&r.receivedTurn===mid.turn);
      assert.ok(transitReport,"status report generated for unit in transit");
      assert.ok(transitReport.summary.includes(nodeName(full,"hongkou")),"transit report names destination");
      assert.ok(transitReport.summary.includes("2/4"),"transit report includes progress spent/required");
      const endTurn2=commitOrders(mid);
      assert.equal(endTurn2.units["cn-87"].location,"hongkou","infantry arrives after second slow-march turn");
      assert.equal(endTurn2.units["cn-87"].moveProgress,undefined,"moveProgress cleared on arrival");
      assert.equal(endTurn2.units["cn-87"].lastMoveBlock,undefined,"in_transit block cleared on arrival");

      // (b) Mid-march save/load continuity.
      const parsedMid=parseSave(JSON.stringify(pack(mid)));
      assert.ok(parsedMid?.state,"mid-march save parses");
      assert.deepEqual(parsedMid.state.units["cn-87"].moveProgress,midU.moveProgress,"valid moveProgress round-trips");
      const parsedEnd=commitOrders(parsedMid.state);
      assert.deepEqual(canonical(parsedEnd),canonical(endTurn2),"parsed mid-march state matches uninterrupted 2-turn run");

      // (c) Re-issuing the same intent with a new order ID preserves progress; retarget/rekind clears it.
      const reissued=structuredClone(mid);
      reissued.units["cn-87"].currentOrder={...reissued.units["cn-87"].currentOrder,id:"p5-reissued"};
      const afterReissue=commitOrders(reissued);
      assert.equal(afterReissue.units["cn-87"].location,"hongkou","same intent with new order ID preserves march progress");
      assert.equal(afterReissue.units["cn-87"].moveProgress,undefined,"preserved march completes and clears progress");
      const retargeted=structuredClone(mid);
      retargeted.units["cn-87"].currentOrder={...retargeted.units["cn-87"].currentOrder,id:"p5-retarget",targetNode:"huishan"};
      const afterRetarget=commitOrders(retargeted);
      const rtU=afterRetarget.units["cn-87"];
      assert.equal(rtU.location,"jiangwan","retargeted march still slow on the first trail edge");
      assert.equal(rtU.moveProgress?.targetNode,"huishan","retargeted march records new target");
      assert.equal(rtU.moveProgress?.spent,2,"retargeted march restarts spent from zero");
      assert.equal(rtU.moveProgress?.startedTurn,afterRetarget.turn,"retargeted march resets startedTurn");
      const held=structuredClone(mid);
      held.units["cn-87"].currentOrder={...held.units["cn-87"].currentOrder,id:"p5-hold",kind:"hold"};
      const afterKind=commitOrders(held);
      assert.equal(afterKind.units["cn-87"].location,"jiangwan");
      assert.equal(afterKind.units["cn-87"].moveProgress,undefined,"changing kind to hold clears moveProgress");
      assert.equal(afterKind.units["cn-87"].lastKnownMoveProgress,undefined,"cleared progress removed from last known projection");
      const refocus=structuredClone(mid);
      refocus.units["cn-87"].currentOrder={...refocus.units["cn-87"].currentOrder,id:"p5-self",targetNode:"jiangwan"};
      const afterSelf=commitOrders(refocus);
      assert.equal(afterSelf.units["cn-87"].moveProgress,undefined,"changing targetNode clears moveProgress");

      // (d) Fast unit (rapid/armor, 4 MP) clears the cost-2 trail in one turn.
      full.units[cn87TplIdx]={...origCn87Tpl,tags:[...origCn87Tpl.tags,"rapid"]};
      const fastStart=prepTrailUnit();
      fastStart.units["cn-87"].currentOrder=orderOf("move","hongkou","p5-fast");
      const fastTpl=cn87Template();
      assert.equal(unitMovePoints(fastStart,fastStart.units["cn-87"],fastTpl,fastStart.units["cn-87"].currentOrder),4,"rapid unit has 4 MP");
      assert.equal(unitMovePoints(fastStart,fastStart.units["cn-87"],{...origCn87Tpl,tags:["armor"]},fastStart.units["cn-87"].currentOrder),4,"armor unit has 4 MP");
      const fastEnd=commitOrders(fastStart);
      assert.equal(fastEnd.units["cn-87"].location,"hongkou","4 MP unit completes cost-2 trail in one turn");
      assert.equal(fastEnd.units["cn-87"].moveProgress,undefined,"fast march leaves no partial progress");
      full.units[cn87TplIdx]=origCn87Tpl;

      // (e) Contact withdraw on a slow trail disengages in one turn with one rear-guard attrition.
      {
        const g=createGame(full.id,42,defaultDeployment(full),true);
        deactivateAllExcept(g,["cn-87","jp-marines"]);
        const cn=g.units["cn-87"],jp=g.units["jp-marines"];
        cn.alive=true;cn.shattered=false;cn.strength=62;cn.cohesion=86;cn.supply=85;cn.fatigue=18;
        cn.location="hongkou";cn.lastKnownNode="hongkou";cn.prevLocation="hongkou";cn.radioStatus="normal";
        cn.currentOrder=orderOf("withdraw","jiangwan","p5-withdraw");cn.orderQueue=[];
        delete cn.moveProgress;delete cn.lastKnownMoveProgress;delete cn.delegatedUntilTurn;
        jp.alive=true;jp.shattered=false;jp.strength=34;jp.cohesion=92;jp.location="hongkou";jp.lastKnownNode="hongkou";
        const res=commitOrders(g);
        const u=res.units["cn-87"];
        assert.equal(u.location,"jiangwan","in-contact withdraw disengages across cost-2 trail in one turn");
        assert.equal(u.moveProgress,undefined,"contact disengagement consumes all MP and leaves no progress");
        const expectedStrength=62-Math.max(1,62*0.03);
        assert.ok(Math.abs(u.strength-expectedStrength)<1e-9,"rear-guard attrition applied once");
        assert.equal(u.cohesion,83,"rear-guard cohesion penalty is 3");
      }

      // (f) parseSave rejects malformed moveProgress.
      const goodParsed=parseSave(JSON.stringify(pack(mid)));
      assert.ok(goodParsed?.state,"valid moveProgress save parses");
      const badSpent=structuredClone(mid);
      badSpent.units["cn-87"].moveProgress.spent=badSpent.units["cn-87"].moveProgress.required;
      assert.equal(parseSave(JSON.stringify(pack(badSpent))),null,"moveProgress spent >= required rejected");
      const badFrom=structuredClone(mid);
      badFrom.units["cn-87"].moveProgress.from="zhabei";
      assert.equal(parseSave(JSON.stringify(pack(badFrom))),null,"moveProgress from !== unit.location rejected");
      const badAdjacent=structuredClone(mid);
      badAdjacent.units["cn-87"].moveProgress.to="luodian";
      assert.equal(parseSave(JSON.stringify(pack(badAdjacent))),null,"non-adjacent moveProgress from -> to rejected");
      const oldSave=structuredClone(mid);
      delete oldSave.units["cn-87"].moveProgress;
      delete oldSave.units["cn-87"].lastKnownMoveProgress;
      assert.ok(parseSave(JSON.stringify(pack(oldSave)))?.state,"old save without moveProgress passes validation");
    } finally {
      full.edges[edgeIdx]=origEdge;
      full.units[cn87TplIdx]=origCn87Tpl;
    }
    console.log("PASS P5 MP budget, multi-turn slow march, save continuity, and contact withdraw");
  }

  // ---- 30. P6 EZOC stops, move blocking, fog-safe routing, and iterative STACK_CAP release ----
  {
    const {STACK_CAP:rosterStackCap}=require(join(out,"roster.js"));
    const {STACK_CAP:umpireStackCap}=require(join(out,"umpire.js"));
    assert.equal(rosterStackCap,2,"roster exports unified STACK_CAP = 2");
    assert.equal(umpireStackCap,rosterStackCap,"umpire re-exports unified STACK_CAP");
    const STACK_CAP=rosterStackCap;
    const deactivateAllExcept=(g,keep)=>{
      for(const id of Object.keys(g.units)){
        if(keep.includes(id))continue;
        const u=g.units[id];
        u.alive=false;u.strength=0;u.shattered=false;u.currentOrder=null;u.orderQueue=[];
        delete u.moveProgress;delete u.lastKnownMoveProgress;
      }
    };
    const orderOf=(kind,targetNode,id="p6-order")=>({id,kind,targetNode,issuedTurn:1,arriveTurn:1,arrived:true,text:kind});
    const baseGame=(keep,seed=42)=>{
      const g=createGame(full.id,seed,defaultDeployment(full),true);
      deactivateAllExcept(g,keep);
      g.sightings=[];
      g.clearedNodes={};
      g.flags.forceCollapse=false;
      g.weather="clear";
      return g;
    };
    const placeUnit=(g,id,node,overrides={})=>{
      const u=g.units[id];
      u.alive=true;u.shattered=false;u.strength=u.maxStrength;u.cohesion=86;u.supply=85;u.fatigue=18;
      u.location=node;u.lastKnownNode=node;u.prevLocation=node;u.radioStatus="normal";u.lostContact=false;
      u.currentOrder=null;u.orderQueue=[];
      delete u.delegatedUntilTurn;delete u.moveProgress;delete u.lastKnownMoveProgress;
      delete u.lastMoveBlock;delete u.lastKnownMoveBlock;
      Object.assign(u,overrides);
      return u;
    };
    const cnCountAt=(res,node)=>["cn-87","cn-88","cn-36","cn-56"].filter(id=>res.units[id]?.alive&&res.units[id].location===node).length;

    // (a) Entering real EZOC zeroes remaining MP: rapid 4 MP unit cannot double-hop past the enemy.
    {
      const idxND=full.edges.findIndex(e=>(e.from==="nanxiang"&&e.to==="dachang")||(e.from==="dachang"&&e.to==="nanxiang"));
      const idxDZ=full.edges.findIndex(e=>(e.from==="dachang"&&e.to==="zhenru")||(e.from==="zhenru"&&e.to==="dachang"));
      assert.ok(idxND>=0&&idxDZ>=0,"shanghai-full exposes nanxiang-dachang-zhenru corridor");
      const origND=full.edges[idxND],origDZ=full.edges[idxDZ];
      const cn87Idx=full.units.findIndex(t=>t.id==="cn-87");
      const origCn87Tpl=full.units[cn87Idx];
      try {
        full.edges[idxND]={...origND,kind:"rail",cost:1};
        full.edges[idxDZ]={...origDZ,kind:"rail",cost:1};
        full.units[cn87Idx]={...origCn87Tpl,tags:[...origCn87Tpl.tags,"rapid"]};
        const g=baseGame(["cn-87","jp-marines"]);
        placeUnit(g,"cn-87","nanxiang",{currentOrder:orderOf("move","zhenru","p6-ezoc")});
        placeUnit(g,"jp-marines","miaohang",{strength:34,currentOrder:orderOf("hold","miaohang","p6-ezoc-jp")});
        const res=commitOrders(g);
        assert.equal(res.units["cn-87"].location,"dachang","rapid 4 MP unit stops at middle node in real enemy ZOC");
        assert.notEqual(res.units["cn-87"].location,"zhenru","EZOC entry stops remaining MP (no double-hop)");
        const free=baseGame(["cn-87"]);
        placeUnit(free,"cn-87","nanxiang",{currentOrder:orderOf("move","zhenru","p6-ezoc-free")});
        const freeRes=commitOrders(free);
        assert.equal(freeRes.units["cn-87"].location,"zhenru","without EZOC rapid unit clears both rail hops in one turn");
      } finally {
        full.edges[idxND]=origND;
        full.edges[idxDZ]=origDZ;
        full.units[cn87Idx]=origCn87Tpl;
      }
    }

    // (b) move cannot enter an enemy-held node; attack may enter and fight.
    {
      const gMove=baseGame(["cn-87","jp-marines"]);
      placeUnit(gMove,"cn-87","zhabei",{strength:62,currentOrder:orderOf("move","hongkou","p6-move-block")});
      placeUnit(gMove,"jp-marines","hongkou",{strength:34,currentOrder:orderOf("hold","hongkou","p6-move-jp")});
      const resMove=commitOrders(gMove);
      assert.equal(resMove.units["cn-87"].location,"zhabei","move order cannot walk into enemy-held node");
      assert.equal(resMove.units["cn-87"].lastMoveBlock?.reason,"contact","move block reason is contact");
      assert.equal(resMove.units["cn-87"].lastMoveBlock?.attemptedTarget,"hongkou");

      const gAttack=baseGame(["cn-87","jp-marines"],3);
      placeUnit(gAttack,"cn-87","zhabei",{strength:62,currentOrder:orderOf("attack","hongkou","p6-attack-enemy")});
      placeUnit(gAttack,"jp-marines","hongkou",{strength:34,currentOrder:orderOf("hold","hongkou","p6-attack-jp")});
      const resAttack=commitOrders(gAttack);
      assert.equal(resAttack.units["cn-87"].location,"hongkou","attack enters enemy-held node");
      assert.ok(resAttack.gunfireNodes.includes("hongkou"),"attack on enemy-held node triggers combat");
      assert.ok(resAttack.units["cn-87"].strength<62||resAttack.units["jp-marines"].strength<34,"combat inflicts losses");
    }

    // (c) Iterative STACK_CAP release chain (including 36th Div ordering) without duplicate MP.
    {
      const g1=baseGame(["cn-87","cn-88","cn-36"]);
      placeUnit(g1,"cn-87","dachang",{currentOrder:orderOf("move","zhenru","p6-c1-a")});
      placeUnit(g1,"cn-88","dachang",{currentOrder:orderOf("hold","dachang","p6-c1-hold")});
      placeUnit(g1,"cn-36","miaohang",{currentOrder:orderOf("move","dachang","p6-c1-b")});
      const r1=commitOrders(g1);
      assert.equal(r1.units["cn-87"].location,"zhenru","unit at B moves to C");
      assert.equal(r1.units["cn-88"].location,"dachang");
      assert.equal(r1.units["cn-36"].location,"dachang","unit at A moves into vacated B in the same turn");
      assert.ok(cnCountAt(r1,"dachang")<=STACK_CAP,"no overstack at B after chain release");

      const g2=baseGame(["cn-87","cn-88","cn-36"]);
      placeUnit(g2,"cn-87","miaohang",{currentOrder:orderOf("move","dachang","p6-c2-a")});
      placeUnit(g2,"cn-88","dachang",{currentOrder:orderOf("hold","dachang","p6-c2-hold")});
      placeUnit(g2,"cn-36","dachang",{currentOrder:orderOf("move","zhenru","p6-c2-b")});
      const r2=commitOrders(g2);
      assert.equal(r2.units["cn-36"].location,"zhenru","36th Div vacates B to C");
      assert.equal(r2.units["cn-87"].location,"dachang","earlier-in-order A->B unit moves on the retry pass");
      assert.equal(r2.units["cn-88"].location,"dachang");
      assert.equal(cnCountAt(r2,"dachang"),STACK_CAP,"chain release lands at exactly STACK_CAP");
      assert.ok(r2.units["cn-87"].lastMoveBlock===undefined,"released unit has no lingering stack block");
      assert.ok(r2.units["cn-36"].lastMoveBlock===undefined,"vacating unit has no lingering stack block");

      const g3=baseGame(["cn-87","cn-88","cn-36"]);
      placeUnit(g3,"cn-87","suzhou",{currentOrder:orderOf("move","bay","p6-c3-a")});
      placeUnit(g3,"cn-88","songjiang",{currentOrder:orderOf("hold","songjiang","p6-c3-hold")});
      placeUnit(g3,"cn-36","songjiang",{currentOrder:orderOf("move","bay","p6-c3-b")});
      const r3=commitOrders(g3);
      assert.equal(r3.units["cn-36"].location,"bay","B->C mover reaches C");
      assert.equal(r3.units["cn-87"].location,"songjiang","released unit uses existing remaining MP only (one road hop)");
      assert.notEqual(r3.units["cn-87"].location,"bay","retry pass never grants duplicate MP");
      assert.ok(cnCountAt(r3,"songjiang")<=STACK_CAP,"no overstack after no-duplicate-MP retry");
    }

    // (d) Two full nodes ordered into each other deadlock safely with stack blocks.
    {
      const g=baseGame(["cn-87","cn-88","cn-36","cn-56"]);
      placeUnit(g,"cn-87","miaohang",{currentOrder:orderOf("move","dachang","p6-d-a1")});
      placeUnit(g,"cn-88","miaohang",{currentOrder:orderOf("move","dachang","p6-d-a2")});
      placeUnit(g,"cn-36","dachang",{currentOrder:orderOf("move","miaohang","p6-d-b1")});
      placeUnit(g,"cn-56","dachang",{currentOrder:orderOf("move","miaohang","p6-d-b2")});
      const res=commitOrders(g);
      assert.equal(res.units["cn-87"].location,"miaohang");
      assert.equal(res.units["cn-88"].location,"miaohang");
      assert.equal(res.units["cn-36"].location,"dachang");
      assert.equal(res.units["cn-56"].location,"dachang");
      assert.equal(cnCountAt(res,"miaohang"),STACK_CAP,"swap deadlock leaves A at STACK_CAP");
      assert.equal(cnCountAt(res,"dachang"),STACK_CAP,"swap deadlock leaves B at STACK_CAP");
      for(const id of ["cn-87","cn-88","cn-36","cn-56"])
        assert.equal(res.units[id].lastMoveBlock?.reason,"stack",`${id} records stack deadlock cleanly`);
    }

    // (e) Fog-safe CN planning ignores hidden enemies (no hidden-enemy side-channel detour).
    {
      const hidden=baseGame(["cn-87","jp-marines"],3);
      placeUnit(hidden,"cn-87","nanxiang",{strength:62,currentOrder:orderOf("attack","zhenru","p6-e-hidden")});
      placeUnit(hidden,"jp-marines","dachang",{strength:34,currentOrder:orderOf("hold","dachang","p6-e-hidden-jp")});
      const hiddenRes=commitOrders(hidden);
      assert.equal(hiddenRes.units["cn-87"].location,"dachang","fog-safe CN plans through the unseen enemy node");
      assert.notEqual(hiddenRes.units["cn-87"].location,"west","CN does not magically detour around an unsighted enemy");
      assert.ok(hiddenRes.gunfireNodes.includes("dachang"),"entering the unseen enemy node resolves combat");

      const known=baseGame(["cn-87","jp-marines"]);
      placeUnit(known,"cn-87","nanxiang",{strength:62,currentOrder:orderOf("attack","zhenru","p6-e-known")});
      placeUnit(known,"jp-marines","dachang",{strength:34,currentOrder:orderOf("hold","dachang","p6-e-known-jp")});
      known.sightings.push({id:"p6-sg",nodeId:"dachang",band:"regiment",label:"已知敌情",receivedTurn:1,observedTurn:1,confidence:"probable",source:"scout"});
      const knownRes=commitOrders(known);
      const knownU=knownRes.units["cn-87"];
      assert.notEqual(knownU.location,"dachang","fresh probable sighting keeps the unit out of the known enemy node");
      assert.ok(knownU.location==="west"||(knownU.location==="nanxiang"&&knownU.moveProgress?.to==="qingpu"),"fresh probable sighting triggers a weighted detour around the known enemy");
    }
    console.log("PASS P6 EZOC stops, move blocking, fog-safe routing, and iterative STACK_CAP release");
  }

  // ---- 31. P7 19 flanking trails & Workshop v1/v2 hash invariance ----
  {
    const {generateScenario,generateScenarioV2,buildScenario,validateScenario,scenarioId}=require(join(out,"workshop.js"));
    const {campaignPlan,validateCampaignPlan}=require(join(out,"campaign-plan.js"));
    const {edgeMoveCost}=require(join(out,"graph.js"));

    // (a) Frozen exact hashes: adding optional cost must not perturb v1/v2 normalization.
    assert.equal(scenarioId(generateScenario(12345)),"custom-1ba627aa","v1 frozen hash");
    assert.equal(scenarioId(generateScenarioV2(12345)),"custom-eebd127c","v2 frozen hash");

    // (b) Workshop v2 optional edge cost: 1|2 valid, build maps cost, invalid values rejected.
    const v2base=generateScenarioV2(12345);
    const v2CostSpec=structuredClone(v2base);
    v2CostSpec.edges.push({from:"west",to:"north",kind:"trail",cost:2});
    const v2CostChecked=validateScenario(v2CostSpec);
    assert.ok(v2CostChecked.spec,"v2 trail cost:2 spec validates cleanly");
    assert.equal(v2CostChecked.spec.edges.find(e=>e.from==="west"&&e.to==="north").cost,2);
    const builtEdge=buildScenario(v2CostSpec).edges.find(e=>(e.from==="west"&&e.to==="north")||(e.from==="north"&&e.to==="west"));
    assert.equal(builtEdge.kind,"trail","v2 cost:2 trail kind preserved");
    assert.equal(builtEdge.cost,2,"v2 cost:2 maps into MapEdge cost");
    for(const bad of [0,3]){
      const spec=structuredClone(v2CostSpec);
      spec.edges[spec.edges.length-1].cost=bad;
      const res=validateScenario(spec);
      assert.equal(res.spec,null,`v2 cost:${bad} rejected`);
      assert.ok(res.errors.includes("连线通行成本须为 1 或 2。"),`v2 cost:${bad} reports exact error`);
    }
    const costOneSpec=structuredClone(v2base);
    costOneSpec.edges.find(e=>e.from==="home"&&e.to==="west").cost=1;
    const costOneChecked=validateScenario(costOneSpec);
    assert.ok(costOneChecked.spec,"v2 cost:1 spec validates");
    assert.ok(!("cost" in costOneChecked.spec.edges.find(e=>e.from==="home"&&e.to==="west")),"cost:1 omitted from normalized v2 spec");
    assert.equal(buildScenario(costOneSpec).edges.find(e=>e.from==="home"&&e.to==="west").cost,1,"normalized cost:1 builds MapEdge cost 1");

    // (c) Six upgraded campaigns: exact cost-2 flanking trails, zero duplicate edges, v2 plans valid.
    const pairKey=(a,b)=>[a,b].sort().join(":");
    const baseShanghai=[["jiading","yanghang"],["shidongkou","yanghang"]];
    const expectedTrails={
      shanghai:baseShanghai,
      "shanghai-full":[...baseShanghai,["beizhan","jiangwan"],["dachang","jiangwan"],["luodian","miaohang"],["baoshan","yanghang"],["nanxiang","qingpu"]],
      hengyang:[["xiangtan","nanyue"],["hengshan","qidong"],["nanyue","hengyang"],["zhuhui","changning"]],
      menglianggu:[["mengyin","menglianggu"],["qingtuo","junan"],["yishui","junan"]],
      xubeng:[["chenguanzhuang","shuangduiji"],["nianzhuang","chenguanzhuang"],["suining","bengbu"]],
      pingxingguan:[["laoyemiao","guan"],["ranzhuang","yimailing"]],
    };
    const forbidden=[pairKey("zhabei","yanghang"),pairKey("jiangwan","gongda"),pairKey("suzhou","hongkou")];
    for(const [cid,pairs] of Object.entries(expectedTrails)){
      const c=getCampaign(cid);
      const keys=c.edges.map(e=>pairKey(e.from,e.to));
      assert.equal(new Set(keys).size,keys.length,cid+" has zero duplicate edges");
      for(const f of forbidden) assert.ok(!keys.includes(f),cid+" must not add forbidden edge "+f);
      const cost2=c.edges.filter(e=>e.kind==="trail"&&e.cost>=2).map(e=>pairKey(e.from,e.to)).sort();
      assert.deepEqual(cost2,pairs.map(([a,b])=>pairKey(a,b)).sort(),cid+" has exact cost-2 flanking trails");
      for(const [a,b] of pairs){
        const edge=c.edges.find(e=>pairKey(e.from,e.to)===pairKey(a,b));
        assert.equal(edge.kind,"trail",`${cid} ${a}-${b} is a trail`);
        assert.equal(edge.cost,2,`${cid} ${a}-${b} costs 2`);
      }
      const planDef=campaignPlan(c,2);
      if(planDef)assert.deepEqual(validateCampaignPlan(planDef,c,2),[],cid+" v2 plan still validates");
    }
    for(const cid of ["shanghai-full","hengyang","menglianggu","xubeng"])assert.ok(campaignPlan(getCampaign(cid),2),cid+" exposes v2 plan");

    // (d) Concrete flanking maneuver: cn-36 at beizhan crosses the new cost-2 trail to jiangwan in 2 turns
    // while hongkou is enemy-held. A fresh probable sighting keeps the weighted planner off hongkou and
    // off the full zhabei road detour, so the retrograde march follows beizhan -> jiangwan without contact/ZOC block.
    const full=getCampaign("shanghai-full");
    const flankEdge=full.edges.find(e=>(e.from==="beizhan"&&e.to==="jiangwan")||(e.from==="jiangwan"&&e.to==="beizhan"));
    assert.equal(flankEdge.kind,"trail");
    assert.equal(flankEdge.cost,2);
    assert.equal(edgeMoveCost(full,"beizhan","jiangwan","clear",[]),4,"cost-2 trail consumes 4 MP");
    const deactivateAllExcept=(g,keep)=>{
      for(const id of Object.keys(g.units)){
        if(keep.includes(id))continue;
        const u=g.units[id];
        u.alive=false;u.strength=0;u.shattered=false;u.currentOrder=null;u.orderQueue=[];
        delete u.moveProgress;delete u.lastKnownMoveProgress;
      }
    };
    const orderOf=(kind,targetNode,id="p7-order")=>({id,kind,targetNode,issuedTurn:1,arriveTurn:1,arrived:true,text:kind});
    const placeUnit=(g,id,node,overrides={})=>{
      const u=g.units[id];
      u.alive=true;u.shattered=false;u.strength=u.maxStrength;u.cohesion=86;u.supply=85;u.fatigue=18;
      u.location=node;u.lastKnownNode=node;u.prevLocation=node;u.radioStatus="normal";u.lostContact=false;
      u.currentOrder=null;u.orderQueue=[];
      delete u.delegatedUntilTurn;delete u.moveProgress;delete u.lastKnownMoveProgress;
      delete u.lastMoveBlock;delete u.lastKnownMoveBlock;
      Object.assign(u,overrides);
      return u;
    };
    const flankGame=createGame(full.id,42,defaultDeployment(full),true);
    deactivateAllExcept(flankGame,["cn-36","cn-87","cn-88","jp-marines"]);
    flankGame.sightings=[];flankGame.clearedNodes={};flankGame.flags.forceCollapse=false;flankGame.weather="clear";
    placeUnit(flankGame,"cn-36","beizhan",{currentOrder:orderOf("withdraw","jiangwan","p7-flank")});
    placeUnit(flankGame,"cn-87","zhabei",{currentOrder:orderOf("hold","zhabei","p7-zhabei-1")});
    placeUnit(flankGame,"cn-88","zhabei",{currentOrder:orderOf("hold","zhabei","p7-zhabei-2")});
    placeUnit(flankGame,"jp-marines","hongkou",{strength:34,currentOrder:orderOf("hold","hongkou","p7-jp")});
    flankGame.sightings.push({id:"p7-sg",nodeId:"hongkou",band:"regiment",label:"已知敌情",receivedTurn:1,observedTurn:1,confidence:"probable",source:"scout"});
    const flankT1=commitOrders(flankGame);
    const cn36T1=flankT1.units["cn-36"];
    assert.equal(cn36T1.location,"beizhan","slow trail: infantry still at beizhan after turn 1");
    assert.equal(cn36T1.moveProgress?.from,"beizhan");
    assert.equal(cn36T1.moveProgress?.to,"jiangwan","march uses the new beizhan-jiangwan flanking trail");
    assert.equal(cn36T1.moveProgress?.required,4,"cost-2 trail requires 4 MP");
    assert.equal(cn36T1.moveProgress?.spent,2,"turn 1 spends 2 MP");
    assert.notEqual(cn36T1.lastMoveBlock?.reason,"zoc","flanking trail march is not ZOC-corked");
    assert.notEqual(cn36T1.lastMoveBlock?.reason,"contact","flanking trail march avoids enemy-held hongkou");
    const flankT2=commitOrders(flankT1);
    const cn36T2=flankT2.units["cn-36"];
    assert.equal(cn36T2.location,"jiangwan","infantry arrives via flanking trail on turn 2");
    assert.equal(cn36T2.moveProgress,undefined,"march progress cleared on arrival");
    assert.equal(cn36T2.lastMoveBlock,undefined,"no block on arrival");
    assert.notEqual(cn36T2.location,"hongkou","flanking route never enters hongkou");
    console.log("PASS P7 19 flanking trails, Workshop cost:2, and v1/v2 hash invariance");
  }

  // ---- 32. P8 2d6 CRT table, 36-roll expectations, symmetry, and fog-safe report ----
  {
    // (a) Table integrity
    assert.deepEqual([...CRT_COLUMNS], ["1:3","1:2","1:1","2:1","3:1","4:1+"]);
    const allowedResults = ["AR","CA","EX","DR","DE"];
    assert.equal(Object.keys(CRT_TABLE).length, CRT_COLUMNS.length);
    for (const col of CRT_COLUMNS) {
      const row = CRT_TABLE[col];
      assert.equal(row.length, 11, `CRT ${col} length 11`);
      for (const code of row) assert.ok(allowedResults.includes(code), `CRT ${col} entry ${code}`);
    }
    for (const code of allowedResults) assert.ok(CRT_RESULT_STATS[code], `CRT_RESULT_STATS ${code}`);
    assert.equal(oddsColumnFromRatio(0.4199), "1:3");
    assert.equal(oddsColumnFromRatio(0.42), "1:2");
    assert.equal(oddsColumnFromRatio(0.6999), "1:2");
    assert.equal(oddsColumnFromRatio(0.7), "1:1");
    assert.equal(oddsColumnFromRatio(1.4299), "1:1");
    assert.equal(oddsColumnFromRatio(1.43), "2:1");
    assert.equal(oddsColumnFromRatio(2.2499), "2:1");
    assert.equal(oddsColumnFromRatio(2.25), "3:1");
    assert.equal(oddsColumnFromRatio(3.4999), "3:1");
    assert.equal(oddsColumnFromRatio(3.5), "4:1+");
    assert.deepEqual(terrainDefenseDrm("mountain"), { label: "山地防守", value: -2 });
    assert.deepEqual(terrainDefenseDrm("pass"), { label: "关口防守", value: -2 });
    assert.deepEqual(terrainDefenseDrm("city"), { label: "市区巷战", value: -2 });
    assert.deepEqual(terrainDefenseDrm("town"), { label: "城镇防守", value: -1 });
    assert.deepEqual(terrainDefenseDrm("valley"), { label: "谷地防守", value: -1 });
    assert.equal(terrainDefenseDrm("plain"), null);

    // (b) 36-roll monotonicity
    const dice36 = [];
    for (let d1 = 1; d1 <= 6; d1++) {
      for (let d2 = 1; d2 <= 6; d2++) dice36.push([d1, d2]);
    }
    const baseDrmInput = {
      mode: "assault",
      terrain: "plain",
      attackerFaction: "cn",
      defenderHasFort: false,
      defenderHolding: false,
      attackerRiverCrossing: false,
      attackerAmbush: false,
      defenderAmbush: false,
      attackerEncircled: false,
      defenderEncircled: false,
      coastalJpSupport: false,
    };
    const meanAssault = (drms, totalDrm, attPower = 100, defPower = 100) => {
      let att = 0;
      let def = 0;
      for (const dice of dice36) {
        const out = resolveCombatRoll({
          mode: "assault",
          attackerFaction: "cn",
          attPower,
          defPower,
          dice,
          drms,
          totalDrm,
          asymmetry: "resistance",
        });
        att += out.attLossPct;
        def += out.defLossPct;
      }
      return { att: att / 36, def: def / 36 };
    };
    const oddsRatios = [
      ["1:3", 30, 100],
      ["1:2", 50, 100],
      ["1:1", 100, 100],
      ["2:1", 200, 100],
      ["3:1", 300, 100],
      ["4:1+", 400, 100],
    ];
    const oddsMeans = oddsRatios.map(([col, attPower, defPower]) => {
      assert.equal(oddsColumnFromRatio(attPower / defPower), col);
      return { col, ...meanAssault([], 0, attPower, defPower) };
    });
    for (let i = 1; i < oddsMeans.length; i++) {
      assert.ok(oddsMeans[i].def > oddsMeans[i - 1].def, `higher odds ${oddsMeans[i].col} strictly raise expected defLossPct`);
      assert.ok(oddsMeans[i].att < oddsMeans[i - 1].att, `higher odds ${oddsMeans[i].col} strictly lower expected attLossPct`);
    }
    const drmMean = (overrides) => {
      const built = computeCombatDrms({ ...baseDrmInput, ...overrides });
      assert.equal(built.totalDrm, built.drms.reduce((sum, d) => sum + d.value, 0), "totalDrm equals DRM sum");
      return { built, ...meanAssault(built.drms, built.totalDrm) };
    };
    const plain = drmMean({});
    assert.equal(plain.built.totalDrm, 0);
    const mountain = drmMean({ terrain: "mountain" });
    assert.equal(mountain.built.totalDrm, -2);
    const city = drmMean({ terrain: "city" });
    assert.equal(city.built.totalDrm, -2);
    const fort = drmMean({ defenderHasFort: true });
    assert.equal(fort.built.totalDrm, -1);
    const hold = drmMean({ defenderHolding: true });
    assert.equal(hold.built.totalDrm, -1);
    for (const [name, m] of [["mountain", mountain], ["city", city], ["fort", fort], ["hold", hold]]) {
      assert.ok(m.def < plain.def, `${name} strictly reduces expected defLossPct`);
    }
    const mountainStack = computeCombatDrms({ ...baseDrmInput, terrain: "mountain", defenderHasFort: true, defenderHolding: true });
    assert.equal(mountainStack.totalDrm, -4, "mountain + fort + hold caps at -4");
    assert.equal(mountainStack.drms.reduce((sum, d) => sum + d.value, 0), -4);
    const cityStack = computeCombatDrms({ ...baseDrmInput, terrain: "city", defenderHasFort: true, defenderHolding: true });
    assert.equal(cityStack.totalDrm, -4, "city + fort + hold caps at -4");
    assert.equal(cityStack.drms.reduce((sum, d) => sum + d.value, 0), -4);
    for (const terrain of ["plain", "town", "village", "mountain", "pass", "valley", "river", "rail", "city"]) {
      for (const defenderHasFort of [false, true]) {
        for (const defenderHolding of [false, true]) {
          const built = computeCombatDrms({ ...baseDrmInput, terrain, defenderHasFort, defenderHolding });
          assert.ok(built.totalDrm >= -4 && built.totalDrm <= 0, `defense stack cap at -4 for ${terrain}`);
        }
      }
    }
    const ambush = drmMean({ attackerAmbush: true });
    assert.equal(ambush.built.totalDrm, 2);
    const encircled = drmMean({ defenderEncircled: true });
    assert.equal(encircled.built.totalDrm, 1);
    assert.ok(ambush.def > plain.def, "ambush +2 strictly raises expected defLossPct");
    assert.ok(encircled.def > plain.def, "encirclement +1 strictly raises expected defLossPct");
    const meetingNoBias = computeCombatDrms({
      ...baseDrmInput,
      mode: "meeting",
      terrain: "city",
      defenderHasFort: true,
      defenderHolding: true,
      attackerRiverCrossing: true,
    });
    assert.equal(meetingNoBias.totalDrm, 0, "meeting mode has no one-sided terrain/fort/hold/river bias");
    assert.equal(meetingNoBias.drms.length, 0);
    const sustainedNoBias = computeCombatDrms({
      ...baseDrmInput,
      mode: "sustained",
      terrain: "mountain",
      defenderHasFort: true,
      defenderHolding: true,
    });
    assert.equal(sustainedNoBias.totalDrm, 0, "sustained mode has no one-sided terrain/fort/hold bias");
    assert.equal(sustainedNoBias.drms.length, 0);

    // (c) Exact faction-swap symmetry in meeting and sustained modes
    for (const mode of ["meeting", "sustained"]) {
      const runSide = (attPower, defPower, totalDrm, flipDice) => {
        const sums = { attLoss: 0, defLoss: 0, attCoh: 0, defCoh: 0, retreatAtt: 0, retreatDef: 0 };
        for (const [d1, d2] of dice36) {
          const dice = flipDice ? [7 - d1, 7 - d2] : [d1, d2];
          const out = resolveCombatRoll({
            mode,
            attackerFaction: "cn",
            attPower,
            defPower,
            dice,
            drms: [],
            totalDrm,
            asymmetry: "symmetric",
          });
          sums.attLoss += out.attLossPct;
          sums.defLoss += out.defLossPct;
          sums.attCoh += out.attCohLoss;
          sums.defCoh += out.defCohLoss;
          if (out.retreat === "att") sums.retreatAtt++;
          if (out.retreat === "def") sums.retreatDef++;
        }
        return {
          attLoss: sums.attLoss / 36,
          defLoss: sums.defLoss / 36,
          attCoh: sums.attCoh / 36,
          defCoh: sums.defCoh / 36,
          retreatAtt: sums.retreatAtt,
          retreatDef: sums.retreatDef,
        };
      };
      const ab = runSide(60, 40, 1, false);
      const ba = runSide(40, 60, -1, true);
      assert.ok(Math.abs(ab.attLoss - ba.defLoss) < 1e-9, `${mode} att/def loss symmetry`);
      assert.ok(Math.abs(ab.defLoss - ba.attLoss) < 1e-9, `${mode} def/att loss symmetry`);
      assert.ok(Math.abs(ab.attCoh - ba.defCoh) < 1e-9, `${mode} att/def cohesion symmetry`);
      assert.ok(Math.abs(ab.defCoh - ba.attCoh) < 1e-9, `${mode} def/att cohesion symmetry`);
      assert.equal(ab.retreatAtt, ba.retreatDef, `${mode} retreat att/def symmetry`);
      assert.equal(ab.retreatDef, ba.retreatAtt, `${mode} retreat def/att symmetry`);
    }

    // (d) toPublicCombatReport strict whitelist
    const publicDrms = computeCombatDrms({
      ...baseDrmInput,
      terrain: "mountain",
      defenderHasFort: true,
      defenderHolding: true,
      attackerRiverCrossing: true,
      defenderAmbush: true,
      defenderEncircled: true,
      coastalJpSupport: true,
    });
    assert.ok(publicDrms.drms.some(d => d.publicObservable === false), "hidden DRMs present in full record");
    assert.ok(publicDrms.drms.some(d => d.publicObservable === true), "public DRMs present in full record");
    const fullRecord = {
      turn: 5,
      nodeId: "jiangwan",
      terrain: "mountain",
      mode: "assault",
      attackerFaction: "cn",
      odds: "2:1",
      dice: [4, 5],
      rawRoll: 9,
      drms: publicDrms.drms,
      totalDrm: publicDrms.totalDrm,
      modifiedRoll: 5,
      resultCode: "DE",
      attLossTotal: 7,
      defLossTotal: 22,
      retreatedIds: ["jp-1"],
      cnUnitIds: ["cn-1"],
      jpUnitIds: ["jp-1"],
    };
    const report = toPublicCombatReport(fullRecord, "attack", 0.10, false);
    assert.deepEqual(
      Object.keys(report).sort(),
      ["assessment","dice","nodeId","observableMods","observedTurn","ownAction","ownLossBand","ownRetreated","terrain","turn"].sort(),
    );
    for (const forbidden of ["odds", "resultCode", "jpUnitIds", "attLossTotal", "defLossTotal", "retreatedIds", "drms"]) {
      assert.ok(!(forbidden in report), `public report omits ${forbidden}`);
    }
    assert.equal(report.turn, 5);
    assert.equal(report.nodeId, "jiangwan");
    assert.equal(report.observedTurn, 5);
    assert.equal(report.terrain, "mountain");
    assert.equal(report.ownAction, "attack");
    assert.deepEqual(report.dice, [4, 5]);
    assert.deepEqual(
      report.observableMods,
      publicDrms.drms.filter(d => d.publicObservable).map(d => ({ label: d.label, value: d.value })),
    );
    assert.ok(report.observableMods.every(m => Object.keys(m).sort().join(",") === "label,value"), "observable mods whitelist label/value only");
    assert.ok(
      !report.observableMods.some(m => m.label === "固守防御" || m.label === "遭敌伏击" || m.label === "守方受围"),
      "non-observable DRMs filtered out of public report",
    );
    assert.equal(report.assessment, "favorable");
    assert.equal(report.ownLossBand, "moderate");
    assert.equal(report.ownRetreated, false);
    for (const [faction, code, expected] of [
      ["cn", "DR", "favorable"],
      ["cn", "DE", "favorable"],
      ["cn", "AR", "unfavorable"],
      ["cn", "CA", "contested"],
      ["cn", "EX", "contested"],
      ["jp", "AR", "favorable"],
      ["jp", "DR", "unfavorable"],
      ["jp", "DE", "unfavorable"],
      ["jp", "CA", "contested"],
      ["jp", "EX", "contested"],
    ]) {
      const r = toPublicCombatReport({ ...fullRecord, attackerFaction: faction, resultCode: code }, "defend", 0.10, false);
      assert.equal(r.assessment, expected, `assessment ${faction} ${code}`);
    }
    assert.equal(toPublicCombatReport(fullRecord, "attack", 0.089, false).ownLossBand, "light");
    assert.equal(toPublicCombatReport(fullRecord, "attack", 0.09, false).ownLossBand, "moderate");
    assert.equal(toPublicCombatReport(fullRecord, "attack", 0.169, false).ownLossBand, "moderate");
    assert.equal(toPublicCombatReport(fullRecord, "attack", 0.17, false).ownLossBand, "heavy");
    assert.equal(toPublicCombatReport(fullRecord, "attack", 0.10, true).ownRetreated, true);
    console.log("PASS P8 2d6 CRT table, 36-roll monotonicity, symmetry, and public report whitelist");
  }

  // ---- 33. P9 CRT combat integration, terrain defense, unified retreat, and campaign balance ----
  {
    const fullCampaign = getCampaign("shanghai-full");
    const shortCampaign = getCampaign("shanghai");
    const p9Order = (kind, targetNode, id, stance = "strict") => ({
      id, kind, targetNode, issuedTurn: 1, arriveTurn: 1, arrived: true, text: kind, stance,
    });
    const p9Base = (seed, keep, campaign = fullCampaign) => {
      const g = createGame(campaign.id, seed, defaultDeployment(campaign), true);
      for (const id of Object.keys(g.units)) {
        if (keep.includes(id)) continue;
        const u = g.units[id];
        u.alive = false; u.strength = 0; u.shattered = false; u.currentOrder = null; u.orderQueue = [];
        delete u.moveProgress; delete u.lastKnownMoveProgress;
      }
      g.sightings = []; g.clearedNodes = {}; g.flags.forceCollapse = false; g.weather = "clear";
      return g;
    };
    const p9Place = (g, id, node, overrides = {}) => {
      const u = g.units[id];
      u.alive = true; u.shattered = false; u.strength = u.maxStrength; u.cohesion = 86;
      u.supply = 85; u.fatigue = 18; u.location = node; u.lastKnownNode = node;
      u.prevLocation = node; u.radioStatus = "normal"; u.lostContact = false; u.inContact = false;
      u.currentOrder = null; u.orderQueue = [];
      delete u.delegatedUntilTurn; delete u.moveProgress; delete u.lastKnownMoveProgress;
      delete u.lastMoveBlock; delete u.lastKnownMoveBlock;
      Object.assign(u, overrides);
      return u;
    };
    const assertUniqueFightRetreat = (res, turn = res.turn) => {
      const fought = new Set();
      const retreated = new Set();
      for (const rec of (res.combatLogs ?? []).filter((r) => r.turn === turn)) {
        for (const id of [...rec.cnUnitIds, ...rec.jpUnitIds]) {
          assert.ok(!fought.has(id), `${id} appears in at most one combat per turn`);
          fought.add(id);
        }
        for (const id of rec.retreatedIds) {
          assert.ok(!retreated.has(id), `${id} retreats at most once per turn`);
          retreated.add(id);
        }
      }
    };

    // (a) combatLogs recorded with 2d6 dice & deterministic replay
    const runLogReplay = (seed) => {
      const g = p9Base(seed, ["cn-87", "jp-marines"]);
      p9Place(g, "cn-87", "hongkou", { strength: 62, currentOrder: p9Order("attack", "hongkou", "p9a-cn") });
      p9Place(g, "jp-marines", "hongkou", { strength: 34, currentOrder: p9Order("hold", "hongkou", "p9a-jp") });
      return commitOrders(g);
    };
    const logA = runLogReplay(1);
    const logB = runLogReplay(1);
    assert.ok(logA.combatLogs?.length > 0, "combatLogs populated");
    assert.equal(JSON.stringify(logA.combatLogs), JSON.stringify(logB.combatLogs), "combatLogs byte-identical on deterministic replay");
    const recA = logA.combatLogs.find((r) => r.nodeId === "hongkou");
    assert.ok(recA, "hongkou combat recorded");
    assert.equal(recA.turn, logA.turn);
    assert.equal(recA.dice.length, 2);
    for (const d of recA.dice) assert.ok(Number.isInteger(d) && d >= 1 && d <= 6, `die ${d} in 1..6`);
    assert.equal(recA.rawRoll, recA.dice[0] + recA.dice[1], "rawRoll equals 2d6 sum");
    assert.equal(recA.totalDrm, recA.drms.reduce((sum, d) => sum + d.value, 0), "totalDrm equals DRM sum");
    assert.equal(recA.modifiedRoll, Math.max(2, Math.min(12, recA.rawRoll + recA.totalDrm)));
    assert.equal(recA.mode, "assault");
    assert.equal(recA.attackerFaction, "cn");

    // (b) Mountain/City terrain DRM works in real engine combat
    const hongkouNode = fullCampaign.nodes.find((n) => n.id === "hongkou");
    const originalTerrain = hongkouNode.terrain;
    const runTerrainAssault = (seed, terrain) => {
      hongkouNode.terrain = terrain;
      const g = p9Base(seed, ["cn-87", "jp-marines"]);
      p9Place(g, "cn-87", "hongkou", { strength: 62, currentOrder: p9Order("attack", "hongkou", "p9b-cn") });
      p9Place(g, "jp-marines", "hongkou", { strength: 34, currentOrder: p9Order("hold", "hongkou", "p9b-jp") });
      const before = g.units["jp-marines"].strength;
      const res = commitOrders(g);
      const rec = res.combatLogs.find((r) => r.nodeId === "hongkou");
      assert.ok(rec, `combat recorded on ${terrain}`);
      return { res, rec, defLoss: before - res.units["jp-marines"].strength };
    };
    try {
      const plainOne = runTerrainAssault(1, "plain");
      const mountainOne = runTerrainAssault(1, "mountain");
      const cityOne = runTerrainAssault(1, "city");
      assert.equal(plainOne.rec.mode, "assault");
      assert.equal(mountainOne.rec.mode, "assault");
      assert.ok(!plainOne.rec.drms.some((d) => d.label === "山地防守"), "plain has no mountain DRM");
      const mountainDrm = mountainOne.rec.drms.find((d) => d.label === "山地防守");
      assert.ok(mountainDrm, "mountain battle records 山地防守 DRM");
      assert.equal(mountainDrm.value, -2);
      assert.equal(mountainOne.rec.totalDrm, plainOne.rec.totalDrm - 2, "mountain defense shifts DRM by -2");
      const cityDrm = cityOne.rec.drms.find((d) => d.label === "市区巷战");
      assert.ok(cityDrm, "city battle records 市区巷战 DRM");
      assert.equal(cityDrm.value, -2);
      assert.equal(cityOne.rec.totalDrm, plainOne.rec.totalDrm - 2, "city defense shifts DRM by -2");
      let plainLoss = 0;
      let mountainLoss = 0;
      for (let seed = 1; seed <= 20; seed++) {
        plainLoss += runTerrainAssault(seed, "plain").defLoss;
        mountainLoss += runTerrainAssault(seed, "mountain").defLoss;
      }
      assert.ok(mountainLoss / 20 < plainLoss / 20, "mountain defender loses less strength on average across 20 seeds");
    } finally {
      hongkouNode.terrain = originalTerrain;
    }

    // (c1) Unified retreat safety: CRT retreat + autoWithdraw never stack.
    const buildDelegatedRetreat = (seed) => {
      const g = p9Base(seed, ["cn-87", "jp-marines"], shortCampaign);
      p9Place(g, "cn-87", "hongkou", {
        strength: 62, cohesion: 42, supply: 85, fatigue: 18,
        delegatedUntilTurn: 99,
        currentOrder: p9Order("attack", "hongkou", "p9c-del"),
      });
      p9Place(g, "jp-marines", "gongda", {
        strength: 34, cohesion: 92, supply: 90, fatigue: 18,
        currentOrder: p9Order("hold", "gongda", "p9c-del-jp"),
      });
      return g;
    };
    const delegatedRes = commitOrders(buildDelegatedRetreat(8));
    const delegatedRec = delegatedRes.combatLogs.find((r) => r.nodeId === "hongkou");
    assert.ok(delegatedRec, "jp assault on hongkou recorded");
    assert.equal(delegatedRec.mode, "assault");
    assert.equal(delegatedRec.attackerFaction, "jp");
    assert.ok(delegatedRec.retreatedIds.includes("cn-87"), "CRT forced cn-87 to retreat");
    assertUniqueFightRetreat(delegatedRes);
    const delegatedUnit = delegatedRes.units["cn-87"];
    assert.equal(delegatedUnit.location, "zhabei", "CRT retreat moves one hop to rear, autoWithdraw does not move again");
    assert.equal(delegatedUnit.currentOrder?.id, `ret-${delegatedRes.turn}-cn-87`, "retreat order remains; no flex- double-retreat order");
    assert.equal(delegatedUnit.currentOrder?.targetNode, "zhabei");
    assert.equal(delegatedUnit.currentOrder?.issuedTurn, 0);
    assert.equal(delegatedUnit.currentOrder?.stance, "strict");
    assert.ok(delegatedUnit.cohesion < 38, "unit still meets autoWithdraw cohesion threshold");
    assert.ok((delegatedUnit.delegatedUntilTurn ?? 0) >= delegatedRes.turn, "unit still meets delegated autoWithdraw eligibility");

    // (c2) HQ stand-fast exemption: cn-10 holds hengyang HQ on DR/DE.
    const hengyangCampaign = getCampaign("hengyang");
    const buildHqStand = (seed, stance) => {
      const g = createGame("hengyang", seed, defaultDeployment(hengyangCampaign), true);
      for (const t of hengyangCampaign.units) {
        const u = g.units[t.id];
        if (t.id === "cn-10") {
          u.alive = true; u.shattered = false; u.strength = 24; u.cohesion = 86;
          u.supply = 85; u.fatigue = 10; u.location = "hengyang"; u.lastKnownNode = "hengyang";
          u.prevLocation = "hengyang"; u.radioStatus = "normal"; u.inContact = false;
          u.currentOrder = p9Order("hold", "hengyang", "p9c-hq", stance);
          u.orderQueue = [];
        } else if (t.id === "jp-68") {
          u.alive = true; u.shattered = false; u.strength = 64; u.cohesion = 86;
          u.supply = 90; u.fatigue = 18; u.location = "hengshan"; u.lastKnownNode = "hengshan";
          u.prevLocation = "hengshan"; u.radioStatus = "normal"; u.inContact = false;
          u.currentOrder = null; u.orderQueue = [];
        } else {
          u.alive = false; u.shattered = false; u.strength = 0;
          u.currentOrder = null; u.orderQueue = [];
          delete u.moveProgress; delete u.lastKnownMoveProgress;
        }
      }
      g.sightings = []; g.clearedNodes = {}; g.flags.forceCollapse = false; g.weather = "clear";
      return g;
    };
    const hqStrict = commitOrders(buildHqStand(3, "strict"));
    const hqRec = hqStrict.combatLogs.find((r) => r.nodeId === "hengyang");
    assert.ok(hqRec, "hengyang battle recorded");
    assert.equal(hqRec.attackerFaction, "jp");
    assert.ok(hqRec.resultCode === "DR" || hqRec.resultCode === "DE", `HQ test seed yields DR/DE, got ${hqRec.resultCode}`);
    assert.ok(!hqRec.retreatedIds.includes("cn-10"), "HQ stand-fast unit is not in retreatedIds");
    assert.equal(hqStrict.units["cn-10"].location, "hengyang", "cn-10 stands fast at HQ");
    assert.ok(hqStrict.units["cn-10"].cohesion < 86 - 5, "HQ stand-fast inflicts extra cohesion shock");
    assertUniqueFightRetreat(hqStrict);
    const hqFlex = commitOrders(buildHqStand(3, "flexible"));
    const hqFlexRec = hqFlex.combatLogs.find((r) => r.nodeId === "hengyang");
    assert.ok(hqFlexRec && hqFlexRec.retreatedIds.includes("cn-10"), "same DR/DE evicts a flexible-hold defender from HQ");
    assert.notEqual(hqFlex.units["cn-10"].location, "hengyang");

    // (c3) Surrounded unit with no safe retreat takes pocket extra damage & cohesion loss.
    const buildPocket = (seed, surrounded) => {
      const keep = ["cn-87", "jp-marines", "jp-3", "jp-11", "jp-late", "jp-9", "jp-13"];
      const g = p9Base(seed, keep);
      p9Place(g, "cn-87", "hongkou", { strength: 62, currentOrder: p9Order("attack", "hongkou", "p9c-pocket-cn") });
      p9Place(g, "jp-marines", "hongkou", { strength: 34, currentOrder: p9Order("hold", "hongkou", "p9c-pocket-jp") });
      const blockers = [
        ["jp-3", "zhabei"], ["jp-11", "jiangwan"], ["jp-late", "gongda"], ["jp-9", "beizhan"], ["jp-13", "huishan"],
      ];
      const far = ["wusong", "baoshan", "liuhe", "luodian", "yuepu"];
      blockers.forEach(([id, node], i) => {
        const spot = surrounded ? node : far[i];
        p9Place(g, id, spot, {
          strength: 30, cohesion: 80, supply: 80, fatigue: 10,
          currentOrder: p9Order("hold", spot, `p9blk-${id}`),
        });
      });
      return g;
    };
    const pocketSurrounded = commitOrders(buildPocket(1, true));
    const pocketOpen = commitOrders(buildPocket(1, false));
    const pocketSurvRec = pocketSurrounded.combatLogs.find((r) => r.nodeId === "hongkou");
    const pocketCtrlRec = pocketOpen.combatLogs.find((r) => r.nodeId === "hongkou");
    assert.ok(pocketSurvRec && pocketCtrlRec, "pocket battles recorded");
    assert.deepEqual(pocketSurvRec.dice, pocketCtrlRec.dice, "pocket comparison uses same dice");
    assert.equal(pocketSurvRec.resultCode, pocketCtrlRec.resultCode);
    assert.equal(pocketSurvRec.resultCode, "AR");
    assert.ok(pocketSurvRec.modifiedRoll <= 3, "seed 1 forces attacker retreat");
    assert.equal(pocketSurrounded.units["cn-87"].location, "hongkou", "no safe retreat keeps surrounded unit in place");
    assert.ok(!pocketSurvRec.retreatedIds.includes("cn-87"));
    assert.equal(pocketOpen.units["cn-87"].location, "zhabei", "open pocket retreats to rear");
    assert.ok(pocketCtrlRec.retreatedIds.includes("cn-87"));
    const baseLoss = 62 - pocketOpen.units["cn-87"].strength;
    const pocketLoss = 62 - pocketSurrounded.units["cn-87"].strength;
    assert.ok(Math.abs(pocketLoss - baseLoss * 1.35) < 1e-6, "pocket applies +35% extra strength loss");
    assert.ok(
      Math.abs((pocketOpen.units["cn-87"].cohesion - pocketSurrounded.units["cn-87"].cohesion) - 8) < 1e-9,
      "pocket applies 8 extra cohesion loss",
    );
    assertUniqueFightRetreat(pocketSurrounded);
    assertUniqueFightRetreat(pocketOpen);

    // (c4) CRT forced retreat stamps issuedTurn 0 so in-flight delay-1 player order lands in Phase 5.
    const delayedGame = p9Base(1, ["cn-87", "jp-marines"]);
    const pendingUnit = p9Place(delayedGame, "cn-87", "hongkou", {
      strength: 62, currentOrder: p9Order("attack", "hongkou", "p9c-delay-atk"),
    });
    pendingUnit.radioStatus = "delayed";
    p9Place(delayedGame, "jp-marines", "hongkou", {
      strength: 34, currentOrder: p9Order("hold", "hongkou", "p9c-delay-jp"),
    });
    delayedGame.draftOrders["cn-87"] = { kind: "move", targetNode: "jiangwan", text: "" };
    const delayedRes = commitOrders(delayedGame);
    const delayedRec = delayedRes.combatLogs.find((r) => r.nodeId === "hongkou");
    assert.ok(delayedRec && delayedRec.retreatedIds.includes("cn-87"), "CRT retreats cn-87 before Phase 5 delivery");
    assert.equal(delayedRes.units["cn-87"].location, "zhabei", "retreat resolved before delayed order lands");
    assert.equal(delayedRes.units["cn-87"].currentOrder?.id, "order-1-cn-87", "in-flight delay-1 order lands cleanly after CRT retreat");
    assert.equal(delayedRes.units["cn-87"].currentOrder?.kind, "move");
    assert.equal(delayedRes.units["cn-87"].currentOrder?.targetNode, "jiangwan");
    assert.equal(delayedRes.units["cn-87"].currentOrder?.issuedTurn, 1);
    assert.equal(delayedRes.units["cn-87"].currentOrder?.arriveTurn, 2);
    assert.equal(delayedRes.lastTurnTrace?.delayedArrivals, 1);
    assert.notEqual(delayedRes.orderHistory?.find((o) => o.id === "order-1-cn-87")?.status, "superseded");
    assert.ok(!delayedRes.dispatches.some((d) => d.orderId === "order-1-cn-87" && d.title === "旧令已过时"));

    // (d) Multi-seed campaign sanity check.
    const validRanks = new Set(["complete", "victory", "tactical", "pyrrhic", "defeat"]);
    const seeds = [1, 7, 42, 101, 2024];
    for (const cid of ["shanghai-full", "hengyang", "menglianggu", "xubeng"]) {
      const campaign = getCampaign(cid);
      for (const seed of seeds) {
        const finished = runToEnd(createGame(cid, seed, defaultDeployment(campaign)), campaign.maxTurns);
        assert.ok(finished.outcome, `${cid} seed ${seed} finishes with outcome`);
        assert.ok(validRanks.has(finished.outcome.rank), `${cid} seed ${seed} valid outcome rank`);
        assert.ok((finished.combatLogs ?? []).length > 0, `${cid} seed ${seed} records combatLogs`);
        assert.ok(
          finished.combatLogs.every((r) => Number.isInteger(r.turn) && r.turn >= 1 && r.turn <= campaign.maxTurns),
          `${cid} seed ${seed} combat turns in range`,
        );
        assert.ok(
          finished.combatLogs.every((r) => r.dice.every((d) => d >= 1 && d <= 6) && r.rawRoll === r.dice[0] + r.dice[1]),
          `${cid} seed ${seed} combat dice valid`,
        );
      }
    }
    console.log("PASS P9 CRT combat integration, mountain defense, unified retreat, and multi-seed sanity");
  }

  // ---- 34. P10 fog-safe combatReports, CommanderView isolation, and save validation ----
  {
    const full = getCampaign("shanghai-full");
    const p10Order = (kind, targetNode, id, stance = "strict") => ({
      id, kind, targetNode, issuedTurn: 1, arriveTurn: 1, arrived: true, text: kind, stance,
    });
    const p10Base = (keep) => {
      const g = createGame(full.id, 1, defaultDeployment(full), true);
      for (const id of Object.keys(g.units)) {
        if (keep.includes(id)) continue;
        const u = g.units[id];
        u.alive = false; u.strength = 0; u.shattered = false; u.currentOrder = null; u.orderQueue = [];
        delete u.moveProgress; delete u.lastKnownMoveProgress;
      }
      g.sightings = []; g.clearedNodes = {}; g.flags.forceCollapse = false; g.weather = "clear";
      return g;
    };
    const p10Place = (g, id, node, overrides = {}) => {
      const u = g.units[id];
      u.alive = true; u.shattered = false; u.strength = u.maxStrength; u.cohesion = 86;
      u.supply = 85; u.fatigue = 18; u.location = node; u.lastKnownNode = node;
      u.prevLocation = node; u.radioStatus = "normal"; u.lostContact = false; u.inContact = false;
      u.currentOrder = null; u.orderQueue = [];
      delete u.delegatedUntilTurn; delete u.moveProgress; delete u.lastKnownMoveProgress;
      delete u.lastMoveBlock; delete u.lastKnownMoveBlock;
      delete u.lastKnownObservedTurn; delete u.reportCoverage;
      Object.assign(u, overrides);
      return u;
    };
    const buildCombat = ({ collapse = false } = {}) => {
      const g = p10Base(["cn-87", "jp-marines", "jp-3"]);
      p10Place(g, "cn-87", "hongkou", { strength: 62, currentOrder: p10Order("attack", "hongkou", "p10-cn") });
      p10Place(g, "jp-marines", "hongkou", { strength: 34, currentOrder: p10Order("hold", "hongkou", "p10-jp") });
      p10Place(g, "jp-3", "wusong", { strength: 30, currentOrder: p10Order("hold", "wusong", "p10-jp3") });
      if (collapse) g.flags.forceCollapse = true;
      return g;
    };
    const p10Pack = (game) => ({
      version: 3, phase: game.outcome ? "debrief" : "command", campaignId: game.campaignId,
      state: game, selectedNodeId: null, selectedUnitId: null, savedAt: 0,
    });

    // (a) Normal radio emits public combat reports; forceCollapse suppresses them.
    const normal = commitOrders(buildCombat());
    assert.ok((normal.combatLogs ?? []).length > 0, "normal combat turn records combatLogs");
    const normalView = commanderView(normal, full);
    assert.ok((normalView.combatReports ?? []).length > 0, "normal radio emits combatReports");
    const collapsed = commitOrders(buildCombat({ collapse: true }));
    assert.ok((collapsed.combatLogs ?? []).length > 0, "forceCollapse still records full combatLogs");
    assert.equal((commanderView(collapsed, full).combatReports ?? []).length, 0, "forceCollapse emits no combatReports");

    // (b) Strict whitelist & zero enemy leak.
    assert.ok(!("combatLogs" in normalView), "CommanderView never exposes combatLogs");
    const allowedReportKeys = ["turn","nodeId","observedTurn","terrain","ownAction","dice","observableMods","assessment","ownLossBand","ownRetreated"];
    const forbiddenReportKeys = ["odds","resultCode","jpUnitIds","attLossTotal","defLossTotal","retreatedIds","drms"];
    assert.equal(normalView.combatReports.length, normal.publicCombatReports.length);
    for (const r of normalView.combatReports) {
      assert.deepEqual(Object.keys(r).sort(), [...allowedReportKeys].sort(), "public combat report keys strictly whitelisted");
      for (const forbidden of forbiddenReportKeys) {
        assert.ok(!(forbidden in r), `public combat report omits ${forbidden}`);
      }
      for (const m of r.observableMods) {
        assert.deepEqual(Object.keys(m).sort(), ["label", "value"], "observable modifier keys whitelisted");
      }
      assert.ok(Number.isInteger(r.observedTurn) && r.observedTurn >= 1 && r.observedTurn <= r.turn);
    }
    const normalRec = normal.combatLogs.find((rec) => rec.turn === normal.turn && rec.nodeId === "hongkou");
    assert.ok(normalRec, "hongkou battle present in combatLogs");
    const normalReport = normalView.combatReports.find((r) => r.nodeId === "hongkou");
    assert.ok(normalReport, "hongkou battle present in combatReports");
    assert.deepEqual(
      normalReport.observableMods,
      normalRec.drms.filter((d) => d.publicObservable).map((d) => ({ label: d.label, value: d.value })),
      "observableMods equals publicObservable DRMs only",
    );
    assert.equal(normalReport.ownAction, "attack");

    // Hidden encirclement DRM check: full log has non-public "守方受围", public report must not.
    const originalRules = full.rules;
    let encircledState;
    try {
      full.rules = { ...(full.rules ?? {}), encirclementBonus: true };
      const g = p10Base(["cn-87", "cn-88", "cn-36", "jp-marines"]);
      p10Place(g, "cn-87", "hongkou", { strength: 62, currentOrder: p10Order("attack", "hongkou", "p10-enc-cn") });
      p10Place(g, "cn-88", "beizhan", { strength: 60, currentOrder: p10Order("hold", "beizhan", "p10-enc-88") });
      p10Place(g, "cn-36", "huishan", { strength: 58, currentOrder: p10Order("hold", "huishan", "p10-enc-36") });
      p10Place(g, "jp-marines", "hongkou", { strength: 34, currentOrder: p10Order("hold", "hongkou", "p10-enc-jp") });
      encircledState = commitOrders(g);
    } finally {
      full.rules = originalRules;
    }
    const encircledRec = encircledState.combatLogs.find((rec) => rec.nodeId === "hongkou");
    assert.ok(encircledRec, "encircled battle recorded");
    const hiddenDrm = encircledRec.drms.find((d) => d.label === "守方受围");
    assert.ok(hiddenDrm && hiddenDrm.publicObservable === false, "full log keeps hidden encirclement DRM");
    const encircledView = commanderView(encircledState, full);
    assert.ok(encircledView.combatReports.length > 0, "encircled battle still yields public report");
    assert.ok(
      encircledView.combatReports.every((r) => r.observableMods.every((m) => m.label !== "守方受围")),
      "hidden encirclement DRM never leaks into public report",
    );

    // (c) Hidden-enemy mutation invariance.
    assert.ok(!normal.combatLogs.some((rec) => rec.jpUnitIds.includes("jp-3")), "jp-3 remained unengaged");
    const mutated = structuredClone(normal);
    mutated.units["jp-3"].strength = 999;
    mutated.units["jp-3"].location = "baoshan";
    mutated.units["jp-3"].cohesion = 1;
    mutated.units["jp-3"].shattered = false;
    assert.deepEqual(
      commanderView(mutated, full),
      commanderView(normal, full),
      "mutating far-away unengaged JP unit leaves CommanderView identical",
    );

    // (d) parseSave round-trip & malformed rejection.
    const packed = p10Pack(normal);
    const parsed = parseSave(JSON.stringify(packed));
    assert.ok(parsed?.state, "post-combat save with combatLogs/publicCombatReports parses");
    assert.deepEqual(parsed.state.combatLogs, normal.combatLogs, "combatLogs preserved across save round-trip");
    assert.deepEqual(parsed.state.publicCombatReports, normal.publicCombatReports, "publicCombatReports preserved across save round-trip");
    const p10Bad = (mutator) => {
      const copy = JSON.parse(JSON.stringify(packed));
      mutator(copy.state);
      return parseSave(JSON.stringify(copy));
    };
    assert.equal(p10Bad((s) => { s.combatLogs[0].dice = [0, 7]; }), null, "invalid combat dice rejected");
    assert.equal(p10Bad((s) => { s.combatLogs[0].rawRoll = 99; }), null, "mismatched rawRoll rejected");
    assert.equal(p10Bad((s) => { s.combatLogs[0].resultCode = "XX"; }), null, "invalid combat resultCode rejected");
    assert.equal(p10Bad((s) => { s.publicCombatReports[0].nodeId = "unknown"; }), null, "unknown public report node rejected");
    const oldPacked = JSON.parse(JSON.stringify(packed));
    delete oldPacked.state.combatLogs;
    delete oldPacked.state.publicCombatReports;
    assert.ok(parseSave(JSON.stringify(oldPacked))?.state, "old save without combat fields passes cleanly");
    console.log("PASS P10 fog-safe combatReports, CommanderView isolation, and combat log save validation");
  }

  console.log("Deterministic campaign smoke tests complete.");
} finally {rmSync(out,{recursive:true,force:true});}
