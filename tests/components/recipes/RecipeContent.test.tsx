import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import { RecipeContent } from '@/components/recipes/RecipeContent';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RecipeContent', () => {
  it('renders Markdown tables in Notes as accessible HTML tables', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      json: async () => ({ success: true, data: { checkedIngredients: [], checkedSteps: [] } }),
    }));

    render(
      <RecipeContent
        slug="table_recipe"
        content={'## Notes\n\n| Temperature | Time |\n| --- | ---: |\n| 135°F | 3 hours |'}
      />
    );

    const table = await screen.findByRole('table');
    expect(table).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Temperature' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Time' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '135°F' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '3 hours' })).toBeInTheDocument();
  });
});
