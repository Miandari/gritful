'use client';

import { useEffect, useRef, useState } from 'react';

interface StoredEntry {
  metric_data?: Record<string, any> | null;
  notes?: string | null;
}

const NOTE = 'note:'; // Not a possible metric id, so it can share the touched set.

/**
 * What someone is typing into one day's entry form.
 *
 * Saving, finishing a weekly task or a new day all refresh the page's data
 * while the form is open. Fields the person has touched since the last save
 * keep what they typed; every other field follows the stored entry.
 *
 * Give the component that uses this a `key` with the entry date in it when
 * the same form can switch between days.
 */
export function useEntryDraft(entry: StoredEntry | null | undefined) {
  const [values, setValues] = useState<Record<string, any>>(entry?.metric_data || {});
  const [note, setNoteState] = useState(entry?.notes || '');
  const [isDirty, setIsDirty] = useState(false);
  const touched = useRef(new Set<string>());
  const latest = useRef({ values, note });

  useEffect(() => {
    latest.current = { values, note };
  }, [values, note]);

  useEffect(() => {
    setValues((current) => {
      const next = { ...(entry?.metric_data || {}) };
      touched.current.forEach((id) => {
        if (id !== NOTE) next[id] = current[id];
      });
      return next;
    });
    if (!touched.current.has(NOTE)) setNoteState(entry?.notes || '');
  }, [entry]);

  const touch = (id: string) => {
    touched.current.add(id);
    setIsDirty(true);
  };

  return {
    values,
    note,
    isDirty,
    setValue: (id: string, value: any) => {
      touch(id);
      setValues((current) => ({ ...current, [id]: value }));
    },
    setNote: (text: string) => {
      touch(NOTE);
      setNoteState(text);
    },
    /** Call after a save with what was sent. Anything typed meanwhile stays unsaved. */
    markSaved: (sentValues: Record<string, any>, sentNote?: string) => {
      const now = latest.current;
      [...touched.current].forEach((id) => {
        const unchanged = id === NOTE ? now.note === sentNote : now.values[id] === sentValues[id];
        if (unchanged) touched.current.delete(id);
      });
      setIsDirty(touched.current.size > 0);
    },
    /** Forget everything typed, for example after deleting the entry. */
    clear: () => {
      touched.current.clear();
      setIsDirty(false);
      setValues({});
      setNoteState('');
    },
  };
}
