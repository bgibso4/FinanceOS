/** Round a coordinate to 2 decimals so SVG path strings stay short. */
export const roundPx = (n: number): number => Number(n.toFixed(2));
