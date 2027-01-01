/// <reference types="vite/client" />

export {};

declare global {
  const __APP_VERSION__: string;
  const __BUILD_TIME__: string;
  const __GIT_COMMIT__: string;
}
