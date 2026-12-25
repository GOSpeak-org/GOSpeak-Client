/**
 * Build-target ambient token injected by the bundler via `define`.
 *
 * This package is the single source of truth for deriving build flags from
 * this token; see `src/build-target.ts`.
 */
declare const __GOSPEAK_TARGET__: "web" | "desktop" | "mobile";
