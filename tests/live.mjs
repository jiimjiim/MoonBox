// Opt-in network smoke test. Never send real watch settings to an external service.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { loadPage } from './runtime.mjs';

const requests = [];
const page = await loadPage({ capsule: true, request: args => requests.push(args) });
try {
  page.onInit();
  page.showManageModal();
  page.draft.forEach((item, index) => {
    if (!item.selected) page.toggleSelect({ detail: { index } });
  });
  requests.length = 0;
  page.closeManage();
  const start = performance.now();
  const count = requests.length;
  await Promise.all(requests.map(async req => {
    const res = await fetch(req.url, { signal: AbortSignal.timeout(9000) });
    assert.equal(res.status, 200);
    const data = await res.text();
    req.success({ code: res.status, data });
    console.log(new URL(req.url).hostname, Buffer.byteLength(data), 'bytes', Math.round(performance.now() - start), 'ms');
  }));
  assert.equal(page.rows.length, 30);
  const missing = page.rows.filter(row => !row.trend || (row.group && !row.asOf));
  assert.equal(missing.length, 0, 'Missing or incomplete quotes: ' + missing.map(r => r.id).join(', '));
  assert.equal(requests.length, count, 'Unexpected extra fallback');
  console.log('All 30 quotes received in ' + count + ' requests.');
} finally { page.onDestroy(); }
