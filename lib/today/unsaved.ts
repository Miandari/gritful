/**
 * Changes on Today that have not reached the server yet, kept on the phone.
 * iOS can close the app at any moment without a word; the next launch picks
 * these up, shows them and sends them. Logging out removes them.
 */
const KEY = 'gritful-unsaved';

export function readUnsaved<T>(): Record<string, T> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

export function writeUnsaved(changes: Record<string, unknown>) {
  try {
    if (Object.keys(changes).length) localStorage.setItem(KEY, JSON.stringify(changes));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is full or blocked. The changes are still on screen and being sent.
  }
}

export const forgetUnsaved = () => writeUnsaved({});
