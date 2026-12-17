"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Tracks in-flight async actions (delete, restore, export, save...) by key.
 *
 *   const { run, isPending } = useAsyncAction();
 *   <button disabled={isPending(`delete-${id}`)} onClick={() => run(`delete-${id}`, () => handleDelete(id))}>
 *
 * - `run(key, task)` calls `task()` immediately (synchronously, so handlers that call
 *   e.preventDefault() keep working) and marks `key` as pending until it settles,
 *   whether it succeeds or throws.
 * - While a key is pending, further `run` calls with the same key are ignored, which
 *   prevents accidental duplicate submissions from double clicks.
 * - The task's own success/error handling (toasts, state updates) is left untouched.
 */
export default function useAsyncAction() {
  const running = useRef(new Set());
  const [pending, setPending] = useState(() => new Set());

  const run = useCallback(async (key, task) => {
    if (running.current.has(key)) return undefined;
    running.current.add(key);
    setPending(new Set(running.current));
    try {
      return await task();
    } finally {
      running.current.delete(key);
      setPending(new Set(running.current));
    }
  }, []);

  const isPending = useCallback((key) => pending.has(key), [pending]);

  return { run, isPending, anyPending: pending.size > 0 };
}
