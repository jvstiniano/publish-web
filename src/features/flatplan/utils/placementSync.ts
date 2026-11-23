import { z } from 'zod';
import type {
  ApprovedAdRef,
  ConnectorFrame,
  PageRead,
  PlacementRead,
  PlacementSync,
} from '@/shared/api/generated';

export type SyncPlacementType = 'article_frame' | 'image_frame' | 'ad_slot' | 'graphic_rule';

export interface DraftConnectorFrame {
  draftKey: string;
  element_guid: string;
  element_name: string;
  placement_type: SyncPlacementType;
  placed_asset_id: number | null;
  ad_booking_id: number | null;
  pos_left: number;
  pos_top: number;
  width: number;
  height: number;
  columns_count: number;
  frame_order: number;
  char_capacity: number | null;
}

function generateFrameGuid(indexSeed: number): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `frame-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `frame-${Date.now()}-${indexSeed}`;
}

export function createEmptyDraftFrame(indexSeed: number): DraftConnectorFrame {
  const guid = generateFrameGuid(indexSeed);
  return {
    draftKey: guid,
    element_guid: guid,
    element_name: '',
    placement_type: 'article_frame',
    placed_asset_id: null,
    ad_booking_id: null,
    pos_left: 0,
    pos_top: 0,
    width: 100,
    height: 80,
    columns_count: 1,
    frame_order: indexSeed,
    char_capacity: null,
  };
}

export function createDraftFrameFromPlacement(placement: PlacementRead): DraftConnectorFrame {
  const type: SyncPlacementType =
    placement.placement_type === 'image_frame' ||
    placement.placement_type === 'ad_slot' ||
    placement.placement_type === 'graphic_rule'
      ? placement.placement_type
      : 'article_frame';

  const guid =
    placement.element_guid && placement.element_guid.trim().length > 0
      ? placement.element_guid.trim()
      : `frame-${placement.id}`;

  return {
    draftKey: `existing-${placement.id}`,
    element_guid: guid,
    element_name: placement.element_name ?? '',
    placement_type: type,
    placed_asset_id: placement.placed_asset_id,
    ad_booking_id: placement.ad_booking_id,
    pos_left: placement.pos_left,
    pos_top: placement.pos_top,
    width: placement.width,
    height: placement.height,
    columns_count: placement.columns_count,
    frame_order: placement.frame_order,
    char_capacity: placement.char_capacity,
  };
}

export function createDraftFrameFromApprovedAd(
  ad: ApprovedAdRef,
  page: PageRead,
  indexSeed: number,
): DraftConnectorFrame {
  const width = Math.min(page.width, Math.max(40, Math.round((ad.columns_width / 5) * page.width)));
  const height = Math.min(
    page.height,
    Math.max(40, Math.round((ad.modules_height / 6) * page.height)),
  );
  const guid = `ad-booking-${ad.booking_id}`;

  return {
    draftKey: `${guid}-${indexSeed}`,
    element_guid: guid,
    element_name: `Reserva #${ad.booking_id}`,
    placement_type: 'ad_slot',
    placed_asset_id: null,
    ad_booking_id: ad.booking_id,
    pos_left: 0,
    pos_top: 0,
    width,
    height,
    columns_count: Math.max(1, ad.columns_width),
    frame_order: indexSeed,
    char_capacity: null,
  };
}

const connectorFrameSchema = z
  .object({
    element_guid: z.string(),
    element_name: z.string(),
    placement_type: z.enum(['article_frame', 'image_frame', 'ad_slot', 'graphic_rule']),
    placed_asset_id: z.number().int().positive().nullable(),
    ad_booking_id: z.number().int().positive().nullable(),
    pos_left: z.number().min(0),
    pos_top: z.number().min(0),
    width: z.number().positive(),
    height: z.number().positive(),
    columns_count: z.number().int().min(1),
    frame_order: z.number().int().min(0),
    char_capacity: z.number().int().min(0).nullable(),
  })
  .superRefine((frame, ctx) => {
    if (frame.element_guid !== frame.element_guid.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['element_guid'],
        message: 'whitespace_guid',
      });
    } else if (frame.element_guid.length < 1 || frame.element_guid.length > 200) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['element_guid'],
        message: 'required_guid',
      });
    }

    if (
      (frame.placement_type === 'article_frame' || frame.placement_type === 'image_frame') &&
      frame.placed_asset_id === null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['placed_asset_id'],
        message: 'missing_asset_id',
      });
    }

    if (frame.placement_type === 'ad_slot' && frame.ad_booking_id === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ad_booking_id'],
        message: 'missing_booking_id',
      });
    }
  });

export function serializeDraftFrames(
  frames: ReadonlyArray<DraftConnectorFrame>,
  t: (key: string) => string,
): { payload: PlacementSync | null; validationError: string | null } {
  if (frames.length === 0) {
    return { payload: null, validationError: t('layoutConnector.sync.emptyBatch') };
  }
  if (frames.length > 200) {
    return { payload: null, validationError: t('layoutConnector.sync.maxBatchError') };
  }

  const seenGuids = new Set<string>();
  const serialized: Array<ConnectorFrame> = [];

  for (let i = 0; i < frames.length; i += 1) {
    const raw = frames[i];
    const parsed = connectorFrameSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      if (issue?.message === 'whitespace_guid') {
        return { payload: null, validationError: t('layoutConnector.sync.whitespaceGuidError') };
      }
      if (issue?.message === 'required_guid') {
        return { payload: null, validationError: t('layoutConnector.sync.requiredGuidError') };
      }
      return {
        payload: null,
        validationError: `${t('errors.validation')} (#${i + 1}: ${issue?.path.join('.') ?? ''})`,
      };
    }

    const v = parsed.data;
    if (seenGuids.has(v.element_guid)) {
      return { payload: null, validationError: t('layoutConnector.sync.duplicateGuidError') };
    }
    seenGuids.add(v.element_guid);

    const frame: ConnectorFrame = {
      element_guid: v.element_guid,
      placement_type: v.placement_type,
      pos_left: v.pos_left,
      pos_top: v.pos_top,
      width: v.width,
      height: v.height,
      columns_count: v.columns_count,
      frame_order: v.frame_order,
    };

    if (v.element_name.trim().length > 0) {
      frame.element_name = v.element_name.trim();
    }
    if (v.placement_type === 'article_frame' || v.placement_type === 'image_frame') {
      frame.placed_asset_id = v.placed_asset_id;
    } else if (v.placement_type === 'ad_slot') {
      frame.ad_booking_id = v.ad_booking_id;
    }
    if (v.char_capacity !== null) {
      frame.char_capacity = v.char_capacity;
    }

    serialized.push(frame);
  }

  return { payload: { frames: serialized }, validationError: null };
}
