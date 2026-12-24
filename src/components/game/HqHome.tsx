"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { CAMPAIGNS } from "@/lib/game/campaigns";
import { hasSave } from "@/lib/game/save";
import { Button } from "@/components/ui/button";
import { SaveManager } from "./SaveManager";
import { Workshop } from "./Workshop";
import { useGameStore } from "@/store/game-store";
import { cn } from "@/lib/utils";
import type { CampaignDef } from "@/lib/game/types";

const featured = CAMPAIGNS.find((c) => c.id === "blitz")!;
const drill = CAMPAIGNS.find((c) => c.id === "drill")!;
const war = CAMPAIGNS.filter((c) => c.era !== "civil" && c.id !== "blitz" && c.id !== "drill" && c.id !== "shanghai");
const pla = CAMPAIGNS.filter((c) => c.side === "pla");
const civil = CAMPAIGNS.filter((c) => c.era === "civil" && c.side !== "pla");

function CampaignRow({ c, onPick }: { c: CampaignDef; onPick: (id: string) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(c.id)}
        className={cn(
          "flex w-full min-h-11 items-start justify-between gap-3 rounded-lg border border-bone/15 bg-ink-3 px-4 py-4 text-left",
          "hover:border-bone/30 hover:bg-ink-2",
        )}
      >
        <span>
          <span className="block font-display text-lg">
            {c.title}
            <span className="ml-2 font-sans text-sm text-muted">{c.year}</span>
          </span>
          <span className="mt-1 block text-sm text-muted">{c.summary}</span>
        </span>
        <ChevronRight className="mt-1 size-4 shrink-0 text-muted" />
      </button>
    </li>
  );
}

export function HqHome() {
  const startCampaign = useGameStore((s) => s.startCampaign);
  const resume = useGameStore((s) => s.resume);
  const startCustom=useGameStore(s=>s.startCustom);
  const startCareer=useGameStore(s=>s.startCareer);
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(hasSave()), []);

  return (
    <main className="mx-auto min-h-dvh max-w-3xl bg-ink px-4 py-8 text-bone safe-pad-t safe-pad-b">
      <p className="font-mono text-xs tracking-widest text-muted">第一战区 · 图上作业</p>
      <h1 className="mt-3 font-display text-4xl leading-tight tracking-tight">兵棋参谋</h1>
      <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted">
        情况图不是沙盘。命令要走时间。电报一断，部队仍按已经收到的旧令行动。你看见的，往往不是主力。
      </p>

      {saved && (
        <Button variant="paper" size="md" className="mt-6 w-full sm:w-auto" onClick={resume}>
          继续未完战役
        </Button>
      )}

      <SaveManager onResume={resume} onChange={()=>setSaved(hasSave())}/>
      <section className="mt-5 rounded-xl border border-bone/20 bg-ink-2 p-5"><p className="font-mono text-xs text-muted">三章架空生涯</p><h2 className="mt-2 font-display text-2xl">雾中档案</h2><p className="mt-2 text-sm text-muted">三段连续章节，保留声望、书记官信任与个人记录。可从自动存档继续。</p><Button variant="paper" className="mt-4" onClick={()=>{if(!hasSave()||window.confirm("开始生涯将替换当前自动存档，请先备份。继续？"))startCareer((Date.now()>>>0)||1);}}>开始生涯</Button></section>
      <Workshop start={startCustom}/>
      <article className="mt-8 rounded-xl border border-seal/40 bg-ink-2 p-5">
        <p className="font-mono text-xs text-seal">闪击示例 · 指挥系统会失效</p>
        <h2 className="mt-2 font-display text-2xl">
          {featured.title}
          <span className="ml-2 text-base text-muted">{featured.year}</span>
        </h2>
        <p className="mt-1 text-sm text-muted">
          {featured.commander} · {featured.datesLabel}
        </p>
        <p className="mt-3 text-sm leading-relaxed">{featured.summary}</p>
        <Button variant="paper" size="md" className="mt-5 min-h-11 w-full sm:w-auto" onClick={() => startCampaign("blitz")}>
          进入豫中
          <ChevronRight className="size-4" />
        </Button>
      </article>

      <section className="mt-10">
        <h2 className="font-display text-xl">华野 · 打的是薄弱</h2>
        <p className="mt-2 text-sm text-muted">
          粟裕。驻地你看得见。谁会来援、谁会让路、谁的「即到」是真的，要到打响才清楚。集中、改口、信内线，都可能对，也都可能错。
        </p>
        <ul className="mt-4 grid gap-3">
          {pla.map((c) => (
            <CampaignRow key={c.id} c={c} onPick={startCampaign} />
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-xl">内战 · 看不见的主力</h2>
        <p className="mt-2 text-sm text-muted">四平两次、莱芜、孟良崮、苏中、豫东、徐蚌。民报、友军、「即到」的援军，都可能是假的。共军不在情况图上排队。</p>
        <ul className="mt-4 grid gap-3">
          {civil.map((c) => (
            <CampaignRow key={c.id} c={c} onPick={startCampaign} />
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-xl">抗战 · 时机与电报</h2>
        <p className="mt-2 text-sm text-muted">平型关、淞沪、台儿庄、长沙、衡阳。出击的速度，和电报还通不通，一样要命。</p>
        <ul className="mt-4 grid gap-3">
          {war.map((c) => (
            <CampaignRow key={c.id} c={c} onPick={startCampaign} />
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-xl">入门</h2>
        <ul className="mt-4 grid gap-3">
          <CampaignRow c={drill} onPick={startCampaign} />
        </ul>
      </section>

      <section className="mt-8"><h2 className="font-display text-lg">旧版兼容</h2><ul className="mt-3"><CampaignRow c={CAMPAIGNS.find(c=>c.id==="shanghai")!} onPick={startCampaign}/></ul></section>
      <p className="mt-10 text-xs leading-relaxed text-muted">
        离线可玩。装到主屏幕后，电报和存档都在本机。没有对战服务器。
      </p>
      <p className="mt-2 text-xs text-muted">
        <a className="underline underline-offset-4" href="/credits.txt" target="_blank" rel="noreferrer">
          制作与授权
        </a>{" · "}Created with Grok
      </p>
    </main>
  );
}
