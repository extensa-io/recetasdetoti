import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockPush = vi.hoisted(() => vi.fn());
const mockRunSearchAction = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
vi.mock('@/app/actions/search', () => ({ runSearchAction: mockRunSearchAction }));
vi.mock('@/components/recipes/SearchSettings', () => ({ SearchSettings: () => null }));

import { SearchBar } from '@/components/recipes/SearchBar';

// ── helpers ────────────────────────────────────────────────────────────────────

const suggestionResponse = (titles: string[]) => ({
  ok: true,
  json: async () => ({
    success: true,
    data: {
      suggestions: titles.map((title, i) => ({
        _id: String(i),
        slug: title.toLowerCase().replace(/ /g, '_'),
        title,
      })),
    },
  }),
});

const input = () => screen.getByRole('combobox');
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const press = (key: string) => fireEvent.keyDown(input(), { key });

/** Wait past the 140ms suggest debounce. */
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 220)); });

const openSuggestions = async (value = 'pargo') => {
  type(value);
  await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
};

// ── tests ──────────────────────────────────────────────────────────────────────

describe('SearchBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(suggestionResponse(['Pargo Rojo', 'Pargo Frito']))
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  describe('suggestions follow typing, not the value', () => {
    it('does not open the dropdown when mounted with a query from the URL', async () => {
      // Regression: `query` is seeded from the URL, so a value-driven effect
      // fired on mount and dropped the dropdown over the results after every
      // search and on every pasted `?q=` link.
      render(<SearchBar initialQuery="pargo" isSearchActive />);
      expect(input()).toHaveValue('pargo');

      await settle();

      expect(global.fetch).not.toHaveBeenCalled();
      expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('opens the dropdown once the user types', async () => {
      render(<SearchBar />);
      await openSuggestions();
      expect(screen.getByRole('option', { name: /Pargo Rojo/ })).toBeInTheDocument();
    });

    it('still suggests when the user edits a query that came from the URL', async () => {
      render(<SearchBar initialQuery="pargo" isSearchActive />);
      await openSuggestions('pargo r');
    });

    it('does not query below the minimum length', async () => {
      render(<SearchBar />);
      type('p');
      await settle();
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe('Enter', () => {
    it('submits the search when no suggestion is highlighted', async () => {
      render(<SearchBar />);
      await openSuggestions();

      fireEvent.submit(input().closest('form')!);

      await waitFor(() => expect(mockRunSearchAction).toHaveBeenCalled());
      const formData = mockRunSearchAction.mock.calls[0][0] as FormData;
      expect(formData.get('q')).toBe('pargo');
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('opens the highlighted suggestion instead of submitting', async () => {
      render(<SearchBar />);
      await openSuggestions();

      press('ArrowDown');
      press('Enter');

      expect(mockPush).toHaveBeenCalledWith('/recipes/pargo_rojo');
      expect(mockRunSearchAction).not.toHaveBeenCalled();
    });

    it('closes the dropdown so a plain Enter is not intercepted twice', async () => {
      render(<SearchBar />);
      await openSuggestions();

      press('Enter');

      await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  describe('keyboard navigation', () => {
    it('moves down through the options and wraps', async () => {
      render(<SearchBar />);
      await openSuggestions();

      press('ArrowDown');
      expect(input()).toHaveAttribute('aria-activedescendant', 'recipe-suggestion-0');
      press('ArrowDown');
      expect(input()).toHaveAttribute('aria-activedescendant', 'recipe-suggestion-1');
      press('ArrowDown');
      expect(input()).toHaveAttribute('aria-activedescendant', 'recipe-suggestion-0');
    });

    it('wraps backwards from nothing highlighted to the last option', async () => {
      render(<SearchBar />);
      await openSuggestions();

      press('ArrowUp');
      expect(input()).toHaveAttribute('aria-activedescendant', 'recipe-suggestion-1');
    });

    it('dismisses the dropdown on Escape without navigating', async () => {
      render(<SearchBar />);
      await openSuggestions();

      press('Escape');

      await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  describe('selecting a suggestion by pointer', () => {
    it('navigates on mouseDown, since the outside-click handler closes the list first', async () => {
      render(<SearchBar />);
      await openSuggestions();

      fireEvent.mouseDown(screen.getByRole('option', { name: /Pargo Frito/ }));

      expect(mockPush).toHaveBeenCalledWith('/recipes/pargo_frito');
      expect(mockRunSearchAction).not.toHaveBeenCalled();
    });
  });

  describe('clearing', () => {
    it('is only offered while a search is active', () => {
      const { rerender } = render(<SearchBar />);
      expect(screen.queryByTitle('Clear search')).toBeNull();

      rerender(<SearchBar isSearchActive initialQuery="pargo" />);
      expect(screen.getByTitle('Clear search')).toBeInTheDocument();
    });

    it('navigates back to the browse list rather than resetting state', async () => {
      render(<SearchBar isSearchActive initialQuery="pargo" />);

      fireEvent.click(screen.getByTitle('Clear search'));

      expect(mockPush).toHaveBeenCalledWith('/');
      expect(input()).toHaveValue('');
    });

    it('does not fetch suggestions for the programmatic reset', async () => {
      render(<SearchBar isSearchActive initialQuery="pargo" />);
      fireEvent.click(screen.getByTitle('Clear search'));
      await settle();
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe('submitted form data', () => {
    it('sends the typed query under the name the action reads', async () => {
      render(<SearchBar />);
      type('chicken parm');

      fireEvent.click(screen.getByRole('button', { name: 'Search' }));

      await waitFor(() => expect(mockRunSearchAction).toHaveBeenCalled());
      const formData = mockRunSearchAction.mock.calls[0][0] as FormData;
      expect(formData.get('q')).toBe('chicken parm');
    });

    it('keeps the settings control out of the submit path', async () => {
      render(<SearchBar />);
      fireEvent.click(screen.getByTitle('Search Settings'));
      await settle();
      expect(mockRunSearchAction).not.toHaveBeenCalled();
    });
  });
});
