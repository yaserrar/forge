/** Where to go after signing in: same-site paths only, so `?next=` can't redirect to another site. */
export function safeNext(next: string | string[] | null | undefined, fallback = '/app') {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
    ? next
    : fallback;
}
