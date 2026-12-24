import { create } from "zustand";
import "@/lib/game/campaigns";
import { getCampaign } from "@/lib/game/campaigns";
import { campaignPlan } from "@/lib/game/campaign-plan";
import { registerScenario, getScenarioSpec } from "@/lib/game/campaigns/catalog";
import { careerScenario,newCareer,completeChapter,advanceCareer } from "@/lib/game/career";
import type { ScenarioSpec } from "@/lib/game/workshop";
import {
  applyCrisisChoice,
  createGame,
  defaultDeployment,
  orderNeedsTarget,
  requestSitrep as askSitrep,
  requestContact as askContact,
  requestAllyCoordination as askAllyCoordination,
  replyCommanderCall as answerCall,
} from "@/lib/game/umpire";
import { isControllableUnit } from "@/lib/game/roster";
import { readSave, writeSave } from "@/lib/game/save";
import { MAX_MARKS, mapBounds, newMapMark, replaceMapMarks } from "@/lib/game/map-marks";
import type { CallResponse, MapMark, MapMarkKind, MapMarkSide, Deployment, DraftOrder, GameState, OrderKind, OrderStance, Phase, ReportTopic } from "@/lib/game/types";

interface Store {
  phase: Phase;
  campaignId: string | null;
  state: GameState | null;
  selectedUnitId: string | null;
  selectedNodeId: string | null;
  awaitingTarget: boolean;
  mobileTab: "map" | "wire";
  hydrated: boolean;
  deployDraft: Deployment | null;
  hydrate: () => void;
  persist: () => void;
  resume: () => void;
  startCampaign: (id: string) => void;
  startCustom: (spec:ScenarioSpec) => void;
  startCareer: (seed:number) => void;
  nextChapter: () => void;
  restartSameSeed: () => void;
  setCommanderNote: (note:string) => void;
  confirmBriefing: () => void;
  setDeployDraft: (d: Deployment) => void;
  confirmDeploy: (d: Deployment) => void;
  selectUnit: (id: string | null) => void;
  selectNode: (id: string | null) => void;
  setDraft: (unitId: string, kind: OrderKind, targetNode?: string) => void;
  setDraftStance: (unitId: string, stance: OrderStance) => void;
  holdRest: () => void;
  setAnnotation: (nodeId: string, note: string) => void;
  setMapMarks: (marks: MapMark[]) => void;
  togglePinned: (id: string) => void;
  focusNode: (id: string) => void;
  cancelAwaiting: () => void;
  requestSitrep: (nodeId: string) => void;
  requestContact: (unitId:string,topic?:ReportTopic)=>void;
  requestAllyCoordination: (unitId: string) => void;
  replyCommanderCall:(id:string,response:CallResponse)=>void;
  quickMarkNode: (nodeId: string, label: string, side?: MapMarkSide, kind?: MapMarkKind) => void;
  submitTurn: () => void;
  finishResolve: (next: GameState) => void;
  resolveCrisis: (choiceId: string) => void;
  backHome: () => void;
  setMobileTab: (t: "map" | "wire") => void;
}

function persistNow(p: Partial<Pick<Store, "phase" | "state" | "selectedUnitId" | "selectedNodeId" | "campaignId" | "deployDraft">> & { phase: Phase }) {
  writeSave({
    phase: p.phase,
    campaignId: p.campaignId ?? p.state?.campaignId ?? null,
    state: p.state ?? null,
    selectedUnitId: p.selectedUnitId ?? null,
    selectedNodeId: p.selectedNodeId ?? null,
    deployment: p.deployDraft ?? p.state?.deployment ?? null,
  });
}

export function pruneIncompleteDrafts(state: GameState): { state: GameState; changed: boolean } {
  const incomplete = Object.entries(state.draftOrders).filter(
    ([, d]) => orderNeedsTarget(d.kind) && !d.targetNode,
  );
  if (incomplete.length === 0) return { state, changed: false };
  const next = structuredClone(state);
  for (const [unitId] of incomplete) delete next.draftOrders[unitId];
  return { state: next, changed: true };
}

export const useGameStore = create<Store>((set, get) => ({
  phase: "home",
  campaignId: null,
  state: null,
  selectedUnitId: null,
  selectedNodeId: null,
  awaitingTarget: false,
  mobileTab: "map",
  hydrated: false,
  deployDraft: null,
  hydrate: () => {
    const saved = readSave();
    if (saved && saved.phase !== "home" && saved.campaignId) {
      const needsState = saved.phase === "command" || saved.phase === "resolving" || saved.phase === "crisis" || saved.phase === "debrief";
      if (needsState && !saved.state) {
        set({hydrated:true});return;
      }
      const state = saved.state ? pruneIncompleteDrafts(saved.state).state : saved.state;
      set({
        hydrated: true,
        phase: saved.phase === "resolving" ? "command" : saved.phase,
        campaignId: saved.campaignId,
        state,
        selectedUnitId: saved.selectedUnitId,
        selectedNodeId: saved.selectedNodeId,
        deployDraft: saved.deployment ?? state?.deployment ?? null,
        awaitingTarget: false,
      });
      return;
    }
    set({hydrated:true});
  },
  persist: () => {
    const s = get();
    persistNow(s);
  },
  resume: () => {
    const saved = readSave();
    if (!saved?.state || !saved.campaignId) return;
    const phase =
      saved.state.outcome
        ? "debrief"
        : saved.state.pendingCrisisId
          ? "crisis"
          : saved.phase === "home" || saved.phase === "resolving"
            ? "command"
            : saved.phase;
    const state = pruneIncompleteDrafts(saved.state).state;
    set({
      phase,
      campaignId: saved.campaignId,
      state,
      selectedUnitId: saved.selectedUnitId,
      selectedNodeId: saved.selectedNodeId,
      deployDraft: saved.deployment ?? state.deployment ?? null,
      awaitingTarget: false,
    });
  },
  setCommanderNote: (note) => {
    const s=get().state;
    if (!s || get().phase!=="command") return;
    const commanderNotes=(s.commanderNotes??[]).filter(n=>n.turn!==s.turn);
    if(note) commanderNotes.push({turn:s.turn,text:note.slice(0,2000)});
    const next={...s,commanderNotes};
    set({state:next});
    persistNow({...get(),state:next,phase:get().phase});
  },
  restartSameSeed: () => {
    const old=get().state;
    if (!old?.outcome) return;
    const state=createGame(old.campaignId,old.seed,structuredClone(old.deployment),Boolean(campaignPlan(getCampaign(old.campaignId))&&!old.campaignRuntime));
    if(old.career){state.career=structuredClone(old.career);if(old.career.chapter>0)state.dispatches.unshift({id:"career-letter",turn:1,source:"hq",from:"书记官",title:"前章来信",body:`前章档案已结。声望 ${old.career.reputation}，书记官信任 ${old.career.trust}。此前的记录将保留在生涯档案。`,confidence:"confirmed"});}
    const c=getCampaign(state.campaignId);
    const selectedUnitId=c.units.find(t=>isControllableUnit(state,c,t)&&state.units[t.id]?.alive)?.id??null;
    const phase:Phase=state.pendingCrisisId?"crisis":"command";
    set({state,phase,campaignId:c.id,selectedUnitId,selectedNodeId:selectedUnitId?state.units[selectedUnitId].lastKnownNode:null,deployDraft:state.deployment,awaitingTarget:false,mobileTab:"map"});
    persistNow({...get(),phase});
  },
  startCustom:(spec)=>{
    const id=registerScenario(spec);
    get().startCampaign(id);
  },
  startCareer:(seed)=>{
    const career=newCareer(seed);
    const id=registerScenario(careerScenario(career));
    const state=createGame(id,seed,defaultDeployment(getCampaign(id)));
    state.career=career;
    const first=Object.keys(state.units).find(k=>k.startsWith("cn-"))??null;
    set({phase:"command",state,campaignId:id,selectedUnitId:first,selectedNodeId:first?state.units[first].lastKnownNode:null,awaitingTarget:false,mobileTab:"map",deployDraft:state.deployment});
    persistNow({...get(),phase:"command"});
  },
  nextChapter:()=>{
    const old=get().state;if(!old?.outcome)return;
    const completed=completeChapter(old);if(!completed)return;
    const career=advanceCareer(completed);if(!career)return;
    const spec=careerScenario(career),id=registerScenario(spec);
    const state=createGame(id,spec.seed,defaultDeployment(getCampaign(id)));
    state.career=career;
    state.dispatches.unshift({id:"career-letter",turn:1,source:"hq",from:"书记官",title:"前章来信",body:`前章档案已结。声望 ${career.reputation}，书记官信任 ${career.trust}。此前的记录将保留在生涯档案。`,confidence:"confirmed"});
    const first=Object.keys(state.units).find(k=>k.startsWith("cn-"))??null;
    set({phase:"command",state,campaignId:id,selectedUnitId:first,selectedNodeId:first?state.units[first].lastKnownNode:null,awaitingTarget:false,mobileTab:"map",deployDraft:state.deployment});
    persistNow({...get(),phase:"command"});
  },
  startCampaign: (id) => {
    getCampaign(id);
    set({
      phase: "briefing",
      campaignId: id,
      state: null,
      selectedUnitId: null,
      selectedNodeId: null,
      awaitingTarget: false,
      deployDraft: defaultDeployment(getCampaign(id)),
    });
    persistNow({ phase: "briefing", campaignId: id, state: null, selectedUnitId: null, selectedNodeId: null, deployDraft: defaultDeployment(getCampaign(id)) });
  },
  confirmBriefing: () => {
    set({ phase: "deploy" });
    persistNow({ ...get(), phase: "deploy" });
  },
  setDeployDraft: (d) => {
    set({ deployDraft: d });
    persistNow({ ...get(), deployDraft: d, phase: "deploy" });
  },
  confirmDeploy: (d) => {
    const id = get().campaignId;
    if (!id) return;
    const state = createGame(id, getScenarioSpec(id)?.seed ?? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0), d);
    const c = getCampaign(id);
    const first = Object.keys(state.units).find((uid) => {
      const t = c.units.find((x) => x.id === uid);
      return t && isControllableUnit(state, c, t) && state.units[uid]?.alive;
    }) ?? null;
    const phase: Phase = state.pendingCrisisId ? "crisis" : "command";
    set({ phase, state, selectedUnitId: first, selectedNodeId: first ? state.units[first]?.lastKnownNode ?? null : null, deployDraft: d, mobileTab: "map" });
    persistNow({ phase, state, campaignId: id, selectedUnitId: first, selectedNodeId: first ? state.units[first]?.lastKnownNode ?? null : null, deployDraft: d });
  },
  selectUnit: (id) => {
    const st = get().state;
    const known = id && st ? st.units[id]?.lastKnownNode ?? null : get().selectedNodeId;
    if (st && get().phase === "command") {
      const pruned = pruneIncompleteDrafts(st);
      if (pruned.changed) {
        set({ state: pruned.state, selectedUnitId: id, selectedNodeId: id ? known : get().selectedNodeId, awaitingTarget: false });
        persistNow({ ...get(), state: pruned.state, selectedUnitId: id, selectedNodeId: id ? known : get().selectedNodeId, phase: get().phase });
        return;
      }
    }
    set({ selectedUnitId: id, selectedNodeId: id ? known : get().selectedNodeId, awaitingTarget: false });
  },
  selectNode: (id) => {
    const { awaitingTarget, selectedUnitId, state, phase } = get();
    if (phase === "command" && awaitingTarget && selectedUnitId && state && id) {
      if (!getCampaign(state.campaignId).nodes.some(n=>n.id===id)) return;
      const draft = state.draftOrders[selectedUnitId];
      if (draft) {
        const next = structuredClone(state) as GameState;
        next.draftOrders[selectedUnitId] = { ...draft, targetNode: id };
        set({ state: next, selectedNodeId: id, awaitingTarget: false });
        persistNow({ ...get(), state: next, selectedNodeId: id, phase: get().phase });
        return;
      }
    }
    set({ selectedNodeId: id });
  },
  setDraft: (unitId, kind, targetNode) => {
    const state = get().state;
    if (!state || get().phase !== "command") return;
    const c = getCampaign(state.campaignId);
    const tpl = c.units.find(t => t.id === unitId);
    if (!tpl || !isControllableUnit(state, c, tpl)) return;
    const needs = orderNeedsTarget(kind);
    const next = structuredClone(state) as GameState;
    for (const [otherId, d] of Object.entries(next.draftOrders)) {
      if (otherId !== unitId && orderNeedsTarget(d.kind) && !d.targetNode) delete next.draftOrders[otherId];
    }
    const loc = state.units[unitId]?.lastKnownNode;
    next.draftOrders[unitId] = { kind, targetNode: targetNode ?? (needs ? undefined : loc), text: "" } satisfies DraftOrder;
    set({ state: next, selectedUnitId: unitId, awaitingTarget: needs && !targetNode });
    persistNow({ ...get(), state: next, selectedUnitId: unitId, phase: get().phase });
  },
  setDraftStance: (unitId, stance) => {
    const state = get().state;
    if (!state || get().phase !== "command") return;
    const draft = state.draftOrders[unitId];
    if (!draft) return;
    const next = structuredClone(state) as GameState;
    next.draftOrders[unitId] = { ...draft, stance };
    set({ state: next });
    persistNow({ ...get(), state: next, phase: get().phase });
  },
  focusNode: (id) => set({ selectedNodeId: id }),
  togglePinned: (id) => {
    const state = get().state;
    if (!state || !state.dispatches.some(d=>d.id===id)) return;
    const pinned = state.pinnedDispatchIds ?? [];
    const next = {...state, pinnedDispatchIds: pinned.includes(id) ? pinned.filter(x=>x!==id) : [...pinned,id]};
    set({state: next});
    persistNow({...get(), state:next, phase:get().phase});
  },
  setMapMarks: (marks) => {
    const {state,phase,awaitingTarget}=get();
    if(!state||phase!=="command"||awaitingTarget)return;
    const next=replaceMapMarks(state,getCampaign(state.campaignId),marks);
    if(next===state)return;
    set({state:next});persistNow({...get(),state:next,phase});
  },
  setAnnotation: (nodeId, note) => {
    const state = get().state;
    if (!state || get().phase !== "command" || !getCampaign(state.campaignId).nodes.some(n => n.id === nodeId)) return;
    const annotations = { ...state.annotations };
    if (note) annotations[nodeId] = note.slice(0, 240);
    else delete annotations[nodeId];
    const next = { ...state, annotations };
    set({ state: next });
    persistNow({ ...get(), state: next, phase: get().phase });
  },
  holdRest: () => {
    const state = get().state;
    if (!state || get().phase !== "command") return;
    const c = getCampaign(state.campaignId);
    const next = structuredClone(state) as GameState;
    for (const t of c.units) {
      if (!isControllableUnit(next, c, t)) continue;
      const u = next.units[t.id];
      if (!(u?.lastKnownAlive??u?.alive) || next.draftOrders[t.id]) continue;
      next.draftOrders[t.id] = { kind: "hold", targetNode: u.lastKnownNode || u.location, text: "" };
    }
    set({ state: next });
    persistNow({ ...get(), state: next, phase: get().phase });
  },
  cancelAwaiting: () => {
    const { state, selectedUnitId, phase } = get();
    if (!state || phase !== "command") {
      set({ awaitingTarget: false });
      return;
    }
    const next = structuredClone(state) as GameState;
    if (selectedUnitId) delete next.draftOrders[selectedUnitId];
    const pruned = pruneIncompleteDrafts(next).state;
    set({ state: pruned, awaitingTarget: false });
    persistNow({ ...get(), state: pruned, phase: get().phase });
  },
  requestContact:(unitId,topic)=>{const {state,phase}=get();if(!state||phase!=="command")return;const next=askContact(state,unitId,topic);set({state:next});persistNow({...get(),state:next,phase});},
  requestAllyCoordination:(unitId)=>{const {state,phase}=get();if(!state||phase!=="command")return;const next=askAllyCoordination(state,unitId);set({state:next});persistNow({...get(),state:next,phase});},
  replyCommanderCall:(id,response)=>{const {state,phase}=get();if(!state||phase!=="command")return;const next=pruneIncompleteDrafts(answerCall(state,id,response)).state;set({state:next,awaitingTarget:false});persistNow({...get(),state:next,phase});},
  requestSitrep: (nodeId) => {
    const { state, phase } = get();
    if (!state || phase !== "command") return;
    const next = askSitrep(state, nodeId);
    set({ state: next, selectedNodeId: nodeId });
    persistNow({ ...get(), state: next, selectedNodeId: nodeId, phase });
  },
  quickMarkNode: (nodeId, label, side = "neutral", kind = "focus") => {
    const { state, phase, awaitingTarget } = get();
    if (!state || phase !== "command" || awaitingTarget) return;
    const c = getCampaign(state.campaignId);
    const node = c.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const marks = state.mapMarks ?? [];
    if (marks.length >= MAX_MARKS) return;
    const bounds = mapBounds(c);
    const a = {
      x: Math.min(bounds.x + bounds.w, node.x + 20),
      y: Math.min(bounds.y + bounds.h, node.y + 20),
    };
    const mark = newMapMark(kind, side, label, a, undefined, state.turn, marks);
    const next = replaceMapMarks(state, c, [...marks, mark]);
    if (next === state) return;
    set({ state: next, selectedNodeId: nodeId });
    persistNow({ ...get(), state: next, selectedNodeId: nodeId, phase });
  },
  submitTurn: () => {
    const { state, phase } = get();
    if (!state || state.outcome || phase !== "command" || get().awaitingTarget) return;
    if (Object.values(state.draftOrders).some(d => orderNeedsTarget(d.kind) && !d.targetNode)) return;
    set({ phase: "resolving" });
  },
  finishResolve: (next) => {
    const phase: Phase = next.outcome ? "debrief" : next.pendingCrisisId ? "crisis" : "command";
    set({ phase, state: next, awaitingTarget: false });
    persistNow({ ...get(), phase, state: next });
  },
  resolveCrisis: (choiceId) => {
    const { state } = get();
    if (!state) return;
    const next = applyCrisisChoice(state, choiceId);
    set({ phase: next.outcome ? "debrief" : "command", state: next });
    persistNow({ ...get(), phase: next.outcome ? "debrief" : "command", state: next });
  },
  backHome: () => {
    persistNow({ ...get(), phase: "home" });
    set({ phase: "home" });
  },
  setMobileTab: (t) => set({ mobileTab: t }),
}));
