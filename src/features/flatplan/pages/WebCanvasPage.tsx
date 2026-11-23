import { Stack, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { EditorialContext } from '@/app/context/editorialContextStore';
import { WebCanvasEditor } from '@/features/flatplan/components/WebCanvasEditor';
import {
  readIssueOptions,
  readPageOptions,
} from '@/shared/api/generated/@tanstack/react-query.gen';

interface WebCanvasPageProps {
  pageId: number;
  issueId?: number | null;
  brandId?: number | null;
  onBackToFlatplan?: () => void;
}

/** Route page hosting the F25 web canvas editor for a flatplan page. */
export function WebCanvasPage({
  pageId,
  issueId = null,
  brandId = null,
  onBackToFlatplan,
}: WebCanvasPageProps) {
  const { t } = useTranslation();
  const sharedCtx = useContext(EditorialContext);

  const effectiveIssueId = issueId ?? sharedCtx?.issueId ?? null;

  const issueQuery = useQuery({
    ...readIssueOptions({ path: { issue_id: effectiveIssueId ?? 0 } }),
    enabled: Boolean(effectiveIssueId) && !brandId && !sharedCtx?.brandId,
    retry: false,
  });

  const effectiveBrandId = brandId ?? sharedCtx?.brandId ?? issueQuery.data?.brand_id ?? null;

  const pageQuery = useQuery({
    ...readPageOptions({
      path: { issue_id: effectiveIssueId ?? 0, page_id: pageId },
    }),
    enabled: Boolean(effectiveIssueId),
    retry: false,
  });

  const folioLabel = pageQuery.data?.page_number ?? String(pageId);

  return (
    <Stack gap="md" data-testid="web-canvas-page">
      <div>
        <Title order={2}>{t('webCanvas.title', { folio: folioLabel })}</Title>
        <Text size="sm" c="dimmed">
          {t('webCanvas.draft.jsonHint')}
        </Text>
      </div>

      <WebCanvasEditor
        pageId={pageId}
        issueId={effectiveIssueId}
        brandId={effectiveBrandId}
        page={pageQuery.data ?? null}
        onBackToFlatplan={onBackToFlatplan}
      />
    </Stack>
  );
}
