import fetch from '@system.fetch';
import { parseTicker, parseSession, applyTicker } from './market.js';

const BINANCE = 'https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI&symbols=';
const GATE = 'https://data.gateapi.io/api2/1/ticker/';
const TENCENT = 'https://qt.gtimg.cn/utf8/q=';
const RETRY_MS = 5 * 60000;

function json(data) {
  if (typeof data !== 'string') return data;
  try { return JSON.parse(data); } catch (e) { return null; }
}

// A single watchlist can span three providers. Each response owns only its pending rows.
export default function createFeed() {
  let active = null;
  let retryBatchAt = 0;

  function cancel() {
    if (!active) return;
    clearTimeout(active.deadline);
    if (active.batchTimer !== undefined) clearTimeout(active.batchTimer);
    active = null;
  }

  function refresh(rows) {
    if (active || !rows.length) return;
    const round = {};
    active = round;
    const pending = {};
    const symbols = [];
    const sessions = [];
    const gateQueue = [];
    let running = 0;
    let remaining = rows.length;
    const wait = retryBatchAt - Date.now();
    const cooling = wait > 0 && wait <= RETRY_MS;
    rows.forEach(row => {
      if (row.group !== 0) {
        pending[row.id] = row;
        sessions.push(row.id);
      } else {
        const symbol = row.name + 'USDT';
        pending[symbol] = row;
        // LEO has no Binance spot pair. Including it would reject the entire batch.
        if (cooling || row.id === 'leo_usdt') gateQueue.push(symbol);
        else symbols.push(symbol);
      }
    });

    function finish(key, data) {
      const row = pending[key];
      if (!row) return;
      delete pending[key];
      applyTicker(row, data);
      if (--remaining === 0) cancel();
    }

    round.deadline = setTimeout(() => {
      if (active !== round) return;
      Object.keys(pending).forEach(key => finish(key, null));
    }, 12000);

    function request(url, done) {
      let settled = false;
      function settle(data) {
        if (settled || active !== round) return;
        settled = true;
        done(data);
      }
      const options = {
        url,
        success(response) {
          settle(response.code && Number(response.code) !== 200 ? null : response.data);
        },
        fail() { settle(null); }
      };
      // On Vela 4 a forced text response converts a JSON array into '[object Object],...'.
      if (url.indexOf(TENCENT) === 0) options.responseType = 'text';
      fetch.fetch(options);
    }

    function drainGate() {
      while (running < 2 && gateQueue.length && active === round) {
        const symbol = gateQueue.shift();
        const row = pending[symbol];
        running++;
        request(GATE + row.id, data => {
          running--;
          finish(symbol, parseTicker(row, json(data)));
          drainGate();
        });
      }
    }

    function onBatch(raw) {
      if (round.batchDone || active !== round) return;
      round.batchDone = true;
      clearTimeout(round.batchTimer);
      const data = json(raw);
      let valid = 0;
      if (Array.isArray(data)) {
        data.forEach(item => {
          const row = item && pending[item.symbol];
          if (!row || row.group !== 0 || row.id === 'leo_usdt') return;
          const ticker = parseTicker(row, item);
          if (ticker) {
            finish(item.symbol, ticker);
            valid++;
          }
        });
      }
      if (!valid) retryBatchAt = Date.now() + RETRY_MS;
      symbols.forEach(symbol => { if (pending[symbol]) gateQueue.push(symbol); });
      drainGate();
    }

    if (symbols.length) {
      round.batchTimer = setTimeout(() => onBatch(null), 4000);
      request(BINANCE + encodeURIComponent(JSON.stringify(symbols)), onBatch);
    }
    if (sessions.length) {
      request(TENCENT + sessions.join(','), body => {
        // Treat the assignment-shaped wire format strictly as data. Match by code, not position.
        if (typeof body === 'string') {
          body.split(';').forEach(line => {
            const match = /^\s*v_([\w.]+)="([^"]*)"/.exec(line);
            if (!match) return;
            const row = pending[match[1]];
            if (row && row.id === match[1] && row.group !== 0) finish(row.id, parseSession(row, match[2]));
          });
        }
        sessions.forEach(id => finish(id, null));
      });
    }
    drainGate();
  }

  return { refresh, cancel, busy: () => active !== null };
}
