import type {CampaignDef,GameState,UnitState} from "./types";

/** Abstract game rules, independent of movement graph and real radio engineering. */
export type RadioStatus="normal"|"delayed"|"silent";
export function radioLabel(u:UnitState):string{
 return u.radioStatus==="silent"?"暂未联络":u.radioStatus==="delayed"?"回报延迟":"联络正常";
}
export function radioTick(s:GameState,u:UnitState):RadioStatus{
 if(s.flags.forceCollapse)return "silent";
 if(u.radioCheckedTurn===s.turn)return u.radioStatus??"normal";
 if(!u.alive)return s.turn-u.lastKnownTurn>=2?"silent":"delayed";
 // Opening rounds and newly registered formations get an initial report.
 if(u.lastKnownTurn===s.turn||s.turn<=2)return "normal";
 // Ordinary missed reports never compound into an indefinite outage.
 if((u.radioMisses??0)>0)return "normal";
 let n=(s.seed^Math.imul(s.turn,7919))>>>0;
 for(const ch of u.id)n=Math.imul(n^ch.charCodeAt(0),16777619)>>>0;
 return u.inContact&&n%5===0?"delayed":"normal";
}
export function radioDelay(s:GameState,u:UnitState|undefined):number{
 if(!u)return 1;
 if(s.flags.forceCollapse)return 2;
 return u.radioStatus==="normal"?0:1;
}
/** Repair old saves without revealing current positions or strengths. */
export function migrateRadio(s:GameState,c:CampaignDef){
 if(s.flags.radioModelV2)return;
 s.flags.radioModelV2=true;
 s.flags.c2Collapse=!!s.flags.forceCollapse;
 s.flags.c2Degraded=false;
 for(const t of c.units){
  if(t.faction!=="cn")continue;
  const u=s.units[t.id];if(!u)continue;
  const stale=!!(u.lastKnownAlive??((t.arrivesTurn??1)<=s.turn))&&u.lastKnownTurn<s.turn;
  u.radioStatus=s.flags.forceCollapse?"silent":stale?"delayed":"normal";
  u.radioMisses=stale?1:0;
  u.lostContact=!!s.flags.forceCollapse&&!!u.lastKnownAlive;
  if(!u.lostContact)delete u.contactSince;
  u.radioCheckedTurn=s.turn;
  if(stale&&!s.flags.forceCollapse)s.flags.c2Degraded=true;
 }
}
