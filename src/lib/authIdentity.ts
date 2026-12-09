// Who the rows in the page's cache were fetched as.
//
// Supabase reports SIGNED_IN every time the tab comes back into view (auth-js _onVisibilityChanged ->
// _recoverAndRefresh), not only when someone signs in. The root layout used to drop the whole query cache on
// that event. A dropped cache leaves the page on screen reading rows that nothing refreshes any more: after
// switching tabs and coming back, a change (another working video, a saved crane, a finished job) did not show
// until a reload (Meditate, 9 Dec 2026: the switcher said "Now working in The hall fight" and the board stayed
// on the other video). The cache is dropped when the PERSON changes, and only then.

type SessionLike =
  { user?: { id?: string | null; is_anonymous?: boolean | null } | null } | null | undefined;

/** One string per identity: signed out, an anonymous session, or a durable account. */
export function identityKey(session: SessionLike): string {
  const user = session?.user;
  if (!user?.id) return "signed-out";
  return `${user.id}:${user.is_anonymous ? "anonymous" : "durable"}`;
}

/**
 * Feed it every auth event in order. It answers true when the rows cached so far may belong to someone else:
 * the identity differs from the last one seen, or the first thing heard is not the opening INITIAL_SESSION (then
 * nothing is known about what came before, so the cache goes, as it always did).
 */
export function createIdentityWatch(): (event: string, session: SessionLike) => boolean {
  let last: string | undefined;
  return (event, session) => {
    const key = identityKey(session);
    const changed = last === undefined ? event !== "INITIAL_SESSION" : key !== last;
    last = key;
    return changed;
  };
}
