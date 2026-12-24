import type {CampaignDef,GameState,MapMark,MapMarkKind,MapMarkSide,MapPoint} from "./types";
export const MAX_MARKS=80;
export const MARK_LABELS:Record<MapMarkKind,string>={counter:"部队棋子",unknown:"未知棋子",area:"区域圈选",arrow:"箭头",focus:"关注点",text:"文字",line:"线条"};
export const TWO_POINT:ReadonlySet<MapMarkKind>=new Set(["area","arrow","line"]);
export function mapBounds(c:CampaignDef){const [x=0,y=0,w=1000,h=640]=c.art.viewBox.split(/[\s,]+/).map(Number);return {x,y,w,h};}
export function validMapMarks(value:unknown,c:CampaignDef,turn:number):value is MapMark[]{
 if(!Array.isArray(value)||value.length>MAX_MARKS)return false;
 const {x,y,w,h}=mapBounds(c),ids=new Set<string>();
 const point=(p:unknown):p is MapPoint=>{if(!p||typeof p!=="object")return false;const a=p as MapPoint;return Number.isFinite(a.x)&&Number.isFinite(a.y)&&a.x>=x&&a.x<=x+w&&a.y>=y&&a.y<=y+h;};
 for(const m of value){
 if(!m||typeof m.id!=="string"||!m.id||m.id.length>80||ids.has(m.id)||!Object.prototype.hasOwnProperty.call(MARK_LABELS,m.kind)||!["friendly","enemy","neutral"].includes(m.side)||typeof m.label!=="string"||m.label.length>60||!point(m.a)||(TWO_POINT.has(m.kind)?(!point(m.b)||Math.hypot(m.b.x-m.a.x,m.b.y-m.a.y)<1):m.b!==undefined)||!Number.isInteger(m.createdTurn)||!Number.isInteger(m.updatedTurn)||m.createdTurn<1||m.createdTurn>m.updatedTurn||m.updatedTurn>turn)return false;
 ids.add(m.id);
 }return true;
}
export function replaceMapMarks(s:GameState,c:CampaignDef,marks:MapMark[]):GameState{
 if(s.outcome||!validMapMarks(marks,c,s.turn))return s;
 return {...s,mapMarks:structuredClone(marks)};
}
export function newMapMark(kind:MapMarkKind,side:MapMarkSide,label:string,a:MapPoint,b:MapPoint|undefined,turn:number,existing:MapMark[]):MapMark{
 let seq=1;while(existing.some(m=>m.id==="mark-"+turn+"-"+seq))seq++;
 return {id:"mark-"+turn+"-"+seq,kind,side,label:label.trim().slice(0,60),a:{...a},...(b?{b:{...b}}:{}),createdTurn:turn,updatedTurn:turn};
}
export function moveMapMark(m:MapMark,a:MapPoint,c:CampaignDef,turn:number):MapMark{
 const {x,y,w,h}=mapBounds(c),dx=a.x-m.a.x,dy=a.y-m.a.y;
 const xs=[m.a.x,m.b?.x??m.a.x],ys=[m.a.y,m.b?.y??m.a.y];
 const sx=Math.max(x-Math.min(...xs),Math.min(x+w-Math.max(...xs),dx));
 const sy=Math.max(y-Math.min(...ys),Math.min(y+h-Math.max(...ys),dy));
 return {...m,a:{x:m.a.x+sx,y:m.a.y+sy},...(m.b?{b:{x:m.b.x+sx,y:m.b.y+sy}}:{}),updatedTurn:turn};
}
