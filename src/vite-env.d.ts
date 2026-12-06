/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CHECKOUT_MODE?: string;
  readonly VITE_CHECKOUT_ENDPOINT?: string;
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  readonly VITE_MATCHER?: string;
  readonly VITE_MATCHER_URL?: string;
}

declare module "virtual:pwa-register" {
  export interface RegisterSWOptions {
    immediate?: boolean;
  }
  export function registerSW(options?: RegisterSWOptions): (reloadPage?: boolean) => Promise<void>;
}
