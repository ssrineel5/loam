export const DAY = 86400000;
export type Model = "heart" | "shrub" | "succulent" | "calathea" | "lily" | "fern" | "tree";
export type Light = "low" | "medium" | "bright";
export type Pot = "small" | "medium" | "large";
export type Feel = "dry" | "damp" | "wet";
/** `days` is a starting guess for medium light and a medium pot. Checks replace it. */
export type Species = { id: string; name: string; model: Model; days: number; pets: boolean | null; deep?: boolean; note: string };

export const SPECIES: Species[] = [
  { id: "pothos", name: "Pothos", model: "heart", days: 8, pets: false, note: "Copes with low light, but dries slowly there." },
  { id: "philodendron", name: "Philodendron", model: "heart", days: 8, pets: false, note: "Likes bright light without direct sun." },
  { id: "monstera", name: "Monstera", model: "heart", days: 9, pets: false, note: "Bigger leaves drink faster in summer." },
  { id: "calathea", name: "Calathea", model: "calathea", days: 6, pets: true, note: "Leaf edges go brown when the air is dry." },
  { id: "peace-lily", name: "Peace lily", model: "lily", days: 6, pets: false, note: "Wilts dramatically, then recovers after water." },
  { id: "fern", name: "Boston fern", model: "fern", days: 4, pets: true, note: "Prefers soil that never dries right out." },
  { id: "money-tree", name: "Money tree", model: "tree", days: 10, pets: true, note: "Soaks well, then likes to dry most of the way." },
  { id: "rubber", name: "Rubber plant", model: "shrub", days: 10, pets: false, note: "The sap can irritate skin." },
  { id: "fiddle", name: "Fiddle-leaf fig", model: "shrub", days: 9, pets: false, note: "Hates being moved. Pick a bright spot and leave it." },
  { id: "haworthia", name: "Haworthia", model: "succulent", days: 15, pets: true, deep: true, note: "Stores water in its leaves." },
  { id: "aloe", name: "Aloe", model: "succulent", days: 16, pets: false, deep: true, note: "Wants to dry all the way to the bottom." },
  { id: "snake", name: "Snake plant", model: "succulent", days: 18, pets: false, deep: true, note: "Survives neglect far better than extra water." },
  { id: "other", name: "Something else", model: "heart", days: 8, pets: null, note: "Starts from a general guess and learns from your checks." },
];
export const species = (id: string) => SPECIES.find((s) => s.id === id) ?? SPECIES[SPECIES.length - 1];

/** The last thing we know about the soil. "guess" means nobody has checked. */
export type Anchor = { at: number; level: number; from: "water" | Feel | "guess" };
export type Entry = { at: number; kind: "water" | Feel };
export type Plant = {
  id: string; name: string; species: string; light: Light; pot: Pot;
  dryDays: number; learned: number; anchor: Anchor; wateredAt: number | null; log: Entry[]; sample?: boolean;
};

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const guessDays = (id: string, light: Light, pot: Pot) =>
  Math.round(species(id).days * { low: 1.35, medium: 1, bright: 0.8 }[light] * { small: 0.75, medium: 1, large: 1.35 }[pot]);

export function newPlant(o: { name: string; species: string; light: Light; pot: Pot; daysAgo: number | null; sample?: boolean }, now = Date.now()): Plant {
  const known = o.daysAgo !== null;
  const wateredAt = known ? now - o.daysAgo! * DAY : null;
  return {
    id: now.toString(36) + Math.random().toString(36).slice(2, 6),
    name: o.name.trim(), species: o.species, light: o.light, pot: o.pot, dryDays: guessDays(o.species, o.light, o.pot), learned: 0,
    anchor: known ? { at: wateredAt!, level: 1, from: "water" } : { at: now, level: 0, from: "guess" },
    wateredAt, log: known ? [{ at: wateredAt!, kind: "water" }] : [], sample: o.sample,
  };
}

/** 1 is just watered, 0 is dry. */
export const level = (p: Plant, now = Date.now()) => clamp(p.anchor.level - (now - p.anchor.at) / DAY / p.dryDays, 0, 1);

const midnight = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const dayGap = (from: number, to: number) => Math.round((midnight(to) - midnight(from)) / DAY);

export function nextCheck(p: Plant) {
  if (p.anchor.level === 0) return p.anchor.at;
  return p.anchor.at + Math.max(1, Math.round(p.anchor.level * p.dryDays)) * DAY;
}

export type Verdict = { kind: "wait"; days: number } | { kind: "check"; late: number } | { kind: "water" };
/** Never says "water" from the calendar. Only a dry check can do that. */
export function verdict(p: Plant, now = Date.now()): Verdict {
  if (p.anchor.from === "dry") return { kind: "water" };
  const days = dayGap(now, nextCheck(p));
  return days > 0 ? { kind: "wait", days } : { kind: "check", late: Math.max(0, -days) };
}

export function check(p: Plant, feel: Feel, now = Date.now()): Plant {
  const elapsed = p.wateredAt === null ? null : Math.max(0.5, (now - p.wateredAt) / DAY);
  let { dryDays, learned } = p;
  if (elapsed !== null) {
    if (feel === "wet") dryDays = Math.max(dryDays, elapsed * 1.6);
    if (feel === "damp") dryDays = Math.max(dryDays, elapsed * 1.25);
    // Dry sooner than expected: move most of the way to what really happened.
    if (feel === "dry" && elapsed < dryDays) dryDays += (elapsed - dryDays) * 0.7;
    if (feel === "dry") learned += 1;
  }
  return {
    ...p, dryDays: clamp(Math.round(dryDays * 10) / 10, 1, 60), learned,
    anchor: { at: now, level: { dry: 0, damp: 0.35, wet: 0.75 }[feel], from: feel },
    log: [{ at: now, kind: feel } as Entry, ...p.log].slice(0, 60),
  };
}

export const water = (p: Plant, now = Date.now()): Plant => ({
  ...p, wateredAt: now, anchor: { at: now, level: 1, from: "water" }, log: [{ at: now, kind: "water" } as Entry, ...p.log].slice(0, 60),
});

/** Sample plant only: move its history back so a day passes. */
export const skipDay = (p: Plant): Plant => ({
  ...p, anchor: { ...p.anchor, at: p.anchor.at - DAY }, wateredAt: p.wateredAt && p.wateredAt - DAY, log: p.log.map((e) => ({ ...e, at: e.at - DAY })),
});

export type Symptom = "droop" | "yellow" | "crisp" | "mush" | "flies";
export const SYMPTOMS: { id: Symptom; name: string }[] = [
  { id: "droop", name: "It’s drooping" }, { id: "yellow", name: "Leaves are turning yellow" }, { id: "crisp", name: "Edges are brown and crispy" },
  { id: "mush", name: "The stem is soft or dark" }, { id: "flies", name: "Tiny flies around the soil" },
];
export function diagnose(s: Symptom, soil: "dry" | "wet"): { cause: string; steps: string[] } {
  const wet = soil === "wet";
  switch (s) {
    case "droop": return wet
      ? { cause: "Probably too much water", steps: ["Don’t water it, even though it looks thirsty.", "Tip out any water sitting under the pot.", "Slide it out and look at the roots. Firm and pale is healthy. Brown and mushy means rot, so trim those and repot in fresh, dry mix."] }
      : { cause: "Probably thirsty", steps: ["Water slowly until it runs out of the bottom.", "Empty the saucer after 15 minutes.", "Most plants stand back up within a day."] };
    case "yellow": return wet
      ? { cause: "Most likely too much water", steps: ["Stop watering until the soil is dry two inches down.", "Check that the pot has a hole in the bottom.", "Move it somewhere brighter so the soil dries faster, out of direct sun."] }
      : { cause: "Could be thirst, low light or just age", steps: ["Water it well now.", "If only the oldest, lowest leaves are yellow, that’s normal ageing. Remove them.", "If new leaves are pale too, give it more light."] };
    case "crisp": return wet
      ? { cause: "Could be salt or fertilizer build-up, or root damage", steps: ["Hold off on fertilizer.", "Once the soil dries, water until plenty runs out of the bottom to rinse it through.", "Trim the brown edges. They won’t turn green again."] }
      : { cause: "Likely dry soil or dry air", steps: ["Water it well.", "Keep it away from heaters and vents.", "Trim the brown edges. They won’t turn green again."] };
    case "mush": return { cause: "Likely rot. This one is urgent, so act today.", steps: ["Stop watering.", "Take it out of the pot and cut away anything soft or dark with clean scissors.", "Repot what’s firm in fresh, dry mix. If the whole base is soft, save a healthy cutting instead."] };
    case "flies": return wet
      ? { cause: "Fungus gnats, which breed in damp soil", steps: ["Let the top two inches dry out fully.", "Put a yellow sticky trap by the pot to catch the adults.", "Keep it up for a few weeks, because eggs keep hatching."] }
      : { cause: "Probably fungus gnats from another pot", steps: ["Check your other plants for damp soil.", "Put a yellow sticky trap near each one.", "Keep this one on the dry side for now."] };
  }
}

export type SitPlant = { n: string; s: string; a: number; l: number; d: number; f: Anchor["from"] };
export type Sit = { v: 1; from: string; to: string; p: SitPlant[] };
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const encodeSit = (plants: Plant[], from: string, to: string) =>
  b64(JSON.stringify({ v: 1, from, to, p: plants.map((p) => ({ n: p.name, s: p.species, a: Math.round(p.anchor.at / 1000), l: p.anchor.level, d: p.dryDays, f: p.anchor.from })) } satisfies Sit));
export function decodeSit(s: string): Sit | null {
  try {
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    const day = /^\d{4}-\d\d-\d\d$/;
    if (o?.v !== 1 || !day.test(o.from) || !day.test(o.to) || !Array.isArray(o.p)) return null;
    const p = o.p.slice(0, 60).filter((x: SitPlant) => typeof x?.n === "string" && typeof x.s === "string" && Number.isFinite(x.a) && Number.isFinite(x.l) && x.d >= 1 && x.d <= 60);
    return { v: 1, from: o.from, to: o.to, p: p.map((x: SitPlant) => ({ ...x, n: x.n.slice(0, 40) })) };
  } catch { return null; }
}
const localDay = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).getTime(); };
export const isoDay = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Days when each plant needs a check, assuming it is watered whenever it is found dry. */
export function sitPlan(s: Sit): { day: string; plants: SitPlant[] }[] {
  const from = localDay(s.from), to = localDay(s.to), out = new Map<string, SitPlant[]>();
  for (const p of s.p) {
    const at = p.a * 1000;
    let next = midnight(p.l === 0 ? at : at + Math.max(1, Math.round(p.l * p.d)) * DAY + DAY / 24);
    if (next < from) next = from;
    for (let i = 0; next <= to && i < 60; i++) {
      const k = isoDay(next); out.set(k, [...(out.get(k) ?? []), p]);
      const d = new Date(next); d.setDate(d.getDate() + Math.max(1, Math.round(p.d))); next = d.getTime();
    }
  }
  return [...out].sort(([a], [b]) => a.localeCompare(b)).map(([day, plants]) => ({ day, plants }));
}
export const showDay = (iso: string) => new Date(localDay(iso)).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
