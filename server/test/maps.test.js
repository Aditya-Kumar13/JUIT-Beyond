import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { indianStates, resolve } from '../src/db/geo.js';

test('place lookup covers every state and union territory and common spellings', () => {
  const shapes = JSON.parse(readFileSync(new URL('../../client/public/india-states.geojson', import.meta.url))).features.map((f) => f.properties.st_nm).sort();
  assert.equal(shapes.length, 36);
  assert.deepEqual(indianStates().map((s) => s.name).sort(), shapes, 'boundary names match the state list');
  for (const [city, country, place, state] of [['Gurugram', 'India', 'Gurgaon', 'Haryana'], ['Bangalore', 'india', 'Bengaluru', 'Karnataka'], ['Waknaghat', 'India', 'Waknaghat', 'Himachal Pradesh'], ['Hamirpur, Uttar Pradesh', 'India', 'Hamirpur', 'Uttar Pradesh'], ['New Delhi', 'IN', 'Delhi', 'Delhi'], ['Dubai', 'UAE', 'Dubai', undefined]]) {
    const r = resolve(city, country); assert.equal(r.city?.name, place, city); assert.equal(r.state?.name, state, city);
  }
  assert.equal(resolve('Atlantis', 'India').city, null);
  assert.equal(resolve('London', 'UK').country.code, 'GB');
});

test('map data: aggregation, filters, lists and privacy', async (t) => {
  const server = app.listen(0), base = `http://localhost:${server.address().port}/api/v1/public`;
  t.after(async () => { server.close(); await pool.end(); });
  const tag = `Map${Date.now()}`, add = (name, city, country, year, status = 'published', consent = true, industry = 'Software') => pool.query(`INSERT INTO alumni(slug,full_name,graduation_year,city,country,company,industry,status,public_profile_consent) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [`${tag}-${name}`.toLowerCase(), `${name} ${tag}`, year, city, country, tag, industry, status, consent]);
  await add('a', 'Shimla', 'India', 2015); await add('b', 'Gurugram', 'India', 2016); await add('c', 'Bangalore', 'India', 2016, 'published', true, 'Finance');
  await add('d', 'Sydney', 'Australia', 2015); await add('e', 'Atlantis', 'India', 2015); await add('f', 'Shimla', 'India', 2015, 'draft'); await add('g', 'Shimla', 'India', 2015, 'published', false);
  const get = async (path) => (await fetch(`${base}${path}`)).json();
  const world = await get(`/maps/world?company=${tag}`), india = await get(`/maps/india?company=${tag}`);
  assert.equal(world.total, 5, 'drafts and no-consent profiles are not counted');
  assert.equal(world.countries.find((c) => c.code === 'IN').count, 4); assert.equal(world.countries.find((c) => c.code === 'AU').count, 1);
  assert.ok(world.cities.some((c) => c.name === 'Gurgaon' && c.state === 'Haryana' && c.count === 1));
  assert.deepEqual(india.states.map((s) => s.name).sort(), ['Haryana', 'Himachal Pradesh', 'Karnataka']);
  assert.equal(india.total, 4);
  const text = JSON.stringify([world, india]);
  assert.ok(!/email|phone|full_name|slug|ciphertext/i.test(text), 'aggregation carries no personal data');
  assert.equal((await get(`/maps/world?company=${tag}&batch=2016`)).total, 2);
  assert.equal((await get(`/maps/world?company=${tag}&industry=fin`)).total, 1);
  assert.equal((await get(`/maps/world?company=${tag}&batch=1999`)).total, 0);
  const city = await get(`/map-alumni?type=city&code=IN&city=Gurgaon&company=${tag}`);
  assert.deepEqual(city.data.map((p) => p.full_name), [`b ${tag}`]);
  assert.deepEqual(Object.keys(city.data[0]).sort(), ['city', 'company', 'country', 'department', 'designation', 'full_name', 'graduation_year', 'juit_degree_level', 'linkedin_url', 'slug']);
  const state = await get(`/map-alumni?type=state&state=Himachal%20Pradesh&company=${tag}`);
  assert.deepEqual(state.data.map((p) => p.full_name), [`a ${tag}`]);
  assert.equal((await get(`/map-alumni?type=country&code=AU&company=${tag}`)).total, 1);
  assert.equal((await fetch(`${base}/map-alumni?type=bogus`)).status, 422);
  assert.equal((await fetch(`${base}/maps/mars`)).status, 404);
});
