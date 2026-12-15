import { onMounted, onUnmounted } from 'vue'
import { hasMetric } from '../utils/cardMetrics.js'
import { DEFAULT_REQUEST_TIMEOUT_MS } from '../utils/http'

// 实时推送不含月累计。只合并这两个字段，避免覆盖更新的实时样本。
export function mergeMonthlyTraffic(servers, rows) {
  const key = server => JSON.stringify([server.source, server.id])
  const updates = new Map()
  for (const row of rows) {
    if (row?.id != null && hasMetric(row.net_rx_monthly) && hasMetric(row.net_tx_monthly)) {
      updates.set(key(row), row)
    }
  }
  for (const server of servers) {
    const row = updates.get(key(server))
    if (!row) continue
    server.net_rx_monthly = row.net_rx_monthly
    server.net_tx_monthly = row.net_tx_monthly
  }
}

export function useMonthlyTraffic(getServers, loadRows, paused) {
  let timer
  let pending = false
  const canRefresh = () => timer != null && !document.hidden && !paused()

  const refresh = async () => {
    if (pending || !canRefresh()) return
    pending = true
    try {
      const rows = await loadRows({ autoRedirect: false, timeoutMs: DEFAULT_REQUEST_TIMEOUT_MS })
      if (canRefresh()) mergeMonthlyTraffic(getServers(), rows)
    } catch (error) {
      console.warn('月流量刷新失败，将在下个周期重试', error)
    } finally {
      pending = false
    }
  }

  onMounted(() => {
    timer = setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
  })
  onUnmounted(() => {
    clearInterval(timer)
    timer = null
    document.removeEventListener('visibilitychange', refresh)
  })
  return refresh
}
