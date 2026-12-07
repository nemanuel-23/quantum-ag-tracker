// Public endpoints for the Neon project (dark-fog-21338904). These are safe to ship in the
// browser: they only work for a signed-in, approved user, enforced by row-level security.
// The database password lives in .env and never goes in the app.
//
// Set both to '' to run the app in local-only mode (data stays in this browser).
export const NEON = {
  authUrl: 'https://ep-royal-poetry-bet61jvd.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth',
  dataUrl: 'https://ep-royal-poetry-bet61jvd.apirest.c-9.us-east-2.aws.neon.tech/neondb/rest/v1'
};
