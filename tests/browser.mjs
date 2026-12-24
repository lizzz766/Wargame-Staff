import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"});
 const page=await context.newPage(),errors=[];
 page.on("pageerror",err=>{errors.push(err.stack??String(err));console.error(err.stack??String(err));});
 await page.goto("http://127.0.0.1:8080/",{waitUntil:"domcontentloaded",timeout:60000});
 await page.getByRole("button",{name:/淞沪 · 全会战/}).click();
 await page.getByRole("button",{name:"进入兵力配置"}).click();
 await page.getByRole("button",{name:"变化模式",exact:true}).click();
 // Deploy map preview + recon post toggle (persist across reload).
 await page.getByRole("img",{name:"兵力配置要图"}).waitFor();
 await page.getByRole("button",{name:"侦察哨·罗店",exact:true}).click();
 await page.reload({waitUntil:"domcontentloaded"});
 await page.getByRole("button",{name:"变化模式",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"变化模式",exact:true}).getAttribute("aria-pressed"),"true");
 const dep=await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")||"null").deployment);
 assert.ok(dep.reconPosts.includes("luodian"));
 await page.getByRole("button",{name:"开设司令部"}).click();
 await page.getByText("战役阶段 · 1/5",{exact:true}).waitFor();
 await page.getByText("北部区域",{exact:true}).waitFor();
 await page.getByText("友军增援计划",{exact:true}).waitFor();
 await page.getByRole("button",{name:/师部联络簿/}).waitFor();
 await page.getByRole("combobox",{name:"标记工具"}).selectOption("counter");
 await page.getByRole("textbox",{name:"标记文字"}).fill("测试棋子");
 const board=page.getByRole("img",{name:/地形要图/});
 await board.click({position:{x:100,y:100}});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ks-save-v2")||"null")?.state?.mapMarks?.length===1);
 const afterMark=await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state);
 assert.equal(afterMark.mapMarks[0].label,"测试棋子");assert.equal(Object.keys(afterMark.draftOrders).length,0);
 await page.getByRole("button",{name:"报告图",exact:true}).click();
 assert.equal(await board.locator("[data-map-mark]").count(),0);
 await page.getByRole("button",{name:"判断图",exact:true}).click();
 assert.equal(await board.locator("[data-map-mark]").count(),1);
 await page.getByRole("button",{name:"叠加",exact:true}).click();
 await page.getByRole("button",{name:"呼叫部队 / 索取报告",exact:true}).click();
 await page.getByRole("button",{name:"等待无线电回报",exact:true}).waitFor();
 for(let turn=2;turn<=6;turn++){
   const pending=await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")||"null")?.state?.pendingCrisisId);
   if(pending){
     // T3 crisis overlay: peek at map keeps banner + disables submit, then return and resolve.
     await page.getByRole("button",{name:"先看情况图",exact:true}).waitFor();
     await page.getByRole("button",{name:"先看情况图",exact:true}).click();
     await page.getByText(/未决急电：/).waitFor();
     assert.equal(await page.getByRole("button",{name:/发出本日命令/}).isDisabled(),true);
     await page.getByRole("button",{name:"返回急电",exact:true}).click();
     await page.getByRole("button",{name:/压制公大/}).click();
     await page.getByRole("button",{name:/发出本日命令/}).waitFor();
   }
   await page.getByRole("button",{name:/发出本日命令/}).click();
   await page.getByRole("button",{name:"发出",exact:true}).click();
   await page.waitForFunction(t=>JSON.parse(localStorage.getItem("ks-save-v2")||"null")?.state?.turn===t,turn);
   const s=await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state);
   if(turn===2){for(const u of Object.values(s.units).filter(u=>u.alive&&u.id.startsWith("cn-")))assert.equal(u.radioStatus,"normal");assert.ok(s.fieldReports.length);await page.getByRole("button",{name:"命令进度",exact:true}).click();}
   if(turn===3)assert.ok(s.fieldReports.some(r=>r.topic==="progress"));
   if(turn===5)assert.equal(s.units["cn-36"].radioStatus,"normal");
   if(turn===6){assert.equal(s.units["cn-98"].radioStatus,"normal");assert.equal(s.campaignRuntime.mode,"variant");await page.getByText("战役阶段 · 2/5",{exact:true}).waitFor();}
 }
 await page.getByRole("button",{name:"呼叫部队 / 索取报告",exact:true}).waitFor();
 await page.reload({waitUntil:"domcontentloaded"});
 await page.getByText("友军增援计划",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state.turn),6);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state.mapMarks[0].label),"测试棋子");
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state.decisionFrames[0].mapMarks[0].label),"测试棋子");
 // Telegram one-click mark persists across reload.
 const preQuick=await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state.mapMarks.length);
 await page.getByRole("button",{name:"标到图上",exact:true}).first().click();
 await page.waitForFunction(n=>JSON.parse(localStorage.getItem("ks-save-v2")||"null")?.state?.mapMarks?.length===n+1,preQuick);
 await page.reload({waitUntil:"domcontentloaded"});
 await page.getByText("友军增援计划",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state.mapMarks.length),preQuick+1);
 await page.setViewportSize({width:390,height:844});
 await page.getByRole("button",{name:"电报",exact:true}).click();
 await page.getByRole("button",{name:"电报档案",exact:true}).waitFor();
 assert.deepEqual(errors,[]);
 console.log("PASS Shanghai browser flow");
 await page.setViewportSize({width:1440,height:900});

 // ---- Appended: Hengyang v2 mode selector + Workshop v2 workbench ----
 await page.getByRole("button",{name:"返回",exact:true}).click();
 await page.getByRole("button",{name:/衡阳/}).first().click();
 await page.getByRole("button",{name:"进入兵力配置"}).click();
 await page.getByRole("button",{name:"变化模式",exact:true}).click();
 await page.getByRole("button",{name:"开设司令部"}).click();
 await page.getByText("战役阶段 · 1/3",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state.campaignRuntime.mode),"variant");
 await page.getByRole("button",{name:"返回",exact:true}).click();
 await page.getByRole("button",{name:/剧本工坊 · 架空沙盒/}).click();
 await page.getByRole("button",{name:"部队与增援",exact:true}).click();
 await page.getByRole("button",{name:"AI 计划",exact:true}).click();
 await page.getByRole("button",{name:"自动生成最短路线",exact:true}).first().waitFor();
 await page.getByRole("button",{name:"战区与规则",exact:true}).click();
 await page.getByRole("button",{name:"一键补全未分配地点",exact:true}).waitFor();
 assert.deepEqual(errors,[]);
 console.log("PASS Hengyang v2 mode + Workshop v2 workbench");

 // Import-time registration must survive production tree shaking.
 await page.getByRole("button",{name:/参谋作业/}).click();
 await page.getByRole("button",{name:"进入兵力配置"}).click();
 await page.getByRole("button",{name:"开设司令部"}).click();
 await page.getByRole("button",{name:/2营.*北岗/}).click();
 await page.getByRole("button",{name:"搜索敌情",exact:true}).click();
 await page.getByRole("button",{name:/发出本日命令/}).click();
 await page.getByRole("button",{name:"发出",exact:true}).click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ks-save-v2")||"null")?.state?.turn===2);
 const drill=await page.evaluate(()=>JSON.parse(localStorage.getItem("ks-save-v2")).state);
 assert.equal(drill.units["jp-scout"].location,"roadgate","tutorial AI must be registered in the client bundle");
 assert.ok(drill.dispatches.some(d=>d.id==="drill-l1"),"the instructor must grade the first order");
 assert.deepEqual(errors,[]);
 console.log("PASS tutorial registration and instructor telegram");
}finally{await browser.close();}
