import { useState } from 'react';

/**
 * Unsubmitted dialog input for the current login only.
 *
 * Drafts live in memory: they survive closing a dialog (backdrop click, Escape, cancel) but are
 * dropped on page reload, logout or account switch, and are never written to browser storage.
 * Callers must leave secrets (passwords, API keys, tokens) and File objects out of snapshots.
 */
const drafts = new Map<string, unknown>();
// Keys whose dialog submitted successfully; later renders of that dialog must not re-store.
const finished = new Set<string>();
let owner: number | null = null;

export function setDialogDraftOwner(userId: number | null) {
  if (owner !== userId) clearDialogDrafts();
  owner = userId;
}

export function clearDialogDrafts() {
  drafts.clear();
  finished.clear();
}

/**
 * Read a draft without a hook, for seeding form state before the dialog's own hooks; pair it
 * with useDialogDraft (same key) later in the component for the notice, clear and discard.
 */
export function readDialogDraft<T>(key: string | null): T | undefined {
  return key === null ? undefined : (drafts.get(key) as T | undefined);
}

/** Build a draft key; include the record version when editing so stale drafts are not reused. */
export function dialogDraftKey(...parts: Array<string | number | null | undefined>) {
  return parts.map((part) => (part === null || part === undefined ? '-' : String(part))).join(':');
}

export type DialogDraft<T> = {
  /** Snapshot restored when the dialog opened; seed form state from it. */
  saved: T | undefined;
  restored: boolean;
  /** Call after a successful submit so the draft is not offered again. */
  clear: () => void;
  /** Forget the draft; the dialog resets its own fields to the original values. */
  discard: () => void;
  store: (snapshot: T, dirty: boolean) => void;
};

// Uses only useState so existing dialogs keep their hook order and lightweight test harnesses.
export function useDialogDraft<T>(key: string | null): DialogDraft<T> {
  const [saved, setSaved] = useState(() => {
    if (key !== null) finished.delete(key);
    return readDialogDraft<T>(key);
  });
  const [restored, setRestored] = useState(saved !== undefined);
  return {
    saved,
    restored,
    clear() {
      if (key !== null) {
        drafts.delete(key);
        finished.add(key);
      }
      setSaved(undefined);
      setRestored(false);
    },
    discard() {
      if (key !== null) drafts.delete(key);
      setSaved(undefined);
      setRestored(false);
    },
    store(snapshot: T, dirty: boolean) {
      if (key === null || finished.has(key)) return;
      if (dirty) drafts.set(key, snapshot);
      else drafts.delete(key);
    },
  };
}

/**
 * Keep the draft in step with the form; an unchanged form removes its draft. Writing the
 * in-memory map during render is idempotent, so no effect is needed.
 */
export function useDialogDraftSync<T>(draft: DialogDraft<T>, snapshot: T, dirty: boolean) {
  draft.store(snapshot, dirty);
}

/** Draft for the common "handling status + note" dialogs; key them by record revision. */
export function useHandlingDraft<S>(key: string | null, initialState: S, initialNote: string) {
  const draft = useDialogDraft<{ state: S; note: string }>(key);
  const [state, setState] = useState<S>(draft.saved ? draft.saved.state : initialState);
  const [note, setNote] = useState(draft.saved ? draft.saved.note : initialNote);
  useDialogDraftSync(draft, { state, note }, state !== initialState || note !== initialNote);
  return {
    draft,
    state,
    setState,
    note,
    setNote,
    reset() {
      setState(initialState);
      setNote(initialNote);
    },
  };
}
