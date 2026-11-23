import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { ChevronLeft, ChevronRight, MonitorPlay, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAllInvoices } from "@/lib/supabase-hooks";
import { getAuditName } from "@/lib/audit";
import { PageHeader, Chip, btnPrimary, btnSecondary } from "@/components/page-kit";

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const FRAMES = [
  { key: "f1", title: "The week in one line" },
  { key: "f2", title: "Forecast vs actual, last 8 weeks" },
  { key: "f3", title: "Material payments" },
  { key: "f4", title: "What slipped" },
  { key: "f5", title: "Next week and beyond" },
  { key: "f6", title: "Quarter to date" },
];

function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Monday
  return x;
}
function addDays(d: Date, n: number): Date { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
function toISO(d: Date): string {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function fromISO(iso: string): Date { return new Date(String(iso).slice(0, 10) + "T00:00:00"); }
function weekISO(iso: string): string { return toISO(weekStart(fromISO(iso))); }
function weekLabel(startISO: string, withYear = true): string {
  const s = fromISO(startISO), e = addDays(s, 4);
  const y = withYear ? " " + e.getFullYear() : "";
  return s.getMonth() === e.getMonth()
    ? `${s.getDate()} – ${e.getDate()} ${MONTHS[e.getMonth()]}${y}`
    : `${s.getDate()} ${MONTHS[s.getMonth()]} – ${e.getDate()} ${MONTHS[e.getMonth()]}${y}`;
}
function m(n: number): string { return Number(n || 0).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }); }
function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
function plural(n: number, word: string): string { return `${n} ${word}${n === 1 ? "" : "s"}`; }
function fiscalQuarter(d: Date) {
  const mo = d.getMonth();
  const q = Math.floor(((mo - 1 + 12) % 12) / 3) + 1;
  const startMonth = 1 + (q - 1) * 3;
  const startYear = mo === 0 ? d.getFullYear() - 1 : d.getFullYear();
  const start = new Date(startYear, startMonth, 1);
  const end = new Date(startYear, startMonth + 3, 1);
  const last = addDays(end, -1);
  return {
    key: `${startYear}-Q${q}`,
    label: `Q${q} (${MONTHS[start.getMonth()]} ${start.getFullYear()} – ${MONTHS[last.getMonth()]} ${last.getFullYear()})`,
    startISO: toISO(start), endISO: toISO(end),
    totalWeeks: Math.ceil((end.getTime() - start.getTime()) / (7 * 86400000)),
  };
}

// Builds every frame's numbers for one week, as plain JSON (so it can be frozen on publish)
function buildStory(startISO: string, isCurrent: boolean, inv: any[], pays: any[], snaps: any[], audits: any[], goals: any[]) {
  const endISO = toISO(addDays(fromISO(startISO), 7));
  const inWeek = (iso?: string | null) => !!iso && iso >= startISO && iso < endISO;
  const byId = new Map<string, any>(), byNum = new Map<string, any>();
  inv.forEach((i: any) => { byId.set(String(i.id), i); byNum.set(String(i.invoiceNumber), i); });
  const invOf = (p: any) => byId.get(String(p.invoice_id)) || byNum.get(String(p.invoice_number));
  const paysByInv = new Map<string, any[]>();
  pays.forEach((p: any) => {
    const iv = invOf(p); if (!iv) return;
    const k = String(iv.id);
    if (!paysByInv.has(k)) paysByInv.set(k, []);
    paysByInv.get(k)!.push(p);
  });
  const sumAmt = (arr: any[]) => arr.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
  const snapMap = new Map<string, any>(snaps.map((s: any) => [s.week_start, s]));

  function liveForecast(wISO: string) {
    const wEnd = toISO(addDays(fromISO(wISO), 7));
    let total = 0, count = 0; const items: any[] = [];
    inv.forEach((i: any) => {
      const e = i.expectedPaymentDate;
      if (!e || e < wISO || e >= wEnd) return;
      const back = sumAmt((paysByInv.get(String(i.id)) || []).filter((p: any) => p.payment_date >= wISO && p.payment_date < wEnd));
      const open = Number(i.amount || 0) - Number(i.paidAmount || 0) + back;
      if (open > 0.01) { total += open; count++; items.push({ customer: i.customerName, customerId: i.customerId, invoice: i.invoiceNumber, open, expected: e }); }
    });
    return { total, count, items };
  }
  const isEarly = (p: any) => {
    const e = invOf(p)?.expectedPaymentDate;
    return !!(e && p.payment_date && weekISO(e) > weekISO(p.payment_date));
  };

  // Frame 1
  const snap = snapMap.get(startISO);
  const fc = snap ? Number(snap.forecast_amount) : liveForecast(startISO).total;
  const fcSource = snap ? "saved" : "estimated";
  const wp = pays.filter((p: any) => inWeek(p.payment_date)).sort((a: any, b: any) => Number(b.amount || 0) - Number(a.amount || 0));
  const collected = sumAmt(wp);
  const earlyPays = wp.filter(isEarly);
  const early = sumAmt(earlyPays);
  const variance = collected - fc;
  const pct = fc > 0 ? (variance / fc) * 100 : null;
  const lead = isCurrent ? "So far this week: collected " : "Collected ";
  const f1 = {
    fc, fcSource, collected, count: wp.length, variance, pct, early, earlyCount: earlyPays.length,
    headline: fc > 0
      ? `${lead}${m(collected)} against a ${m(fc)} forecast, ${Math.abs(pct as number).toFixed(1)}% ${(pct as number) >= 0 ? "above" : "below"} plan${early > 0 ? `, helped by ${m(early)} paid early` : ""}.`
      : `${lead}${m(collected)}, with no forecast for the week.`,
  };

  // Frame 2
  const trend: any[] = [];
  for (let k = 7; k >= 0; k--) {
    const w = toISO(addDays(fromISO(startISO), -7 * k));
    const s = snapMap.get(w);
    const wEnd = toISO(addDays(fromISO(w), 7));
    trend.push({ label: weekLabel(w, false), fc: s ? Number(s.forecast_amount) : null, act: sumAmt(pays.filter((p: any) => p.payment_date >= w && p.payment_date < wEnd)), current: k === 0 });
  }
  const tracked = trend.filter((t) => t.fc && t.fc > 0);
  const ratios = tracked.map((t) => t.act / t.fc);
  const r0 = trend[7].fc ? trend[7].act / trend[7].fc : null;
  let h2: string;
  if (tracked.length < 2) h2 = `Only ${plural(tracked.length, "tracked week")} so far; the trend fills in as weekly forecasts are saved.`;
  else if (r0 === null) h2 = "No forecast was saved for this week; actuals are shown for context.";
  else if (r0 >= Math.max(...ratios)) h2 = `Best week of the last ${tracked.length} tracked: collected ${r0.toFixed(1)}× its forecast.`;
  else h2 = `Collected ${Math.round(r0 * 100)}% of forecast, against a ${Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 100)}% average over ${tracked.length} tracked weeks.`;
  const f2 = { weeks: trend, headline: h2 };

  // Frame 3
  const top = wp.slice(0, 5).map((p: any) => ({
    customer: p.customer_name, customerId: p.customer_id, invoice: p.invoice_number, amount: Number(p.amount || 0),
    share: collected > 0 ? (Number(p.amount || 0) / collected) * 100 : 0, early: isEarly(p), dfd: p.days_from_due ?? null,
  }));
  const rest = wp.slice(5);
  const kTop = Math.min(3, wp.length);
  const words = ["No", "One", "Two", "Three"];
  const f3 = {
    rows: top, restCount: rest.length, restAmount: sumAmt(rest), total: collected,
    headline: wp.length === 0 ? "No payments recorded this week."
      : `${words[kTop]} payment${kTop === 1 ? "" : "s"} brought in ${Math.round((sumAmt(wp.slice(0, kTop)) / collected) * 100)}% of the week's cash.`,
  };

  // Frame 4
  const slipped: any[] = [];
  inv.forEach((i: any) => {
    if (!inWeek(i.expectedPaymentDate)) return;
    const ps = paysByInv.get(String(i.id)) || [];
    const forecastAmt = Number(i.amount || 0) - Number(i.paidAmount || 0) + sumAmt(ps.filter((p: any) => p.payment_date >= startISO));
    if (forecastAmt <= 0.01) return;
    const slippedAmt = forecastAmt - sumAmt(ps.filter((p: any) => inWeek(p.payment_date)));
    if (slippedAmt <= 0.01) return;
    const later = ps.filter((p: any) => p.payment_date >= endISO).sort((a: any, b: any) => (a.payment_date < b.payment_date ? -1 : 1));
    slipped.push({ customer: i.customerName, customerId: i.customerId, invoice: i.invoiceNumber, amount: slippedAmt, landed: later[0]?.payment_date ?? null });
  });
  slipped.sort((a, b) => b.amount - a.amount);
  const pushed: any[] = [];
  audits.forEach((a: any) => {
    const o = String(a.old_value ?? "").slice(0, 10), n = String(a.new_value ?? "").slice(0, 10);
    if (o && n && inWeek(o) && n >= endISO) {
      const iv = byId.get(String(a.invoice_id)) || byNum.get(String(a.invoice_number));
      pushed.push({ invoice: iv?.invoiceNumber ?? a.invoice_number, customer: iv?.customerName ?? "—", customerId: iv?.customerId ?? null, from: o, to: n });
    }
  });
  const tSlipped = slipped.reduce((s, x) => s + x.amount, 0);
  const f4 = {
    rows: slipped.slice(0, 8), more: Math.max(0, slipped.length - 8), total: tSlipped, pushed: pushed.slice(0, 8),
    headline: slipped.length === 0 && pushed.length === 0 ? "Nothing slipped this week."
      : `${m(tSlipped)} expected this week ${isCurrent ? "hasn't arrived yet" : "didn't arrive"}, across ${plural(slipped.length, "invoice")}${pushed.length ? `; ${plural(pushed.length, "expected date")} pushed later` : ""}.`,
  };

  // Frame 5
  const nextISO = toISO(addDays(fromISO(startISO), 7));
  const nf = liveForecast(nextISO);
  const nextTop = nf.items.sort((a: any, b: any) => b.open - a.open).slice(0, 5);
  const upcoming = [1, 2, 3, 4].map((k) => {
    const w = toISO(addDays(fromISO(nextISO), 7 * k));
    const lf = liveForecast(w);
    return { label: weekLabel(w, false), amount: lf.total, count: lf.count };
  });
  const f5 = {
    nextLabel: weekLabel(nextISO), total: nf.total, count: nf.count, top: nextTop, upcoming,
    headline: nf.total > 0
      ? `Next week: ${m(nf.total)} expected across ${plural(nf.count, "invoice")}; the largest is ${nextTop[0].customer} at ${m(nextTop[0].open)}.`
      : "Nothing is expected next week yet.",
  };

  // Frame 6
  const fq = fiscalQuarter(addDays(fromISO(startISO), 4));
  const qtd = sumAmt(pays.filter((p: any) => p.payment_date >= fq.startISO && p.payment_date < endISO && p.payment_date < fq.endISO));
  const goalRow = goals.find((g: any) => g.quarter_key === fq.key);
  const goal = goalRow ? Number(goalRow.goal) : null;
  const elapsed = Math.min(fq.totalWeeks, Math.ceil((fromISO(endISO).getTime() - fromISO(fq.startISO).getTime()) / (7 * 86400000)));
  const f6 = {
    quarterKey: fq.key, quarterLabel: fq.label, qtd, goal, elapsed, totalWeeks: fq.totalWeeks,
    pct: goal ? (qtd / goal) * 100 : null,
    headline: goal
      ? `${Math.round((qtd / goal) * 100)}% of the ${fq.label} goal collected, ${elapsed} of ${fq.totalWeeks} weeks in.`
      : `${m(qtd)} collected so far in ${fq.label}. Add the quarter goal to track progress.`,
  };

  return { startISO, label: weekLabel(startISO), f1, f2, f3, f4, f5, f6 };
}

export default function WeeklyStory() {
  const qc = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [goalInput, setGoalInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [pIdx, setPIdx] = useState(0);

  const thisWeek = weekStart(new Date());
  const thisISO = toISO(thisWeek);
  const startISO = toISO(addDays(thisWeek, 7 * offset));
  const isCurrent = startISO === thisISO;

  const { data: invoices } = useAllInvoices();
  const { data: payments } = useQuery({
    queryKey: ["all-payments"],
    queryFn: async () => {
      const { data, error } = await supabase.from("payments").select("*").order("payment_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: snaps } = useQuery({
    queryKey: ["forecast-snapshots"],
    queryFn: async () => {
      const { data, error } = await supabase.from("forecast_snapshots").select("*").order("week_start", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: audits } = useQuery({
    queryKey: ["audit-epd"],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_log").select("*");
      if (error) return [];
      return (data ?? []).filter((r: any) => (r.field ?? r.field_name) === "expected_payment_date");
    },
  });
  const { data: goals } = useQuery({
    queryKey: ["quarter-goals"],
    queryFn: async () => {
      const { data, error } = await supabase.from("quarter_goals").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: story, isLoading: storyLoading } = useQuery({
    queryKey: ["weekly-story", startISO],
    queryFn: async () => {
      const { data, error } = await supabase.from("weekly_stories").select("*").eq("week_start", startISO).maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
  });

  useEffect(() => { setComments((story?.comments as any) || {}); setMsg(null); }, [story?.id, startISO]);

  const published = story?.status === "published" && !!story?.frozen;
  const ready = Array.isArray(invoices) && Array.isArray(payments) && Array.isArray(snaps) && Array.isArray(audits) && Array.isArray(goals);
  const live = useMemo(() => (ready ? buildStory(startISO, isCurrent, invoices as any[], payments as any[], snaps as any[], audits as any[], goals as any[]) : null),
    [ready, startISO, isCurrent, invoices, payments, snaps, audits, goals]);
  const d: any = published ? story.frozen : live;

  useEffect(() => {
    if (!presenting) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight") setPIdx((i) => Math.min(FRAMES.length - 1, i + 1));
      if (e.key === "ArrowLeft") setPIdx((i) => Math.max(0, i - 1));
      if (e.key === "Escape") setPresenting(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presenting]);

  async function saveComments(next: Record<string, string>) {
    const { error } = await supabase.from("weekly_stories").upsert(
      { week_start: startISO, comments: next, updated_at: new Date().toISOString() }, { onConflict: "week_start" });
    if (error) setMsg("Couldn't save commentary: " + error.message);
    else qc.invalidateQueries({ queryKey: ["weekly-story", startISO] });
  }
  async function publish() {
    if (!live) return;
    if (!confirm("Publish this week's story? The numbers and commentary will be frozen as they are now.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("weekly_stories").upsert({
        week_start: startISO, status: "published", frozen: live, comments,
        published_at: new Date().toISOString(), published_by: getAuditName() || null, updated_at: new Date().toISOString(),
      }, { onConflict: "week_start" });
      if (error) { setMsg("Publish failed: " + error.message); return; }
      qc.invalidateQueries({ queryKey: ["weekly-story", startISO] });
    } finally { setBusy(false); }
  }
  async function reopen() {
    if (!confirm("Reopen this story? It goes back to draft and the numbers update live again until you publish.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("weekly_stories").update({ status: "draft", frozen: null, updated_at: new Date().toISOString() }).eq("week_start", startISO);
      if (error) { setMsg("Couldn't reopen: " + error.message); return; }
      qc.invalidateQueries({ queryKey: ["weekly-story", startISO] });
    } finally { setBusy(false); }
  }
  async function saveGoal(quarterKey: string) {
    const g = Number(goalInput.replace(/[^0-9.]/g, ""));
    if (!g || g <= 0) { setMsg("Enter the quarter goal as a number."); return; }
    const { error } = await supabase.from("quarter_goals").upsert({ quarter_key: quarterKey, goal: g, updated_at: new Date().toISOString() }, { onConflict: "quarter_key" });
    if (error) { setMsg("Couldn't save the goal: " + error.message); return; }
    setGoalInput("");
    qc.invalidateQueries({ queryKey: ["quarter-goals"] });
  }

  // ---------- frame bodies (shared by the page and present mode) ----------
  function Stat({ label, value, sub, tone = "" }: any) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 flex flex-col gap-1">
        <span className="text-xs font-semibold text-muted-foreground">{label}</span>
        <span className={"font-mono text-2xl font-semibold " + tone}>{value}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </div>
    );
  }
  function frameBody(i: number, big: boolean) {
    if (!d) return <p className="text-sm text-muted-foreground">Loading…</p>;
    if (i === 0) {
      const f = d.f1;
      return (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Forecast" value={m(f.fc)} sub={f.fcSource === "saved" ? "saved at start of week" : "estimated, no saved forecast"} />
          <Stat label="Collected" value={m(f.collected)} sub={plural(f.count, "payment")} tone="text-primary" />
          <Stat label="Variance" value={f.pct === null ? "—" : (f.variance >= 0 ? "+" : "−") + m(Math.abs(f.variance))}
            sub={f.pct === null ? "no forecast" : (f.pct >= 0 ? "+" : "") + f.pct.toFixed(1) + "% vs forecast"} tone={f.variance >= 0 ? "text-emerald-700" : "text-red-700"} />
          <Stat label="Paid early" value={m(f.early)} sub={`${plural(f.earlyCount, "payment")} expected in later weeks`} tone="text-violet-700" />
        </div>
      );
    }
    if (i === 1) {
      const weeks = d.f2.weeks;
      const max = Math.max(1, ...weeks.map((w: any) => Math.max(w.fc || 0, w.act || 0)));
      const H = big ? 260 : 180;
      return (
        <div className="overflow-x-auto">
          <div className="flex gap-4 text-xs text-muted-foreground mb-3">
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-zinc-300" />Forecast (saved weeks only)</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-primary" />Actual</span>
          </div>
          <div className="grid gap-3 min-w-[640px]" style={{ gridTemplateColumns: "repeat(8, minmax(0, 1fr))" }}>
            {weeks.map((w: any, k: number) => (
              <div key={k} className="flex flex-col items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{w.act ? "$" + (w.act / 1e6).toFixed(1) + "M" : "—"}</span>
                <div className="flex items-end gap-1" style={{ height: H }}>
                  <div className="w-5 rounded-t bg-zinc-300" style={{ height: w.fc ? Math.max(2, (w.fc / max) * H) : 0 }} />
                  <div className={"w-5 rounded-t " + (w.current ? "bg-primary" : "bg-primary/50")} style={{ height: w.act ? Math.max(2, (w.act / max) * H) : 0 }} />
                </div>
                <span className={"text-xs text-center " + (w.current ? "font-bold" : "text-muted-foreground")}>{w.label}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (i === 2) {
      const f = d.f3;
      if (!f.rows.length) return <p className="text-sm text-muted-foreground">No payments recorded this week.</p>;
      return (
        <div className="rounded-xl border border-border overflow-hidden text-sm">
          <div className="grid grid-cols-12 gap-3 px-4 py-2 bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <div className="col-span-4">Customer</div><div className="col-span-2">Invoice</div><div className="col-span-2 text-right">Amount</div><div className="col-span-3">Share of week</div><div className="col-span-1 text-right">Vs due</div>
          </div>
          {f.rows.map((r: any, k: number) => (
            <div key={k} className="grid grid-cols-12 gap-3 px-4 py-2.5 border-t border-border items-center">
              <div className="col-span-4 flex items-center gap-2 min-w-0">
                {r.customerId ? <Link href={`/customer/${r.customerId}`} className="font-medium truncate hover:text-primary">{r.customer}</Link> : <span className="font-medium truncate">{r.customer}</span>}
                {r.early && <Chip tone="violet">Paid early</Chip>}
              </div>
              <div className="col-span-2 font-mono text-xs text-muted-foreground">{r.invoice}</div>
              <div className="col-span-2 text-right font-mono">{m(r.amount)}</div>
              <div className="col-span-3 flex items-center gap-2">
                <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden"><div className="h-2 bg-primary rounded-full" style={{ width: r.share.toFixed(1) + "%" }} /></div>
                <span className="font-mono text-xs w-12 text-right">{r.share.toFixed(1)}%</span>
              </div>
              <div className={"col-span-1 text-right text-xs font-semibold " + (r.dfd === null ? "text-muted-foreground" : r.dfd > 0 ? "text-red-700" : "text-emerald-700")}>
                {r.dfd === null ? "—" : r.dfd > 0 ? r.dfd + "d late" : r.dfd < 0 ? Math.abs(r.dfd) + "d early" : "on time"}
              </div>
            </div>
          ))}
          {f.restCount > 0 && (
            <div className="grid grid-cols-12 gap-3 px-4 py-2.5 border-t border-border items-center text-muted-foreground">
              <div className="col-span-6">{plural(f.restCount, "smaller payment")}</div><div className="col-span-2 text-right font-mono">{m(f.restAmount)}</div>
            </div>
          )}
          <div className="grid grid-cols-12 gap-3 px-4 py-2.5 border-t border-border bg-muted/30 font-semibold">
            <div className="col-span-6">Total</div><div className="col-span-2 text-right font-mono">{m(f.total)}</div>
          </div>
        </div>
      );
    }
    if (i === 3) {
      const f = d.f4;
      return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl border border-border overflow-hidden">
            <div className="px-4 py-2 bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Expected this week, not received</div>
            {f.rows.length === 0 ? <p className="px-4 py-4 text-muted-foreground">Nothing slipped out of this week.</p> : f.rows.map((r: any, k: number) => (
              <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-border">
                <div className="min-w-0"><div className="font-medium truncate">{r.customer}</div><div className="font-mono text-xs text-muted-foreground">{r.invoice}</div></div>
                <div className="text-right shrink-0"><div className="font-mono text-red-700">{m(r.amount)}</div>
                  {r.landed ? <Chip tone="amber">Landed {shortDate(r.landed)}</Chip> : <Chip tone="red">{isCurrent && !published ? "Not received yet" : "Still open"}</Chip>}</div>
              </div>
            ))}
            {f.more > 0 && <p className="px-4 py-2 border-t border-border text-xs text-muted-foreground">and {plural(f.more, "more invoice")}</p>}
          </div>
          <div className="rounded-xl border border-border overflow-hidden">
            <div className="px-4 py-2 bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Expected dates pushed later</div>
            {f.pushed.length === 0 ? <p className="px-4 py-4 text-muted-foreground">No expected dates were moved out of this week.</p> : f.pushed.map((r: any, k: number) => (
              <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-border">
                <div className="min-w-0"><div className="font-medium truncate">{r.customer}</div><div className="font-mono text-xs text-muted-foreground">{r.invoice}</div></div>
                <div className="font-mono text-xs shrink-0">{shortDate(r.from)} → {shortDate(r.to)}</div>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (i === 4) {
      const f = d.f5;
      return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-sm">
          <div className="flex flex-col gap-3">
            <Stat label={"Next week · " + f.nextLabel} value={m(f.total)} sub={plural(f.count, "invoice") + " expected"} tone="text-primary" />
            <div className="rounded-xl border border-border overflow-hidden">
              {f.upcoming.map((u: any, k: number) => (
                <div key={k} className={"flex justify-between px-4 py-2 " + (k ? "border-t border-border" : "")}>
                  <span className="text-muted-foreground">{u.label}</span><span className="font-mono">{m(u.amount)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-2 rounded-xl border border-border overflow-hidden">
            <div className="px-4 py-2 bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Largest invoices expected next week</div>
            {f.top.length === 0 ? <p className="px-4 py-4 text-muted-foreground">No invoices expected next week yet.</p> : f.top.map((r: any, k: number) => (
              <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-border">
                <div className="min-w-0"><div className="font-medium truncate">{r.customer}</div><div className="font-mono text-xs text-muted-foreground">{r.invoice} · expected {shortDate(r.expected)}</div></div>
                <span className="font-mono shrink-0">{m(r.open)}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    const f = d.f6;
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Stat label="Collected this quarter" value={m(f.qtd)} sub={f.quarterLabel} tone="text-primary" />
          <Stat label="Quarter goal" value={f.goal ? m(f.goal) : "Not set"} sub={f.goal ? `${f.pct.toFixed(1)}% collected` : "enter it below"} />
          <Stat label="Weeks elapsed" value={`${f.elapsed} / ${f.totalWeeks}`} sub={`${Math.round((f.elapsed / f.totalWeeks) * 100)}% of the quarter`} />
        </div>
        {f.goal && (
          <div className="h-3 rounded-full bg-muted overflow-hidden"><div className="h-3 bg-primary rounded-full" style={{ width: Math.min(100, f.pct).toFixed(1) + "%" }} /></div>
        )}
        {!published && !big && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="goal-input" className="text-xs font-semibold">{f.goal ? "Update quarter goal (USD)" : "Quarter goal (USD)"}</label>
              <input id="goal-input" value={goalInput} onChange={(e) => setGoalInput(e.target.value)} placeholder="e.g. 52800000"
                className="h-9 w-56 rounded-lg border border-border bg-background px-3 text-sm" />
            </div>
            <button onClick={() => saveGoal(f.quarterKey)} className={btnSecondary + " h-9"}>Save goal</button>
          </div>
        )}
      </div>
    );
  }

  // ---------- present mode ----------
  if (presenting && d) {
    const fr = FRAMES[pIdx];
    const head = (d as any)[fr.key]?.headline;
    return (
      <div className="fixed inset-0 z-50 bg-background flex flex-col">
        <div className="h-16 shrink-0 bg-zinc-950 text-white flex items-center justify-between px-6 gap-4">
          <span className="text-sm font-semibold">Weekly story · {d.label}</span>
          <div className="flex gap-2" aria-hidden="true">
            {FRAMES.map((_, k) => <span key={k} className={"w-2.5 h-2.5 rounded-full " + (k === pIdx ? "bg-white" : "bg-zinc-600")} />)}
          </div>
          <div className="flex items-center gap-2">
            <button aria-label="Previous frame" disabled={pIdx === 0} onClick={() => setPIdx(pIdx - 1)} className="w-11 h-11 rounded-lg border border-zinc-700 flex items-center justify-center disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>
            <span className="font-mono text-sm w-12 text-center">{pIdx + 1} / {FRAMES.length}</span>
            <button aria-label="Next frame" disabled={pIdx === FRAMES.length - 1} onClick={() => setPIdx(pIdx + 1)} className="w-11 h-11 rounded-lg border border-zinc-700 flex items-center justify-center disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
            <button aria-label="Exit present mode" onClick={() => setPresenting(false)} className="w-11 h-11 rounded-lg border border-zinc-700 flex items-center justify-center"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-16 py-10 flex flex-col gap-6 max-w-[1400px] w-full mx-auto">
          <span className="text-xs font-semibold tracking-widest uppercase text-primary">{pIdx + 1} · {fr.title}</span>
          <p className="m-0 text-4xl font-bold leading-tight">{head}</p>
          {frameBody(pIdx, true)}
          <div className="mt-auto border-t border-border pt-4 text-sm flex gap-3">
            <span className="font-semibold">Commentary</span>
            <span className="text-muted-foreground whitespace-pre-wrap">{comments[fr.key] || "No commentary for this frame."}</span>
          </div>
        </div>
      </div>
    );
  }

  // ---------- page ----------
  return (
    <div className="p-6 space-y-6 w-full">
      <PageHeader
        eyebrow="Reporting"
        title="Weekly story"
        subtitle="The week's collections in six frames, built from Forecast vs actual, Payment history and Slippage."
        actions={
          <>
            <div className="flex items-center gap-1 bg-card border border-border rounded-lg px-1 py-0.5">
              <button aria-label="Previous week" onClick={() => setOffset(offset - 1)} className="p-1.5 rounded hover:bg-muted"><ChevronLeft className="w-4 h-4" /></button>
              <span className="text-xs font-semibold px-2 min-w-[140px] text-center">{weekLabel(startISO)}</span>
              <button aria-label="Next week" disabled={isCurrent} onClick={() => setOffset(Math.min(0, offset + 1))} className="p-1.5 rounded hover:bg-muted disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
            </div>
            {published
              ? <Chip tone="green">Published {story?.published_at ? shortDate(String(story.published_at).slice(0, 10)) : ""}{story?.published_by ? " by " + story.published_by : ""}</Chip>
              : <Chip tone="amber">Draft · not published</Chip>}
            <button disabled={!d} onClick={() => { setPIdx(0); setPresenting(true); }} className={btnSecondary}><MonitorPlay className="w-3.5 h-3.5" />Present</button>
            {published
              ? <button disabled={busy} onClick={reopen} className={btnSecondary}>Edit again</button>
              : <button disabled={busy || !live || storyLoading} onClick={publish} className={btnPrimary}>{busy ? "Saving…" : "Publish"}</button>}
          </>
        }
      />
      {msg && <p className="text-sm text-red-700">{msg}</p>}

      <nav aria-label="Frames" className="flex flex-wrap gap-2">
        {FRAMES.map((fr, k) => (
          <a key={fr.key} href={"#" + fr.key} className="text-xs font-medium px-3 py-1.5 rounded-full bg-muted hover:bg-muted/70 no-underline text-foreground">{k + 1} · {fr.title}</a>
        ))}
      </nav>

      {FRAMES.map((fr, k) => (
        <section key={fr.key} id={fr.key} className="bg-card border border-border rounded-2xl shadow-sm p-6 flex flex-col gap-5">
          <span className="text-[11px] font-semibold tracking-wider uppercase text-muted-foreground">Frame {k + 1} of {FRAMES.length} · {fr.title}</span>
          <p className="m-0 text-2xl font-semibold leading-snug">{d ? d[fr.key].headline : "Loading…"}</p>
          {frameBody(k, false)}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={"c-" + fr.key} className="text-xs font-semibold">Your commentary</label>
            {published
              ? <p className="text-sm whitespace-pre-wrap text-foreground/90 m-0">{comments[fr.key] || <span className="text-muted-foreground">No commentary.</span>}</p>
              : <textarea id={"c-" + fr.key} rows={3} value={comments[fr.key] || ""}
                  onChange={(e) => setComments({ ...comments, [fr.key]: e.target.value })}
                  onBlur={() => saveComments(comments)}
                  placeholder="What should leadership take from this?"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm resize-y" />}
          </div>
        </section>
      ))}
    </div>
  );
}
