import { Link } from "wouter";
import { useState, useEffect } from "react";
import { ImportArButton } from "@/components/import-ar-button";
import { PageHeader, SearchBox } from "@/components/page-kit";
import { StatusCell } from "@/components/status-cell";
import { ColumnFilter } from "@/components/column-filter";
import { ActualStageCell } from "@/components/actual-stage-cell";
import { useListInvoices, ListInvoicesStatus, useListAnalysts } from "@/lib/supabase-hooks";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";

export default function Receivables() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ListInvoicesStatus | "all">("all");
  const [analystId, setAnalystId] = useState<string>("all");
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [capsuleFilter, setCapsuleFilter] = useState<string | null>(null);
  const [showPaid, setShowPaid] = useState(false);

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("capsule");
    if (c) setCapsuleFilter(c);
  }, []);

  const { data: invoicesData, isLoading: isLoadingInvoices } = useListInvoices({
    search: search || undefined,
    status: status !== "all" ? (status as ListInvoicesStatus) : undefined,
    analystId: analystId !== "all" ? Number(analystId) : undefined,
    pageSize: 100000,
  });

  const { data: analysts } = useListAnalysts();

  const COLS: { key: string; label: string; get: (i: any) => any; sticky?: boolean }[] = [
    { key: "customerName", label: "Customer Name", get: (i) => i.customerName, sticky: true },
    { key: "customerId", label: "Customer ID", get: (i) => i.customerId },
    { key: "invoiceNumber", label: "Invoice #", get: (i) => i.invoiceNumber },
    { key: "issueDate", label: "Invoice Date", get: (i) => formatDate(i.issueDate) },
    { key: "dueDate", label: "Due Date", get: (i) => formatDate(i.dueDate) },
    { key: "txnCurrency", label: "Txn Ccy", get: (i) => i.txnCurrency },
    { key: "txnAmount", label: "Txn Amount", get: (i) => i.txnAmount },
    { key: "daysAged", label: "Days Aged", get: (i) => i.daysAged },
    { key: "amount", label: "Total Open (USD)", get: (i) => i.amount },
    { key: "analystName", label: "Collector", get: (i) => i.analystName },
    { key: "category", label: "Category", get: (i) => i.category },
    { key: "invoiceStage", label: "Invoice Stage", get: (i) => i.invoiceStage },
    { key: "actualInvoiceStage", label: "Actual Stage", get: (i) => i.actualInvoiceStage },
    { key: "manualStatus", label: "Status", get: (i) => i.manualStatus },
  ];

  const allRows = invoicesData?.invoices ?? [];
  const isPaid = (i: any) =>
    String(i.manualStatus ?? "").trim() === "Paid" || Number(i.amount) - Number(i.paidAmount ?? 0) <= 0.01;
  const paidCount = allRows.filter(isPaid).length;
  const rawInvoices = showPaid ? allRows : allRows.filter((i: any) => !isPaid(i));

  const distinctVals: Record<string, string[]> = {};
  for (const c of COLS) {
    const set = new Set<string>();
    for (const inv of rawInvoices) set.add(String(c.get(inv) ?? ""));
    distinctVals[c.key] = Array.from(set).sort();
  }

  const CAPSULE_STATUSES: Record<string, string[]> = {
    disputed: ["PO Issue", "Billing Issue", "Disputed Billing"],
    ptp: ["P2P", "P2P (Promise to Pay)", "In-Transit Payment"],
    intransit: ["In-Transit Payment"],
  };

  const filteredInvoices = rawInvoices.filter((inv: any) => {
    const colOk = COLS.every((c) => {
      const f = colFilters[c.key] || "";
      return !f || String(c.get(inv) ?? "") === f;
    });
    if (!colOk) return false;
    if (capsuleFilter) {
      const set = CAPSULE_STATUSES[capsuleFilter] || [];
      if (!set.includes(String(inv.manualStatus ?? ""))) return false;
    }
    return true;
  });

  const sortedInvoices = [...filteredInvoices];
  if (sort && (sort.key === "daysAged" || sort.key === "amount")) {
    const col = COLS.find((c) => c.key === sort.key);
    if (col) {
      sortedInvoices.sort((a, b) => {
        const av = Number(col.get(a) ?? 0);
        const bv = Number(col.get(b) ?? 0);
        return sort.dir === "asc" ? av - bv : bv - av;
      });
    }
  }

  const hasFilters = search || status !== "all" || analystId !== "all" || Object.values(colFilters).some(Boolean);

  return (
    <div className="p-6 space-y-5 w-full">
      <PageHeader
        eyebrow="Overview"
        title="Receivables"
        subtitle={`Open invoice ledger · As of ${formatDate(new Date().toISOString())}`}
        actions={<ImportArButton />}
      />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-center bg-card p-3 rounded-xl border border-border">
        <SearchBox value={search} onChange={setSearch} placeholder="Search invoices or customers…" className="flex-1" />
        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
          <Select value={status} onValueChange={(v) => setStatus(v as any)}>
            <SelectTrigger className="w-[150px] h-8 text-xs bg-background">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Aging</SelectItem>
              <SelectItem value="not_due">Not Due</SelectItem>
              <SelectItem value="current">Current</SelectItem>
              <SelectItem value="overdue_1_30">1–30 Days</SelectItem>
              <SelectItem value="overdue_31_60">31–60 Days</SelectItem>
              <SelectItem value="overdue_61_90">61–90 Days</SelectItem>
              <SelectItem value="overdue_90_plus">90+ Days</SelectItem>
            </SelectContent>
          </Select>
          <Select value={analystId} onValueChange={setAnalystId}>
            <SelectTrigger className="w-[160px] h-8 text-xs bg-background">
              <SelectValue placeholder="Analyst" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Analysts</SelectItem>
              {analysts?.map((a) => (
                <SelectItem key={a.id} value={String(a.id)}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap cursor-pointer px-1">
            <input type="checkbox" checked={showPaid} onChange={(e) => setShowPaid(e.target.checked)} />
            Show paid{paidCount ? ` (${paidCount})` : ""}
          </label>
          {hasFilters && (
            <button
              className="text-xs text-primary hover:underline font-medium"
              onClick={() => {
                setSearch("");
                setStatus("all");
                setAnalystId("all");
                setColFilters({});
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {capsuleFilter && (
        <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <span>
            Showing <b>{capsuleFilter === "disputed" ? "Disputed" : "PTP / In-transit"}</b> invoices ({filteredInvoices.length}) · status:{" "}
            {(CAPSULE_STATUSES[capsuleFilter] || []).join(", ")}
          </span>
          <button
            onClick={() => {
              setCapsuleFilter(null);
              window.history.replaceState(null, "", "/receivables");
            }}
            className="text-xs text-primary hover:underline font-medium"
          >
            Clear filter
          </button>
        </div>
      )}

      {/* Horizontally Scrollable Invoice Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="w-full min-w-[1280px] text-xs">
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b-border bg-muted/40">
                {COLS.map((c) => (
                  <TableHead
                    key={c.key}
                    className={
                      "text-[11px] font-semibold uppercase tracking-wider p-2.5 whitespace-nowrap " +
                      (c.sticky ? "sticky left-0 z-10 bg-card border-r border-border min-w-[180px]" : "")
                    }
                  >
                    <div className="flex items-center gap-1">
                      <ColumnFilter
                        label={c.label}
                        values={distinctVals[c.key] || []}
                        value={colFilters[c.key] || ""}
                        onChange={(v) => setColFilters((prev) => ({ ...prev, [c.key]: v }))}
                      />
                      {(c.key === "daysAged" || c.key === "amount") && (
                        <button
                          onClick={() =>
                            setSort((prev) =>
                              prev && prev.key === c.key
                                ? { key: c.key, dir: prev.dir === "asc" ? "desc" : "asc" }
                                : { key: c.key, dir: "asc" },
                            )
                          }
                          className="p-0.5 rounded hover:bg-muted text-muted-foreground"
                          title="Sort"
                        >
                          {sort && sort.key === c.key ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}
                        </button>
                      )}
                    </div>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoadingInvoices ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 14 }).map((_, j) => (
                      <TableCell key={j} className="p-2.5">
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : filteredInvoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={14} className="text-center py-10 text-muted-foreground">
                    No invoices found.
                  </TableCell>
                </TableRow>
              ) : (
                sortedInvoices.map((invoice: any) => (
                  <TableRow key={invoice.id} className="hover:bg-muted/40 transition-colors">
                    <TableCell className="p-2.5 font-medium sticky left-0 z-10 bg-card border-r border-border whitespace-nowrap">
                      <Link href={`/customer/${invoice.customerId}`} className="text-primary hover:underline">
                        {invoice.customerName}
                      </Link>
                    </TableCell>
                    <TableCell className="p-2.5 font-mono text-muted-foreground whitespace-nowrap">{invoice.customerId}</TableCell>
                    <TableCell className="p-2.5 font-mono whitespace-nowrap">{invoice.invoiceNumber}</TableCell>
                    <TableCell className="p-2.5 font-mono whitespace-nowrap">{formatDate(invoice.issueDate)}</TableCell>
                    <TableCell className="p-2.5 font-mono whitespace-nowrap">{formatDate(invoice.dueDate)}</TableCell>
                    <TableCell className="p-2.5 whitespace-nowrap">{invoice.txnCurrency ?? "—"}</TableCell>
                    <TableCell className="p-2.5 font-mono tabular-nums text-right whitespace-nowrap">
                      {invoice.txnAmount != null ? invoice.txnAmount.toLocaleString() : "—"}
                    </TableCell>
                    <TableCell className="p-2.5 font-mono tabular-nums text-right whitespace-nowrap">{invoice.daysAged ?? "—"}</TableCell>
                    <TableCell className="p-2.5 font-mono tabular-nums text-right font-semibold whitespace-nowrap">
                      {formatCurrency(invoice.amount, "USD")}
                    </TableCell>
                    <TableCell className="p-2.5 whitespace-nowrap">{invoice.analystName ?? "—"}</TableCell>
                    <TableCell className="p-2.5 whitespace-nowrap">{invoice.category ?? "—"}</TableCell>
                    <TableCell className="p-2.5 whitespace-nowrap">{invoice.invoiceStage || "—"}</TableCell>
                    <TableCell className="p-2.5 whitespace-nowrap">
                      <ActualStageCell invoice={invoice} editable={false} />
                    </TableCell>
                    <TableCell className="p-2.5 whitespace-nowrap">
                      <StatusCell invoice={invoice} editable={false} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {invoicesData && (
        <div className="text-xs text-muted-foreground text-right font-mono">
          Showing {filteredInvoices.length} of {rawInvoices.length} invoices{!showPaid && paidCount ? ` · ${paidCount} paid hidden` : ""}
        </div>
      )}
    </div>
  );
}
