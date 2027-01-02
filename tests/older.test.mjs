import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withVersion } from '../js/data.js';

test('an older version brings its shelves back, and keeps the name and photos of now', () => {
  const old = { id: 's3', name: 'Old name', photos: 'a.1', order: 2, aisles: [{ num: 1 }] }, now = { id: 's3', name: 'New name', photos: 'b.2', aisles: [] };
  const st = withVersion(now, old);
  assert.deepEqual([st.id, st.name, st.photos, st.aisles], ['s3', 'New name', 'b.2', [{ num: 1 }]]);
  st.aisles[0].num = 9;
  assert.equal(old.aisles[0].num, 1, 'the kept copy itself is not changed');
  assert.equal(withVersion({ id: 's3', name: 'x' }, { photos: 'a.1' }).photos, 'a.1');
});
