/**
 * How many `slug`, `slug_2`, `slug_3`… candidates an insert may try before
 * giving up. Collision retry loops are driven by duplicate-key errors, so
 * without a cap an unexpected unique-index violation spins forever.
 */
export const MAX_SLUG_ATTEMPTS = 50;

/**
 * Converts a string to a URL-friendly slug in snake_case format
 * @param text The text to convert to a slug
 * @returns A snake_case slug suitable for URLs
 */
export function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    // Normalize accented characters (é→e, ñ→n, etc.)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Replace spaces and dashes with underscores
    .replace(/[\s-]+/g, '_')
    // Remove special characters except underscores
    .replace(/[^\w_]/g, '')
    // Remove multiple consecutive underscores
    .replace(/_+/g, '_')
    // Remove leading/trailing underscores
    .replace(/^_+|_+$/g, '');
}

