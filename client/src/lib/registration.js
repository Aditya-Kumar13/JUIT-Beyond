// Mirrors the server rules in submissions.routes.js and public.routes.js. The server still has the final say.
export const limits = { fullName: 160, email: 254, city: 120, country: 120, designation: 160, company: 160, higherEducation: 200, linkedinUrl: 300, biography: 3000 };
const names = { fullName: 'Full name', email: 'Email', city: 'City', country: 'Country', designation: 'Designation', company: 'Company name', higherEducation: 'Higher studies', linkedinUrl: 'LinkedIn link', biography: 'Short biography' };

// Returns { fieldName: message } for everything that the server would refuse.
export function validateRegistration(d) {
  const errors = {};
  for (const [key, max] of Object.entries(limits)) if ((d[key] ?? '').length > max) errors[key] = `${names[key]} can be at most ${max} characters.`;
  if ((d.fullName ?? '').trim().length < 2) errors.fullName = 'Enter your full name (at least 2 characters).';
  const email = d.email ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'Enter a valid email address.';
  const year = Number(d.graduationYear);
  if (!Number.isInteger(year) || year < 1960 || year > 2100) errors.graduationYear = 'Enter a pass-out year from 1960 to 2100.';
  if (d.linkedinUrl && !/^https:\/\/.+/.test(d.linkedinUrl)) errors.linkedinUrl = 'The LinkedIn link must start with https://';
  for (const i of [0, 1, 2]) {
    const title = (d[`title${i}`] ?? '').trim(), org = d[`org${i}`] ?? '', years = [d[`start${i}`], d[`end${i}`]];
    if (!title) { if (org.trim() || years.some(Boolean)) errors[`title${i}`] = 'Add a role or degree, or clear this entry.'; continue; }
    if (title.length < 2) errors[`title${i}`] = 'Use at least 2 characters.';
    else if (years.some((y) => y && !(Number.isInteger(Number(y)) && Number(y) >= 1950 && Number(y) <= 2100))) errors[`title${i}`] = 'Years must be from 1950 to 2100.';
  }
  if (!d.publicProfileConsent) errors.publicProfileConsent = 'Tick the box to give your consent.';
  return errors;
}
