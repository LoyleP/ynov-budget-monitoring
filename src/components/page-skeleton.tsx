export function PageSkeleton({ cards = true }: { cards?: boolean }) {
  return (
    <main aria-busy="true" className="page-width w-full flex-1 px-4 py-6 sm:px-6 lg:px-10">
      {cards && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted/60" />)}
        </div>
      )}
      <div className="mt-6 space-y-1">
        <div className="h-8 animate-pulse rounded-t-xl bg-muted/60" />
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-12 animate-pulse bg-muted/30" />)}
      </div>
    </main>
  );
}
