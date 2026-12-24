import type {GameState,Outcome} from "./types";
import {generateScenario} from "./workshop";
export interface ChapterResult {chapter:number;title:string;rank:Outcome["rank"];note:string;archive:boolean;}
export interface CareerState {version:1;seed:number;chapter:number;reputation:number;trust:number;history:ChapterResult[];}
export const CHAPTERS=["雾中来信","迟到的回声","最后一册档案"] as const;
export function newCareer(seed:number):CareerState{return {version:1,seed,chapter:0,reputation:50,trust:50,history:[]};}
export function careerScenario(c:CareerState){
 const s=generateScenario(((c.seed+c.chapter*7919)>>>0)||1,CHAPTERS[c.chapter],6+c.chapter);
 if(c.chapter===0){s.summary="第一章：初到白桦站。林书记官把一册空白档案交给你。你需要判断哪些记录应留存。";}
 if(c.chapter===1){s.summary="第二章：旧日档案重新送到桌上。此前的记录影响林书记官与你的关系。";s.events.unshift({turn:2,title:"林书记官的回信",body:c.trust>=55?"谢谢你愿意整理记录。我已准备好下一册档案。":"我尊重你保留个人记录的决定。下一册档案仍由你决定。"});}
 if(c.chapter===2){s.summary="第三章：最后一册档案即将封存。你可以在公开记录与个人记忆之间作出最后选择。";s.events.unshift({turn:2,title:"未寄出的信",body:c.reputation>=60?"前两章的评价已经写入总册，但评价并不能替代你自己的记录。":"前两章留下了一些遗憾。总册保留事实，也保留尚未解决的问题。"});}
 return s;
}
const bound=(n:number)=>Math.max(0,Math.min(100,n));
export function completeChapter(s:GameState):CareerState|null {
 const c=s.career;if(!c||!s.outcome)return null;
 if(c.history.some(h=>h.chapter===c.chapter))return c;
 const delta={complete:12,victory:8,tactical:4,pyrrhic:-3,defeat:-8}[s.outcome.rank];
 const archive=s.flags.archiveChoice===true;
 const note=s.commanderNotes?.filter(n=>n.text.trim()).at(-1)?.text??"";
 return {...c,reputation:bound(c.reputation+delta),trust:bound(c.trust+(archive?5:0)),history:[...c.history,{chapter:c.chapter,title:CHAPTERS[c.chapter],rank:s.outcome.rank,note,archive}]};
}
export function advanceCareer(c:CareerState):CareerState|null{
 if(c.chapter>=CHAPTERS.length-1||!c.history.some(h=>h.chapter===c.chapter))return null;
 return {...c,chapter:c.chapter+1};
}
export function validCareer(c:unknown):c is CareerState{
 if(!c||typeof c!=="object")return false;
 const v=c as CareerState;
 return v.version===1&&Number.isInteger(v.seed)&&v.seed>0&&v.seed<=4294967295&&Number.isInteger(v.chapter)&&v.chapter>=0&&v.chapter<CHAPTERS.length&&Number.isFinite(v.reputation)&&v.reputation>=0&&v.reputation<=100&&Number.isFinite(v.trust)&&v.trust>=0&&v.trust<=100&&Array.isArray(v.history)&&v.history.length<=v.chapter+1&&v.history.every((h,i)=>h&&h.chapter===i&&typeof h.title==="string"&&["complete","victory","tactical","pyrrhic","defeat"].includes(h.rank)&&typeof h.note==="string"&&typeof h.archive==="boolean");
}
