import {
  IconCursorText,
  IconHash,
  IconLine,
  IconNote,
  IconPointer,
  IconPointerBolt,
  IconSquare,
  IconTextWrapDisabled,
} from '@tabler/icons-react';
import { useEffect, useRef, type ReactNode } from 'react';
import type { MaquetacionTool } from '@/features/maquetacion/constants';

interface ToolItem {
  id: MaquetacionTool;
  label: string;
  shortcut: string;
  icon: ReactNode;
  group: 'selection' | 'draw';
}

const TOOL_ITEMS: ToolItem[] = [
  {
    id: 'select',
    label: 'Selección',
    shortcut: 'V',
    icon: <IconPointer size={18} aria-hidden="true" />,
    group: 'selection',
  },
  {
    id: 'direct_select',
    label: 'Selección directa (imagen)',
    shortcut: 'A',
    icon: <IconPointerBolt size={18} aria-hidden="true" />,
    group: 'selection',
  },
  {
    id: 'text',
    label: 'Texto (doble clic abre Redacción)',
    shortcut: 'T',
    icon: <IconCursorText size={18} aria-hidden="true" />,
    group: 'selection',
  },
  {
    id: 'note',
    label: 'Nota adhesiva',
    shortcut: 'N',
    icon: <IconNote size={18} aria-hidden="true" />,
    group: 'selection',
  },
  {
    id: 'rule',
    label: 'Filete',
    shortcut: '\\',
    icon: <IconLine size={18} aria-hidden="true" />,
    group: 'draw',
  },
  {
    id: 'box',
    label: 'Recuadro',
    shortcut: 'F',
    icon: <IconSquare size={18} aria-hidden="true" />,
    group: 'draw',
  },
  {
    id: 'folio',
    label: 'Folio',
    shortcut: '',
    icon: <IconHash size={18} aria-hidden="true" />,
    group: 'draw',
  },
  {
    id: 'exclusion',
    label: 'Exclusión de texto',
    shortcut: '',
    icon: <IconTextWrapDisabled size={18} aria-hidden="true" />,
    group: 'draw',
  },
];

export interface MaquetacionToolbarProps {
  activeTool: MaquetacionTool;
  onSelectTool: (tool: MaquetacionTool) => void;
  canDraw: boolean;
  canvasId?: string;
}

/**
 * Accessible vertical InDesign-style tool palette.
 * Follows modern-web-guidance `toolbar`: `role="toolbar"`, `aria-orientation="vertical"`,
 * `focusgroup="toolbar wrap block"` with roving-tabindex fallback only when native `focusGroup`
 * is unsupported, `aria-pressed` on toggle buttons, and `aria-disabled` instead of `disabled`.
 */
export function MaquetacionToolbar({
  activeTool,
  onSelectTool,
  canDraw,
  canvasId = 'maquetacion-canvas',
}: MaquetacionToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  // Roving tabindex fallback only when native `focusgroup` is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar) return undefined;
    if (typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype) {
      return undefined;
    }

    const getButtons = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button.mq-tool-btn'));

    const buttons = getButtons();
    buttons.forEach((btn, idx) => {
      btn.tabIndex = idx === 0 ? 0 : -1;
    });

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLButtonElement)) return;
      const items = getButtons();
      if (!items.includes(target)) return;
      items.forEach((b) => {
        b.tabIndex = b === target ? 0 : -1;
      });
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const items = getButtons();
      if (items.length === 0) return;
      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (currentIdx === -1) return;

      let nextIdx: number | null = null;
      if (event.key === 'ArrowDown') {
        nextIdx = (currentIdx + 1) % items.length;
      } else if (event.key === 'ArrowUp') {
        nextIdx = (currentIdx - 1 + items.length) % items.length;
      } else if (event.key === 'Home') {
        nextIdx = 0;
      } else if (event.key === 'End') {
        nextIdx = items.length - 1;
      }

      if (nextIdx !== null) {
        event.preventDefault();
        items.forEach((b, i) => {
          b.tabIndex = i === nextIdx ? 0 : -1;
        });
        items[nextIdx].focus();
      }
    };

    bar.addEventListener('focusin', handleFocusIn);
    bar.addEventListener('keydown', handleKeyDown);
    return () => {
      bar.removeEventListener('focusin', handleFocusIn);
      bar.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const selectionTools = TOOL_ITEMS.filter((t) => t.group === 'selection');
  const drawTools = TOOL_ITEMS.filter((t) => t.group === 'draw');

  const renderButton = (tool: ToolItem) => {
    const isDisabled = tool.group === 'draw' && !canDraw;
    const isPressed = activeTool === tool.id;
    const title = tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label;
    return (
      <button
        key={tool.id}
        type="button"
        className="mq-tool-btn"
        data-testid={`mq-tool-${tool.id}`}
        aria-label={title}
        title={title}
        aria-pressed={isPressed}
        aria-disabled={isDisabled ? 'true' : undefined}
        onClick={() => {
          if (isDisabled) return;
          onSelectTool(tool.id);
        }}
      >
        {tool.icon}
      </button>
    );
  };

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-orientation="vertical"
      aria-label="Herramientas de maquetación"
      aria-controls={canvasId}
      className="mq-toolbar"
      data-testid="maquetacion-toolbar"
      {...({ focusgroup: 'toolbar wrap block' } as Record<string, string>)}
    >
      <div role="group" aria-label="Selección y texto" className="mq-toolbar-group">
        {selectionTools.map(renderButton)}
      </div>
      <span role="separator" aria-orientation="horizontal" className="mq-toolbar-separator" />
      <div role="group" aria-label="Dibujo y marcos" className="mq-toolbar-group">
        {drawTools.map(renderButton)}
      </div>
    </div>
  );
}
