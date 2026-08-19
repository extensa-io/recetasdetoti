'use server';

import { redirect } from 'next/navigation';
import { approvedUser } from '@/lib/api-guard';
import { submitSearch } from '@/server/services/search-submit';
import { parseSearchQuery, buildResultsHref, buildRecipeHref } from '@/lib/search-params';

/**
 * Handle a search submission and send the user to the resulting view.
 *
 * Deliberately thin. `redirect()` signals by throwing, so it must never sit
 * inside a `try` that also wraps fallible work — a catch would swallow it and
 * the form would silently do nothing. All the work lives in `submitSearch()`,
 * which returns a decision; this only branches on it.
 */
export async function runSearchAction(formData: FormData): Promise<void> {
  const gate = await approvedUser();
  if (!gate.ok) {
    redirect(gate.status === 401 ? '/' : '/auth/not-approved');
  }

  const parsed = parseSearchQuery({
    q: (formData.get('q') as string) ?? '',
    cuisine: (formData.get('cuisine') as string) ?? undefined,
    difficulty: (formData.get('difficulty') as string) ?? undefined,
  });

  const submission = await submitSearch({
    query: parsed.query,
    cuisine: parsed.cuisine,
    difficulty: parsed.difficulty,
    limit: parsed.limit,
    userId: gate.user.id,
    userEmail: gate.user.email,
  });

  switch (submission.kind) {
    case 'browse':
      redirect('/');
    // Carry the search context to the recipe too, or auto-select users would
    // land on a page with no way back to the results they came from.
    case 'recipe':
      redirect(buildRecipeHref(submission.slug, submission.context));
    case 'rate-limited':
      redirect(`${buildResultsHref(submission.context)}&limited=1`);
    case 'unavailable':
      redirect(`${buildResultsHref(submission.context)}&unavailable=${submission.code}`);
    default:
      redirect(buildResultsHref(submission.context));
  }
}
