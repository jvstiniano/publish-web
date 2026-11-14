import { MantineProvider, localStorageColorSchemeManager } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ColorSchemeToggle } from '@/shared/ui/theme/ColorSchemeToggle';
import { ensureVisible, readableOn, tint, wcagContrast } from '@/shared/ui/theme/color';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import { tokens } from '@/shared/ui/theme/tokens';
import '@/shared/i18n';

describe('Conecta Design System theme, contrast, and color utilities', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('meets WCAG 2.2 AA contrast thresholds for all semantic tokens in light and dark schemes', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const surface = tokens[scheme].surface;
      const textTokens = [
        'text',
        'text-muted',
        'primary',
        'accent',
        'info',
        'success',
        'warning',
        'danger',
      ] as const;

      for (const tokenName of textTokens) {
        const ratio = wcagContrast(tokens[scheme][tokenName], surface);
        expect(ratio, `${scheme}.${tokenName} contrast`).toBeGreaterThanOrEqual(4.5);
      }

      expect(
        wcagContrast(tokens[scheme]['border-strong'], surface),
        `${scheme}.border-strong contrast`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        wcagContrast(tokens[scheme]['text-faint'], surface),
        `${scheme}.text-faint contrast`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        wcagContrast(tokens[scheme]['primary-fill'], '#FFFFFF'),
        `${scheme}.primary-fill with white text`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        wcagContrast(tokens[scheme]['paper-ink'], tokens[scheme].paper),
        `${scheme}.paper-ink on paper`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('computes readableOn, tint, and ensureVisible safely for API defaults and extremes', () => {
    expect(readableOn('#FFFF00')).toBe('#16142B');
    expect(readableOn('#000000')).toBe('#FFFFFF');
    expect(readableOn('#3B82F6')).toBe('#16142B');
    expect(readableOn('#2563EB')).toBe('#FFFFFF');

    for (const color of ['#3B82F6', '#64748B', '#2563EB', '#FFFF00', '#000000']) {
      expect(wcagContrast(readableOn(color), color)).toBeGreaterThanOrEqual(4.5);
    }

    expect(ensureVisible('#FFFF00', 'light')).toBe('1px solid var(--mp-border-strong)');
    expect(ensureVisible('#000000', 'dark')).toBe('1px solid var(--mp-border-strong)');
    expect(ensureVisible('#2563EB', 'light')).toBeUndefined();

    expect(tint('#3B82F6', 'light')).toContain('14%');
    expect(tint('#3B82F6', 'dark')).toContain('22%');
  });

  it('toggles light <-> dark, updates icon/aria-label, and persists mypublish-color-scheme', () => {
    localStorage.setItem('mypublish-color-scheme', 'light');
    const manager = localStorageColorSchemeManager({ key: 'mypublish-color-scheme' });

    render(
      <MantineProvider
        theme={theme}
        cssVariablesResolver={resolver}
        colorSchemeManager={manager}
        defaultColorScheme="light"
      >
        <ColorSchemeToggle />
      </MantineProvider>,
    );

    const button = screen.getByRole('button', { name: 'Cambiar a tema oscuro' });
    expect(button.getAttribute('data-scheme')).toBe('light');

    fireEvent.click(button);

    const updated = screen.getByRole('button', { name: 'Cambiar a tema claro' });
    expect(updated.getAttribute('data-scheme')).toBe('dark');
    expect(localStorage.getItem('mypublish-color-scheme')).toBe('dark');

    fireEvent.click(updated);
    expect(screen.getByRole('button', { name: 'Cambiar a tema oscuro' })).toBeInTheDocument();
    expect(localStorage.getItem('mypublish-color-scheme')).toBe('light');
  });
});
