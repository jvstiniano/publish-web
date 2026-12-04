import { useCallback, useRef, useState } from 'react';
import type { RectMm } from '@/features/maquetacion/utils/canvasGeometry';
import type { CanvasDocumentV1 } from '@/features/maquetacion/utils/documentState';

export type UndoableEntry =
  | {
      kind: 'document';
      before: CanvasDocumentV1;
      after: CanvasDocumentV1;
    }
  | {
      kind: 'placement_geometry';
      placementId: number;
      before: RectMm;
      after: RectMm;
    };

export interface UseMaquetacionUndoRedoResult {
  canUndo: boolean;
  canRedo: boolean;
  push: (entry: UndoableEntry) => void;
  popUndo: () => UndoableEntry | null;
  popRedo: () => UndoableEntry | null;
  clear: () => void;
}

const MAX_HISTORY = 50;

/**
 * Session-scoped Undo/Redo stack for document & placement geometry edits (MQ-D2).
 * Placing and removing content are excluded; a `409` on undo/redo calls `clear()`.
 */
export function useMaquetacionUndoRedo(): UseMaquetacionUndoRedoResult {
  const pastRef = useRef<UndoableEntry[]>([]);
  const futureRef = useRef<UndoableEntry[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const push = useCallback((entry: UndoableEntry) => {
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), entry];
    futureRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, []);

  const popUndo = useCallback((): UndoableEntry | null => {
    const past = pastRef.current;
    if (past.length === 0) return null;
    const entry = past[past.length - 1];
    pastRef.current = past.slice(0, -1);
    futureRef.current = [...futureRef.current, entry];
    setCanUndo(pastRef.current.length > 0);
    setCanRedo(true);
    return entry;
  }, []);

  const popRedo = useCallback((): UndoableEntry | null => {
    const future = futureRef.current;
    if (future.length === 0) return null;
    const entry = future[future.length - 1];
    futureRef.current = future.slice(0, -1);
    pastRef.current = [...pastRef.current, entry];
    setCanUndo(true);
    setCanRedo(futureRef.current.length > 0);
    return entry;
  }, []);

  const clear = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    setCanUndo(false);
    setCanRedo(false);
  }, []);

  return {
    canUndo,
    canRedo,
    push,
    popUndo,
    popRedo,
    clear,
  };
}
