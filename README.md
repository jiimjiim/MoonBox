# 🌙 MoonBox 1.4.0

小米 Vela / HyperOS 手环和手表上的自选行情。共 30 项，在「加密、股票、指数、商品」四个标签中选择，回到主页按自己的顺序查看。

<p>
  <img src="docs/markets/pro-stock.png" height="290" alt="方屏股票自选" />
  <img src="docs/markets/round-index.png" height="290" alt="圆屏指数自选" />
  <img src="docs/markets/c-home.png" height="290" alt="胶囊屏置顶小米" />
  <img src="docs/markets/c-detail.png" height="290" alt="小米集团港股详情" />
</p>

## 快速使用

- **长按底栏**打开管理页，也可以滑到列表末尾点「管理自选」。点选开关，长按任意标的即可选中并置顶。橙色表示已选，描边标出自选首项。
- 可连续切换分类，保存键显示总数。点「保存」或使用系统返回键确认，选择有变化时立即刷新。默认保留 BTC、ETH、BNB、XRP、SOL 和 DOGE 六项。
- 点行情行查看详情，再点屏幕返回。加密货币显示滚动 24 小时数据，其他品种显示最近交易日的高低点、振幅和行情源时间。休市时会显示最近一次报价，数据可能延迟。
- 点顶栏切换 60、30、15 秒刷新。15 秒模式请求常亮。点底栏手动刷新，长按顶栏可重选方屏或圆屏布局。

## 行情清单

| 分类 | 数量 | 标的 |
| --- | ---: | --- |
| 加密 | 10 | BTC、ETH、BNB、XRP、SOL、TRX、HYPE、ZEC、LEO、DOGE |
| 股票 | 10 | 小米集团 01810.HK、AAPL、MSFT、NVDA、GOOGL、AMZN、META、TSLA、SPCX、ANT |
| 指数 | 7 | 道琼斯工业平均、纳斯达克综合、标普 500、上证指数、深证成指、创业板指、恒生指数 |
| 商品 | 3 | 现货黄金、现货白银、WTI 原油期货 |

加密货币按 2026-12-27 查询的 [CoinMarketCap 流通市值榜](https://coinmarketcap.com/) 剔除稳定币后取前十，与[前一日快照](https://coinmarketcap.com/historical/20261226/)一致。名单随版本更新，不会每天自动替换。相较 1.3.1 新增 ZEC 和 LEO，移出 ADA、TON、AVAX。仍在名单中的项目沿用旧版自选状态和排序。

[小米集团](https://ir.mi.com/corporate-information/company-profile)使用港元柜台。美股七姐妹采用 Alphabet 的 GOOGL 类别，另含 [SpaceX（SPCX）](https://ir.nasdaq.com/news-releases/news-release-details/space-exploration-technologies-corporation-join-nasdaq-100) 和 [Anthropic（ANT）](https://www.nasdaq.com/newsroom/anthropic-marks-ipo-at-nasdaq)。

## 数据源与显示口径

- 加密货币用 USDT 计价。优先用 [Binance](https://github.com/binance/binance-spot-api-docs/blob/master/rest-api.md#24hr-ticker-price-change-statistics) 批量获取已选交易对，LEO 直接请求 [Gate](https://www.gate.com/api2)。缺失或异常的币种通过 Gate 补查，两家价格可能有差异。批量接口 4 秒内未响应或整批数据不可用时，接下来 5 分钟直接使用 Gate。
- 股票、指数和商品通过[腾讯财经](https://qt.gtimg.cn/utf8/q=hk01810,usSPCX,usANT,us.DJI,us.IXIC,us.INX,sh000001,sz399001,sz399006,hkHSI,hf_XAU,hf_XAG,hf_CL)按需合并请求。美股显示美元，小米显示 HK$，指数显示点位，金银为美元每盎司，WTI 为美元每桶。时间为行情源原始时间，不统一换算时区。
- 加密货币振幅沿用 24 小时高低差除以最低价。其余品种的日内振幅用高低差除以前收盘或前结算价。整轮等待上限 12 秒，失败或缺失的报价显示「离线」。
- 在批量接口可用时，默认六项每轮 1 次请求，全部 30 项每轮 3 次请求。详见[本轮验证记录](docs/markets/verification.md)、[图标来源](docs/markets/icons.md)和[1.3.1 性能记录](docs/performance.md)。

## 本地开发

使用 Node.js 22 以上版本，已在 Node.js 24 验证。执行 `npm install` 后使用下列命令。

| 命令 | 用途 |
| --- | --- |
| `npm run build` | 自适应版，生成在 `dist/` |
| `npm run build:capsule` | 胶囊版，生成在 `dist-capsule/` |
| `npm run build:all` | 构建两种调试包 |
| `npm test` | 离线回归测试 |
| `npm run test:live` | 通过公开接口验证 30 项行情 |
| `npm run bench` | 与提交 `777ca43` 联网对比，需保留 Git 历史 |

两个包均为 `com.jiim.moonbox`，只安装对应屏幕的版本。逻辑共用 `src/common/` 中的 JS 文件。胶囊版构建会临时组装为工具链要求的 `src/` 目录，无需手动改名。

本应用仅做行情展示，不构成任何投资建议。
