<template>
  <div class="spinner" v-if="loading"></div>
  <div class="bg-white rounded-lg shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
    <h2 class="text-lg font-semibold text-slate-900 mb-4">{{ displayTitle }}</h2>

    <div class="flex gap-6 text-sm text-slate-700 mb-4">
      <template v-if="viewMode === 'weekly'">
        <span><strong>Latest Week:</strong> {{ latestDate }}</span>
        <span><strong>Total Gathering:</strong> {{ latestTotal }}</span>
      </template>
      <template v-else>
        <span><strong>Latest Month:</strong> {{ latestMonth }}</span>
        <span><strong>Monthly Avg Total:</strong> {{ latestMonthAvgTotal }}</span>
      </template>
    </div>

    <!-- Weekly / Monthly Average view toggle -->
    <div class="flex gap-2 mb-6">
      <button
        v-for="view in viewOptions"
        :key="view.value"
        :class="[
          'px-3 py-1.5 rounded text-sm font-medium border transition-colors',
          viewMode === view.value
            ? 'bg-slate-900 text-white border-slate-900'
            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
        ]"
        @click="viewMode = view.value"
      >
        {{ view.label }}
      </button>
    </div>

    <div class="relative h-72" v-if="chartData.datasets && chartData.datasets.length > 0">
      <Bar :data="chartData" :options="options" />
    </div>

    <!-- Collapsible panel toggle -->
    <button
      @click="togglePanel"
      class="flex items-center justify-between w-full px-4 py-2 mt-4 text-left text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
    >
      <span class="text-sm font-medium">Categories</span>
      <svg
        class="w-5 h-5 transition-transform duration-200"
        :class="{ 'rotate-180': !isPanelOpen }"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <aside
      v-if="isPanelOpen"
      class="rounded-2xl border border-slate-200 bg-slate-50 p-4 mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2"
    >
      <div
        v-for="ds in chartData.datasets"
        :key="ds.label"
        class="flex items-center gap-2 text-sm text-slate-700"
      >
        <span class="inline-block w-3 h-3 rounded-full" :style="{ backgroundColor: ds.backgroundColor }" />
        {{ ds.label }}
      </div>
    </aside>
  </div>
</template>

<style scoped>
.spinner {
  border: 4px solid #f3f3f3;
  border-top: 4px solid #3498db;
  border-radius: 50%;
  width: 40px;
  height: 40px;
  animation: spin 2s linear infinite;
  position: absolute;
  left: 50%;
  margin-top: -20px;
  margin-left: -20px;
}

@keyframes spin {
  0%   { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
</style>

<script lang="ts" setup>
import { ref, computed } from 'vue'
import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
  Colors
} from 'chart.js'
import ChartDataLabels from 'chartjs-plugin-datalabels'
import { Bar } from 'vue-chartjs'

ChartJS.register(Colors, Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale, ChartDataLabels)

const CATEGORY_COLORS = [
  '#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#8b5cf6',
  '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16'
]

const EXCLUDED_KEYS = new Set(['YearWk', 'DateAt', 'Total'])

const props = defineProps({
  title: String,
  srcData: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false }
})

const isPanelOpen = ref(false)
const togglePanel = () => { isPanelOpen.value = !isPanelOpen.value }

const viewOptions = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly average' }
]
const viewMode = ref('weekly')

const displayTitle = computed(() => {
  if (viewMode.value === 'monthly') {
    return (props.title || '').replace(/Weekly/i, 'Monthly Avg') || 'Monthly Average Attendance'
  }
  return props.title || 'Weekly Attendance'
})

const chartData = computed(() => {
  const raw = props.srcData as any[]
  if (!raw || raw.length === 0) return { labels: [], datasets: [] }

  if (viewMode.value === 'weekly') {
    const sorted = [...raw].sort((a, b) => String(a.DateAt).localeCompare(String(b.DateAt)))
    const labels = sorted.map(item => item.DateAt)
    const categoryKeys = Object.keys(sorted[0]).filter(k => !EXCLUDED_KEYS.has(k))

    const datasets = categoryKeys.map((key, i) => ({
      label: key,
      backgroundColor: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
      data: sorted.map(item => Number(item[key]) || 0)
    }))

    return { labels, datasets }
  }

  // Monthly average: group by month, compute average per category.
  // DateAt is "YYYY-MM-DD"; slice the month prefix instead of parsing a Date
  // to avoid UTC/timezone shifts misassigning month-boundary weeks.
  const groups: Record<string, any[]> = {}
  raw.forEach(item => {
    const monthKey = String(item.DateAt).substring(0, 7)
    if (!groups[monthKey]) groups[monthKey] = []
    groups[monthKey].push(item)
  })

  const sortedMonths = Object.keys(groups).sort()
  const categoryKeys = Object.keys(raw[0]).filter(k => !EXCLUDED_KEYS.has(k))

  const datasets = categoryKeys.map((key, i) => ({
    label: key,
    backgroundColor: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
    data: sortedMonths.map(month => {
      const items = groups[month]
      const sum = items.reduce((acc, item) => acc + Number(item[key] ?? 0), 0)
      return sum / items.length
    })
  }))

  return { labels: sortedMonths, datasets }
})

const latestDate = computed(() => {
  const raw = props.srcData as any[]
  if (!raw || raw.length === 0) return '—'
  return [...raw].sort((a, b) => String(b.DateAt).localeCompare(String(a.DateAt)))[0].DateAt
})

const latestTotal = computed(() => {
  const raw = props.srcData as any[]
  if (!raw || raw.length === 0) return 0
  const latest = [...raw].sort((a, b) => String(b.DateAt).localeCompare(String(a.DateAt)))[0]
  return latest.Total ?? 0
})

const latestMonth = computed(() => {
  const raw = props.srcData as any[]
  if (!raw || raw.length === 0) return '—'
  const monthSet = new Set(raw.map(item => String(item.DateAt).substring(0, 7)))
  if (monthSet.size === 0) return '—'
  return [...monthSet].sort().pop() || '—'
})

const latestMonthAvgTotal = computed(() => {
  const raw = props.srcData as any[]
  if (!raw || raw.length === 0) return 0
  const groups: Record<string, any[]> = {}
  raw.forEach(item => {
    const monthKey = String(item.DateAt).substring(0, 7)
    if (!groups[monthKey]) groups[monthKey] = []
    groups[monthKey].push(item)
  })
  const sortedMonths = Object.keys(groups).sort().reverse()
  if (sortedMonths.length === 0) return 0
  const lastMonthItems = groups[sortedMonths[0]]
  const sum = lastMonthItems.reduce((acc, item) => acc + Number(item.Total ?? 0), 0)
  return Math.round(sum / lastMonthItems.length)
})

const options = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { stacked: true },
    y: { stacked: true, beginAtZero: true }
  },
  plugins: {
    legend: { display: false },
    datalabels: { display: false }
  }
}
</script>
