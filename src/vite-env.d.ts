/// <reference types="vite/client" />

// Declares the browser env vars the generated Supabase client reads,
// so they are known properties rather than index-signature lookups.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
}
