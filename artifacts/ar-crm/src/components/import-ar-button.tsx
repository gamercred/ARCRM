import { useRef, useState } from "react";
import * as XLSX from "xlsx";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";
import { btnPrimary, btnSecondary } from "@/components/page-kit";

export function ImportArButton() {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast({ variant: "destructive", title: "File too large", description: "Import file exceeds 10 MB limit." });
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setPendingFile(file);
  }

  async function confirmImport() {
    const file = pendingFile;
    if (!file) return;
    setPendingFile(null);
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { cellDates: true });
      const ws = wb.Sheets["AR Aging"] ?? wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json<any>(ws, { defval: "" });

      const fmt = (v: any) => {
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        const s = String(v || "");
        return s.length >= 10 ? s.slice(0, 10) : s || "1970-01-01";
      };
      const num = (v: any) => {
        const n = Number(String(v).replace(/[^0-9.-]/g, ""));
        return isNaN(n) ? 0 : n;
      };
      const intOrNull = (v: any) => {
        const n = parseInt(String(v).replace(/[^0-9-]/g, ""), 10);
        return isNaN(n) ? null : n;
      };
      const slug = (name: string) =>
        name.trim().toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "") +
        "@import.local";

      const rows = raw.filter(
        (r) =>
          String(r["Invoice number"] || "").trim() !== "" &&
          String(r["Txn currency"] || "").toLowerCase() !== "total",
      );

      const existing = await supabase.from("invoices").select("invoice_number, status, comments");
      if (existing.error) throw new Error("Reading existing: " + existing.error.message);
      const preserve = new Map<string, { status: any; comments: any }>();
      for (const e of existing.data || [])
        preserve.set(String(e.invoice_number), { status: e.status, comments: e.comments });

      let del = await supabase.from("invoices").delete().neq("id", "__none__");
      if (del.error) throw new Error("Clearing invoices: " + del.error.message);
      del = await supabase.from("analysts").delete().neq("id", 0);
      if (del.error) throw new Error("Clearing analysts: " + del.error.message);

      const collectors = Array.from(
        new Set(
          rows.map((r) => String(r["Collector"] || "").trim()).filter((c) => c.length > 0),
        ),
      );
      const nameToId = new Map<string, number>();
      if (collectors.length > 0) {
        const ins = await supabase
          .from("analysts")
          .insert(collectors.map((name) => ({ name, email: slug(name) })))
          .select();
        if (ins.error) throw new Error("Creating analysts: " + ins.error.message);
        for (const a of ins.data as any[]) nameToId.set(a.name, a.id);
      }

      const invoiceRows = rows.map((r) => {
        const invNo = String(r["Invoice number"]);
        const prev = preserve.get(invNo);
        const sheetComment = String(r["Comments"] || "").trim();
        const collector = String(r["Collector"] || "").trim();
        return {
          id: crypto.randomUUID(),
          invoice_number: invNo,
          customer_id: String(r["Customer ID"] || ""),
          customer_name: String(r["Customer name"] || ""),
          amount: num(r["Total Open (USD)"]),
          paid_amount: 0,
          currency: "USD",
          issue_date: fmt(r["Invoice date"]),
          due_date: fmt(r["Due date"]),
          analyst_id: collector ? nameToId.get(collector) ?? null : null,
          txn_currency: String(r["Txn currency"] || "").trim() || null,
          txn_amount: num(r["Txn amount"]),
          days_aged: intOrNull(r["Days aged"]),
          category: String(r["Category"] || "").trim() || null,
          comments: prev ? prev.comments : sheetComment || null,
          status: prev ? prev.status : null,
          invoice_stage: String(r["Invoice Stage"] || "").trim() || null,
        };
      });

      const insInv = await supabase.from("invoices").insert(invoiceRows);
      if (insInv.error) throw new Error("Inserting invoices: " + insInv.error.message);

      await qc.invalidateQueries();
      toast({
        title: "AR Sheet Imported",
        description: `${invoiceRows.length} invoices and ${collectors.length} collectors synced. Status & comments preserved.`,
      });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Import failed", description: err?.message || String(err) });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls"
        onChange={onFileSelected}
        style={{ display: "none" }}
      />
      <button onClick={() => inputRef.current?.click()} disabled={busy} className={btnPrimary}>
        {busy ? "Importing..." : "Import AR Sheet"}
      </button>

      {pendingFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-card border border-border rounded-xl w-full max-w-md p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-sm font-semibold">Replace AR Dataset?</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Importing <span className="font-mono text-foreground">{pendingFile.name}</span> will replace current open invoices and collectors while preserving analyst Status and Comments.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setPendingFile(null);
                  if (inputRef.current) inputRef.current.value = "";
                }}
                className={btnSecondary}
              >
                Cancel
              </button>
              <button onClick={confirmImport} className={btnPrimary}>
                Confirm Import
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
