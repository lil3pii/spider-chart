// Default field colors, derived from the --field-1 .. --field-10 tokens in src/app/tokens.css.
// All ten reach 3:1 contrast on both light and dark surfaces. `npm run tokens:check` verifies this list
// still matches the tokens, so the CSS stays the single source of truth.
export const FIELD_PALETTE = [
  "#1f6dad",
  "#cb580b",
  "#148a63",
  "#8362bc",
  "#c72375",
  "#9c711c",
  "#d03939",
  "#577b32",
  "#197b8f",
  "#9d54b6",
] as const;

/** Color for the n-th field a user creates (cycles when there are more fields than colors). */
export function paletteColor(index: number): string {
  const size = FIELD_PALETTE.length;
  return FIELD_PALETTE[((index % size) + size) % size] as string;
}
