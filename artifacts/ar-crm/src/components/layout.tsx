import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Users,
  Mail,
  Bell,
  FileSpreadsheet,
  Send,
  PenLine,
  Wallet,
  History,
  TrendingUp,
  Target,
  ArrowLeftRight,
  BookOpen,
  Search,
  Menu,
  X,
  Sun,
  Moon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnalystPicker } from "@/components/analyst-picker";
import { supabase } from "@/lib/supabase";
import { useAllInvoices } from "@/lib/supabase-hooks";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [location, navigate] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [auditName, setAuditName] = useState(() => localStorage.getItem("auditName") || "");
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("theme");
    return saved === "light" ? "light" : "dark";
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("theme", theme);
  }, [theme]);

  const { data: openReminders } = useQuery({
    queryKey: ["reminders-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("reminders")
        .select("id", { count: "exact", head: true })
        .eq("done", false);
      if (error) return 0;
      return count ?? 0;
    },
    staleTime: 30_000,
  });

  const { data: allInvoices } = useAllInvoices();

  useEffect(() => {
    const onAudit = () => setAuditName(localStorage.getItem("auditName") || "");
    window.addEventListener("auditNameChanged", onAudit);
    return () => window.removeEventListener("auditNameChanged", onAudit);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const taskBadge = typeof openReminders === "number" && openReminders > 0 ? String(openReminders) : undefined;

  const navGroups = useMemo(
    () => [
      {
        title: "Overview",
        items: [
          { href: "/", label: "Dashboard", icon: LayoutDashboard, exact: true },
          { href: "/receivables", label: "Receivables", icon: FileSpreadsheet, exact: false },
        ],
      },
      {
        title: "Collections",
        items: [
          { href: "/my-tasks", label: "My Tasks", icon: Bell, exact: false, badge: taskBadge },
          { href: "/customers", label: "Customers", icon: Users, exact: false },
          { href: "/analysts", label: "Team Overview", icon: Users, exact: false },
          { href: "/mailbox", label: "Team Mailbox", icon: Mail, exact: false, disabled: true },
          { href: "/dunning", label: "Dunning", icon: Send, exact: false },
          { href: "/compose", label: "Compose", icon: PenLine, exact: false },
        ],
      },
      {
        title: "Cash",
        items: [
          { href: "/cash-application", label: "Cash application", icon: Wallet, exact: false },
          { href: "/payment-history", label: "Payment history", icon: History, exact: false },
        ],
      },
      {
        title: "Reporting",
        items: [
          { href: "/forecast", label: "22-week forecast", icon: TrendingUp, exact: true },
          { href: "/forecast-vs-actual", label: "Forecast vs actual", icon: Target, exact: false },
          { href: "/slippage", label: "Slippage", icon: ArrowLeftRight, exact: false },
          { href: "/weekly-story", label: "Weekly story", icon: BookOpen, exact: false },
        ],
      },
    ],
    [taskBadge],
  );

  const cmdResults = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    const pages = navGroups
      .flatMap((g) => g.items.filter((i: any) => !i.disabled).map((i) => ({ type: "Page", label: i.label, sub: g.title, href: i.href })))
      .filter((p) => !q || p.label.toLowerCase().includes(q) || p.sub.toLowerCase().includes(q));

    const custMap = new Map<string, string>();
    const invHits: { type: string; label: string; sub: string; href: string }[] = [];
    for (const inv of Array.isArray(allInvoices) ? allInvoices : []) {
      const cid = String(inv.customerId || "");
      const cname = String(inv.customerName || "");
      if (cid && cname && !custMap.has(cid)) custMap.set(cid, cname);
      if (q && (String(inv.invoiceNumber || "").toLowerCase().includes(q) || cname.toLowerCase().includes(q)) && invHits.length < 6) {
        invHits.push({
          type: "Invoice",
          label: String(inv.invoiceNumber || cid),
          sub: cname,
          href: cid ? `/customer/${cid}` : "/receivables",
        });
      }
    }

    const custHits = Array.from(custMap.entries())
      .filter(([, cname]) => !q || cname.toLowerCase().includes(q))
      .slice(0, q ? 6 : 3)
      .map(([cid, cname]) => ({ type: "Customer", label: cname, sub: cid, href: `/customer/${cid}` }));

    return [...pages.slice(0, 6), ...custHits, ...invHits].slice(0, 12);
  }, [cmdQuery, navGroups, allInvoices]);

  const isDesktop = typeof window !== "undefined" && Boolean((window as any).desktopEnv?.isDesktop);

  function renderSidebarContent(onNavigate?: () => void) {
    return (
      <>
        <div className="h-14 flex items-center justify-between px-5 border-b border-sidebar-border">
          <div className="flex items-center gap-2 text-sidebar-foreground font-bold tracking-tight">
            <div className="w-6 h-6 bg-primary rounded flex items-center justify-center shrink-0">
              <span className="text-primary-foreground text-[10px] font-bold leading-none">CB</span>
            </div>
            CollectBase
          </div>
          {onNavigate && (
            <button onClick={onNavigate} className="md:hidden text-sidebar-foreground/70 hover:text-sidebar-foreground">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <nav className="p-3 flex-1 overflow-y-auto">
          <div className="space-y-5">
            {navGroups.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/45">{group.title}</div>
                <div className="space-y-0.5">
                  {group.items.map((item: any) => {
                    const isActive = item.exact ? location === item.href : location.startsWith(item.href);
                    const Icon = item.icon;
                    if (item.disabled) {
                      return (
                        <div key={item.href} title="Coming soon" className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium text-sidebar-foreground/35 cursor-not-allowed select-none">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="flex-1">{item.label}</span>
                          <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-sidebar-accent/40 text-sidebar-foreground/50">soon</span>
                        </div>
                      );
                    }
                    return (
                      <Link key={item.href} href={item.href} onClick={onNavigate}>
                        <div
                          className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                            isActive
                              ? "bg-sidebar-accent text-sidebar-foreground font-semibold"
                              : "text-sidebar-foreground/70 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
                          }`}
                        >
                          <Icon className={"w-4 h-4 shrink-0 " + (isActive ? "text-primary" : "opacity-60")} />
                          <span className="flex-1">{item.label}</span>
                          {item.badge && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-500 text-white leading-none">{item.badge}</span>
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </nav>
        <div className="p-3 border-t border-sidebar-border">
          <div className="text-[10px] text-sidebar-foreground/50 flex items-center justify-between px-1">
            <span>CollectBase</span>
            <span className="font-mono">{isDesktop ? "PC Desktop" : "Web"}</span>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Desktop Sidebar */}
      <aside className="w-56 border-r border-sidebar-border bg-sidebar text-sidebar-foreground hidden md:flex flex-col shrink-0">
        {renderSidebarContent()}
      </aside>

      {/* Mobile / Narrow Window Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-sidebar text-sidebar-foreground flex flex-col h-full z-10 border-r border-sidebar-border">
            {renderSidebarContent(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      <main className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-border flex items-center justify-between gap-3 px-4 md:px-5 bg-card shrink-0">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden h-8 w-8 text-muted-foreground shrink-0"
              onClick={() => setMobileOpen(true)}
              title="Open menu"
            >
              <Menu className="w-4 h-4" />
            </Button>
            <button
              onClick={() => setCmdOpen(true)}
              className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-lg border border-border bg-background text-xs text-muted-foreground hover:border-primary/60 transition-colors w-full max-w-sm"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Jump to customer, invoice, or page…</span>
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-card border border-border font-mono text-[10px] shrink-0">Ctrl K</kbd>
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block">
              <AnalystPicker />
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground h-8 w-8"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
            <Link href="/my-tasks">
              <Button variant="ghost" size="icon" className="text-muted-foreground h-8 w-8 relative" title="My Tasks">
                <Bell className="w-4 h-4" />
                {taskBadge && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {taskBadge}
                  </span>
                )}
              </Button>
            </Link>
            <div
              title={auditName || "Select your name"}
              className="w-7 h-7 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center text-[10px] font-bold text-primary"
            >
              {getInitials(auditName)}
            </div>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </main>

      {/* Ctrl+K Command Palette */}
      {cmdOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-black/50" onClick={() => setCmdOpen(false)}>
          <div
            className="bg-card border border-border rounded-xl w-full max-w-md shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border flex items-center gap-2">
              <Search className="w-4 h-4 text-muted-foreground shrink-0" />
              <input
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && cmdResults.length > 0) {
                    navigate(cmdResults[0].href);
                    setCmdOpen(false);
                    setCmdQuery("");
                  }
                }}
                placeholder="Search pages, customers, or invoice #…"
                className="w-full bg-transparent text-sm focus:outline-none"
              />
              <button onClick={() => setCmdOpen(false)} className="text-[11px] text-muted-foreground px-1.5 py-0.5 rounded border border-border">
                Esc
              </button>
            </div>
            <div className="p-2 max-h-72 overflow-y-auto space-y-0.5">
              {cmdResults.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">No matching pages, customers, or invoices.</div>
              ) : (
                cmdResults.map((item, idx) => (
                  <button
                    key={`${item.type}-${item.href}-${idx}`}
                    onClick={() => {
                      navigate(item.href);
                      setCmdOpen(false);
                      setCmdQuery("");
                    }}
                    className="w-full px-3 py-2 rounded-md hover:bg-muted/60 flex items-center justify-between gap-2 text-left text-xs"
                  >
                    <span className="font-medium truncate">{item.label}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {item.sub} · {item.type}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
