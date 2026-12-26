import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { logAudit } from "@/lib/audit";
import { toast } from "@/hooks/use-toast";

export function CommentsCell({ invoice, editable = true }: { invoice: any; editable?: boolean }) {
  const qc = useQueryClient();
  const original = invoice.comments ?? "";
  const [value, setValue] = useState<string>(original);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (value === original) return;
    setSaving(true);
    const { error } = await supabase
      .from("invoices")
      .update({ comments: value || null })
      .eq("id", invoice.id);
    if (!error) {
      await logAudit(invoice, "comments", original, value);
      qc.invalidateQueries({ queryKey: ["invoices"] });
    }
    setSaving(false);
    if (error) toast({ variant: "destructive", title: "Could not save comment", description: error.message });
  }

  if (!editable) return <span className="text-sm break-words">{value || "—"}</span>;
  return (
    <input
      value={value}
      disabled={saving}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      placeholder="Add comment..."
      className="w-full bg-background border border-border rounded px-2 py-1 text-sm"
    />
  );
}
