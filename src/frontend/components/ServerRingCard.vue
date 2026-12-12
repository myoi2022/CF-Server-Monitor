<template>
  <router-link :to="to" class="server-card server-card-ring" :data-region="regionCode">
    <div class="server-card-ring-header">
      <div class="server-card-header">
        <div class="server-identity">
          <span v-if="regionCode && regionCode !== 'xx'" class="country-os-icons">
            <img class="flag-img" :src="getPublicAssetUrl('flags/' + regionCode + '.svg')" :alt="regionCode">
            <OsIcon :os="server.os" />
          </span>
          <span v-else class="country-os-icons">
            <span class="flag-fallback">🏳️</span>
            <OsIcon :os="server.os" />
          </span>
          <span class="server-name">{{ server.name }}</span>
          <span v-if="server.region" class="server-card-region">{{ server.region }}</span>
        </div>
        <span class="status-label" :style="{ color: statusColor, borderColor: statusColor }">{{ statusText }}</span>
      </div>
      <div class="server-meta">
        <div class="card-meta">
          <div v-if="sysConfig.show_price && priceText" class="card-meta-item">💰 {{ priceText }}</div>
          <div v-if="sysConfig.show_expire && server.expire_date" class="card-meta-item card-meta-expire">
            📅 <span :class="{ 'expired': isExpired }">{{ expireDateTitle }} · {{ expireText }}</span>
            <span v-if="expireDateTitle" class="card-meta-tooltip">{{ expireDateTitle }}</span>
          </div>
        </div>
        <div v-if="sysConfig.show_expire && isEnabledFlag(server.auto_renewal)" class="card-meta-item">↻ {{ trans.autoRenewal }}</div>
        <div class="card-badges">
          <span v-for="(tag, index) in tagList" :key="tag" :class="['badge', 'badge-tag', tagColorClass(index)]">{{ tag }}</span>
          <span v-if="hasPublicIPv4 && hasPublicIPv6" class="badge badge-v4-v6">IPv4/6</span>
          <template v-else>
            <span v-if="hasPublicIPv4" class="badge badge-v4">IPv4</span>
            <span v-if="hasPublicIPv6" class="badge badge-v6">IPv6</span>
          </template>
        </div>
      </div>
    </div>

    <div class="server-card-ring-divider"></div>

    <div class="server-card-ring-metrics">
      <div class="metric-ring-item">
        <div class="metric-ring-chart" :style="getRingStyle(cpuPercent, getUsageColor(cpuPercent))">
          <span class="metric-ring-track"></span>
          <span class="metric-ring-progress"></span>
          <span class="metric-ring-center">{{ hasMetric(server.cpu) ? roundedPercent(cpuPercent) + '%' : '--' }}</span>
        </div>
        <div class="metric-ring-label">CPU</div>
        <div class="metric-ring-subtext">{{ hasMetric(server.cpu_cores) && cpuCores > 0 ? cpuCores : '--' }} {{ trans.cores }}</div>
      </div>

      <div class="metric-ring-item">
        <div
          class="metric-ring-chart metric-ring-chart-memory"
          :class="{ 'has-swap-ring': hasSwapMetric }"
          :style="getMemoryRingStyle(ramPercent, getUsageColor(ramPercent), swapPercent, getUsageColor(swapPercent))"
        >
          <span class="metric-ring-track"></span>
          <span class="metric-ring-progress"></span>
          <template v-if="hasSwapMetric">
            <span class="metric-ring-swap-track"></span>
            <span class="metric-ring-swap-progress"></span>
          </template>
          <span class="metric-ring-center" :class="{ 'metric-ring-center-memory': hasSwapMetric }">
            <span>{{ hasRam ? roundedPercent(ramPercent) + '%' : '--' }}</span>
            <span v-if="hasSwapMetric" class="metric-ring-center-swap">{{ roundedPercent(swapPercent) }}%</span>
          </span>
        </div>
        <div class="metric-ring-label">{{ trans.ram }}</div>
        <div class="metric-ring-subtext">{{ hasRam ? ramUsageText : '--' }}</div>
      </div>

      <div class="metric-ring-item">
        <div class="metric-ring-chart" :style="getRingStyle(diskPercent, getUsageColor(diskPercent))">
          <span class="metric-ring-track"></span>
          <span class="metric-ring-progress"></span>
          <span class="metric-ring-center">{{ hasDisk ? roundedPercent(diskPercent) + '%' : '--' }}</span>
        </div>
        <div class="metric-ring-label">{{ trans.disk }}</div>
        <div class="metric-ring-subtext">{{ hasDisk ? diskUsageText : '--' }}</div>
      </div>
    </div>

    <div class="server-card-network-panel">
      <div class="server-card-network-row">
        <span class="server-card-network-label">{{ trans.networkTraffic }}</span>
        <span class="server-card-network-values">
          <span class="server-card-speed-up">↑ {{ trans.ul }} {{ hasMetric(server.net_out_speed) ? netOutSpeed + '/s' : '--' }}</span>
          <span class="server-card-speed-down">↓ {{ trans.dl }} {{ hasMetric(server.net_in_speed) ? netInSpeed + '/s' : '--' }}</span>
        </span>
      </div>
      <div class="server-card-network-row">
        <span class="server-card-network-label">{{ trans.loadAvg }}</span>
        <span class="server-card-network-values">
          <span>{{ loadValues[0] }}</span>
          <span>{{ loadValues[1] }}</span>
          <span>{{ loadValues[2] }}</span>
        </span>
      </div>
      <div class="server-card-network-row">
        <span class="server-card-network-label">{{ trans.totalTraffic }}</span>
        <span class="server-card-network-values server-card-total-values">
          <span>↓ {{ hasMetric(server.net_rx) ? totalRx : '--' }}</span>
          <span>↑ {{ hasMetric(server.net_tx) ? totalTx : '--' }}</span>
        </span>
      </div>
      <div class="server-card-monthly-grid">
        <div><span>{{ trans.monthlyTraffic }} · {{ trans.rx }}</span><strong>{{ hasMetric(server.net_rx_monthly) ? totalRxMonthly : '--' }}</strong></div>
        <div><span>{{ trans.monthlyTraffic }} · {{ trans.tx }}</span><strong>{{ hasMetric(server.net_tx_monthly) ? totalTxMonthly : '--' }}</strong></div>
      </div>
      <div v-if="sysConfig.show_tf" class="server-card-limit-section">
        <div class="server-card-limit-header">
          <span>{{ trans.used }} <strong>{{ traffic.usedBytes === null ? '--' : formatBytes(traffic.usedBytes) }}</strong></span>
          <span>{{ trans.trafficRemaining }} <strong>{{ traffic.remainingBytes === null ? '--' : formatBytes(traffic.remainingBytes) }}</strong></span>
        </div>
        <div v-if="traffic.percent !== null" class="server-card-limit-bar" role="progressbar"
          :aria-label="trans.monthlyTraffic" :aria-valuenow="Math.min(100, traffic.percent)" :aria-valuetext="traffic.percent.toFixed(1) + '%'" :aria-valuemin="0" :aria-valuemax="100">
          <div class="server-card-limit-fill" :style="{ width: Math.min(100, traffic.percent) + '%', background: getUsageColor(traffic.percent) }"></div>
        </div>
        <div class="server-card-limit-header server-card-limit-caption">
          <span>{{ trans.trafficLimit }} {{ traffic.limitBytes === null ? '--' : formatBytes(traffic.limitBytes) }}</span>
          <span>{{ traffic.percent === null ? '--' : traffic.percent.toFixed(1) + '%' }} · {{ trafficCalcLabel }}</span>
        </div>
      </div>
      <div class="server-card-connections">
        <span>TCP <strong>{{ hasMetric(server.tcp_conn) ? tcpConn : '--' }}</strong></span>
        <span>UDP <strong>{{ hasMetric(server.udp_conn) ? udpConn : '--' }}</strong></span>
      </div>
      <ServerLatencyPanel
        variant="ring"
        :show-three-net-details="sysConfig.show_three_net_details"
        :has-three-net-details="hasThreeNetDetails"
        :three-net-details="threeNetDetails"
        :show-ping-fallback="threeNetPanelCount > 0"
        :has-ping-data="hasPingData"
        :ping-list="pingList"
        :timeout-text="trans.timeout"
        :get-ping-color="getPingColor"
        :get-loss-color="getLossColor"
        :format-ping-value="formatPingValue"
        :format-loss-value="formatLossValue"
        :is-ping-valid="isPingValid"
      />
    </div>
    <div class="server-card-uptime"><span>{{ trans.uptime }}</span><strong>{{ uptimeText === 'N/A' ? '--' : uptimeText }}</strong></div>
  </router-link>
</template>

<script setup>
import { computed } from 'vue'
import { hasMetric, metricNumber, getCardTraffic } from '../utils/cardMetrics.js'
import { isEnabledFlag } from '../utils/server.js'
import OsIcon from './OsIcon.vue'
import ServerLatencyPanel from './ServerLatencyPanel.vue'
import { DEFAULT_SERVER_CARD_CONFIG, useServerCardData } from '../composables/useServerCardData'

const props = defineProps({
  server: {
    type: Object,
    required: true
  },
  sysConfig: {
    type: Object,
    default: () => ({ ...DEFAULT_SERVER_CARD_CONFIG })
  },
  to: {
    type: String,
    default: ''
  }
})

const {
  trans,
  regionCode,
  statusColor,
  statusText,
  cpuPercent,
  cpuCores,
  ramPercent,
  swapPercent,
  diskPercent,
  netInSpeed,
  netOutSpeed,
  totalRx,
  totalTx,
  priceText,
  expireDateTitle,
  totalRxMonthly,
  totalTxMonthly,
  tcpConn,
  udpConn,
  uptimeText,
  formatBytes,
  ramUsageText,
  diskUsageText,
  getUsageColor,
  getRingStyle,
  getMemoryRingStyle,
  roundedPercent,
  isPingValid,
  getPingColor,
  getLossColor,
  formatPingValue,
  formatLossValue,
  pingList,
  hasPingData,
  threeNetDetails,
  hasThreeNetDetails,
  threeNetPanelCount,
  getPublicAssetUrl,
  tagList,
  tagColorClass,
  hasPublicIPv4,
  hasPublicIPv6,
  isExpired,
  expireText
} = useServerCardData(props)

const hasSwapMetric = computed(() => hasMetric(props.server.swap_used) && metricNumber(props.server.swap_total) > 0)
const hasRam = computed(() => hasMetric(props.server.ram_used) && metricNumber(props.server.ram_total) > 0)
const hasDisk = computed(() => hasMetric(props.server.disk_used) && metricNumber(props.server.disk_total) > 0)
const traffic = computed(() => getCardTraffic(props.server))
const trafficCalcLabel = computed(() => {
  const labels = { dl: trans.value.trafficCalcDl, ul: trans.value.trafficCalcUl, max: trans.value.trafficCalcMax }
  return labels[props.server.traffic_calc_type] || trans.value.trafficCalcTotal
})
const loadValues = computed(() => {
  const values = String(props.server.load_avg ?? '').trim().split(/\s+/)
  return [0, 1, 2].map(index => hasMetric(values[index]) ? Number(values[index]).toFixed(2) : '--')
})
</script>
