/** Strike dates in Nairobi time (a strike at 1 am Nairobi must not show yesterday's date). */
const nairobiDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short' });

export const strikeDay = (iso: string | null): string => (iso ? nairobiDay.format(new Date(iso)) : '');
