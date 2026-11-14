import { createTheme } from '@mantine/core';
import { palette } from '@/shared/ui/theme/palette';

export const theme = createTheme({
  colors: {
    conecta: palette.conecta,
    fucsia: palette.fucsia,
    cielo: palette.cielo,
    sol: palette.sol,
    globo: palette.globo,
    alerta: palette.alerta,
    gray: palette.papel,
    dark: palette.tinta,
  },
  primaryColor: 'conecta',
  primaryShade: { light: 6, dark: 5 },
  fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
  fontFamilyMonospace: '"JetBrains Mono", ui-monospace, monospace',
  headings: {
    fontFamily: 'Newsreader, Georgia, serif',
    fontWeight: '600',
  },
  defaultRadius: 'md',
  focusRing: 'always',
});
