import test from 'node:test'
import assert from 'node:assert/strict'
import { getCardTraffic, hasMetric } from '../src/frontend/utils/cardMetrics.js'

const GB = 1024 ** 3

test('缺失、布尔和无效指标不冒充零，真实零值保留', () => {
  for (const value of [undefined, null, '', ' ', false, true, 'false', 'bad', -1, Infinity, NaN]) {
    assert.equal(hasMetric(value), false, String(value))
  }
  for (const value of [0, '0', 0.25, '12.5']) assert.equal(hasMetric(value), true)
})

test('月额度保留四种计费方向，累计流量不参与计算', () => {
  const server = { net_rx_monthly: 3 * GB, net_tx_monthly: 2 * GB, traffic_limit: '10', net_rx: 999 * GB }
  for (const [type, used] of [['total', 5], ['dl', 3], ['ul', 2], ['max', 3]]) {
    const result = getCardTraffic({ ...server, traffic_calc_type: type })
    assert.equal(result.usedBytes, used * GB)
    assert.equal(result.remainingBytes, (10 - used) * GB)
    assert.equal(result.percent, used * 10)
  }
})

test('缺少计费所需方向时不估算；单向计费不依赖另一方向', () => {
  const server = { net_rx_monthly: 0, traffic_limit: 10 }
  for (const type of ['total', 'max']) {
    const result = getCardTraffic({ ...server, traffic_calc_type: type })
    assert.equal(result.usedBytes, null)
    assert.equal(result.percent, null)
    assert.equal(result.remainingBytes, null)
  }
  assert.equal(getCardTraffic({ ...server, traffic_calc_type: 'dl' }).percent, 0)
  assert.equal(getCardTraffic({ ...server, traffic_calc_type: 'ul' }).usedBytes, null)
})

test('超额保留真实百分比，剩余额度最低为零；未设额度不计算进度', () => {
  const server = { net_rx_monthly: 6 * GB, net_tx_monthly: 6 * GB, traffic_limit: 10 }
  assert.equal(getCardTraffic(server).percent, 120)
  assert.equal(getCardTraffic(server).remainingBytes, 0)
  for (const limit of [undefined, null, '', 0, '0', -1]) {
    const result = getCardTraffic({ ...server, traffic_limit: limit })
    assert.equal(result.usedBytes, 12 * GB)
    assert.equal(result.percent, null)
    assert.equal(result.remainingBytes, null)
  }
})

test('月流量定时更新、切回补刷，隔离站点并保护实时指标', async t => {
  const { createServer } = await import('vite')
  const { createRenderer, h } = await import('vue')
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, logLevel: 'silent' })
  t.after(() => vite.close())
  const { useMonthlyTraffic } = await vite.ssrLoadModule('/src/frontend/composables/useMonthlyTraffic.js')
  const doc = new EventTarget()
  globalThis.document = doc
  t.after(() => { delete globalThis.document })
  t.mock.timers.enable({ apis: ['setInterval'] })
  const server = { id: '1', source: 'a', cpu: 80, net_rx_monthly: GB, net_tx_monthly: GB, traffic_limit: 10 }
  const other = { ...server, source: 'b' }
  let paused = false
  const load = t.mock.fn(async () => [
    { ...server, cpu: 0, net_rx_monthly: 0, net_tx_monthly: 3 * GB },
    { ...other, net_tx_monthly: null }
  ])
  const renderer = createRenderer({ createElement: () => ({}), insert() {}, remove() {}, parentNode() {}, nextSibling() {} })
  const app = renderer.createApp({
    setup() {
      useMonthlyTraffic(() => [server, other], load, () => paused)
      return () => h('div')
    }
  })
  app.mount({})
  t.mock.timers.tick(59_999)
  assert.equal(load.mock.callCount(), 0)
  t.mock.timers.tick(1)
  doc.dispatchEvent(new Event('visibilitychange'))
  await Promise.resolve()
  assert.equal(load.mock.callCount(), 1)
  assert.equal(server.cpu, 80)
  assert.equal(getCardTraffic(server).remainingBytes, 7 * GB)
  assert.equal(getCardTraffic(other).usedBytes, 2 * GB)
  doc.hidden = true
  t.mock.timers.tick(60_000)
  doc.hidden = false
  paused = true
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(load.mock.callCount(), 1)
  paused = false
  doc.dispatchEvent(new Event('visibilitychange'))
  await Promise.resolve()
  assert.equal(load.mock.callCount(), 2)
  app.unmount()
  t.mock.timers.tick(60_000)
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(load.mock.callCount(), 2)
})

test('实际 Vue 卡片保留零值、缺失占位、开关和增量更新', async () => {
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const { createSSRApp, h, reactive } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const { createRouter, createMemoryHistory } = await import('vue-router')
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => 'en' } })
  const vite = await createServer({ configFile: false, plugins: [vue()], server: { middlewareMode: true, hmr: false }, logLevel: 'silent' })
  try {
    const { default: Card } = await vite.ssrLoadModule('/src/frontend/components/ServerRingCard.vue')
    const { useServerCardData } = await vite.ssrLoadModule('/src/frontend/composables/useServerCardData.js')
    const { currentLang } = await vite.ssrLoadModule('/src/frontend/utils/i18n.js')
    currentLang.value = 'en'
    const render = async (server, sysConfig = {}) => {
      const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/server/:id', component: {} }] })
      const app = createSSRApp({ render: () => h(Card, { server, sysConfig: { show_price: true, show_expire: true, show_tf: true, show_three_net_details: true, ...sysConfig }, to: '/server/1' }) })
      app.use(router)
      return renderToString(app)
    }
    const missing = await render({ name: '<missing>', traffic_limit: 10 })
    assert.match(missing, /&lt;missing&gt;/)
    assert.doesNotMatch(missing, /role="progressbar"|>0%<|>0 B<|>0\.0%<|NaN/)
    const server = { name: 'test', cpu: 0, cpu_cores: 2, ram_used: 0, ram_total: 1024, disk_used: 0, disk_total: 2048, net_in_speed: 0, net_out_speed: 0, tcp_conn: 0, udp_conn: 0, net_rx_monthly: 0, net_tx_monthly: 0, traffic_limit: 10, ping_ct: 0, loss_ct: 0, price: '12', currency: '$', billing_cycle: 'month', auto_renewal: '1', expire_date: '2099-01-01', boot_time: Date.now() - 60_000 }
    const html = await render(server)
    assert.match(html, /role="progressbar"/)
    assert.match(html, /0ms/)
    assert.match(html, /Auto Renewal/)
    assert.match(html, /2099-01-01/)
    assert.match(html, /TCP <strong>0<\/strong>/)
    const hidden = await render(server, { show_price: false, show_expire: false, show_tf: false, theme_options: { three_net_panel_count: 0 } })
    assert.doesNotMatch(hidden, /role="progressbar"|Auto Renewal|2099-01-01|\$12|0ms/)
    const props = reactive({ server: {}, sysConfig: {} })
    const data = useServerCardData(props)
    assert.equal(data.formatLossValue(null), '--')
    assert.equal(data.formatLossValue(false), '--')
    assert.equal(data.formatLossValue(0), '0%')
    assert.equal(data.isPingValid(0), true)
    assert.equal(data.pingList.value.length, 0)
    Object.assign(props.server, { cpu: 15, ping_ct: null })
    assert.equal(data.cpuPercent.value, 15)
    assert.equal(data.pingList.value.length, 1)
    assert.equal(data.formatPingValue(null), data.trans.value.timeout)
    Object.assign(props.server, { cpu: 25, ping_ct: false })
    assert.equal(data.cpuPercent.value, 25)
    assert.equal(data.pingList.value.length, 0)
    Object.assign(props.server, { ping_ct: undefined, ping: [{ ts: Date.now(), ct: null }] })
    assert.equal(data.threeNetDetails.value[0].latestPing, null)
  } finally {
    await vite.close()
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage)
    else delete globalThis.localStorage
  }
})
