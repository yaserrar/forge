const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

/** "Jan 2, 2026" from an ISO date string. */
export const formatDate = (iso: string) => dateFormat.format(new Date(iso));
