/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CHECKOUT_MODE?: string;
  readonly VITE_CHECKOUT_ENDPOINT?: string;
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  readonly VITE_MATCHER?: string;
  readonly VITE_MATCHER_URL?: string;
  readonly VITE_API_BASE?: string;
}

declare module "virtual:pwa-register" {
  export interface RegisterSWOptions {
    immediate?: boolean;
    onNeedRefresh?: () => void;
    onOfflineReady?: () => void;
    onRegistered?: (registration: ServiceWorkerRegistration | undefined) => void;
    onRegisteredSW?: (swScriptUrl: string, registration: ServiceWorkerRegistration | undefined) => void;
    onRegisterError?: (error: unknown) => void;
  }
  export function registerSW(options?: RegisterSWOptions): (reloadPage?: boolean) => Promise<void>;
}
