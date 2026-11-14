import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupsAdminPage } from '@/features/identity/pages/GroupsAdminPage';
import { LoginPage } from '@/features/identity/pages/LoginPage';
import { ProfilePage } from '@/features/identity/pages/ProfilePage';
import { UsersAdminPage } from '@/features/identity/pages/UsersAdminPage';
import { configureApiClient } from '@/shared/api/client';
import { AdminGuard } from '@/shared/auth/AdminGuard';
import { sessionStore } from '@/shared/auth/sessionStore';
import { resolver } from '@/shared/ui/theme/resolver';
import { theme } from '@/shared/ui/theme/theme';
import '@/shared/i18n';

const API_BASE = 'http://localhost:8000';
const server = setupServer();

function createJwt(adm: boolean): string {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: '1',
      username: adm ? 'admin' : 'editor',
      adm,
      grp: [1],
      iat: now,
      exp: now + 900,
    }),
  );
  return `${header}.${payload}.sig`;
}

function renderWithApp(node: ReactNode) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="light">
        <Notifications />
        {node}
      </MantineProvider>
    </QueryClientProvider>,
  );
}

describe('F01 Identity feature (Login, Profile, Users Admin, AdminGuard)', () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    sessionStorage.clear();
    sessionStore.clearSession({ broadcast: false });
    configureApiClient(API_BASE);
  });

  afterEach(() => {
    server.resetHandlers();
  });

  it('logs in via split-screen LoginPage and displays 401 on invalid credentials', async () => {
    const token = createJwt(true);
    let attempts = 0;

    server.use(
      http.get(`${API_BASE}/health`, () => HttpResponse.json({ status: 'ok' })),
      http.post(`${API_BASE}/auth/login`, async ({ request }) => {
        attempts += 1;
        const body = (await request.json()) as { username: string; password: string };
        if (body.password === 'wrongpass1') {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Unauthorized',
              status: 401,
              instance: '/auth/login',
              detail: 'Invalid credentials.',
            },
            { status: 401 },
          );
        }
        return HttpResponse.json({
          access_token: token,
          refresh_token: 'refresh-login-ok',
          token_type: 'bearer',
          expires_in: 900,
        });
      }),
    );

    const onSuccess = vi.fn();
    renderWithApp(<LoginPage onLoginSuccess={onSuccess} />);

    fireEvent.change(screen.getByLabelText(/^Usuario/i), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText(/^Contraseña/i), { target: { value: 'wrongpass1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a Conecta' }));

    await waitFor(() => {
      expect(
        screen.getByText('Usuario o contraseña incorrectos, o cuenta no disponible.'),
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/^Contraseña/i), { target: { value: 'correctpass1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a Conecta' }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(attempts).toBe(2);
    expect(sessionStore.getSnapshot().isAuthenticated).toBe(true);
  });

  it('renders and saves user preferences in ProfilePage', async () => {
    sessionStore.setTokens({
      access_token: createJwt(false),
      refresh_token: 'r-profile',
      token_type: 'bearer',
      expires_in: 900,
    });

    const captured: { body: Record<string, unknown> | null } = { body: null };
    server.use(
      http.get(`${API_BASE}/users/me`, () =>
        HttpResponse.json({
          id: 7,
          username: 'laura',
          full_name: 'Laura Gómez',
          email: 'laura@diario.test',
          is_active: true,
          track_changes_color: '#2563EB',
          language: 'es',
          organization: 'Diario Central',
          location: 'Redacción',
          notify_direct_route: true,
          notify_group_route: false,
          external_auth_id: null,
          valid_from: null,
          valid_until: null,
          last_login_at: null,
          created_at: '2026-11-14T10:00:00Z',
          updated_at: '2026-11-14T10:00:00Z',
        }),
      ),
      http.patch(`${API_BASE}/users/me`, async ({ request }) => {
        captured.body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          id: 7,
          username: 'laura',
          full_name: 'Laura Gómez',
          email: 'laura@diario.test',
          is_active: true,
          track_changes_color: '#2563EB',
          language: 'es',
          organization: 'Diario Central',
          location: 'Redacción',
          notify_direct_route: true,
          notify_group_route: true,
          external_auth_id: null,
          valid_from: null,
          valid_until: null,
          last_login_at: null,
          created_at: '2026-11-14T10:00:00Z',
          updated_at: '2026-11-14T10:05:00Z',
        });
      }),
    );

    renderWithApp(<ProfilePage />);

    await waitFor(() => {
      expect(screen.getByText('Laura Gómez')).toBeInTheDocument();
    });

    const groupNotifySwitch = screen.getByLabelText('Notificar asignaciones a mi grupo');
    fireEvent.click(groupNotifySwitch);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }));

    await waitFor(() => {
      expect(captured.body).not.toBeNull();
    });
    expect(captured.body?.notify_group_route).toBe(true);
  });

  it('maps 422 field errors on user creation and shows 409 conflict on deleting referenced user', async () => {
    sessionStore.setTokens({
      access_token: createJwt(true),
      refresh_token: 'r-admin',
      token_type: 'bearer',
      expires_in: 900,
    });

    server.use(
      http.get(`${API_BASE}/users`, () =>
        HttpResponse.json({
          items: [
            {
              id: 5,
              username: 'redactor1',
              full_name: 'Marta Pérez',
              email: 'marta@diario.test',
              is_active: true,
              track_changes_color: '#2563EB',
              language: 'es',
              organization: null,
              location: null,
              notify_direct_route: true,
              notify_group_route: true,
              external_auth_id: null,
              valid_from: null,
              valid_until: null,
              last_login_at: null,
              created_at: '2026-11-14T10:00:00Z',
              updated_at: '2026-11-14T10:00:00Z',
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/groups`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 100, offset: 0 }),
      ),
      http.post(`${API_BASE}/users`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Unprocessable Content',
            status: 422,
            instance: '/users',
            detail: 'Validation failed',
            errors: [
              {
                loc: ['body', 'email'],
                msg: 'Email already registered',
                type: 'value_error',
              },
            ],
          },
          { status: 422 },
        ),
      ),
      http.delete(`${API_BASE}/users/5`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            instance: '/users/5',
            detail: 'User is referenced by asset 14.',
          },
          { status: 409 },
        ),
      ),
    );

    renderWithApp(<UsersAdminPage />);

    await waitFor(() => {
      expect(screen.getByText('Marta Pérez')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Nuevo usuario/i }));

    fireEvent.change(await screen.findByLabelText(/^Usuario/i), { target: { value: 'nuevo' } });
    fireEvent.change(screen.getByLabelText(/^Nombre completo/i), {
      target: { value: 'Nuevo Usuario' },
    });
    fireEvent.change(screen.getByLabelText(/^Correo electrónico/i), {
      target: { value: 'duplicado@diario.test' },
    });
    fireEvent.change(screen.getByLabelText(/^Contraseña/i), {
      target: { value: 'secretpass123' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(screen.getByText('Email already registered')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar redactor1' }));

    await waitFor(() => {
      expect(
        screen.getByText('No se pudo completar la operación por un conflicto con el estado actual.'),
      ).toBeInTheDocument();
    });
  });

  it('shows 403 alert when non-admin enters AdminGuard', () => {
    sessionStore.setTokens({
      access_token: createJwt(false),
      refresh_token: 'r-user',
      token_type: 'bearer',
      expires_in: 900,
    });

    renderWithApp(
      <AdminGuard>
        <div>Panel secreto</div>
      </AdminGuard>,
    );

    expect(screen.queryByText('Panel secreto')).not.toBeInTheDocument();
    expect(screen.getByText('No tiene permiso para esta acción.')).toBeInTheDocument();
  });

  it('lists groups, maps 422 on create, and displays group members in GroupsAdminPage', async () => {
    sessionStore.setTokens({
      access_token: createJwt(true),
      refresh_token: 'r-admin',
      token_type: 'bearer',
      expires_in: 900,
    });

    server.use(
      http.get(`${API_BASE}/groups`, () =>
        HttpResponse.json({
          items: [
            {
              id: 3,
              name: 'Mesa Central',
              description: 'Edición general',
              is_system_admin: true,
              is_routable: true,
              created_at: '2026-11-14T10:00:00Z',
              updated_at: '2026-11-14T10:00:00Z',
            },
          ],
          total: 1,
          limit: 20,
          offset: 0,
        }),
      ),
      http.get(`${API_BASE}/groups/3/users`, () =>
        HttpResponse.json([
          {
            id: 5,
            username: 'marta',
            full_name: 'Marta Pérez',
            email: 'marta@diario.test',
            is_active: true,
            track_changes_color: '#2563EB',
            language: 'es',
            organization: null,
            location: null,
            notify_direct_route: true,
            notify_group_route: true,
            external_auth_id: null,
            valid_from: null,
            valid_until: null,
            last_login_at: null,
            created_at: '2026-11-14T10:00:00Z',
            updated_at: '2026-11-14T10:00:00Z',
          },
        ]),
      ),
      http.post(`${API_BASE}/groups`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Unprocessable Content',
            status: 422,
            instance: '/groups',
            detail: 'Validation failed',
            errors: [
              {
                loc: ['body', 'name'],
                msg: 'Group name already exists',
                type: 'value_error',
              },
            ],
          },
          { status: 422 },
        ),
      ),
    );

    renderWithApp(<GroupsAdminPage />);

    await waitFor(() => {
      expect(screen.getByText('Mesa Central')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Miembros Mesa Central' }));
    await waitFor(() => {
      expect(screen.getByText('Marta Pérez')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Nuevo grupo/i }));
    fireEvent.change(await screen.findByLabelText(/^Nombre/i), {
      target: { value: 'Mesa Central' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(screen.getByText('Group name already exists')).toBeInTheDocument();
    });
  });
});
