export const DEGREES = ['BTech', 'MTech', 'PhD', 'Not Applicable', 'Needs Review'];
export const FILTER_DEGREES = DEGREES.slice(0, 3);
const key = (v) => String(v).toLowerCase().replace(/[.\s-]/g, '');
// '' for a blank cell, the standard spelling for a known value, null for anything else.
export const degreeOf = (v = '') => (String(v).trim() ? DEGREES.find((d) => key(d) === key(v)) ?? null : '');
