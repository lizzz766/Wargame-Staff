import type {MapMark} from "@/lib/game/types";
export function MapMarks({marks,selected}:{marks:MapMark[];selected?:string}){
 return <g aria-label="玩家判断标记" pointerEvents="none">{marks.map(m=>{
 const {a,b}=m,color=m.side==="friendly"?"#305f91":m.side==="enemy"?"#a43f37":"#79612d",sw=m.id===selected?4:2.4;
 return <g key={m.id} data-map-mark={m.id}>
 <title>{m.label} · 第{m.updatedTurn}回合手动记录</title>
 {m.kind==="counter"&&<><rect x={a.x-31} y={a.y-13} width={62} height={26} rx={2} fill="#eee9da" stroke={color} strokeWidth={sw} strokeDasharray="5 3"/><path d={`M${a.x-30} ${a.y-12} l60 24 m-60 0 l60 -24`} stroke={color} opacity=".2"/></>}
 {m.kind==="unknown"&&<><circle cx={a.x} cy={a.y} r={17} fill="#eee9da" stroke={color} strokeWidth={sw} strokeDasharray="4 3"/><text x={a.x} y={a.y+7} fill={color} textAnchor="middle" fontSize="21" fontWeight="bold">?</text></>}
 {m.kind==="focus"&&<><circle cx={a.x} cy={a.y} r={22} fill="none" stroke={color} strokeWidth={sw}/><circle cx={a.x} cy={a.y} r={4} fill={color}/></>}
 {m.kind==="area"&&b&&<ellipse cx={(a.x+b.x)/2} cy={(a.y+b.y)/2} rx={Math.max(4,Math.abs(a.x-b.x)/2)} ry={Math.max(4,Math.abs(a.y-b.y)/2)} fill={color} fillOpacity=".10" stroke={color} strokeWidth={sw} strokeDasharray="7 4"/>}
 {(m.kind==="line"||m.kind==="arrow")&&b&&<><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={sw} strokeDasharray="7 4"/>{m.kind==="arrow"&&<path d="M-13 -7 L0 0 L-13 7" transform={`translate(${b.x} ${b.y}) rotate(${Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI})`} stroke={color} strokeWidth={sw} fill="none"/>}</>}
 {(m.label||m.kind==="counter")&&<text x={m.kind==="area"&&b?(a.x+b.x)/2:a.x} y={m.kind==="counter"?a.y+5:m.kind==="text"?a.y:m.kind==="area"&&b?(a.y+b.y)/2:a.y-26} textAnchor="middle" fontSize="13" fontWeight="bold" fill={color} stroke="#eee9da" strokeWidth={3} paintOrder="stroke">{m.label||"部队?"}</text>}
 </g>;
 })}</g>;
}
