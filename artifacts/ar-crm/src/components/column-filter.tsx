import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";

export function ColumnFilter({
  label,
  values,
  value,
  onChange,
}: {
  label: string;
  values: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const [query, setQuery] = useState("");
  const active = value !== "";
  const filtered = query
    ? values.filter((v) => (v || "(blank)").toLowerCase().includes(query.toLowerCase()))
    : values;

  return (
    <div className="flex items-center gap-1">
      <span>{label}</span>
      <DropdownMenu onOpenChange={(open) => { if (!open) setQuery(""); }}>
        <DropdownMenuTrigger asChild>
          <button
            className={`p-0.5 rounded hover:bg-muted ${active ? "text-primary" : "text-muted-foreground"}`}
            title="Filter"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56 p-1">
          {values.length > 6 && (
            <div className="p-1.5 border-b border-border mb-1 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
              <Search className="w-3 h-3 text-muted-foreground shrink-0" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Filter values…"
                className="w-full bg-transparent text-xs focus:outline-none"
              />
            </div>
          )}
          <div className="max-h-60 overflow-y-auto">
            <DropdownMenuItem onClick={() => onChange("")}>
              <span className={!active ? "font-semibold" : ""}>All</span>
            </DropdownMenuItem>
            {filtered.map((v) => (
              <DropdownMenuItem key={v} onClick={() => onChange(v)}>
                <span className={value === v ? "font-semibold text-primary" : ""}>
                  {v || "(blank)"}
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
