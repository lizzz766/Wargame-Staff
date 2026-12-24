"use client";

import { useState, type MouseEvent } from "react";
import { MapMarks } from "./MapMarks";
import { MARK_LABELS, TWO_POINT, MAX_MARKS, mapBounds, newMapMark, moveMapMark } from "@/lib/game/map-marks";
import type { CommanderView } from "@/lib/game/commander-view";
import type { CampaignDef, MapNode, Terrain, MapMark, MapMarkKind, MapMarkSide, MapPoint } from "@/lib/game/types";
import { BAND_LABEL, CONF_LABEL, ORDER_LABEL } from "@/lib/game/labels";
import { isAllyTemplate, latestSightingByNode } from "@/lib/game/umpire";
import { cn } from "@/lib/utils";

interface Props {
  campaign: CampaignDef;
  state: CommanderView;
  selectedNodeId: string | null;
  selectedUnitId: string | null;
  legalTargets?: string[];
  awaitingTarget?: boolean;
  onNode: (id: string) => void;
  onUnit: (id: string) => void;
  onMarksChange?: (marks: MapMark[]) => void;
}

const WASH: Record<Terrain, { rx: number; ry: number; fill: string }> = {
  mountain: { rx: 46, ry: 28, fill: "fill-map-hill/45" },
  pass: { rx: 30, ry: 20, fill: "fill-map-hill/35" },
  valley: { rx: 40, ry: 24, fill: "fill-map-valley/40" },
  plain: { rx: 34, ry: 22, fill: "fill-map-plain/65" },
  town: { rx: 26, ry: 18, fill: "fill-map-town/80" },
  city: { rx: 34, ry: 24, fill: "fill-map-town/90" },
  village: { rx: 20, ry: 14, fill: "fill-map-plain/75" },
  river: { rx: 18, ry: 12, fill: "fill-map-river/30" },
  rail: { rx: 22, ry: 14, fill: "fill-map-ink/10" },
};

const TERRAIN_HINT: Record<Terrain, { label: string; note: string }> = {
  mountain: { label: "山地", note: "防守有利(-2)" },
  pass: { label: "关口", note: "防守有利(-2)" },
  city: { label: "市区", note: "巷战防守(-2)" },
  town: { label: "城镇", note: "防守有利(-1)" },
  valley: { label: "谷地", note: "防守有利(-1)" },
  river: { label: "渡口/河道", note: "渡河受阻(-1)" },
  plain: { label: "平原", note: "无防守加成" },
  village: { label: "村落", note: "无防守加成" },
  rail: { label: "铁路", note: "无防守加成" },
};

export function MapBoard({
  campaign,
  state,
  selectedNodeId,
  selectedUnitId,
  legalTargets = [],
  awaitingTarget,
  onNode,
  onUnit,
  onMarksChange,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [layer,setLayer]=useState<"report"|"belief"|"both">("both");
  const [history,setHistory]=useState(false);
  const [tool,setTool]=useState<MapMarkKind|"move"|"select">("select");
  const [side,setSide]=useState<MapMarkSide>("neutral");
  const [label,setLabel]=useState("");
  const [start,setStart]=useState<MapPoint|null>(null);
  const [selectedMark,setSelectedMark]=useState("");
  const [showArrows,setShowArrows]=useState(true);
  const [continuous,setContinuous]=useState(false);
  const marks=state.mapMarks??[];
  const selected=marks.find(m=>m.id===selectedMark);
  const editing=!!onMarksChange&&!awaitingTarget&&tool!=="select";
  const showReports=layer!=="belief"||!!awaitingTarget;
  const showMarks=layer!=="report";
  function chooseTool(next:typeof tool){setTool(next);setStart(null);if(next!=="select")setLayer(l=>l==="report"?"both":l);}
  function mapClick(e:MouseEvent<SVGSVGElement>){
    if(!editing||!onMarksChange)return;
    e.stopPropagation();
    const matrix=e.currentTarget.getScreenCTM();if(!matrix)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    const bounds=mapBounds(campaign),a={x:Math.round(p.x),y:Math.round(p.y)};
    if(a.x<bounds.x||a.x>bounds.x+bounds.w||a.y<bounds.y||a.y>bounds.y+bounds.h)return;
    if(tool==="move"){if(selected)onMarksChange(marks.map(m=>m.id===selected.id?moveMapMark(m,a,campaign,state.turn):m));chooseTool("select");return;}
    if(marks.length>=MAX_MARKS)return;
    if(TWO_POINT.has(tool)&&!start){setStart(a);return;}
    if(start&&Math.hypot(a.x-start.x,a.y-start.y)<1)return;
    const mark=newMapMark(tool,side,label||(tool==="counter"?"部队?":tool==="text"?"备注":""),start??a,start?a:undefined,state.turn,marks);
    onMarksChange([...marks,mark]);setSelectedMark(mark.id);
    if(continuous)setStart(null);else chooseTool("select");
  }
  const { art } = campaign;
  const sight = latestSightingByNode(state);
  const legal = new Set(legalTargets);
  const box = art.viewBox.split(/[\s,]+/).map(Number);
  const vw = box[2] || 1000;
  const vh = box[3] || 640;

  const friends = campaign.units.filter((t) => {
    const u = state.units[t.id];
    return u?.alive && t.faction === "cn";
  });

  const stackedAt = (nodeId: string) =>
    friends.filter((t) => {
      const u = state.units[t.id]!;
      return (u.lastKnownNode || u.location) === nodeId;
    });

  const nodeAt = (id: string) => campaign.nodes.find((n) => n.id === id);

  return (
    <div className="map-paper relative flex w-full flex-col overflow-hidden rounded-xl ring-1 ring-map-ink/20">
      <div className="flex items-center gap-2 border-b border-map-ink/20 bg-paper p-2 text-map-ink">
        <button type="button" className="min-h-9 px-3" aria-label="缩小" onClick={()=>setZoom(z=>Math.max(1,z-0.25))}>−</button>
        <span className="text-xs">{Math.round(zoom*100)}%</span>
        <button type="button" className="min-h-9 px-3" aria-label="放大" onClick={()=>setZoom(z=>Math.min(3,z+0.25))}>＋</button>
        <button type="button" className="min-h-9 px-3 text-xs" onClick={()=>setZoom(1)}>复位</button>
        <span className="text-xs">放大后滚动地图</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-map-ink/20 bg-paper p-2 text-map-ink text-xs">
        <span>图层</span>{(["report","belief","both"] as const).map((l,i)=><button key={l} type="button" aria-pressed={layer===l} onClick={()=>{setLayer(l);chooseTool("select");}} className={cn("rounded border border-map-ink/30 px-2 py-2",layer===l&&"bg-map-ink text-paper")}>{["报告图","判断图","叠加"][i]}</button>)}
        <label className="flex items-center gap-1"><input type="checkbox" checked={history} onChange={e=>setHistory(e.target.checked)}/>历史敌情</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={showArrows} onChange={e=>setShowArrows(e.target.checked)}/>命令箭头</label>
        {onMarksChange&&<><span className="ml-auto">标记 {marks.length}/{MAX_MARKS}</span><select aria-label="标记工具" value={awaitingTarget?"select":tool} disabled={!!awaitingTarget} onChange={e=>chooseTool(e.target.value as typeof tool)} className="rounded border border-map-ink/30 bg-paper p-2"><option value="select">正常指挥</option>{Object.entries(MARK_LABELS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="标记阵营" value={side} onChange={e=>setSide(e.target.value as MapMarkSide)} className="rounded border border-map-ink/30 bg-paper p-2"><option value="neutral">中性</option><option value="friendly">己方</option><option value="enemy">敌方</option></select>
        <input aria-label="标记文字" placeholder="标记文字（可选）" maxLength={60} value={label} onChange={e=>setLabel(e.target.value)} className="min-w-0 w-32 rounded border border-map-ink/30 bg-paper p-2"/>
        {(["主力?","登陆?","防线","断联"] as const).map(p=><button key={p} type="button" disabled={!!awaitingTarget} className="rounded border border-map-ink/30 px-2 py-2 disabled:opacity-40" onClick={()=>{setLabel(p);chooseTool("counter");}}>{p}</button>)}
        <label className="flex items-center gap-1"><input type="checkbox" checked={continuous} onChange={e=>setContinuous(e.target.checked)}/>连续标图</label>
        <select aria-label="已存标记" value={selectedMark} onChange={e=>{const m=marks.find(m=>m.id===e.target.value);setSelectedMark(e.target.value);if(m){setLabel(m.label);setSide(m.side);}chooseTool("select");}} className="max-w-40 rounded border border-map-ink/30 bg-paper p-2"><option value="">选择已有标记</option>{marks.map(m=><option key={m.id} value={m.id}>{MARK_LABELS[m.kind]} · {m.label||m.id}</option>)}</select>
        <button type="button" disabled={!selected||!!awaitingTarget} onClick={()=>chooseTool("move")} className="rounded border border-map-ink/30 px-2 py-2 disabled:opacity-40">移动标记</button>
        <button type="button" disabled={!selected||!!awaitingTarget} onClick={()=>{if(selected)onMarksChange(marks.map(m=>m.id===selected.id?{...m,label:label.trim().slice(0,60),side,updatedTurn:state.turn}:m));}} className="rounded border border-map-ink/30 px-2 py-2 disabled:opacity-40">修改标记</button>
        <button type="button" disabled={!selected||!!awaitingTarget} onClick={()=>{onMarksChange(marks.filter(m=>m.id!==selectedMark));setSelectedMark("");chooseTool("select");}} className="rounded border border-map-ink/30 px-2 py-2 disabled:opacity-40">删除标记</button>
        <button type="button" onClick={()=>chooseTool("select")} className="rounded border border-map-ink/30 px-2 py-2">退出标图</button>
        <p className="w-full">{awaitingTarget?"正在选择命令目标，标图暂时禁用。":editing?(tool==="move"?"点击地图设置标记的新位置。":start?"点击第二点完成。":TWO_POINT.has(tool as MapMarkKind)?"点击地图上的两个点。":"点击地图放置标记。"):"虚线标记为玩家判断，不会改变真实单位或下达命令。"}</p></>}
      </div>
      <div className="max-h-[72dvh] overflow-auto">
      <svg onClickCapture={mapClick} viewBox={art.viewBox} style={{width: `${zoom*100}%`, maxWidth: "none"}} className="h-auto" role="img" aria-label={`${campaign.title}地形要图`}>
        <defs>
          <pattern id="hill-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(42)">
            <line x1="0" y1="0" x2="0" y2="7" className="stroke-map-hill" strokeWidth="1.4" />
          </pattern>
          <pattern id="urban-blocks" width="16" height="12" patternUnits="userSpaceOnUse">
            <rect width="7" height="4" className="fill-map-ink/20" />
            <rect x="8" y="6" width="6" height="3" className="fill-map-ink/15" />
          </pattern>
        </defs>
        {Array.from({ length: Math.ceil(vw / 80) + 1 }, (_, i) => (
          <line key={`gx-${i}`} x1={i * 80} y1={0} x2={i * 80} y2={vh} className="stroke-map-grid/15" strokeWidth={1} />
        ))}
        {Array.from({ length: Math.ceil(vh / 80) + 1 }, (_, i) => (
          <line key={`gy-${i}`} x1={0} y1={i * 80} x2={vw} y2={i * 80} className="stroke-map-grid/15" strokeWidth={1} />
        ))}

        <g className="pointer-events-none">
          {(art.sea ?? []).map((s, i) => (
            <path key={`sea-${i}`} d={s.d} className="fill-map-river" />
          ))}
          {(art.urban ?? []).map((u, i) => (
            <g key={`urban-${i}`}>
              <path d={u.d} className="fill-map-town/85" />
              <path d={u.d} fill="url(#urban-blocks)" />
            </g>
          ))}
          {art.hills.map((h, i) => (
            <g key={`hill-${i}`}>
              <ellipse cx={h.cx} cy={h.cy} rx={h.rx} ry={h.ry} className="fill-map-hill/35" />
              <ellipse cx={h.cx} cy={h.cy} rx={h.rx} ry={h.ry} fill="url(#hill-hatch)" opacity={0.45} />
              <ellipse cx={h.cx} cy={h.cy - 4} rx={h.rx * 0.72} ry={h.ry * 0.55} className="fill-none stroke-map-hill/80" strokeWidth={1.2} />
            </g>
          ))}
          {campaign.nodes.map((n) => {
            if (art.urban?.length && n.terrain === "city") return null;
            const w = WASH[n.terrain];
            return <ellipse key={`wash-${n.id}`} cx={n.x} cy={n.y} rx={w.rx} ry={w.ry} className={w.fill} />;
          })}
          {(art.shore ?? []).map((s, i) => (
            <path key={`shore-${i}`} d={s.d} fill="none" className="stroke-bone/80" strokeWidth={3} strokeLinecap="round" />
          ))}
          {art.rivers.map((r, i) => (
            <g key={`river-${i}`}>
              <path d={r.d} fill="none" className="stroke-map-river/30" strokeWidth={r.width + 8} strokeLinecap="round" />
              <path d={r.d} fill="none" className="stroke-map-river" strokeWidth={r.width} strokeLinecap="round" />
            </g>
          ))}
          {campaign.edges.map((e, i) => {
            const a = nodeAt(e.from);
            const b = nodeAt(e.to);
            if (!a || !b) return null;
            if (e.kind === "rail") return null;
            if (e.kind === "river") {
              return (
                <line key={`edge-${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-map-river" strokeWidth={5} strokeLinecap="round" />
              );
            }
            if (e.kind === "trail") {
              if ((e.cost ?? 1) >= 2) {
                return (
                  <line
                    key={`edge-${i}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    className="stroke-map-hill/75"
                    strokeWidth={1.3}
                    strokeDasharray="2 4"
                    strokeLinecap="round"
                  >
                    <title>穿插小道（基础消耗 4 MP，泥泞/疲劳更慢）</title>
                  </line>
                );
              }
              return (
                <line
                  key={`edge-${i}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className="stroke-map-ink/45"
                  strokeWidth={1.6}
                  strokeDasharray="2 7"
                  strokeLinecap="round"
                >
                  <title>小路（基础消耗 2 MP）</title>
                </line>
              );
            }
            return (
              <g key={`edge-${i}`}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-map-ink/70" strokeWidth={7} strokeLinecap="round" />
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-map-plain" strokeWidth={3.5} strokeLinecap="round" />
              </g>
            );
          })}
          {art.rails.map((r, i) => (
            <g key={`railart-${i}`}>
              <path d={r.d} fill="none" className="stroke-bone" strokeWidth={7} strokeLinecap="square" />
              <path d={r.d} fill="none" className="stroke-map-ink/80" strokeWidth={2.2} />
            </g>
          ))}
          {(art.railLine ?? []).slice(0, -1).map((p, i) => {
            const q = art.railLine![i + 1]!;
            return <Rail key={`rline-${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} />;
          })}
          {campaign.edges.map((e, i) => {
            const a = nodeAt(e.from);
            const b = nodeAt(e.to);
            if (!a || !b || e.kind !== "rail") return null;
            return <Rail key={`ties-${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
          })}
          <rect x={8} y={8} width={vw - 16} height={vh - 16} className="fill-none stroke-map-ink/25" strokeWidth={1.2} />
        </g>

        {campaign.nodes.map((n) => {
          const sg = sight.get(n.id);
          const gun = showReports&&state.gunfireNodes.includes(n.id);
          const selected = selectedNodeId === n.id;
          const isLegal = legal.has(n.id);
          const hint = TERRAIN_HINT[n.terrain];
          return (
            <g key={n.id} className="cursor-pointer" onClick={() => onNode(n.id)}>
              <title>{`${n.name} · ${hint.label} · ${hint.note}${n.fort ? " · 工事(-1)" : ""}`}</title>
              <circle cx={n.x} cy={n.y} r={26} className="fill-transparent" />
              <NodeMark n={n} selected={selected} legal={isLegal} gun={gun} />
              {n.fort && (
                <path
                  d={`M ${n.x - 14} ${n.y + 12} l 4 -6 l 5 6 l 5 -6 l 5 6 l 5 -6 l 4 6`}
                  className="fill-none stroke-map-ink"
                  strokeWidth={1.2}
                />
              )}
              <text x={n.x} y={n.y + 20} textAnchor="middle" className="fill-map-ink stroke-paper text-xs font-sans" strokeWidth={4} paintOrder="stroke">
                {n.name}
              </text>
              {state.annotations?.[n.id] && <text x={n.x+16} y={n.y-10} className="fill-map-ink font-bold text-xs">※<title>{state.annotations[n.id]}</title></text>}
              {showReports && sg && (
                <g className="pointer-events-none" opacity={Math.max(.25,1-.18*Math.max(0,state.turn-sg.observedTurn))}>
                  <rect x={n.x - 7} y={n.y - 20} width={14} height={7} className="fill-seal" />
                  <text x={n.x} y={n.y - 36} textAnchor="middle" className="fill-seal stroke-paper text-xs" strokeWidth={4} paintOrder="stroke">
                    {sg.label} · {BAND_LABEL[sg.band]} · {CONF_LABEL[sg.confidence]} · {Math.max(0,state.turn-sg.observedTurn)}回合前
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {showReports && friends.map((t) => {
          const u = state.units[t.id]!;
          const node = nodeAt(u.lastKnownNode || u.location);
          if (!node) return null;
          const stack = stackedAt(u.lastKnownNode || u.location);
          const idx = stack.findIndex((x) => x.id === t.id);
          const ally = !u.controllable && isAllyTemplate(t);
          const sel = selectedUnitId === t.id;
          const dx = stack.length === 1 ? 0 : (idx % 2 === 0 ? -34 : 34) + (ally ? 6 : 0);
          const dy = 34 + Math.floor(idx / 2) * 20;
          return (
            <g key={t.id} className="cursor-pointer" onClick={() => (awaitingTarget ? onNode(u.lastKnownNode || u.location) : onUnit(t.id))}>
              <rect
                x={node.x + dx - 34}
                y={node.y + dy}
                width={68}
                height={18}
                rx={2}
                className={cn("stroke-map-ink", sel ? "fill-ink" : ally ? "fill-map-ink/75" : "fill-map-cn", (u.radioStatus!=="normal"||u.reportCoverage==="partial") && "opacity-60")}
                strokeWidth={1}
              />
              <text x={node.x + dx} y={node.y + dy + 13} textAnchor="middle" className="fill-bone text-xs">
                {u.shattered ? "溃·" : u.radioStatus==="silent" ? "无报·" : u.radioStatus==="delayed" ? "迟·" : u.reportCoverage==="partial"?"待核·":""}
                {t.short}·{Math.round(u.lastKnownStrength)}
              </text>
            </g>
          );
        })}
        {showReports&&history&&state.sightings.filter(s=>s.observedTurn<state.turn&&sight.get(s.nodeId)?.id!==s.id).slice(-60).map(s=>{const n=nodeAt(s.nodeId);return n?<g key={s.id} pointerEvents="none" opacity=".45"><circle cx={n.x} cy={n.y} r={27} fill="none" stroke="#a43f37" strokeDasharray="2 5"/><title>{s.label} · 第{s.observedTurn}回合观察</title></g>:null;})}
        {showMarks&&<MapMarks marks={marks} selected={selectedMark}/>}
        {showArrows&&showReports&&friends.map((t) => {
          const u = state.units[t.id]!;
          const o = u.currentOrder;
          const a = nodeAt(u.lastKnownNode || u.location);
          const b = o?.targetNode ? nodeAt(o.targetNode) : null;
          if (!o || !a || !b || a.id === b.id) return null;
          return <OrderArrow key={`cur-${t.id}`} from={a} to={b} kind="active" label={ORDER_LABEL[o.kind]} />;
        })}
        {showArrows&&showReports&&Object.entries(state.draftOrders).map(([id, d]) => {
          const u = state.units[id];
          if (!u) return null;
          const a = nodeAt(u.lastKnownNode || u.location);
          const b = d.targetNode ? nodeAt(d.targetNode) : null;
          if (!a || !b || a.id === b.id) return null;
          return <OrderArrow key={`draft-${id}`} from={a} to={b} kind="draft" label={ORDER_LABEL[d.kind]} />;
        })}
        {editing&&start&&<circle cx={start.x} cy={start.y} r={5} fill="#79612d" pointerEvents="none"/>}
        {art.notes.map((n, i) => (
          <text key={i} x={n.x} y={n.y} textAnchor="middle" className="fill-map-ink stroke-paper text-xs font-display" strokeWidth={3} paintOrder="stroke">
            {n.text}
          </text>
        ))}
        {(art.captions ?? []).map((c, i) => (
          <text
            key={`cap-${i}`}
            x={c.x}
            y={c.y}
            textAnchor="middle"
            className={cn("text-xs font-display", c.onWater ? "fill-bone stroke-map-river" : "fill-map-ink stroke-paper")}
            strokeWidth={3}
            paintOrder="stroke"
          >
            {c.text}
          </text>
        ))}
        {art.sheet && (
          <g className="pointer-events-none">
            <rect x={art.sheet.x} y={art.sheet.y} width={176} height={78} className="fill-paper stroke-map-ink" strokeWidth={1.2} />
            <text x={art.sheet.x + 78} y={art.sheet.y + 32} textAnchor="middle" className="fill-map-ink font-display text-sm">
              {art.sheet.title}
            </text>
            <text x={art.sheet.x + 78} y={art.sheet.y + 54} textAnchor="middle" className="fill-map-ink text-xs">
              {art.sheet.sub}
            </text>
            <line x1={art.sheet.x + 154} y1={art.sheet.y + 46} x2={art.sheet.x + 154} y2={art.sheet.y + 22} className="stroke-map-ink" strokeWidth={1.3} />
            <polygon
              points={`${art.sheet.x + 154},${art.sheet.y + 16} ${art.sheet.x + 149},${art.sheet.y + 26} ${art.sheet.x + 159},${art.sheet.y + 26}`}
              className="fill-map-ink"
            />
            <text x={art.sheet.x + 154} y={art.sheet.y + 62} textAnchor="middle" className="fill-map-ink text-xs">
              北
            </text>
          </g>
        )}
      </svg>
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t border-map-ink/15 bg-paper/90 px-3 py-1.5 text-xs text-map-ink">
        {legendItems(campaign).map((item) => (
          <Legend key={item.label} swatch={item.swatch} label={item.label} />
        ))}
      </ul>
      {awaitingTarget && (
        <p className="pointer-events-none absolute left-3 top-3 rounded-md bg-ink/85 px-2 py-1 font-mono text-xs text-paper">在图上点标出的地点</p>
      )}
    </div>
  );
}

function legendItems(campaign: CampaignDef) {
  const terrains = new Set(campaign.nodes.map((n) => n.terrain));
  const items: { swatch: string; label: string }[] = [];
  if (terrains.has("mountain") || terrains.has("pass")) items.push({ swatch: "bg-map-hill", label: "山地" });
  if (terrains.has("valley")) items.push({ swatch: "bg-map-valley", label: "谷地" });
  if (terrains.has("plain") || terrains.has("village")) items.push({ swatch: "bg-map-plain", label: "平原" });
  if (terrains.has("town") || terrains.has("city") || campaign.art.urban?.length) items.push({ swatch: "bg-map-town", label: campaign.art.urban?.length ? "市区" : "城镇" });
  if (campaign.art.sea?.length) items.push({ swatch: "bg-map-river", label: "江海" });
  else if (campaign.art.rivers.length || terrains.has("river")) items.push({ swatch: "bg-map-river", label: "河流" });
  items.push({ swatch: "bg-map-ink", label: "公路 / 铁路" });
  if (campaign.edges.some((e) => e.kind === "trail" && e.cost >= 2)) items.push({ swatch: "bg-map-hill/75", label: "慢速穿插小道" });
  items.push({ swatch: "bg-map-cn", label: "我军" }, { swatch: "bg-seal", label: "敌情" });
  return items;
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <li className="flex items-center gap-1">
      <span className={cn("size-2.5 shrink-0 ring-1 ring-map-ink/30", swatch)} />
      {label}
    </li>
  );
}

function NodeMark({ n, selected, legal, gun }: { n: MapNode; selected: boolean; legal: boolean; gun: boolean }) {
  const ring = cn(legal ? "stroke-seal" : selected ? "stroke-ink" : "stroke-map-ink", gun && "stroke-seal");
  const sw = n.hq || legal ? 2.6 : 1.4;
  if (n.terrain === "city") {
    return <rect x={n.x - 12} y={n.y - 12} width={24} height={24} className={cn("fill-map-town", ring)} strokeWidth={sw} />;
  }
  if (n.terrain === "town") {
    return <rect x={n.x - 9} y={n.y - 9} width={18} height={18} className={cn("fill-map-town", ring)} strokeWidth={sw} />;
  }
  if (n.terrain === "village") {
    return <circle cx={n.x} cy={n.y} r={6} className={cn("fill-map-town", ring)} strokeWidth={sw} />;
  }
  if (n.terrain === "mountain" || n.terrain === "pass") {
    const h = n.terrain === "mountain" ? 12 : 9;
    return (
      <polygon
        points={`${n.x},${n.y - h} ${n.x - h},${n.y + h * 0.75} ${n.x + h},${n.y + h * 0.75}`}
        className={cn("fill-map-hill", ring)}
        strokeWidth={sw}
      />
    );
  }
  if (n.terrain === "valley") {
    return (
      <polygon
        points={`${n.x},${n.y - 8} ${n.x + 8},${n.y} ${n.x},${n.y + 8} ${n.x - 8},${n.y}`}
        className={cn("fill-map-valley", ring)}
        strokeWidth={sw}
      />
    );
  }
  if (n.terrain === "river") {
    return <ellipse cx={n.x} cy={n.y} rx={9} ry={5} className={cn("fill-map-river", ring)} strokeWidth={sw} />;
  }
  if (n.terrain === "rail") {
    return <rect x={n.x - 6} y={n.y - 6} width={12} height={12} className={cn("fill-bone", ring)} strokeWidth={sw} />;
  }
  return <circle cx={n.x} cy={n.y} r={5} className={cn("fill-map-plain", ring)} strokeWidth={sw} />;
}

function OrderArrow({ from, to, kind, label }: { from: MapNode; to: MapNode; kind: "active" | "draft"; label: string }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const color = kind === "draft" ? "#305f91" : "#6b6353";
  const sw = kind === "draft" ? 2.4 : 1.4;
  return (
    <g pointerEvents="none">
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={color} strokeWidth={sw} strokeDasharray={kind === "draft" ? undefined : "5 3"} />
      <path d="M-9 -6 L0 0 L-9 6" transform={`translate(${to.x} ${to.y}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`} fill="none" stroke={color} strokeWidth={sw} />
      {kind === "draft" && <text x={mx} y={my - 6} textAnchor="middle" fontSize="12" fill={color} stroke="#eee9da" strokeWidth={3} paintOrder="stroke">{label}</text>}
    </g>
  );
}

function Rail({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const steps = Math.max(2, Math.floor(len / 16));
  const ties = [];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + dx * t;
    const y = y1 + dy * t;
    ties.push(
      <line key={i} x1={x - nx * 5} y1={y - ny * 5} x2={x + nx * 5} y2={y + ny * 5} className="stroke-map-ink/70" strokeWidth={1.3} />,
    );
  }
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-bone" strokeWidth={6} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-map-ink/75" strokeWidth={1.6} />
      {ties}
    </g>
  );
}
