// 2026-12-27 CoinMarketCap circulating market cap, excluding stablecoins.
// Keep IDs independent of localization, display order and the quote provider.
export const GROUPS = ['加密', '股票', '指数', '商品'];

function asset(group, id, name, icon, title, unit, prefix, digits) {
  return { group, id, name, icon: '/common/' + icon + '.png', title, unit, prefix, digits, selected: false };
}

function crypto(name, digits, selected) {
  const icon = name.toLowerCase();
  const item = asset(0, icon + '_usdt', name, icon, name, 'USDT', '$', digits);
  item.selected = !!selected;
  return item;
}

function stock(name, title) {
  return asset(1, 'us' + name, name, name.toLowerCase(), title, name + ' · 美元', '$', 2);
}

function index(id, name, icon, title) {
  return asset(2, id, name, icon, title, '指数点位', '', 2);
}

export const DEFAULT_COINS = [
  crypto('BTC', 2, true),
  crypto('ETH', 2, true),
  crypto('BNB', 2, true),
  crypto('XRP', 3, true),
  crypto('SOL', 2, true),
  crypto('TRX', 4),
  crypto('HYPE', 2),
  crypto('ZEC', 2),
  crypto('LEO', 3),
  crypto('DOGE', 4, true),

  asset(1, 'hk01810', '小米', 'xiaomi', '小米集团', '01810.HK · 港元', 'HK$', 2),
  stock('AAPL', '苹果'),
  stock('MSFT', '微软'),
  stock('NVDA', '英伟达'),
  stock('GOOGL', 'Alphabet'),
  stock('AMZN', '亚马逊'),
  stock('META', 'Meta'),
  stock('TSLA', '特斯拉'),
  stock('SPCX', 'SpaceX'),
  stock('ANT', 'Anthropic'),

  index('us.DJI', '道指', 'dji', '道琼斯工业指数'),
  index('us.IXIC', '纳指', 'ixic', '纳斯达克综合'),
  index('us.INX', '标普500', 'spx', '标普500'),
  index('sh000001', '上证', 'sse', '上证指数'),
  index('sz399001', '深成指', 'szse', '深证成指'),
  index('sz399006', '创业板', 'chinext', '创业板指'),
  index('hkHSI', '恒生', 'hsi', '恒生指数'),

  asset(3, 'hf_XAU', '黄金', 'gold', '现货黄金', '美元 / 盎司', '$', 2),
  asset(3, 'hf_XAG', '白银', 'silver', '现货白银', '美元 / 盎司', '$', 2),
  asset(3, 'hf_CL', 'WTI', 'wti', 'WTI 原油', '期货 · 美元 / 桶', '$', 2)
];

export const APP_MODES = [
  { label: '1 min', value: 60 },
  { label: '30 s', value: 30 },
  { label: '15 s', value: 15 }
];
