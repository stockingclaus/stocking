/*
 * Every brand image in one place (the project's artwork, converted by scripts/make-assets.mjs). After running that script, copy
 * the printed OG_V here.
 */
export const ASSETS = {
  /** Mascot / mark, transparent background. */
  mark: "/brand/stocking-mark.webp",
  /** Square logo tile. */
  logo: "/brand/stocking-logo.webp",
  /** 1500 x 500 banner (X header). */
  banner: "/brand/stocking-banner.webp",
  /** First 8 hex of sha256(opengraph-image.jpg), appended as ?v= so share previews refresh when the image changes. */
  ogVersion: "b0e1965e",
} as const;
