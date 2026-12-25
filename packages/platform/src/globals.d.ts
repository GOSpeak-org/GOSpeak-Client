/**
 * Ambient build-time tokens for the capability packages re-exported by the
 * platform facade. These are injected by the bundler via `define`; the facade
 * itself only reads BUILD_TARGET via @gospeak/platform-core.
 */
declare const __GOSPEAK_TARGET__: "web" | "desktop" | "mobile";
declare const __GOSPEAK_DESKTOP__: boolean;
declare const __GOSPEAK_MOBILE__: boolean;
