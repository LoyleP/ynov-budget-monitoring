import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { BudgetTree } from "@/components/budget-tree";
import { getBudgetDetails, getBudgetLines } from "@/lib/queries";
import { formatK as kfmt } from "@/lib/format";
import { fr } from "@/messages/fr";



async function BudgetPageContent() {
  const [lines, details] = await Promise.all([getBudgetLines(), getBudgetDetails()]);
  const info = lines.filter((l) => l.kind === "info");

  return (
    <main className="page-width w-full flex-1 px-4 py-6 sm:px-6 lg:px-10">

      <BudgetTree lines={lines} details={details} />

      {info.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          {fr.budget.indicators} : {info.map((i) => `${i.label} ${kfmt(i.forecast)}`).join(" · ")}
        </p>
      )}
    </main>
  );
}

export default function BudgetPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BudgetPageContent />
    </Suspense>
  );
}
