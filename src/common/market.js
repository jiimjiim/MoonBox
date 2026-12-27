export const EMPTY = { price: '---', high: '--', low: '--', amp: '--', trend: '', color: '#aaaaaa', asOf: '' };

function quote(row, last, high, low, change, reference, asOf) {
  if (!(last > 0 && low > 0 && high >= low && reference > 0) ||
      !isFinite(last) || !isFinite(high) || !isFinite(change) || !isFinite(reference)) return null;
  const digits = row.digits;
  const percent = change.toFixed(2);
  return {
    price: row.prefix + last.toFixed(digits),
    high: high.toFixed(digits),
    low: low.toFixed(digits),
    amp: ((high - low) / reference * 100).toFixed(2),
    trend: (percent > 0 ? '↑ ' : percent < 0 ? '↓ ' : '') + percent + '%',
    color: percent > 0 ? '#00ff00' : percent < 0 ? '#ff4444' : '#ffffff',
    asOf
  };
}

// Preserve MoonBox's original 24h low as the denominator for crypto amplitude.
export function parseTicker(row, ticker) {
  if (!ticker || ticker.result === 'false' || ticker.result === false) return null;
  const mini = ticker.symbol !== undefined;
  const last = Number(mini ? ticker.lastPrice : ticker.last);
  const high = Number(mini ? ticker.highPrice : ticker.high24hr);
  const low = Number(mini ? ticker.lowPrice : ticker.low24hr);
  const open = Number(ticker.openPrice);
  if (mini && (!(open > 0) || ticker.count === 0)) return null;
  const change = mini ? (last - open) / open * 100 : parseFloat(ticker.percentChange);
  return quote(row, last, high, low, change, low, '');
}

// Tencent sends bourse-local timestamps in several formats, including YYYYMMDDhhmmss.
function displayTime(value) {
  const digits = (value || '').replace(/[^0-9]/g, '');
  if (digits.length < 12) return '';
  return digits.slice(4, 6) + '-' + digits.slice(6, 8) + ' ' + digits.slice(8, 10) + ':' + digits.slice(10, 12);
}

export function parseSession(row, text) {
  if (!text) return null;
  if (row.group === 3) {
    const f = text.split(',');
    return quote(row, +f[0], +f[4], +f[5], parseFloat(f[1]), +f[7], displayTime(f[12] + ' ' + f[6]));
  }
  // The first 35 fields have the same positions for mainland, US and HK quotes.
  const f = text.split('~', 35);
  return quote(row, +f[3], +f[33], +f[34], parseFloat(f[32]), +f[4], displayTime(f[30]));
}

// Retain object identity for the list and for any open detail view.
export function applyTicker(row, ticker) {
  const values = ticker || { ...EMPTY, price: '离线' };
  for (const key in values) {
    if (row[key] !== values[key]) row[key] = values[key];
  }
}
