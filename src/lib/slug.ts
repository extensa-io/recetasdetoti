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

