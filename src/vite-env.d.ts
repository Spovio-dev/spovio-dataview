/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** "production": show only the reliable metrics (see src/lib/displayMode.ts) */
  readonly VITE_DISPLAY_MODE?: string;
}
