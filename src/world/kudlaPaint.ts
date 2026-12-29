/** Kudla house paint, from the owner's walkthrough: bright walls, a dark red plinth band, tiled roofs. */
export const KUDLA_WALLS = [
  '#e8b923', // turmeric yellow (the owner's own house)
  '#9fd8c3', // mint
  '#f2a7b8', // pink
  '#8cc8e8', // sky blue
  '#c9dd5a', // lime
  '#f4b183', // peach
  '#f1eee6', // lime-wash white
  '#c7b7e3', // lavender
] as const;
export const KUDLA_PLINTH = '#8e2b1f';     // red band along the base of the walls
export const KUDLA_ROOFS = ['#a8432d', '#b54c33', '#9c3e2a'] as const; // Mangalore tiles
export const LATERITE = '#9a4a32';         // stone compound walls

/** Stable pick from a palette, so a building keeps its colour between loads. */
export const pick = <T>(palette: readonly T[], seed: number): T =>
  palette[Math.abs(Math.floor(seed)) % palette.length];
