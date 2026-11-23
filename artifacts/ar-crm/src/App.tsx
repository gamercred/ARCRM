import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import Dashboard from "@/pages/dashboard";
import Receivables from "@/pages/receivables";
import Dunning from "@/pages/dunning";
import Compose from "@/pages/compose";
import CashApplication from "@/pages/cash-application";
import PaymentHistory from "@/pages/payment-history";
import Forecast from "@/pages/forecast";
import ForecastVsActual from "@/pages/forecast-vs-actual";
import Slippage from "@/pages/slippage";
import WeeklyStory from "@/pages/weekly-story";
import Analysts from "@/pages/analysts";
import AnalystDashboard from "@/pages/analyst-dashboard";
import Mailbox from "@/pages/mailbox";
import AgingReport from "@/pages/aging-report";
import Customers from "@/pages/customers";
import MyTasks from "@/pages/my-tasks";
import CustomerDetail from "@/pages/customer-detail";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/receivables" component={Receivables} />
        <Route path="/dunning" component={Dunning} />
        <Route path="/compose" component={Compose} />
        <Route path="/cash-application" component={CashApplication} />
        <Route path="/payment-history" component={PaymentHistory} />
        <Route path="/forecast" component={Forecast} />
        <Route path="/forecast-vs-actual" component={ForecastVsActual} />
        <Route path="/slippage" component={Slippage} />
        <Route path="/weekly-story" component={WeeklyStory} />
        <Route path="/aging-report" component={AgingReport} />
        <Route path="/analysts" component={Analysts} />
        <Route path="/analyst/:id" component={AnalystDashboard} />
        <Route path="/customers" component={Customers} />
        <Route path="/my-tasks" component={MyTasks} />
        <Route path="/customer/:id" component={CustomerDetail} />
        <Route path="/mailbox" component={Mailbox} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
