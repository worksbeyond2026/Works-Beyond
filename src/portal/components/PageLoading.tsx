/** Shown instantly while a portal page loads, so a click never looks ignored. */
export function PageLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="grid gap-6">
      <span className="sr-only">{label}</span>
      <div className="grid gap-3">
        <div className="skeleton h-3 w-24" />
        <div className="skeleton h-9 w-72 max-w-full" />
        <div className="skeleton h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-28 !rounded-[1.5rem]" />)}
      </div>
      <div className="skeleton h-64 !rounded-[1.5rem]" />
    </div>
  );
}
