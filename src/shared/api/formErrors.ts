import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import type { Problem } from '@/shared/api/generated';
import { extractProblemFieldErrors, normalizeProblem } from '@/shared/api/problem';

/** Maps RFC 9457 422 validation errors onto React Hook Form fields and returns the Problem. */
export function applyProblemToForm<TFieldValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TFieldValues>,
): Problem {
  const problem = normalizeProblem(error);
  if (problem.status === 422) {
    const { fieldErrors } = extractProblemFieldErrors(problem);
    for (const [field, message] of Object.entries(fieldErrors)) {
      setError(field as Path<TFieldValues>, { type: 'server', message });
    }
  }
  return problem;
}
