import { describe, expect, it } from 'vitest';
import {
  extractProblemFieldErrors,
  getProblemCode,
  getProblemLockInfo,
  isProblemDetail,
  mapProblemLocToFieldPath,
  normalizeProblem,
} from '@/shared/api/problem';
import type { Problem } from '@/shared/api/generated';

describe('problem.ts (RFC 9457 parser and loc mapper)', () => {
  it('identifies Problem objects accurately', () => {
    const valid: Problem = {
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      instance: '/ad-bookings/12/placement',
      detail: 'The area overlaps ad booking 7 on page 3.',
    };

    expect(isProblemDetail(valid)).toBe(true);
    expect(isProblemDetail(new Error('network down'))).toBe(false);
    expect(isProblemDetail(null)).toBe(false);
    expect(isProblemDetail({ status: '409', title: 'Conflict' })).toBe(false);
  });

  it('normalizes Problem objects across statuses 401, 403, 404, 409, 422, 500', () => {
    const statuses = [401, 403, 404, 409, 422, 500] as const;

    for (const status of statuses) {
      const problem: Problem = {
        type: 'about:blank',
        title: `Error ${status}`,
        status,
        instance: '/resource',
        detail: `Detail for ${status}`,
      };

      expect(normalizeProblem(problem)).toEqual(problem);
      expect(normalizeProblem({ error: problem })).toEqual(problem);
    }

    const fallback = normalizeProblem(new Error('Failed to fetch'), 500);
    expect(fallback.status).toBe(500);
    expect(fallback.detail).toBe('Failed to fetch');
    expect(fallback.instance).toBe('');
  });

  it('maps validation loc paths by stripping leading body or query', () => {
    expect(mapProblemLocToFieldPath(['body', 'grid_config', 'columns'])).toBe('grid_config.columns');
    expect(mapProblemLocToFieldPath(['query', 'limit'])).toBe('limit');
    expect(mapProblemLocToFieldPath(['content_blocks', 'headline'])).toBe('content_blocks.headline');
    expect(mapProblemLocToFieldPath(['body', 'items', 0, 'name'])).toBe('items.0.name');
    expect(mapProblemLocToFieldPath(['body'])).toBeNull();
    expect(mapProblemLocToFieldPath(['query'])).toBeNull();
    expect(mapProblemLocToFieldPath([])).toBeNull();
  });

  it('extracts field errors and general form errors from a 422 Problem', () => {
    const problem: Problem = {
      type: 'about:blank',
      title: 'Unprocessable Content',
      status: 422,
      instance: '/brands',
      detail: 'The request is not valid.',
      errors: [
        {
          loc: ['body', 'grid_config', 'columns'],
          msg: 'Input should be greater than 0',
          type: 'greater_than',
        },
        {
          loc: ['body', 'name'],
          msg: 'String should have at least 1 character',
          type: 'string_too_short',
        },
        {
          loc: ['body'],
          msg: 'Cross-field constraint failed',
          type: 'value_error',
        },
      ],
    };

    const extracted = extractProblemFieldErrors(problem);
    expect(extracted.fieldErrors).toEqual({
      'grid_config.columns': 'Input should be greater than 0',
      name: 'String should have at least 1 character',
    });
    expect(extracted.formError).toBe('Cross-field constraint failed');
  });

  it('falls back to detail for formError when no field errors are present', () => {
    const conflict: Problem = {
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      instance: '/users/5',
      detail: 'User is referenced by existing assets.',
    };

    expect(extractProblemFieldErrors(conflict)).toEqual({
      fieldErrors: {},
      formError: 'User is referenced by existing assets.',
    });
  });

  it('extracts Wave 4 problem code and lock holder info', () => {
    const lockedProblem: Problem = {
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      instance: '/assets/101/checkout',
      detail: 'Asset is locked by another user.',
      code: 'asset_locked',
      user_id: 9,
      full_name: 'María Pérez',
      locked_at: '2026-11-18T08:00:00Z',
    };

    expect(getProblemCode(lockedProblem)).toBe('asset_locked');
    expect(getProblemLockInfo(lockedProblem)).toEqual({
      code: 'asset_locked',
      userId: 9,
      fullName: 'María Pérez',
      lockedAt: '2026-11-18T08:00:00Z',
    });

    const plainProblem: Problem = {
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      instance: '/assets/101',
      detail: 'Generic conflict',
    };

    expect(getProblemCode(plainProblem)).toBeNull();
    expect(getProblemLockInfo(plainProblem)).toEqual({
      code: null,
      userId: null,
      fullName: null,
      lockedAt: null,
    });
  });
});
