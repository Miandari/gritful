'use client';

import { useState } from 'react';

export function PrivateNote({ note, onChange }: { note: string; onChange: (note: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(note)}
        className="block min-h-11 max-w-full truncate rounded-lg text-left text-[0.9375rem] text-muted-foreground underline decoration-1 underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {note ? `Your note: ${note}` : 'Add a private note'}
      </button>
    );
  }
  return (
    <label className="mt-2 block text-sm text-muted-foreground">
      Private note, only you can see it
      <textarea
        autoFocus
        rows={2}
        maxLength={2000}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(e.target.value);
        }}
        onBlur={() => setDraft(null)}
        className="field-sizing-content mt-1 block min-h-16 w-full resize-none rounded-xl border border-input bg-card px-3.5 py-2.5 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
      />
    </label>
  );
}
