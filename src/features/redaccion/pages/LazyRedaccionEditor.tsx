import { Center, Loader } from '@mantine/core';
import { lazy, Suspense } from 'react';
import type { RedaccionEditorPageProps } from '@/features/redaccion/pages/RedaccionEditorPage';

const RedaccionEditorPageLazy = lazy(
  () => import('@/features/redaccion/pages/RedaccionEditorPage'),
);

export function LazyRedaccionEditor(props: RedaccionEditorPageProps) {
  return (
    <Suspense
      fallback={
        <Center mih="100vh">
          <Loader color="conecta" />
        </Center>
      }
    >
      <RedaccionEditorPageLazy enableLiveEvents {...props} />
    </Suspense>
  );
}
