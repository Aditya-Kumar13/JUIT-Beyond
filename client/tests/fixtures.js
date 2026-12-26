// Fake API responses for browser tests only. Invented people; nothing here reaches the app or a database.
export const ids = { a: '11111111-1111-4111-8111-111111111111', b: '22222222-2222-4222-8222-222222222222', c: '33333333-3333-4333-8333-333333333333' };
const png = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="100%" height="100%" fill="%23467FA6"/></svg>';
export const events = [
  { id: 'e1', kind: 'event', slug: 'reunion', title: 'Test Reunion', body: 'An invented gathering used by the tests.', event_date: '2099-03-05', event_time: '17:30', location: 'Waknaghat', category: 'Reunion', image_url: png, google_form_url: 'https://forms.gle/TestForm123' },
  { id: 'e2', kind: 'event', slug: 'talk', title: 'Test Talk Without Link', body: 'No registration link.', event_date: '2099-04-01', event_time: '', location: 'Online', category: '', image_url: null, google_form_url: null },
  { id: 'e3', kind: 'event', slug: 'old', title: 'Test Past Meet', body: 'Already happened.', event_date: '2001-01-01', event_time: '', location: 'Delhi', category: '', image_url: null, google_form_url: 'https://forms.gle/OldForm1234' },
];
const longEmail = 'a.very.long.address.used.to.test.wrapping.of.contact.details@subdomain.example-university.test';
export const record = (key, name, extra) => ({ id: ids[key], full_name: name, graduation_year: 2020, department: 'CSE', city: 'Shimla', country: 'India', status: 'draft', complete: 44, ...extra });
export const records = [record('a', 'Test Person One', { email: longEmail, phone: '+91 90000 00001' }), record('b', 'Test Person Two', { email: '', phone: '' })];

export async function mockApi(page, { role = 'super' } = {}) {
  const can = role === 'public' ? [] : ['alumni.read', 'alumni.update', 'alumni.import', 'contacts.email.read', 'contacts.phone.read', 'events.manage', 'stories.manage', 'submissions.read'];
  const calls = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', ''), q = url.searchParams;
    calls.push({ path, method: route.request().method(), body: route.request().postData(), query: url.search });
    const send = (json, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
    const admin = path.startsWith('/admin') && path !== '/admin/login';
    if (admin && role === 'public') return send({ message: 'Please sign in.' }, 401);
    if (path === '/admin/me') return send({ ok: true, isSuper: role === 'super', can });
    if (path === '/admin/overview') return send({ waiting: 0, isSuper: role === 'super', can, submissions: [], drafts: [record('a', 'Test Person One'), record('b', 'Test Person Two'), record('c', 'Test Person Three')] });
    if (path === '/admin/stats') return send({ 'Alumni added': 3 });
    const contact = /^\/admin\/alumni\/([\w-]+)\/contact$/.exec(path);
    if (contact) {
      const field = q.get('field');
      if (contact[1] === ids.c) return send({ message: 'This record could not be read.' }, 500);
      return send({ [field]: contact[1] === ids.a ? (field === 'email' ? 'one@example.test' : '+91 90000 00001') : null });
    }
    if (path === '/admin/records') return send({ data: records, total: 2, page: 1, pages: 1, canEdit: true, canCreate: true });
    if (path.startsWith('/admin/transfer/history')) return send({ data: [] });
    if (path === '/admin/transfer/preview') return send({ jobId: 7, headers: ['Name of Student', 'Email'], mapping: { name: 0, email: 1 }, shown: 2, counts: { total: 2, new: 0, update: 1, unchanged: 1, review: 0, invalid: 0, missing: 0, warnings: 0 },
      rows: [{ n: 2, name: 'Example Alumni A', batch: 2020, status: 'update', notes: [], warnings: [], candidates: [], changes: [{ field: 'email', from: 'old@example.com', to: 'new@example.com' }], email: 'new@example.com' }, { n: 3, name: 'Test Person Two', batch: 2020, status: 'unchanged', notes: [], warnings: [], candidates: [], changes: [] }] });
    if (path === '/admin/posts') return route.request().method() === 'GET' ? send({ data: [], kinds: ['event'] }) : send({ ok: true, id: 'new-event' });
    if (path.startsWith('/admin/photo/')) return send({ ok: true });
    if (path === '/public/posts') return send({ data: q.get('slug') ? events.filter((e) => e.slug === q.get('slug')) : events });
    if (path === '/public/maps/india') return send({ total: 3, unresolved: 0, states: [{ name: 'Haryana', code: 'HR', count: 1 }, { name: 'Uttar Pradesh', code: 'UP', count: 2 }], allStates: ['Goa', 'Haryana', 'Uttar Pradesh'], cities: [] });
    if (path === '/public/maps/world') return send({ total: 0, unresolved: 0, countries: [], cities: [] });
    if (path === '/public/map-alumni') return q.get('state') === 'Haryana' ? send({ message: 'x' }, 500) : send({ total: 2, data: [{ slug: 'p1', full_name: 'Test Person One', graduation_year: 2020, department: 'CSE', city: 'Noida' }, { slug: 'p2', full_name: 'Test Person Two', graduation_year: 2018, department: 'ECE', city: 'Lucknow' }] });
    if (path === '/public/alumni') return send({ data: [{ id: ids.a, slug: 'p1', full_name: 'Test Person One', graduation_year: 2020, city: 'Noida', details: [] }] });
    if (path === '/public/departments') return send({ data: [] });
    if (path === '/public/stats') return send({ alumni: 3, batches: 2, countries: 1, companies: 1 });
    return send({ data: [] });
  });
  return calls;
}
