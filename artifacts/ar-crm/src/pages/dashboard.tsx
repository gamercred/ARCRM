import { useLocation } from "wouter";
import { ImportArButton } from "@/components/import-ar-button";
import { PageHeader } from "@/components/page-kit";
import { useGetDashboardSummary, useGetDashboardAging } from "@/lib/supabase-hooks";
import { CashProjection } from "@/components/cash-projection";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, TrendingDown, Clock, FileCheck } from "lucide-react";
import { cn } from "@/lib/utils";

function KpiCard({ label, value, sub, color, icon: Icon }: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  color?: string;
  icon?: React.ElementType;
}) {
  return (
    <Card className="bg-card">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{label}</CardTitle>
        {Icon && <Icon className={cn("w-4 h-4", color ?? "text-muted-foreground")} />}
      </CardHeader>
      <CardContent>
        <div className={cn("text-2xl font-bold font-mono tabular-nums", color)}>{value}</div>
        {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const [, navigate] = useLocation();
  const { data: summary, isLoading: isLoadingSummary } = useGetDashboardSummary();
  const { data: aging, isLoading: isLoadingAging } = useGetDashboardAging();

  const totalAr = summary?.totalOutstanding ?? 0;

  const agingBuckets = [
    { label: "Not Due", data: aging?.notDue, color: "text-slate-600", bar: "bg-slate-500" },
    { label: "Current", data: aging?.current, color: "text-emerald-600", bar: "bg-emerald-500" },
    { label: "1–30 Days", data: aging?.overdue1to30, color: "text-amber-600", bar: "bg-amber-500" },
    { label: "31–60 Days", data: aging?.overdue31to60, color: "text-orange-600", bar: "bg-orange-500" },
    { label: "61–90 Days", data: aging?.overdue61to90, color: "text-red-600", bar: "bg-red-500" },
    { label: "90+ Days", data: aging?.overdue90plus, color: "text-rose-700", bar: "bg-rose-600" },
  ];

  return (
    <div className="p-6 space-y-6 w-full">
      <PageHeader
        eyebrow="Overview"
        title="AR Dashboard"
        subtitle={`Portfolio health & aging exposure · As of ${formatDate(new Date().toISOString())}`}
        actions={<ImportArButton />}
      />

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Outstanding"
          value={isLoadingSummary ? <Skeleton className="h-7 w-28" /> : formatCurrency(summary?.totalOutstanding ?? 0)}
          sub={`${summary?.totalInvoices ?? 0} open invoices`}
          color="text-primary"
        />
        <KpiCard
          label="Overdue AR"
          value={isLoadingSummary ? <Skeleton className="h-7 w-28" /> : formatCurrency(summary?.overdueAmount ?? 0)}
          sub={`${summary?.overdueCount ?? 0} invoices past due`}
          color="text-destructive"
          icon={TrendingDown}
        />
        <KpiCard
          label="DSO"
          value={isLoadingSummary ? <Skeleton className="h-7 w-16" /> : `${summary?.dso ?? 0} days`}
          sub="Days Sales Outstanding"
          color={summary && summary.dso > 45 ? "text-orange-600" : "text-emerald-600"}
          icon={Clock}
        />
        <div className="grid grid-cols-2 gap-2 col-span-2 lg:col-span-1">
          <Card onClick={() => navigate("/receivables?capsule=disputed")} className="bg-card cursor-pointer transition hover:border-amber-500/50">
            <CardContent className="p-3">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-amber-600" /> Disputed
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
                {isLoadingSummary ? <Skeleton className="h-5 w-12" /> : summary?.disputedCount ?? 0}
              </div>
              <div className="text-xs text-muted-foreground mt-1 font-mono tabular-nums">{isLoadingSummary ? "—" : formatCurrency(summary?.disputedAmount ?? 0)}</div>
            </CardContent>
          </Card>
          <Card onClick={() => navigate("/receivables?capsule=ptp")} className="bg-card cursor-pointer transition hover:border-sky-500/50">
            <CardContent className="p-3">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <FileCheck className="w-3 h-3 text-sky-600" /> PTP / Transit
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-sky-600 mt-1">
                {isLoadingSummary ? <Skeleton className="h-5 w-12" /> : (summary?.ptpCount ?? 0) + (summary?.inTransitCount ?? 0)}
              </div>
              <div className="text-xs text-muted-foreground mt-1 font-mono tabular-nums">{isLoadingSummary ? "—" : formatCurrency((summary?.ptpAmount ?? 0) + (summary?.inTransitAmount ?? 0))}</div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Aging Breakdown */}
      <Card className="bg-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">AR Aging Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {agingBuckets.map((bucket) => {
              const pct = totalAr > 0 && bucket.data ? Math.round((bucket.data.amount / totalAr) * 100) : 0;
              return (
                <div key={bucket.label} className="space-y-2">
                  <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{bucket.label}</div>
                  {isLoadingAging ? (
                    <Skeleton className="h-5 w-20" />
                  ) : (
                    <>
                      <div className={cn("text-base font-bold font-mono tabular-nums", bucket.color)}>
                        {formatCurrency(bucket.data?.amount ?? 0)}
                      </div>
                      <div className="w-full bg-muted rounded-full h-1.5">
                        <div className={cn("h-1.5 rounded-full transition-all", bucket.bar)} style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                        <span>{bucket.data?.count ?? 0} inv</span>
                        <span>{pct}%</span>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <CashProjection />
    </div>
  );
}
