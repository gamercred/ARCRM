import { Link, useLocation } from "wouter";
import { LayoutDashboard, Users, Mail, Bell, FileSpreadsheet, Send, PenLine, Wallet, History, TrendingUp, Target, ArrowLeftRight, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  const navGroups = [
    { title: "Overview", items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { href: "/receivables", label: "Receivables", icon: FileSpreadsheet, exact: false },
    ]},
    { title: "Collections", items: [
      { href: "/my-tasks", label: "My Tasks", icon: Bell, exact: false, badge: "3" },
      { href: "/customers", label: "Customers", icon: Users, exact: false },
      { href: "/analysts", label: "Team Overview", icon: Users, exact: false },
      { href: "/mailbox", label: "Team Mailbox", icon: Mail, exact: false, disabled: true },
      { href: "/dunning", label: "Dunning", icon: Send, exact: false },
      { href: "/compose", label: "Compose", icon: PenLine, exact: false },
    ]},
    { title: "Cash", items: [
      { href: "/cash-application", label: "Cash application", icon: Wallet, exact: false },
      { href: "/payment-history", label: "Payment history", icon: History, exact: false },
    ]},
    { title: "Reporting", items: [
      { href: "/forecast", label: "22-week forecast", icon: TrendingUp, exact: true },
      { href: "/forecast-vs-actual", label: "Forecast vs actual", icon: Target, exact: false },
      { href: "/slippage", label: "Slippage", icon: ArrowLeftRight, exact: false },
      { href: "/weekly-story", label: "Weekly story", icon: BookOpen, exact: false },
    ]},
  ];

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside className="w-56 border-r border-sidebar-border bg-sidebar text-sidebar-foreground flex flex-col hidden md:flex shrink-0">
        <div className="h-14 flex items-center px-5 border-b border-sidebar-border">
          <div className="flex items-center gap-2 text-sidebar-foreground font-bold tracking-tight">
            <div className="w-6 h-6 bg-primary rounded flex items-center justify-center shrink-0">
              <span className="text-primary-foreground text-[10px] font-bold leading-none">AR</span>
            </div>
            CollectBase
          </div>
        </div>
        <nav className="p-3 flex-1 overflow-y-auto">
          <div className="space-y-5">
            {navGroups.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/45">{group.title}</div>
                <div className="space-y-0.5">
                  {group.items.map((item: any) => {
                    const isActive = item.exact ? location === item.href : location.startsWith(item.href);
                    const Icon2 = item.icon;
                    if (item.disabled) {
                      return (
                        <div key={item.href} title="Coming soon" className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium text-sidebar-foreground/35 cursor-not-allowed select-none">
                          <Icon2 className="w-4 h-4 shrink-0" />
                          <span className="flex-1">{item.label}</span>
                          <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-sidebar-accent/40 text-sidebar-foreground/50">soon</span>
                        </div>
                      );
                    }
                    const Icon = item.icon;
                    return (
                      <Link key={item.href} href={item.href}>
                        <div className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                          isActive
                            ? "bg-sidebar-accent text-sidebar-foreground font-semibold"
                            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
                        }`}>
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
          <div className="text-[10px] text-sidebar-foreground/40 text-center">CollectBase MVP</div>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-border flex items-center justify-between px-5 bg-card shrink-0">
          <div className="font-bold text-primary md:hidden">CollectBase</div>
          <div className="hidden md:flex flex-1" />
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="text-muted-foreground h-8 w-8">
              <Bell className="w-4 h-4" />
            </Button>
            <div className="w-7 h-7 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center text-[10px] font-bold text-primary">
              SM
            </div>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
