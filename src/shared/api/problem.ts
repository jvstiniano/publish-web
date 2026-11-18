import type { Problem, ValidationIssue } from '@/shared/api/generated';

export interface ExtractedProblemErrors {
  fieldErrors: Record<string, string>;
  formError: string | null;
}

export interface ProblemLockInfo {
  code: string | null;
  userId: number | null;
  fullName: string | null;
  lockedAt: string | null;
}

/** Extracts the Wave 4 machine-readable `code` from an RFC 9457 Problem if present. */
export function getProblemCode(problem: Problem): string | null {
  return typeof problem.code === 'string' && problem.code.length > 0 ? problem.code : null;
}

/** Extracts F11/F12 lock holder fields (`code`, `user_id`, `full_name`, `locked_at`) from a Problem. */
export function getProblemLockInfo(problem: Problem): ProblemLockInfo {
  return {
    code: getProblemCode(problem),
    userId: typeof problem.user_id === 'number' ? problem.user_id : null,
    fullName: typeof problem.full_name === 'string' ? problem.full_name : null,
    lockedAt: typeof problem.locked_at === 'string' ? problem.locked_at : null,
  };
}

/** Checks whether an unknown error payload matches RFC 9457 Problem shape. */
export function isProblemDetail(value: unknown): value is Problem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.title === 'string' &&
    typeof candidate.status === 'number' &&
    typeof candidate.instance === 'string'
  );
}

/** Normalizes SDK error objects, `{ error }` envelopes, or generic Errors into a Problem. */
export function normalizeProblem(error: unknown, fallbackStatus = 500): Problem {
  if (isProblemDetail(error)) {
    return error;
  }

  if (typeof error === 'object' && error !== null && 'error' in error) {
    const wrapped = (error as { error?: unknown }).error;
    if (isProblemDetail(wrapped)) {
      return wrapped;
    }
  }

  if (error instanceof Error) {
    return {
      type: 'about:blank',
      title: error.name || 'Error',
      status: fallbackStatus,
      instance: '',
      detail: error.message,
    };
  }

  if (typeof error === 'string' && error.trim().length > 0) {
    return {
      type: 'about:blank',
      title: 'Error',
      status: fallbackStatus,
      instance: '',
      detail: error,
    };
  }

  return {
    type: 'about:blank',
    title: 'Unexpected Error',
    status: fallbackStatus,
    instance: '',
    detail: null,
  };
}

/** Maps FastAPI/Pydantic validation `loc` tuples to React Hook Form dot paths. */
export function mapProblemLocToFieldPath(loc: ReadonlyArray<string | number>): string | null {
  if (loc.length === 0) {
    return null;
  }

  const first = loc[0];
  const trimmed = first === 'body' || first === 'query' ? loc.slice(1) : loc;

  if (trimmed.length === 0) {
    return null;
  }

  return trimmed.map((segment) => String(segment)).join('.');
}

/** Splits 422 validation issues into field-level messages and a general form error. */
export function extractProblemFieldErrors(problem: Problem): ExtractedProblemErrors {
  const fieldErrors: Record<string, string> = {};
  const generalMessages: string[] = [];

  const issues: ReadonlyArray<ValidationIssue> = Array.isArray(problem.errors) ? problem.errors : [];

  for (const issue of issues) {
    const fieldPath = mapProblemLocToFieldPath(issue.loc);
    if (fieldPath) {
      if (!(fieldPath in fieldErrors)) {
        fieldErrors[fieldPath] = issue.msg;
      }
    } else if (issue.msg) {
      generalMessages.push(issue.msg);
    }
  }

  if (generalMessages.length > 0) {
    return {
      fieldErrors,
      formError: generalMessages.join(' '),
    };
  }

  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  return {
    fieldErrors,
    formError: hasFieldErrors ? null : (problem.detail ?? null),
  };
}
