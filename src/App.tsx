import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DAY, type Feel, type Light, type Plant, type Pot, SPECIES, SYMPTOMS, type Sit, type Symptom, check, dayGap, decodeSit, diagnose, encodeSit, isoDay, level, newPlant, nextCheck, showDay, sitPlan, skipDay, species, verdict, water } from "./care";
import { Landing } from "./Landing";
import type { World } from "./scene";
import { chime, click, pour } from "./sound";
import { putPlant, set, useStore } from "./store";
import { Copy, Dialog, Num, Pick, Seg, Swap, Tilt, type Toast, Toasts, calm, confetti } from "./ui";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
const pic = (m: string) => `/p/${m}.webp`;
const useNow = () => { const [n, s] = useState(Date.now()); useEffect(() => { const f = () => s(Date.now()); const i = setInterval(f, 60000); addEventListener("focus", f); return () => { clearInterval(i); removeEventListener("focus", f); }; }, []); return [n, () => s(Date.now())] as const; };
const useHash = () => { const [h, s] = useState(location.hash.slice(1)); useEffect(() => { const f = () => s(location.hash.slice(1)); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []); return h; };
const short = (p: Plant, now: number) => { const v = verdict(p, now); return v.kind === "wait" ? `Wait ${days(v.days)}` : v.kind === "check" ? "Check today" : "Water now"; };

export function App() {
  const st = useStore(); const hash = useHash(); const [now, tick] = useNow(); const canvas = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null); const [flat, setFlat] = useState(false); const [loading, setLoading] = useState(true);
  const [dlg, setDlg] = useState<null | "add" | "sit" | "sick" | "more" | "install">(null); const [toast, setToast] = useState<Toast | null>(null); const say = useCallback((text: string, undo?: () => void) => setToast({ id: Date.now(), text, undo }), []);
  useEffect(() => {
    let w: World | null = null, gone = false;
    import("./scene").then(({ World }) => { if (gone) return; try { w = new World(canvas.current!); w.onLoading = setLoading; setWorld(w); (window as unknown as { __w: World }).__w = w; } catch { setFlat(true); setLoading(false); } }).catch(() => { setFlat(true); setLoading(false); });
    return () => { gone = true; w?.destroy(); };
  }, []);
  const sit = useMemo(() => (hash.startsWith("sit=") ? decodeSit(hash.slice(4)) : null), [hash]);
  const badSit = hash.startsWith("sit=") && !sit; const plant = st.plants.find((p) => p.id === st.current) ?? st.plants[0] ?? null;
  const page = sit || badSit ? "sit" : hash === "how" || !plant ? "film" : "home";
  useEffect(() => { scrollTo(0, 0); world?.snap(); document.documentElement.dataset.page = page; }, [page]);
  const go = (h: string) => { if (location.hash.slice(1) === h) return; if (h) location.hash = h; else { history.pushState(null, "", location.pathname); dispatchEvent(new HashChangeEvent("hashchange")); } };
  const sample = () => { const old = st.plants.find((p) => p.sample); if (!old) { const p = newPlant({ name: "Sample philodendron", species: "philodendron", light: "medium", pot: "medium", daysAgo: 5, sample: true }); set((s) => ({ plants: [...s.plants, p], current: p.id })); } else set({ current: old.id }); go(""); tick(); };
  const model = plant ? species(plant.species).model : "heart";
  return (
    <>
      <canvas ref={canvas} className="stage" aria-hidden="true" hidden={flat} />
      {flat && <img className="stage flat" src={pic(page === "home" ? model : "heart")} alt="" />}
      <div className="veil" aria-hidden="true" />
      <header className="bar">
        <a className="logo" href="#" onClick={(e) => { e.preventDefault(); go(""); }}>Loam</a>
        <nav>{page === "home" && <button className="quiet" onClick={() => go("how")}>How it works</button>}{page === "film" && plant && <button className="quiet" onClick={() => go("")}>My plants</button>}
          <button className="quiet" aria-pressed={st.sound} onClick={() => { set({ sound: !st.sound }); if (!st.sound) click(); }}><Swap k={String(st.sound)}>{st.sound ? "Sound on" : "Sound off"}</Swap></button></nav>
      </header>
      {loading && page !== "sit" && <p className="loading" role="status"><span>Growing the plant…</span></p>}
      {page === "film" && <Landing world={world} add={() => setDlg("add")} sample={sample} has={!!plant} />}
      {page === "home" && plant && <Home key={plant.id} p={plant} all={st.plants} now={now} tick={tick} world={world} say={say} open={setDlg} />}
      {page === "sit" && (sit ? <Sitter s={sit} world={world} /> : <main className="sit"><h1>This link is broken.</h1><p className="lead">Part of it may have been cut off when it was copied. Ask for it to be sent again.</p></main>)}
      {page === "home" && <Plus open={setDlg} />}
      {dlg === "add" && <Add onClose={() => setDlg(null)} done={(p) => { set((s) => ({ plants: [...s.plants, p], current: p.id })); go(""); tick(); say(`${p.name} is on the shelf.`); chime(); }} />}
      {dlg === "sit" && <Away plants={st.plants} onClose={() => setDlg(null)} />}
      {dlg === "sick" && plant && <Sick p={plant} onClose={() => setDlg(null)} />}
      {dlg === "more" && plant && <More p={plant} now={now} onClose={() => setDlg(null)} say={say} />}
      {dlg === "install" && <Install onClose={() => setDlg(null)} />}
      <Toasts t={toast} clear={() => setToast(null)} />
    </>
  );
}

type Open = (d: "add" | "sit" | "sick" | "more" | "install") => void;
function Home({ p, all, now, tick, world, say, open }: { p: Plant; all: Plant[]; now: number; tick: () => void; world: World | null; say: (t: string, u?: () => void) => void; open: Open }) {
  const s = species(p.species), v = verdict(p, now); const [step, setStep] = useState<"rest" | "feel">("rest"); const [cut, setCut] = useState(false); const [done, setDone] = useState(false); const [note, setNote] = useState("");
  const [amt, setAmt] = useState(0); const amount = useRef(0); const hold = useRef({ on: false, auto: false, raf: 0, t0: 0 }); const top = useRef<HTMLDivElement>(null), low = useRef<HTMLDivElement>(null); const lv = level(p, now); const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { world?.show(s.model); const i = all.findIndex((x) => x.id === p.id); const n = all[(i + 1) % all.length]; if (n && n.id !== p.id) world?.preload(species(n.species).model); }, [world, s.model]);
  useEffect(() => { const a = world?.label(top.current!, "top"), b = world?.label(low.current!, "low"); return () => { a?.(); b?.(); world?.pour(false); }; }, [world]);
  useEffect(() => {
    const f = () => { if (!world) return; const w = innerWidth >= 900, sp = world.spec, rim = sp?.rim ?? 0.4, wd = sp?.width ?? 0.5; const far = Math.max(w ? 3.15 : 3.95, wd * (w ? 4.9 : 5.4));
      world.look(cut ? { az: 0.1, el: 0.09, dist: (w ? 1.55 : 2.0) + rim * 1.6, ty: rim * 0.66, sx: w ? 0.21 : 0, sy: w ? 0.02 : innerHeight < 720 ? -0.29 : -0.24 } : { az: 0.36, el: 0.12, dist: far, ty: 0.47, sx: w ? 0.19 : 0, sy: w ? 0.02 : -0.245 }); };
    f(); const t = setTimeout(f, 700); addEventListener("resize", f); return () => { clearTimeout(t); removeEventListener("resize", f); };
  }, [world, cut, s.model]);
  useEffect(() => { world?.set({ level: Math.max(lv, amt), cut: cut ? 1 : 0, droop: v.kind === "water" ? 0.5 * (1 - amt) : lv < 0.05 && p.anchor.from !== "guess" ? 0.28 : 0 }); }, [world, lv, cut, v.kind, amt, p.anchor.from]);

  const finish = () => {
    const before = p, at = Date.now(); hold.current.on = false; pour(false); world?.pour(false); putPlant(water(p, at)); tick(); amount.current = 0; setAmt(0); setDone(true); setNote("Watered. Empty the saucer in 15 minutes so the roots aren’t sitting in it."); chime(); head.current?.focus();
    say(`${p.name} watered.`, () => { putPlant(before); setDone(false); setNote(""); tick(); }); setTimeout(() => setDone(false), 2600);
  };
  const run = (t: number) => { const h = hold.current; const dt = Math.min(0.25, Math.max(0, t - h.t0) / 1000); h.t0 = t; if (h.on || h.auto) { amount.current = Math.min(1, amount.current + dt / 3); setAmt(amount.current); if (amount.current >= 1) { h.auto = false; finish(); return; } h.raf = requestAnimationFrame(run); } };
  const start = (auto: boolean) => { const h = hold.current; if (h.on || h.auto) return; h.on = !auto; h.auto = auto; h.t0 = performance.now(); setNote(""); pour(true); world?.pour(true); h.raf = requestAnimationFrame(run); };
  const down = useRef(0); const stop = () => { const h = hold.current; if (!h.on) return; h.on = false; if (performance.now() - down.current < 320) { h.auto = true; h.raf = requestAnimationFrame(run); } else { pour(false); world?.pour(false); } };
  useEffect(() => { const u = () => stop(); addEventListener("pointerup", u); addEventListener("pointercancel", u); return () => { removeEventListener("pointerup", u); removeEventListener("pointercancel", u); cancelAnimationFrame(hold.current.raf); pour(false); }; }, []);

  const felt = (f: Feel) => {
    const at = Date.now(), n = check(p, f, at), old = p; putPlant(n); tick(); setStep("rest"); click(); const w = verdict(n, at), d = w.kind === "wait" ? w.days : 0; head.current?.focus();
    const gap = Math.round(n.dryDays) - Math.round(p.dryDays);
    setNote(f === "dry" ? (gap ? `Learned: ${p.name} dries in about ${days(Math.round(n.dryDays))}, not ${Math.round(p.dryDays)}.` : "") : f === "damp" ? `Good thing you checked. Look again in ${days(d)}.` : `Still soaked. Leave it alone for ${days(d)}.${gap > 0 ? ` Loam now expects it to dry in about ${days(Math.round(n.dryDays))}.` : ""}`);
    say("Check saved.", () => { putPlant(old); setNote(""); tick(); });
    if (f === "dry" && gap && !p.sample) set((s) => { if (!s.party) { confetti(); chime(); } return { party: true }; });
  };
  const why = v.kind === "water" ? "You checked, and it’s dry. Water slowly until it runs out of the bottom."
    : v.kind === "check" ? (p.anchor.from === "guess" ? "Nobody has checked this one yet, so start by feeling the soil." : v.late ? `This was due ${days(v.late)} ago. Feel the soil before you water.` : "It should be nearly dry by now. Feel the soil before you water.")
    : p.anchor.from === "water" ? (lv > 0.55 ? "The roots still have plenty of water. More now would do harm." : "It’s drying nicely. The bottom of the pot is still damp.")
    : "You felt damp soil last time, so it can wait.";
  const next = nextCheck(p);
  return (
    <main className="home">
      <div className="tags" data-on={cut && step === "rest"} aria-hidden="true"><div ref={top}><span><Swap k={lv > 0.9 ? "w" : "d"}>{lv > 0.9 ? "Wet to the top" : "Dry on top"}</Swap></span></div><div ref={low}><span><Swap k={lv > 0.5 ? 2 : lv > 0.12 ? 1 : 0}>{lv > 0.5 ? "Wet" : lv > 0.12 ? "Damp" : "Dry"}</Swap></span></div></div>
      <section className="panel" aria-label={p.name}>
        <button className="who" onClick={() => open("more")}><b>{p.name}</b><span>{p.sample ? "Example" : s.name.toLowerCase() === p.name.toLowerCase() ? "Details" : s.name}</span></button>
        {step === "rest" ? <>
          <h1 ref={head} tabIndex={-1} aria-live="polite">{done ? <span className="did"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" /><path d="m12 20.5 5.6 5.6L28.5 15" /></svg>Watered</span> : v.kind === "wait" ? <>Wait <Num n={v.days} /> {v.days === 1 ? "day" : "days"}</> : <Swap k={v.kind}>{v.kind === "check" ? "Check the soil" : "Water it now"}</Swap>}</h1>
          <p className="lead why">{note && !(v.kind === "water") ? note : note ? note + " Water it slowly until it runs out of the bottom." : why}</p>
          <div className="row">
            {v.kind === "water"
              ? <button className="btn sun hold" style={{ "--p": amt } as React.CSSProperties} onPointerDown={(e) => { if (e.button) return; down.current = performance.now(); start(false); }} onClick={(e) => { if (e.detail === 0) start(true); }} onContextMenu={(e) => e.preventDefault()}><i aria-hidden="true" /><span>{amt > 0 ? "Pouring…" : "Hold to water"}</span></button>
              : <button className={"btn " + (v.kind === "check" ? "sun" : "")} onClick={() => { setStep("feel"); setCut(false); click(); }}>{v.kind === "check" ? "Check now" : "Check early"}</button>}
            <button className="btn ghost" aria-pressed={cut} onClick={() => { setCut(!cut); click(); }}><Swap k={String(cut)}>{cut ? "Close the pot" : "See inside the pot"}</Swap></button>
          </div>
          <Dry p={p} now={now} next={next} />
          <div className="row small"><button className="link" onClick={() => open("sick")}>Something looks wrong</button>{v.kind === "wait" && <button className="link" onClick={() => ics(p)}>Add to calendar</button>}{p.sample && <button className="link" onClick={() => { putPlant(skipDay(p)); setNote(""); tick(); click(); }}>Skip ahead a day</button>}</div>
        </> : <div className="feel">
          <h1 ref={head}>What do you feel?</h1><p className="lead">{s.deep ? "Push a wooden skewer all the way to the bottom of the pot, then pull it out and look at it." : "Push your finger two inches into the soil, about to the second knuckle."}</p>
          <div className="feels">{([["dry", "Dry", s.deep ? "The skewer comes out clean" : "Crumbly, nothing sticks"], ["damp", "Damp", s.deep ? "A little soil sticks" : "Cool, some soil sticks"], ["wet", "Wet", s.deep ? "Dark and muddy" : "Soggy or muddy"]] as const).map(([k, t, d]) => <button key={k} className={"f " + k} onClick={() => felt(k)}><b>{t}</b><span>{d}</span></button>)}</div>
          <button className="link" onClick={() => setStep("rest")}>Not now</button></div>}
      </section>
      <Shelf all={all} cur={p.id} now={now} add={() => open("add")} />
    </main>
  );
}

function Dry({ p, now, next }: { p: Plant; now: number; next: number }) {
  if (p.anchor.level === 0) return null; const total = Math.max(1, dayGap(p.anchor.at, next)), at = Math.min(total, dayGap(p.anchor.at, now));
  return <div className="dryline"><div className="track" aria-hidden="true"><i style={{ transform: `scaleX(${at / total})` }} /></div><p><span>{p.anchor.from === "water" ? "Watered" : "Checked"} {at === 0 ? "today" : `${days(at)} ago`}</span><span>{next < now && dayGap(next, now) > 0 ? "Was due" : "Check"} {new Date(next).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span></p></div>;
}

function Shelf({ all, cur, now, add }: { all: Plant[]; cur: string; now: number; add: () => void }) {
  const ref = useRef<HTMLUListElement>(null); useEffect(() => { ref.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "center", behavior: calm() ? "auto" : "smooth" }); }, [cur]);
  const order = [...all].sort((a, b) => { const r = (p: Plant) => { const v = verdict(p, now); return v.kind === "water" ? -2000 : v.kind === "check" ? -1000 - v.late : v.days; }; return r(a) - r(b); });
  return <nav className="shelf" aria-label="Your plants"><ul ref={ref}>{order.map((p) => { const v = verdict(p, now); return <li key={p.id}><button aria-current={p.id === cur} onClick={() => { set({ current: p.id }); click(); }}><Tilt><img src={pic(species(p.species).model)} alt="" width="160" height="200" /></Tilt><b>{p.name}</b><span className={v.kind === "wait" ? "" : "due"}>{short(p, now)}</span></button></li>; })}<li><button className="new" onClick={add}><Tilt><i aria-hidden="true" /></Tilt><b>Add a plant</b><span>New</span></button></li></ul></nav>;
}

function Plus({ open }: { open: Open }) {
  const [on, setOn] = useState(false); const ref = useRef<HTMLDivElement>(null); const pick = (d: Parameters<Open>[0]) => { setOn(false); open(d); click(); };
  useEffect(() => { if (!on) return; const f = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOn(false); }, k = (e: KeyboardEvent) => { if (e.key === "Escape") setOn(false); }; addEventListener("pointerdown", f); addEventListener("keydown", k); return () => { removeEventListener("pointerdown", f); removeEventListener("keydown", k); }; }, [on]);
  return <div className={"plus" + (on ? " on" : "")} ref={ref}>
    <svg width="0" height="0" aria-hidden="true"><filter id="goo"><feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b" /><feColorMatrix in="b" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 20 -9" result="g" /><feBlend in="SourceGraphic" in2="g" /></filter></svg>
    <div className="goo" aria-hidden="true"><i /><i /><i /><i /></div>
    <div className="acts" id="acts" inert={!on}><button onClick={() => pick("add")}>Add a plant</button><button onClick={() => pick("sit")}>Going away</button><button onClick={() => pick("install")}>Install the app</button></div>
    <button className="main" aria-expanded={on} aria-controls="acts" aria-label={on ? "Close menu" : "More actions"} onClick={() => { setOn(!on); click(); }}><i aria-hidden="true" /></button></div>;
}

function Add({ onClose, done }: { onClose: () => void; done: (p: Plant) => void }) {
  const [sp, setSp] = useState<string | null>(null); const [name, setName] = useState(""); const [light, setLight] = useState<Light>("medium"); const [pot, setPot] = useState<Pot>("medium"); const [ago, setAgo] = useState("today"); const [err, setErr] = useState(""); const [shake, setShake] = useState(0); const [gone, setGone] = useState(false); const input = useRef<HTMLInputElement>(null); const typed = useRef(false);
  const choose = (id: string) => { setSp(id); setErr(""); click(); if (!typed.current) setName(id === "other" ? "" : species(id).name); };
  const clear = () => { setGone(true); setTimeout(() => { setName(""); typed.current = true; setGone(false); input.current?.focus(); }, calm() ? 0 : 240); };
  return <Dialog title="Add a plant" onClose={onClose}>{(close) => <form noValidate onSubmit={(e) => { e.preventDefault(); if (!sp || !name.trim()) { setErr(!sp ? "Pick the closest plant first." : "Give it a name."); setShake(shake + 1); if (sp) input.current?.focus(); return; } done(newPlant({ name, species: sp, light, pot, daysAgo: ago === "?" ? null : ago === "today" ? 0 : Number(ago) })); close(); }}>
    <fieldset className="field"><legend className="lbl">What is it?</legend><div className="grid">{SPECIES.map((s) => <label key={s.id} className="card"><input type="radio" name="species" checked={sp === s.id} onChange={() => choose(s.id)} /><Tilt><img src={pic(s.model)} alt="" loading="lazy" width="160" height="200" /></Tilt><span>{s.name}</span></label>)}</div>{sp && <p className="hint"><Swap k={sp}>{species(sp).note}</Swap></p>}</fieldset>
    <div className="field"><label className="lbl" htmlFor="nm">Name</label><div className={"input" + (gone ? " gone" : "")}><input ref={input} id="nm" value={name} maxLength={40} autoComplete="off" placeholder="Kitchen fern" aria-invalid={!!err && !!sp} aria-describedby="er" onChange={(e) => { typed.current = true; setName(e.target.value); setErr(""); }} />{name && <button type="button" className="quiet" onClick={clear}>Clear</button>}</div></div>
    <Seg label="Light" value={light} onChange={setLight} options={[{ v: "low", t: "Low", d: "Far from a window, or the window faces a wall." }, { v: "medium", t: "Medium", d: "Bright room, no sun on the leaves." }, { v: "bright", t: "Bright", d: "Right by a sunny window." }]} />
    <Seg label="Pot width" value={pot} onChange={setPot} options={[{ v: "small", t: "Small", d: "Under 5 inches across. Dries fast." }, { v: "medium", t: "Medium", d: "5 to 9 inches across." }, { v: "large", t: "Large", d: "Over 9 inches across. Stays wet longer." }]} />
    <Pick label="Last watered" value={ago} onChange={setAgo} options={[{ v: "today", t: "Today" }, { v: "1", t: "Yesterday" }, { v: "3", t: "About 3 days ago" }, { v: "7", t: "About a week ago" }, { v: "14", t: "About 2 weeks ago" }, { v: "?", t: "Not sure" }]} />
    <p id="er" className="err" role="alert">{err && <span key={shake}>{err}</span>}</p><button className="btn sun wide">Add to my shelf</button></form>}</Dialog>;
}

function Sick({ p, onClose }: { p: Plant; onClose: () => void }) {
  const [s, setS] = useState<Symptom | null>(null); const [w, setW] = useState<"dry" | "wet" | null>(null); const r = s && w ? diagnose(s, w) : null; const res = useRef<HTMLDivElement>(null); useEffect(() => { if (r) res.current?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" }); }, [s, w]);
  return <Dialog title={`What’s wrong with ${p.name}?`} onClose={onClose}>{() => <>
    <fieldset className="field"><legend className="lbl">What do you see?</legend><div className="opts">{SYMPTOMS.map((x) => <label key={x.id}><input type="radio" name="sym" checked={s === x.id} onChange={() => { setS(x.id); click(); }} /><span>{x.name}</span></label>)}</div></fieldset>
    {s && <fieldset className="field rise-in"><legend className="lbl">How is the soil two inches down?</legend><div className="opts two">{(["dry", "wet"] as const).map((x) => <label key={x}><input type="radio" name="soil" checked={w === x} onChange={() => { setW(x); click(); }} /><span>{x === "dry" ? "Dry" : "Damp or wet"}</span></label>)}</div></fieldset>}
    <div ref={res} aria-live="polite">{r && <div className="answer rise-in" key={s! + w}><h3>{r.cause}</h3><ol>{r.steps.map((t) => <li key={t}>{t}</li>)}</ol><p className="fine">General houseplant advice, not a diagnosis. If it keeps getting worse, take a photo to a local garden center.</p></div>}</div></>}</Dialog>;
}

function More({ p, now, onClose, say }: { p: Plant; now: number; onClose: () => void; say: (t: string, u?: () => void) => void }) {
  const s = species(p.species); const [name, setName] = useState(p.name); const save = () => { const n = name.trim(); if (n && n !== p.name) putPlant({ ...p, name: n }); else setName(p.name); };
  const word = { water: "Watered", dry: "Checked, dry", damp: "Checked, damp", wet: "Checked, wet" };
  return <Dialog title={p.name} onClose={() => { save(); onClose(); }}>{(close) => <>
    <p className="big">Dries in about <strong><Num n={Math.round(p.dryDays)} /> {Math.round(p.dryDays) === 1 ? "day" : "days"}</strong></p><p className="lead">{p.learned ? `Learned from ${p.learned} dry check${p.learned === 1 ? "" : "s"}.` : "This is a starting guess. It gets better each time you find the soil dry."}</p>
    <dl className="facts"><div><dt>Good to know</dt><dd>{s.note}</dd></div><div><dt>Cats and dogs</dt><dd>{s.pets === null ? "Unknown. Look the plant up before a pet can reach it." : s.pets ? "Listed as non-toxic." : "Harmful if chewed. Keep it out of reach."}</dd></div></dl>
    <div className="field"><label className="lbl" htmlFor="rn">Name</label><div className="input"><input id="rn" value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></div></div>
    <Seg label="Light" value={p.light} onChange={(light) => putPlant({ ...p, light, dryDays: p.learned ? p.dryDays : newPlant({ ...p, light, daysAgo: 0 }).dryDays })} options={[{ v: "low", t: "Low" }, { v: "medium", t: "Medium" }, { v: "bright", t: "Bright" }]} />
    <h3 className="lbl">History</h3>{p.log.length ? <ul className="stack">{p.log.slice(0, 12).map((e, i) => { const d = dayGap(e.at, now); return <li key={e.at + e.kind + i}><b>{word[e.kind]}</b><span>{d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`}</span></li>; })}</ul> : <p className="lead">Nothing yet. Your first check will show up here.</p>}
    <button className="link danger" onClick={() => { let at = 0; set((x) => { at = x.plants.findIndex((q) => q.id === p.id); return { plants: x.plants.filter((q) => q.id !== p.id) }; }); say(`${p.name} removed.`, () => set((x) => ({ plants: [...x.plants.slice(0, at), p, ...x.plants.slice(at)], current: p.id }))); close(); }}>Remove this plant</button></>}</Dialog>;
}

function Away({ plants, onClose }: { plants: Plant[]; onClose: () => void }) {
  const [a, setA] = useState(isoDay(Date.now() + DAY)); const [b, setB] = useState(isoDay(Date.now() + 8 * DAY)); const real = plants.filter((p) => !p.sample).length ? plants.filter((p) => !p.sample) : plants; const bad = !a || !b || b < a;
  const url = bad ? "" : `${location.origin}/#sit=${encodeSit(real, a, b)}`; const plan = bad ? [] : sitPlan({ v: 1, ...{ from: a, to: b }, p: decodeSit(encodeSit(real, a, b))!.p }); const share = typeof navigator.share === "function";
  return <Dialog title="Going away?" onClose={onClose}>{() => <><p className="lead">Send this link to whoever is looking after your plants. It tells them which pots to check and when. They don’t need an account.</p>
    <div className="dates"><div className="field"><label className="lbl" htmlFor="d1">Leaving</label><div className="input"><input id="d1" type="date" value={a} onChange={(e) => setA(e.target.value)} /></div></div><div className="field"><label className="lbl" htmlFor="d2">Back</label><div className="input"><input id="d2" type="date" value={b} onChange={(e) => setB(e.target.value)} /></div></div></div>
    {bad ? <p className="err" role="alert"><span>The day you’re back has to be after the day you leave.</span></p> : <><p className="hint">{plan.length ? `${days(plan.length)} with something to check, for ${real.length} plant${real.length === 1 ? "" : "s"}.` : "Nothing should need checking while you’re gone."}</p><div className="input url"><input readOnly value={url} aria-label="Sitter link" onFocus={(e) => e.target.select()} /></div><div className="row"><Copy text={url} />{share && <button className="btn ghost" onClick={() => navigator.share({ title: "Plant sitting", url }).catch(() => {})}>Share</button>}<a className="link" href={url} target="_blank" rel="noreferrer">See what they’ll see</a></div><p className="fine">The link holds a copy of your plant names and dates. Anyone with it can read them.</p></>}</>}</Dialog>;
}

function Sitter({ s, world }: { s: Sit; world: World | null }) {
  const plan = useMemo(() => sitPlan(s), [s]); const key = "loam.sit." + s.from + s.to + s.p.map((p) => p.n).join(); const [ok, setOk] = useState<string[]>(() => { try { const v = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }); const today = isoDay(Date.now());
  useEffect(() => { const m = s.p[0]; if (m) world?.show(species(m.s).model); const w = innerWidth >= 900; world?.set({ cut: 0, droop: 0 }); world?.look({ az: 0.4, el: 0.12, dist: 3.7, ty: 0.46, sx: w ? 0.23 : 0, sy: w ? 0 : -0.28 }); }, [world, s]);
  const flip = (id: string) => { const n = ok.includes(id) ? ok.filter((x) => x !== id) : [...ok, id]; setOk(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* private mode */ } if (!ok.includes(id)) { if (n.length === plan.reduce((a, d) => a + d.plants.length, 0)) { chime(); confetti(); } else click(); } };
  return <main className="sit"><h1>Thanks for watching the plants.</h1><p className="lead">{showDay(s.from)} to {showDay(s.to)}. On each day below, push a finger two inches into the soil. If it’s dry, water until it runs out of the bottom. If it’s damp, leave it alone.</p>
    {plan.length === 0 && <p className="big">Nothing should need water while they’re gone.</p>}
    {plan.map((d) => <section key={d.day}><h2>{showDay(d.day)}{d.day === today && <em>Today</em>}</h2><ul>{d.plants.map((p, i) => { const id = d.day + i + p.n; return <li key={id}><label className="tickbox"><input type="checkbox" checked={ok.includes(id)} onChange={() => flip(id)} /><i aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m3 8.5 3.4 3.4L13 5" /></svg></i><img src={pic(species(p.s).model)} alt="" width="56" height="70" /><span><b>{p.n}</b>{species(p.s).name.toLowerCase() === p.n.toLowerCase() ? "Check the soil first" : species(p.s).name}{species(p.s).deep ? ". Only water if it’s dry to the bottom." : ""}</span></label></li>; })}</ul></section>)}
    <p className="fine">Ticks are saved on this device only.</p></main>;
}

type Prompt = Event & { prompt: () => Promise<void> }; let prompt: Prompt | null = null; addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); prompt = e as Prompt; });
function Install({ onClose }: { onClose: () => void }) {
  const ua = navigator.userAgent, ios = /iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), mac = /Mac/.test(ua) && !ios, saf = /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua);
  return <Dialog title="Install the app" onClose={onClose}>{(close) => <><p className="lead">Loam opens in its own window, like any other app, and keeps working without internet once it has loaded.</p>
    {prompt ? <button className="btn sun" onClick={() => { void prompt!.prompt(); prompt = null; close(); }}>Install Loam</button> : <ol className="steps">{ios ? <><li>Tap the Share button in Safari.</li><li>Tap Add to Home Screen.</li><li>Tap Add.</li></> : mac && saf ? <><li>Open the File menu at the top of the screen.</li><li>Click Add to Dock.</li><li>Click Add.</li></> : <><li>Open your browser’s menu.</li><li>Choose Install, or Add to Home screen.</li></>}</ol>}
    {(ios || (mac && saf)) && <p className="fine">Add your plants after installing. Safari keeps the installed app’s list separate from the browser’s.</p>}</>}</Dialog>;
}

function ics(p: Plant) {
  const d = nextCheck(p), f = (t: number) => isoDay(t).replace(/-/g, ""), esc = (s: string) => s.replace(/[\\;,]/g, (c) => "\\" + c); const e = new Date(d); e.setDate(e.getDate() + 1);
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Loam//EN", "BEGIN:VEVENT", `UID:${p.id}-${f(d)}@loam`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`, `DTSTART;VALUE=DATE:${f(d)}`, `DTEND;VALUE=DATE:${f(e.getTime())}`, `SUMMARY:${esc(`Check ${p.name}'s soil`)}`, "DESCRIPTION:Push a finger two inches down. Water only if it’s dry.", "BEGIN:VALARM", "TRIGGER:PT9H", "ACTION:DISPLAY", "DESCRIPTION:Check the soil", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([body], { type: "text/calendar" })); a.download = "check-soil.ics"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); click();
}
