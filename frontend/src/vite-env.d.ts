/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  /** Solar white-label: slug of the single auto-launched contest. */
  readonly VITE_SOLAR_GAME_SLUG?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
