import type { ReactNode } from 'react';
import { Container, Paper } from '@mantine/core';
import { useIsAdmin } from '@/shared/auth/sessionStore';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

/** Component guard showing an accessible 403 view when a non-admin visits an admin route. */
export function AdminGuard({ children }: { children: ReactNode }) {
  const isAdmin = useIsAdmin();

  if (!isAdmin) {
    return (
      <Container size="sm" py="xl">
        <Paper p="lg" withBorder style={{ borderColor: 'var(--mp-border)' }}>
          <ProblemAlert
            error={{
              type: 'about:blank',
              title: 'Forbidden',
              status: 403,
              instance: typeof window !== 'undefined' ? window.location.pathname : '/admin',
              detail: null,
            }}
          />
        </Paper>
      </Container>
    );
  }

  return <>{children}</>;
}
