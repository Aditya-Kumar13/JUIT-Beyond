// Place lookup from a bundled dataset (no network calls): 250 countries, 36 Indian states and union territories,
// and about 148,000 cities with coordinates. Used for aggregation only; people are shown at city level, never more precisely.
import csc from 'country-state-city';
const { Country, State, City } = csc;
const norm = (s = '') => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const countryAliases = { usa: 'US', 'u s a': 'US', us: 'US', america: 'US', 'united states of america': 'US', uk: 'GB', 'u k': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'great britain': 'GB', britain: 'GB', uae: 'AE', 'u a e': 'AE', korea: 'KR', 'south korea': 'KR', russia: 'RU', vietnam: 'VN', 'viet nam': 'VN', holland: 'NL', 'the netherlands': 'NL', bharat: 'IN', hindustan: 'IN', 'hong kong': 'HK', czechia: 'CZ', turkiye: 'TR' };
// Spellings and old names that the dataset does not list, for places alumni commonly write.
const cityAliases = { gurugram: 'gurgaon', bangalore: 'bengaluru', bombay: 'mumbai', madras: 'chennai', calcutta: 'kolkata', baroda: 'vadodara', mysore: 'mysuru', trivandrum: 'thiruvananthapuram', cochin: 'kochi', poona: 'pune', pondicherry: 'puducherry', vizag: 'visakhapatnam', panjim: 'panaji', banaras: 'varanasi', benares: 'varanasi', allahabad: 'prayagraj', simla: 'shimla', kulu: 'kullu', jullundur: 'jalandhar', 'bengaluru urban': 'bengaluru', bengalore: 'bengaluru', 'new bombay': 'navi mumbai', 'delhi ncr': 'delhi', ncr: 'delhi', 'new delhi': 'delhi', nyc: 'new york city', sf: 'san francisco', 'bay area': 'san francisco' };
// Places missing from the dataset, kept deliberately short.
const extras = [['IN', 'Waknaghat', 'HP', 31.0105, 77.0701], ['IN', 'Kullu', 'HP', 31.9579, 77.1095], ['IN', 'Greater Noida', 'UP', 28.4744, 77.504], ['IN', 'Navi Mumbai', 'MH', 19.033, 73.0297]];
let index;
function build() {
  const countries = new Map(), byName = new Map(), cities = new Map(), states = new Map();
  for (const c of Country.getAllCountries()) { const o = { code: c.isoCode, name: c.name, lat: Number(c.latitude), lng: Number(c.longitude) }; countries.set(c.isoCode, o); byName.set(norm(c.name), o); }
  for (const c of countries.values()) if (!byName.has(norm(c.code))) byName.set(norm(c.code), c); // "IN", "AU"
  for (const [alias, code] of Object.entries(countryAliases)) byName.set(alias, countries.get(code));
  for (const s of State.getStatesOfCountry('IN')) states.set(s.isoCode, { code: s.isoCode, name: s.name, lat: Number(s.latitude), lng: Number(s.longitude) });
  const add = (cc, name, stateCode, lat, lng) => { const key = `${cc}|${norm(name)}`; (cities.get(key) ?? cities.set(key, []).get(key)).push({ name, state: stateCode, lat: Number(lat), lng: Number(lng) }); };
  for (const c of City.getAllCities()) add(c.countryCode, c.name, c.stateCode, c.latitude, c.longitude);
  for (const [cc, name, st, lat, lng] of extras) if (!cities.has(`${cc}|${norm(name)}`)) add(cc, name, st, lat, lng);
  return { countries, byName, cities, states };
}
export const geo = () => (index ??= build());
export const indianStates = () => [...geo().states.values()];
const cache = new Map();
// Resolves free text such as "Bangalore" + "India". The result is cached, so a place is looked up once.
export function resolve(cityText, countryText) {
  const key = `${norm(cityText)}|${norm(countryText)}`;
  if (cache.has(key)) return cache.get(key);
  const g = geo();
  let [cityPart, ...rest] = String(cityText || '').split(',');
  const country = g.byName.get(norm(countryText)) ?? null;
  const out = { country, city: null, state: null, approximate: false };
  const name = norm(cityPart), wanted = country?.code === 'US' && name === 'new york' ? 'new york city' : cityAliases[name] ?? name;
  if (country && wanted) {
    const hits = g.cities.get(`${country.code}|${wanted}`) ?? [];
    // "Hamirpur, Himachal Pradesh" picks the right Hamirpur; otherwise the first listing is used and flagged.
    const hint = rest.length ? norm(rest.join(' ')) : '';
    const pick = (hint ? hits.find((h) => norm(State.getStateByCodeAndCountry(h.state, country.code)?.name) === hint || norm(h.state) === hint) : undefined) ?? hits[0];
    if (pick) { out.city = { name: pick.name, lat: pick.lat, lng: pick.lng, stateCode: pick.state ?? null, stateName: State.getStateByCodeAndCountry(pick.state, country.code)?.name ?? null }; out.approximate = hits.length > 1 && !hint; if (country.code === 'IN') out.state = g.states.get(pick.state) ?? null; }
  }
  if (cache.size > 50000) cache.clear();
  cache.set(key, out); return out;
}
