// Accounts stay off until BETTER_AUTH_SECRET is set, so deploying without the setting leaves the app
// working exactly as before (guest profiles only). Kept in its own file so pages can check it without
// loading the database or Better Auth.
export function authEnabled(): boolean {
  return Boolean(process.env.BETTER_AUTH_SECRET)
}
