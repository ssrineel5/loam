import { useEffect, useRef, useState } from "react";
import type { View, World } from "./scene";
import { Num, Swap } from "./ui";

const wide = () => innerWidth >= 900;
// One camera position per beat, for wide and tall screens.
const V = (): View[] => wide()
  ? [{ az: 0.42, el: 0.12, dist: 3.15, ty: 0.46, sx: 0.2, sy: 0.02 }, { az: 0.85, el: 0.16, dist: 1.75, ty: 0.62, sx: 0.25, sy: 0.02 }, { az: 0.1, el: 0.09, dist: 2.0, ty: 0.3, sx: 0.24, sy: 0 }, { az: -0.12, el: 0.08, dist: 2.0, ty: 0.3, sx: 0.24, sy: 0 }, { az: 0.16, el: 0.12, dist: 3.1, ty: 0.5, sx: 0.17, sy: 0.02 }, { az: 0.5, el: 0.1, dist: 3.5, ty: 0.47, sx: 0.2, sy: 0.02 }]
  : [{ az: 0.42, el: 0.12, dist: 3.5, ty: 0.46, sx: 0, sy: -0.15 }, { az: 0.8, el: 0.16, dist: 2.1, ty: 0.6, sx: 0, sy: -0.17 }, { az: 0.06, el: 0.09, dist: 2.4, ty: 0.29, sx: 0, sy: -0.2 }, { az: -0.08, el: 0.08, dist: 2.4, ty: 0.29, sx: 0, sy: -0.2 }, { az: 0.1, el: 0.12, dist: 4.3, ty: 0.52, sx: -0.06, sy: -0.2 }, { az: 0.5, el: 0.1, dist: 3.7, ty: 0.46, sx: 0, sy: -0.15 }];
const mix = (a: number, b: number, t: number) => a + (b - a) * t, cl = (n: number) => Math.min(1, Math.max(0, n)), sm = (t: number) => t * t * (3 - 2 * t);
const DRY = 8;

export function Landing({ world, add, sample, has }: { world: World | null; add: () => void; sample: () => void; has: boolean }) {
  const root = useRef<HTMLDivElement>(null); const [day, setDay] = useState(0); const [tags, setTags] = useState(false); const top = useRef<HTMLDivElement>(null), low = useRef<HTMLDivElement>(null);
  useEffect(() => { const a = world?.label(top.current!, "top"), b = world?.label(low.current!, "low"); return () => { a?.(); b?.(); }; }, [world]);
  useEffect(() => {
    world?.show("heart"); let q = 0; const beats = [...root.current!.querySelectorAll<HTMLElement>(".beat")];
    const run = () => {
      q = 0; const h = innerHeight, views = V(); let f = 0;
      beats.forEach((b, i) => { const r = b.getBoundingClientRect(), p = cl(-r.top / Math.max(1, r.height)); if (r.top <= 0) f = i + p; const inn = i === 0 ? 1 : cl(1 - r.top / (h * 0.55)), out = i === beats.length - 1 ? 1 : cl((r.bottom - h * 0.55) / (h * 0.4)); const o = Math.min(inn, out), g = b.firstElementChild as HTMLElement; g.style.opacity = String(sm(o)); g.style.transform = `translate3d(0,${(1 - inn) * 44 - (1 - out) * 30}px,0)`; g.style.visibility = o < 0.02 ? "hidden" : "visible"; });
      const i = Math.min(Math.floor(f), views.length - 1), n = Math.min(i + 1, views.length - 1), t = sm(cl((f - i - 0.45) / 0.55)), a = views[i], b = views[n];
      world?.look({ az: mix(a.az, b.az, t), el: mix(a.el, b.el, t), dist: mix(a.dist, b.dist, t), ty: mix(a.ty, b.ty, t), sx: mix(a.sx!, b.sx!, t), sy: mix(a.sy!, b.sy!, t) });
      const d = cl((f - 2.95) / 0.65); const dd = Math.round(d * DRY); setDay(dd);
      world?.set({ droop: f > 0.5 && f < 1.75 ? 0.85 : f > 3.55 && f < 4.05 ? 0.3 : 0, cut: f > 1.6 && f < 4.6 ? 1 : 0, level: f < 2.95 ? 0.62 : f < 4.1 ? mix(0.95, 0.02, d) : 1 });
      world?.pour(f > 3.85 && f < 4.55); setTags(f > 1.85 && f < 2.75);
    };
    const on = () => { q ||= requestAnimationFrame(run); }; run(); addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    return () => { cancelAnimationFrame(q); removeEventListener("scroll", on); removeEventListener("resize", on); world?.pour(false); world?.set({ droop: 0, cut: 0 }); };
  }, [world]);
  const word = "Your plant probably isn’t thirsty.".split(" ");
  return (
    <main className="film" ref={root}>
      <div className="tags" data-on={tags} aria-hidden="true"><div ref={top}><span>Dry on top</span></div><div ref={low}><span>Still wet down here</span></div></div>
      <section className="beat"><div className="say">
        <h1 aria-label={word.join(" ")}>{word.map((w, i) => <span key={i} aria-hidden="true" className="rise" style={{ "--i": i } as React.CSSProperties}><span>{w}</span> </span>)}</h1>
        <p className="lead">Too much water kills more houseplants than anything else. Loam shows you what the soil is doing, so you know when to wait.</p>
        <div className="row"><button className="btn sun" onClick={add}>{has ? "Add another plant" : "Add your first plant"}</button><button className="link" onClick={sample}>Try it with a sample plant</button></div>
      </div></section>
      <section className="beat"><div className="say"><h2>Too wet and too dry look the same.</h2><p className="lead">Both make leaves droop. So people see a sad plant, reach for the watering can, and drown it.</p></div></section>
      <section className="beat"><div className="say"><h2>The answer is two inches down.</h2><p className="lead">Pots dry from the top. The surface can feel like dust while the roots are still sitting in water.</p></div></section>
      <section className="beat tall"><div className="say">
        <p className="day">Day <Num n={day} /></p><h2><Swap k={day < DRY ? "w" : "c"}>{day < DRY ? "Wait." : "Now check it."}</Swap></h2>
        <p className="lead">Loam estimates how fast each pot dries from the plant, the light and the pot size. Then it corrects itself every time you check the soil.</p></div></section>
      <section className="beat"><div className="say"><h2>Only then, water it.</h2><p className="lead">Loam never tells you to water because a date came up. Your finger decides. Loam remembers.</p></div></section>
      <section className="beat last"><div className="say"><h2>Start with one plant.</h2><p className="lead">Free, with no account. Your plants are saved on this device.</p>
        <div className="row"><button className="btn sun" onClick={add}>{has ? "Add another plant" : "Add your first plant"}</button><button className="link" onClick={sample}>Try it with a sample plant</button></div>
        <p className="fine">Plant models and lighting: Poly Haven, CC0. The 3D plant is the closest match, not a scan of yours.</p></div></section>
    </main>
  );
}
