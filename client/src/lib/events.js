// Event dates are calendar dates ("2026-12-24"), so they are split as text and never shifted by a time zone.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function dateParts(date, time) {
  const [y, m, d] = String(date || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  let clock = '';
  if (/^\d\d:\d\d$/.test(time || '')) { const [h, min] = time.split(':').map(Number); clock = `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
  return { day: String(d), month: MONTHS[m - 1].slice(0, 3), year: String(y), time: clock, long: `${d} ${MONTHS[m - 1]} ${y}` };
}
// "Today" is the campus's today (India), wherever the visitor is.
export const today = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const isUpcoming = (e, on = today()) => Boolean(e.event_date) && e.event_date >= on;
export function splitEvents(rows, on = today()) {
  const upcoming = rows.filter((e) => isUpcoming(e, on)).sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || a.event_date.localeCompare(b.event_date));
  const past = rows.filter((e) => !isUpcoming(e, on)).sort((a, b) => String(b.event_date).localeCompare(String(a.event_date)));
  return { upcoming, past };
}
// The server validates links; this stops a bad stored value from ever becoming a button.
export const registrationUrl = (e, on = today()) => (isUpcoming(e, on) && /^https:\/\/(forms\.gle|docs\.google\.com\/forms)\//.test(e.google_form_url || '') ? e.google_form_url : null);
