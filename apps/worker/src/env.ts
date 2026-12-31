export type Env = {
  DB: D1Database;
  ASSETS?: Fetcher;
  AUTH_MODE?: string;
  OWNER_EMAIL?: string;
  LOCAL_AUTH_SECRET?: string;
  ACCESS_ISSUER?: string;
  ACCESS_AUD?: string;
  ACCESS_JWKS_JSON?: string;
  APP_ORIGIN?: string;
  TEST_MIGRATIONS?: unknown;
  MODEL_MODE?: string;
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_MODEL?: string;
};
