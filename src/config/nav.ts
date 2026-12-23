type Item = { href: string; label: string };

/** Header links, in the order they appear. */
export const NAV: Item[] = [
  { href: "/vaults", label: "Vaults" },
  { href: "/method", label: "Method" },
  { href: "/evidence", label: "Evidence" },
  { href: "/token", label: "Token" },
  { href: "/roadmap", label: "Roadmap" },
];

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/new", "/vaults", "/method", "/evidence", "/roadmap", "/token"];
