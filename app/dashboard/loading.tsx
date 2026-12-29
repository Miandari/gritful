/** The shape of Today, shown while it is on its way. */
export default function Loading() {
  return (
    <main aria-busy="true" aria-label="Loading" className="mx-auto max-w-xl px-5 pt-7 pb-16 sm:pt-10">
      <div className="h-10 w-44 rounded-lg bg-muted" />
      <div className="mt-3 h-5 w-56 rounded-lg bg-muted" />
      <div className="mt-10 ml-8 h-7 w-48 rounded-lg bg-muted" />
      {[40, 28, 36, 24, 32].map((width) => (
        <div key={width} className="mt-5 ml-8 flex items-center gap-3.5">
          <span className="size-7 rounded-full border-2 border-border" />
          <span className="h-5 rounded-lg bg-muted" style={{ width: `${width}%` }} />
        </div>
      ))}
    </main>
  );
}
