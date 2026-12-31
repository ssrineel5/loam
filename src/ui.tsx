import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { click } from "./sound";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Old words leave as new ones arrive. */
export function Swap({ children, k }: { children: ReactNode; k: string | number }) { return <span className="swap"><span key={k}>{children}</span></span>; }

export function Num({ n }: { n: number }) { return <span className="num" key={n}>{String(n).split("").map((d, i) => <span key={i} style={{ "--i": i } as CSSProperties}>{d}</span>)}</span>; }

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null); const id = useId(); const done = useRef(onClose); done.current = onClose;
  const close = () => { const d = ref.current; if (!d || d.dataset.out) return; d.dataset.out = "1"; setTimeout(() => d.close(), calm() ? 0 : 220); };
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={() => done.current()} onCancel={(e) => { e.preventDefault(); close(); }} onPointerDown={(e) => { if (e.target === ref.current) close(); }}>
      <div className="sheet"><header><h2 id={id} tabIndex={-1} autoFocus>{title}</h2><button className="quiet" onClick={close}>Close</button></header>{children(close)}</div>
    </dialog>
  );
}

/** Drop-down that grows out of its own button. Arrow keys, Home, End, Enter and Escape all work. */
export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; t: string }[]; onChange: (v: T) => void }) {
  const [open, setOpen] = useState(false); const [at, setAt] = useState(0); const box = useRef<HTMLDivElement>(null); const id = useId(); const cur = options.findIndex((o) => o.v === value);
  useEffect(() => { if (!open) return; const f = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; addEventListener("pointerdown", f); return () => removeEventListener("pointerdown", f); }, [open]);
  const choose = (i: number) => { onChange(options[i].v); setOpen(false); click(); };
  return (
    <div className="field"><span id={id + "l"} className="lbl">{label}</span>
      <div className={"pick" + (open ? " open" : "")} ref={box}>
        <button type="button" role="combobox" aria-expanded={open} aria-controls={id} aria-labelledby={`${id}l ${id}v`} aria-activedescendant={open ? `${id}-${at}` : undefined}
          onClick={() => { setAt(cur); setOpen(!open); }}
          onKeyDown={(e) => {
            const n = options.length;
            if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) { e.preventDefault(); if (!open) { setAt(cur); setOpen(true); } else setAt(e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (at + (e.key === "ArrowDown" ? 1 : n - 1)) % n); }
            if (open && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); choose(at); }
            if (open && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
            if (e.key === "Tab") setOpen(false);
          }}><span id={id + "v"}><Swap k={value}>{options[cur]?.t}</Swap></span><svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5 6 6.5l5-5" /></svg></button>
        <ul id={id} role="listbox" aria-labelledby={id + "l"} hidden={!open}>{options.map((o, i) => <li key={o.v} id={`${id}-${i}`} role="option" aria-selected={o.v === value} className={i === at ? "at" : ""} onPointerMove={() => setAt(i)} onClick={() => choose(i)}>{o.t}</li>)}</ul>
      </div></div>
  );
}

export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; t: string; d?: string }[]; onChange: (v: T) => void }) {
  const name = useId(); const i = options.findIndex((o) => o.v === value);
  return (
    <fieldset className="field"><legend className="lbl">{label}</legend>
      <div className="seg" style={{ "--n": options.length, "--at": i } as CSSProperties}><i aria-hidden="true" />{options.map((o) => <label key={o.v}><input type="radio" name={name} checked={o.v === value} onChange={() => { onChange(o.v); click(); }} /><span>{o.t}</span></label>)}</div>
      {options[i]?.d && <p className="hint"><Swap k={value}>{options[i].d}</Swap></p>}
    </fieldset>
  );
}

export type Toast = { id: number; text: string; undo?: () => void };
export function Toasts({ t, clear }: { t: Toast | null; clear: () => void }) {
  const [out, setOut] = useState(false);
  useEffect(() => { if (!t) return; setOut(false); const a = setTimeout(() => setOut(true), 6000), b = setTimeout(clear, 6260); return () => { clearTimeout(a); clearTimeout(b); }; }, [t]);
  return <div className="toasts" role="status">{t && <div key={t.id} className={"toast" + (out ? " out" : "")}><span>{t.text}</span>{t.undo && <button onClick={() => { t.undo!(); clear(); }}>Undo</button>}</div>}</div>;
}

export function confetti() {
  if (calm()) return; const w = document.createElement("div"); w.className = "confetti"; w.setAttribute("aria-hidden", "true"); document.body.append(w);
  const all = Array.from({ length: 46 }, (_, i) => { const p = document.createElement("i"); if (i % 3 === 0) p.className = "sun"; w.append(p); const a = Math.random() * 6.28, r = 90 + Math.random() * 260; return p.animate([{ transform: "translate(0,0) rotate(0) scale(.4)", opacity: 1 }, { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r * 0.7 - 130}px) rotate(${Math.random() * 500}deg)`, opacity: 1, offset: 0.35, easing: "cubic-bezier(.3,0,.7,.6)" }, { transform: `translate(${Math.cos(a) * r * 1.25}px,${innerHeight * 0.6}px) rotate(${Math.random() * 1200}deg)`, opacity: 0 }], { duration: 1900 + Math.random() * 900, easing: "cubic-bezier(.12,.7,.3,1)", fill: "both" }).finished; });
  void Promise.allSettled(all).then(() => w.remove());
}

export function Tilt({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const move = (e: React.PointerEvent) => { if (e.pointerType !== "mouse" || calm()) return; const r = ref.current!.getBoundingClientRect(); ref.current!.style.transform = `perspective(600px) rotateY(${((e.clientX - r.left) / r.width - 0.5) * 13}deg) rotateX(${(0.5 - (e.clientY - r.top) / r.height) * 11}deg)`; };
  return <span ref={ref} className={"tilt " + className} onPointerMove={move} onPointerLeave={() => { ref.current!.style.transform = ""; }}>{children}</span>;
}

export function Copy({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [ok, setOk] = useState<"" | "ok" | "no">("");
  return <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk("ok"); } catch { setOk("no"); } click(); setTimeout(() => setOk(""), 2200); }}><Swap k={ok}>{ok === "ok" ? <><svg className="tick" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8.5 3.4 3.4L13 5" /></svg>Copied</> : ok === "no" ? "Select the link to copy" : label}</Swap></button>;
}
