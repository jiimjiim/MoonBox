import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { loadPage } from './runtime.mjs';

// Live public quotes. Time the actual page code without emulating rendering or Bluetooth.
async function measure(base) {
  let start, complete, reject, times;
  const page = await loadPage({
    capsule: true, base,
    async request(args) {
      try {
        const response = await fetch(args.url, { signal: AbortSignal.timeout(10000) });
        assert.equal(response.status, 200);
        args.success({ code: response.status, data: await response.text() });
        const visible = page.rows || page.coins.filter(c => c.selected);
        const ready = visible.filter(c => c.price.startsWith('$')).length;
        const trx = base ? args.url.endsWith('/trx_usdt') : visible.some(c => c.name === 'TRX');
        times.push({ ms: Math.round(performance.now() - start), ready, trx });
        if (times.length === (base ? 10 : 1)) complete();
      } catch (err) { reject(err); }
    }
  });

  async function round(action, expected) {
    times = [];
    let timeout;
    try {
      await new Promise((resolve, fail) => {
        complete = resolve;
        reject = fail;
        timeout = setTimeout(() => fail(Error('Missing quote callback')), 15000);
        start = performance.now();
        action();
      });
      assert.equal(times.at(-1).ready, expected);
      return times;
    } finally { clearTimeout(timeout); }
  }

  try {
    const initial = await round(() => page.onInit(), 6);
    // TRX is the first disabled coin in both versions. Count the new response, not a cached price.
    page.showManageModal();
    if (base) page.coins[6].selected = true;
    else page.toggleSelect({ detail: { index: page.draft.findIndex(c => c.name === 'TRX') } });
    const saved = await round(() => page.closeManage({ detail: { updatedCoins: page.coins } }), 7);
    return { requests: initial.length, first: initial.find(t => t.ready).ms,
      six: initial.find(t => t.ready === 6).ms, all: initial.at(-1).ms,
      saveToFreshTRX: saved.find(t => t.trx).ms };
  } finally {
    if (base) clearInterval(page.timer);
    else page.onDestroy();
  }
}

const before = [], after = [];
for (let i = 0; i < 5; i++) {
  const baseline = () => measure('777ca43').then(r => before.push(r));
  const current = () => measure().then(r => after.push(r));
  for (const run of i % 2 ? [current, baseline] : [baseline, current]) await run();
  console.log(i + 1, before[i], after[i]);
}
for (const key of Object.keys(before[0])) {
  const median = rows => rows.map(r => r[key]).sort((a, b) => a - b)[2];
  console.log(key, median(before), median(after), (median(before) / median(after)).toFixed(2) + 'x');
}
