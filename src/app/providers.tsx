import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/dates/styles.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/jetbrains-mono';
import '@/index.css';
import '@/shared/i18n';
import '@/shared/api/client';

import { type ReactNode, useEffect } from 'react';
import { localStorageColorSchemeManager, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClientProvider } from '@tanstack/react-query';
import { EditorialContextProvider } from '@/app/context/EditorialContext';
import { queryClient } from '@/app/queryClient';
import { refreshSession } from '@/shared/api/client';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';

const colorSchemeManager = localStorageColorSchemeManager({ key: 'mypublish-color-scheme' });

export function AppProviders({ children }: { children: ReactNode }) {
  useEffect(() => {
    const snapshot = sessionStore.getSnapshot();
    if (snapshot.refreshToken && !snapshot.accessToken) {
      void refreshSession();
    }

    return sessionStore.onUnauthorized(() => {
      queryClient.clear();
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <MantineProvider
        theme={theme}
        cssVariablesResolver={resolver}
        colorSchemeManager={colorSchemeManager}
        defaultColorScheme="light"
      >
        <Notifications position="bottom-right" />
        <EditorialContextProvider>{children}</EditorialContextProvider>
      </MantineProvider>
    </QueryClientProvider>
  );
}
