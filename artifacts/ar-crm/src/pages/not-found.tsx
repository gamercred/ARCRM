import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { btnPrimary } from "@/components/page-kit";

export default function NotFound() {
  return (
    <div className="h-full w-full flex items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md bg-card border-border">
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-7 w-7 text-destructive shrink-0" />
            <h1 className="text-xl font-semibold text-foreground">404 Page Not Found</h1>
          </div>
          <p className="text-xs text-muted-foreground">
            The page you requested does not exist or has been moved.
          </p>
          <Link href="/" className={btnPrimary}>
            Back to Dashboard
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
