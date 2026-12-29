interface Stat {
  label: string;
  value: React.ReactNode;
  note?: string;
}

/** A few numbers on one line, without a box around each. */
export function Stats({ items }: { items: Stat[] }) {
  return (
    <dl className={`grid gap-x-6 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-10 ${items.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {items.map(({ label, value, note }) => (
        <div key={label}>
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd>
            <span className="font-serif text-3xl leading-tight font-semibold tracking-tight">{value}</span>
            {note && <span className="block text-sm text-muted-foreground">{note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
