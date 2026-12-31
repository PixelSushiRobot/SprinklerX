/* In-memory stand-ins for TzKT /v1/domains and objkt's holder query, shared by the unit tests and the
   browser suites. They apply the filters the app sends, so a dropped or wrong filter changes the result.
   Not a *.test.mjs file, so `node --test` does not run it as a suite. */

export const PAST = '2024-01-01T00:00:00Z';
export const FUTURE = '2099-01-01T00:00:00Z';

/* expiration: 'none' leaves the field out, as a record without one would. */
export const domain = (name, { owner, address = owner, reverse = false, expiration = FUTURE, data } = {}) => ({
  name, owner: { address: owner }, ...(address ? { address: { address } } : {}), reverse,
  ...(expiration === 'none' ? {} : { expiration }), ...(data ? { data } : {}),
});

/* TzKT keeps expired domains in its answers unless the query filters on expiration. */
export function tzktDomains(all, url) {
  const q = new URL(url).searchParams;
  const after = q.get('expiration.gt');
  return all.filter(d =>
    (!q.has('name') || d.name === q.get('name')) &&
    (!q.has('owner') || d.owner.address === q.get('owner')) &&
    (!q.has('address') || (d.address && d.address.address) === q.get('address')) &&
    (!q.has('reverse') || String(d.reverse) === q.get('reverse')) &&
    (!after || (d.expiration && Date.parse(d.expiration) > Date.parse(after)))
  ).slice(0, Number(q.get('limit') || 100));
}

/* Applies the holder filters the app uses. Like SQL, `_neq` does not match a null flag. */
export function objktHolders(all, body) {
  const { query, variables = {} } = JSON.parse(body);
  if (variables.a) return { data: { holder: all.filter(h => variables.a.includes(h.address)) } };
  const term = String(variables.q || '').replace(/%/g, '').toLowerCase();
  const neq = (query.match(/flag:\{_neq:"(\w+)"\}/) || [])[1];
  const orNull = /_or:\[\{flag:\{_is_null:true\}\},\{flag:\{_neq:/.test(query);
  const limit = Number((query.match(/limit:(\d+)/) || [0, 100])[1]);
  const keep = h => !neq || (h.flag == null ? orNull : h.flag !== neq);
  const holder = all.filter(h => h.alias && h.alias.toLowerCase().includes(term) && keep(h))
    .sort((a, b) => (a.alias < b.alias ? -1 : 1)).slice(0, limit)
    .map(({ address, alias, logo = null }) => ({ address, alias, logo }));
  return { data: { holder } };
}
