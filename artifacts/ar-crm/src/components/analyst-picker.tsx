import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export function AnalystPicker() {
  const qc = useQueryClient();
  const { data: analysts } = useQuery({
    queryKey: ["analysts-picker"],
    queryFn: async () => {
      const { data, error } = await supabase.from("analysts").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });
  const [current, setCurrent] = useState(() => localStorage.getItem("auditName") || "");

  return (
    <select
      value={current}
      onChange={(e) => {
        const val = e.target.value;
        setCurrent(val);
        if (val) localStorage.setItem("auditName", val);
        else localStorage.removeItem("auditName");
        window.dispatchEvent(new Event("auditNameChanged"));
        qc.invalidateQueries();
      }}
      className="bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
      title="Your name (recorded on every change)"
    >
      <option value="">Acting as…</option>
      {(analysts as any[] | undefined)?.map((a) => (
        <option key={a.id} value={a.name}>
          {a.name}
        </option>
      ))}
    </select>
  );
}
