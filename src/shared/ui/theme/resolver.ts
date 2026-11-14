import type { CSSVariablesResolver } from '@mantine/core';
import { tokens } from '@/shared/ui/theme/tokens';

const toVars = (values: Record<string, string>) =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [`--mp-${name}`, value]));

export const resolver: CSSVariablesResolver = () => ({
  variables: {
    '--mp-aurora': tokens.aurora,
  },
  light: toVars(tokens.light as unknown as Record<string, string>),
  dark: toVars(tokens.dark as unknown as Record<string, string>),
});
