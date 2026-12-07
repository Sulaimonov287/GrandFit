/** Landing route for the current user role. */
export function homeFor(auth) {
  if (auth.isSuper && !auth.actingClubId) return '/platform'
  if (auth.isMember) return '/cabinet'
  return '/'
}
