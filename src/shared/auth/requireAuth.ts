import { redirect } from '@tanstack/react-router';
import { sessionStore } from '@/shared/auth/sessionStore';

/** TanStack Router `beforeLoad` guard requiring an active session. */
export function requireAuth(): void {
  if (!sessionStore.getSnapshot().isAuthenticated) {
    throw redirect({ to: '/login' });
  }
}
