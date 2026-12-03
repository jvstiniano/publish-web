import { Center, Loader } from '@mantine/core';
import { lazy, Suspense } from 'react';
import type { MaquetacionPageProps } from '@/features/maquetacion/pages/MaquetacionPage';

const MaquetacionPageLazy = lazy(() =>
  import('@/features/maquetacion/pages/MaquetacionPage').then((mod) => ({
    default: mod.MaquetacionPage,
  })),
);

/** Lazy route boundary for the full-screen Maquetación workspace. */
export function LazyMaquetacionPage(props: MaquetacionPageProps) {
  return (
    <Suspense
      fallback={
        <Center mih="100vh">
          <Loader color="conecta" />
        </Center>
      }
    >
      <MaquetacionPageLazy {...props} />
    </Suspense>
  );
}
