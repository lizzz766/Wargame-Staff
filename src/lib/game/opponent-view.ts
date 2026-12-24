import type {CampaignDef,GameState,StrengthBand} from "./types";
import {neighbors} from "./graph";
export interface OpponentCounter {id:string;location:string;shattered:boolean;strength:number;maxStrength:number;cohesion:number;fatigue:number}
export interface OpponentView {
  turn:number;
  own:OpponentCounter[];
  visibleNodes:string[];
  observed:{nodeId:string;band:StrengthBand;count:number;inContact:boolean}[];
}
function bandFromCount(count:number):StrengthBand{
  if(count<8)return "remnant";if(count<16)return "detachment";if(count<28)return "battalion";if(count<48)return "regiment";if(count<68)return "main";return "heavy";
}
/** Narrow projection; never include player units, orders, flags, or reconstruction.
 * Strictly local fog: scan only own.location + neighbors of alive non-shattered JP units. */
export function opponentView(s:GameState,c:CampaignDef):OpponentView{
  const own:OpponentCounter[]=c.units.filter(t=>t.faction==="jp").flatMap(t=>{
    const u=s.units[t.id];
    return u?.alive&&!u.shattered&&u.strength>=(u.maxStrength>=50?6:8)?[{id:t.id,location:u.location,shattered:u.shattered,strength:u.strength,maxStrength:u.maxStrength,cohesion:u.cohesion,fatigue:u.fatigue}]:[];
  });
  const visibleNodes=new Set<string>();
  for(const u of own){visibleNodes.add(u.location);for(const n of neighbors(c,u.location))visibleNodes.add(n);}
  const byNode=new Map<string,{count:number;inContact:boolean}>();
  for(const t of c.units){
    if(t.faction!=="cn")continue;
    const u=s.units[t.id];
    if(!u?.alive||u.shattered||u.strength<8||!visibleNodes.has(u.location))continue;
    if(u.currentOrder?.kind==="ambush"&&!u.inContact&&!s.flags.ambushSprung)continue;
    const cur=byNode.get(u.location)??{count:0,inContact:false};
    cur.count+=u.strength;
    if(u.inContact)cur.inContact=true;
    byNode.set(u.location,cur);
  }
  const observed=[...byNode.entries()].map(([nodeId,v])=>({nodeId,band:bandFromCount(v.count),count:Math.round(v.count),inContact:v.inContact}));
  return {turn:s.turn,own,visibleNodes:[...visibleNodes],observed};
}
