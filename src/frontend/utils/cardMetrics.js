// 只处理展示完整性；单位和计费方向沿用现有接口约定。
export const metricNumber = (value) => {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && !value.trim()) return null
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

export const hasMetric = (value) => metricNumber(value) !== null

export const getCardTraffic = (server) => {
  const rx = metricNumber(server.net_rx_monthly)
  const tx = metricNumber(server.net_tx_monthly)
  const type = server.traffic_calc_type || 'total'
  let usedBytes = null
  if (type === 'dl') usedBytes = rx
  else if (type === 'ul') usedBytes = tx
  else if (rx !== null && tx !== null) usedBytes = type === 'max' ? Math.max(rx, tx) : rx + tx

  const limitGb = metricNumber(server.traffic_limit)
  const limitBytes = limitGb > 0 ? limitGb * 1024 ** 3 : null
  return {
    usedBytes,
    limitBytes,
    remainingBytes: usedBytes !== null && limitBytes !== null ? Math.max(0, limitBytes - usedBytes) : null,
    percent: usedBytes !== null && limitBytes !== null ? usedBytes / limitBytes * 100 : null
  }
}
