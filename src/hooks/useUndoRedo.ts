import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface HistoryEntry<T> {
  id: string;
  label: string;
  at: number;
  value: T;
}

const MAX_HISTORY = 50;

export interface UndoRedoApi<T> {
  entries: readonly HistoryEntry<T>[];
  index: number;
  canUndo: boolean;
  canRedo: boolean;
  resetHistory: (initial: T, label?: string) => void;
  push: (value: T, label: string, coalesceKey?: string) => void;
  undo: () => T | null;
  redo: () => T | null;
  jumpTo: (targetIndex: number) => T | null;
}

/**
 * Undo / Redo stack with named change history timeline and automatic coalescing
 * for continuous slider drags so dragging a knob creates one clean history step.
 */
export function useUndoRedo<T>(initialValue: T): UndoRedoApi<T> {
  const [state, setState] = useState<{ entries: HistoryEntry<T>[]; index: number }>(() => ({
    entries: [
      {
        id: crypto.randomUUID(),
        label: 'Начальное состояние',
        at: Date.now(),
        value: structuredClone(initialValue),
      },
    ],
    index: 0,
  }));

  const lastCoalesce = useRef<{ key: string; at: number } | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const resetHistory = useCallback((initial: T, label = 'Загружено состояние') => {
    lastCoalesce.current = null;
    setState({
      entries: [
        {
          id: crypto.randomUUID(),
          label,
          at: Date.now(),
          value: structuredClone(initial),
        },
      ],
      index: 0,
    });
  }, []);

  const push = useCallback((value: T, label: string, coalesceKey?: string) => {
    const now = Date.now();
    const prevCoalesce = lastCoalesce.current;
    const shouldCoalesce =
      Boolean(coalesceKey) &&
      prevCoalesce !== null &&
      prevCoalesce.key === coalesceKey &&
      now - prevCoalesce.at < 700;

    if (coalesceKey) lastCoalesce.current = { key: coalesceKey, at: now };
    else lastCoalesce.current = null;

    setState((prev) => {
      const cloned = structuredClone(value);
      if (shouldCoalesce && prev.entries[prev.index]) {
        const nextEntries = prev.entries.slice(0, prev.index + 1);
        nextEntries[prev.index] = {
          ...nextEntries[prev.index]!,
          label,
          at: now,
          value: cloned,
        };
        return { entries: nextEntries, index: prev.index };
      }

      const trimmed = prev.entries.slice(0, prev.index + 1);
      trimmed.push({ id: crypto.randomUUID(), label, at: now, value: cloned });
      const capped = trimmed.length > MAX_HISTORY ? trimmed.slice(-MAX_HISTORY) : trimmed;
      return { entries: capped, index: capped.length - 1 };
    });
  }, []);

  const undo = useCallback((): T | null => {
    lastCoalesce.current = null;
    const { entries, index } = stateRef.current;
    if (index <= 0) return null;
    const target = entries[index - 1];
    if (!target) return null;
    setState({ entries, index: index - 1 });
    return structuredClone(target.value);
  }, []);

  const redo = useCallback((): T | null => {
    lastCoalesce.current = null;
    const { entries, index } = stateRef.current;
    if (index >= entries.length - 1) return null;
    const target = entries[index + 1];
    if (!target) return null;
    setState({ entries, index: index + 1 });
    return structuredClone(target.value);
  }, []);

  const jumpTo = useCallback((targetIndex: number): T | null => {
    lastCoalesce.current = null;
    const { entries } = stateRef.current;
    const target = entries[targetIndex];
    if (!target) return null;
    setState({ entries, index: targetIndex });
    return structuredClone(target.value);
  }, []);

  return useMemo(
    () => ({
      entries: state.entries,
      index: state.index,
      canUndo: state.index > 0,
      canRedo: state.index < state.entries.length - 1,
      resetHistory,
      push,
      undo,
      redo,
      jumpTo,
    }),
    [state.entries, state.index, resetHistory, push, undo, redo, jumpTo],
  );
}
