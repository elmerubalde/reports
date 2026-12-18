<template>
  <div class="min-h-screen p-6">
    <!-- Header -->
    <div class="mt-8 mb-8">
      <h2 class="text-2xl font-bold text-slate-900 dark:text-slate-100">Maps - Geographic Distribution</h2>
      <p class="text-sm text-slate-600 dark:text-slate-400 mt-1">Church locations and member distribution</p>
    </div>

    <!-- Controls -->
    <div class="flex flex-wrap items-end gap-4 mb-6 rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/90">
      <div class="flex flex-col gap-1">
        <label class="text-xs font-semibold text-slate-600 dark:text-slate-300">Church Group</label>
        <select
          v-model.number="selectedChurchGroupId"
          @change="loadPeople"
          class="border border-slate-300 bg-white text-slate-900 rounded px-3 py-1.5 text-sm w-48 focus:outline-none focus:ring-2 focus:ring-blue-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option v-for="cg in CHURCHGROUPS" :key="cg.id" :value="cg.id">{{ cg.name }}</option>
        </select>
      </div>

      <div class="flex items-center gap-4">
        <label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" v-model="showChurchMarkers" @change="updateMarkerVisibility" class="rounded" />
          Churches
        </label>
        <label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" v-model="showPersonMarkers" @change="updateMarkerVisibility" class="rounded" />
          People
        </label>
        <label class="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" v-model="showHeatMap" @change="toggleHeatMap" class="rounded" />
          Heat Map
        </label>
      </div>

      <div v-if="loading" class="flex items-center gap-2 text-sm text-slate-500">
        <div class="spinner-small"></div>
        Loading...
      </div>
      <span v-if="errorMessage" class="text-xs text-red-500">{{ errorMessage }}</span>
      <span v-if="statsText" class="text-xs text-slate-500 dark:text-slate-400">{{ statsText }}</span>
    </div>

    <!-- Map Container -->
    <div class="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-700 dark:bg-slate-900">
      <div id="map" ref="mapContainer" class="w-full" style="height: 600px;"></div>
    </div>

    <!-- Legend
    <div class="mt-4 flex flex-wrap gap-4 text-xs">
      <div class="flex items-center gap-1">
        <span class="inline-block w-3 h-3 rounded-full" style="background-color: #0000F8;"></span>
        <span class="text-slate-600 dark:text-slate-300">Church Location</span>
      </div>
      <div class="flex items-center gap-1">
        <span class="inline-block w-3 h-3 rounded-full" style="background-color: #00FF00;"></span>
        <span class="text-slate-600 dark:text-slate-300">Member (CAT 1-3)</span>
      </div>
      <div class="flex items-center gap-1">
        <span class="inline-block w-3 h-3 rounded-full" style="background-color: #F8F800;"></span>
        <span class="text-slate-600 dark:text-slate-300">Visitor/Guest</span>
      </div>
      <div class="flex items-center gap-1">
        <span class="inline-block w-3 h-3 rounded-full" style="background-color: #F800F8;"></span>
        <span class="text-slate-600 dark:text-slate-300">Attendee</span>
      </div>
    </div>
    -->
  </div>
</template>

<script lang="ts" setup>
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRoute } from 'vue-router'
import 'leaflet/dist/leaflet.css'
import { useAuth } from '~/composables/useAuth'
import { CHURCHGROUPS } from '~/composables/constants'
// NOTE: leaflet (and ~/utils/heat-layer, which imports it) must NOT be
// imported statically here. Leaflet references `window` at load time, so
// importing it at the top level crashes Nuxt SSR with
// "window is not defined" (HTTP 500) when /maps is refreshed directly.
// They are loaded dynamically in initMap(), which only runs on the client.

interface IChurchGroup {
  id: number
  name: string
  lat?: number
  lng?: number
}

interface IPersonLocation {
  id: number
  name: string
  lat?: number
  lng?: number
  categoryId?: number
}

const auth = useAuth()
const route = useRoute()
const mapContainer = ref<HTMLElement | null>(null)
let L: any = null
let map: any = null
let heatmap: any = null

const TORONTO_CHURCHGROUP_ID = 1
const TORONTO_LAT_LONG: [number, number] = [43.6532, -79.3832]

const churchGroups = ref<IChurchGroup[]>([])
const people = ref<IPersonLocation[]>([])
const markers: { marker: any; catId: number }[] = []

const selectedChurchGroupId = ref(0)
const showPersonMarkers = ref(false)
const showChurchMarkers = ref(true)
const showHeatMap = ref(false)
const loading = ref(false)
const errorMessage = ref('')

const statsText = computed(() => {
  if (!people.value.length && !churchGroups.value.length) return ''
  const peopleCount = people.value.filter(p => p.lat && p.lng).length
  const churchCount = churchGroups.value.filter(c => c.lat && c.lng).length
  return `${churchCount} churches • ${peopleCount} people with locations`
})

const isPastor = computed(() => {
  // Check if user has pastor role - adapt based on your auth structure
  // For now, check if churchGroupId is 0 or user has admin/pastor role
  const user = auth.auth.value
  return user?.roles?.includes('pastor') || user?.roles?.includes('admin') || false
})

const resolveHomeLatLong = (): [number, number] => {
  const userChurchId = auth.churchGroupId.value
  const mine = churchGroups.value.find(item => item.id === userChurchId)
  if (mine?.lat && mine?.lng) {
    return [mine.lat, mine.lng]
  }
  const toronto = churchGroups.value.find(item => item.id === TORONTO_CHURCHGROUP_ID)
  if (toronto?.lat && toronto?.lng) {
    return [toronto.lat, toronto.lng]
  }
  return [...TORONTO_LAT_LONG]
}

const initMap = async () => {
  if (!mapContainer.value) return

  // Client-only dynamic import: leaflet touches `window` at load time and
  // would crash SSR ("window is not defined") if imported statically.
  const leaflet: any = await import('leaflet')
  L = leaflet.default || leaflet
  // @ts-ignore - HeatLayer is vendored JS
  const { HeatLayer } = await import('~/utils/heat-layer')

  const center = resolveHomeLatLong()
  map = L.map(mapContainer.value, {
    zoom: 11,
    center: center,
    scrollWheelZoom: true,
  })

  // CARTO basemaps (rendered from OpenStreetMap data). The OSM tile server
  // at tile.openstreetmap.org is for low-volume/community use only and
  // blocks apps that don't follow its tile usage policy
  // (https://operations.osmfoundation.org/policies/tiles/),
  // so production apps should use a CDN provider like CARTO instead.
  L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=cb1_5qxc_1_e37d3b93f001bef320b9c976', {
    subdomains: 'abcd',
    maxZoom: 20,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank">CARTO</a>'
  }).addTo(map)

  setChurchMarkers()
  updateMarkerVisibility()

  // Initialize heat layer
  if (HeatLayer) {
    heatmap = new HeatLayer(getDataPoints(), {
      radius: 15,
      blur: 15,
      maxZoom: 17,
      minOpacity: 0.8,
      gradient: {
        0.0: 'rgba(0, 255, 255, 0)',
        0.1: 'rgba(0, 255, 255, 1)',
        0.2: 'rgba(0, 191, 255, 1)',
        0.3: 'rgba(0, 127, 255, 1)',
        0.4: 'rgba(200, 250, 0, 1)',
        0.5: 'rgba(200, 210, 0, 1)',
        0.6: 'rgba(200, 190, 0, 1)',
        0.7: 'rgba(200, 150, 0, 1)',
        0.8: 'rgba(200, 120, 0, 1)',
        0.85: 'rgba(255, 100, 0, 1)',
        0.9: 'rgba(255, 80, 0, 1)',
        0.93: 'rgba(255, 60, 0, 1)',
        0.96: 'rgba(255, 40, 0, 1)',
        0.98: 'rgba(255, 20, 0, 1)',
        1.0: 'rgba(255, 0, 0, 1)'
      }
    })
  }
}

const loadChurchGroups = async () => {
  try {
    const groups = await auth.apiFetch<IChurchGroup[]>('/api/churchgroups/all/')
    churchGroups.value = groups || []
  } catch (err) {
    console.warn('Failed to load church groups for map; using default location.', err)
    churchGroups.value = []
    errorMessage.value = 'Failed to load church groups'
  }
}

const clearPeopleMarkers = () => {
  for (let i = markers.length - 1; i >= 0; i--) {
    if (markers[i].catId > 0) {
      if (map) {
        map.removeLayer(markers[i].marker)
      }
      markers.splice(i, 1)
    }
  }
}

const recenterOnChurch = (churchId: number) => {
  if (!map) return
  const church = churchGroups.value.find(cg => cg.id === churchId)
  if (church?.lat && church?.lng) {
    // Keep the user's zoom unless they're zoomed further out than street/
    // neighbourhood level, in which case zoom in to at least 11.
    map.setView([church.lat, church.lng], Math.max(map.getZoom(), 11), { animate: true })
  }
  // churchId 0 (ECO / all churches) or a church without lat/lng: leave the
  // current view unchanged.
}

const loadPeople = async () => {
  // Church group changed: drop the previous group's people markers first
  // (also covers the error path below, where no new markers are set).
  clearPeopleMarkers()
  loading.value = true
  errorMessage.value = ''
  try {
    // When the dropdown value is 0 (ECO / all churches), always use 0
    // as the churchgroupid so the API returns all datapoints regardless of
    // the user's role. Otherwise fall back to the selected group or the
    // user's assigned church group.
    const churchId = selectedChurchGroupId.value === 0
      ? 0
      : (selectedChurchGroupId.value || auth.churchGroupId.value || 0)

    recenterOnChurch(churchId)

    const url = `/api/people/locations/${churchId}`
    const resp: any = await auth.apiFetch(url)
    people.value = []
    if (Array.isArray(resp)) {
      people.value = Array.isArray(resp[0]) ? resp[0] : resp
    } else if (resp && Array.isArray(resp.people)) {
      people.value = resp.people
    }

    setPeopleMarkers()
    if (heatmap && heatmap.setLatLngs) {
      heatmap.setLatLngs(getDataPoints())
    }
  } catch (err) {
    console.warn('Failed to load people for map.', err)
    people.value = []
    errorMessage.value = 'Failed to load people locations'
  } finally {
    loading.value = false
  }
}

const getDataPoints = (): any[] => {
  const dataPoints: any[] = []
  people.value.forEach(item => {
    if (item.lat && item.lng) {
      dataPoints.push([item.lat, item.lng])
    }
  })
  return dataPoints
}

const updateMarkerVisibility = () => {
  if (!map) return
  markers.forEach(entry => {
    const visible = entry.catId > 0 ? showPersonMarkers.value : showChurchMarkers.value
    if (visible) {
      entry.marker.addTo(map!)
    } else {
      map!.removeLayer(entry.marker)
    }
  })
}

const toggleHeatMap = () => {
  if (!map || !heatmap) return
  if (showHeatMap.value) {
    heatmap.addTo(map)
  } else {
    map.removeLayer(heatmap)
  }
}

const setPeopleMarkers = () => {
  clearPeopleMarkers()
  if (!Array.isArray(people.value)) return
  people.value.forEach(item => {
    if (item.lat && item.lng) {
      setMarker(item.lat, item.lng, item.name, item.categoryId || 1)
    }
  })
  updateMarkerVisibility()
}

const setChurchMarkers = () => {
  churchGroups.value.forEach(cg => {
    if (cg.lat && cg.lng) {
      setMarker(cg.lat, cg.lng, cg.name, 0)
    }
  })
}

const setMarker = (lat: number, lng: number, name: string, categoryId: number) => {
  if (!L) return // leaflet not loaded yet (dynamic import in initMap)
  let color = '#0000FF'

  // Category 0 = church: pin SVG marker (existing style)
  if (categoryId === 0) {
    color = '#0000F8'
    const pinSvg = 'm 12,2.4000002 c -2.7802903,0 -5.9650002,1.5099999 -5.9650002,5.8299998 0,1.74375 1.1549213,3.264465 2.3551945,4.025812 1.2002732,0.761348 2.4458987,0.763328 2.6273057,2.474813 L 12,24 12.9825,14.68 c 0.179732,-1.704939 1.425357,-1.665423 2.626049,-2.424188 C 16.809241,11.497047 17.965,9.94 17.965,8.23 17.965,3.9100001 14.78029,2.4000002 12,2.4000002 Z'
    const sizeScale = 2
    const iconSize = Math.round(24 * sizeScale)
    const marker = L.marker([lat, lng], {
      icon: L.divIcon({
        className: '',
        html: `<svg viewBox="0 0 24 24" width="${iconSize}" height="${iconSize}"><path d="${pinSvg}" fill="${color}" fill-opacity="0.6" stroke="${color}"/></svg>`,
        iconSize: [iconSize, iconSize],
        iconAnchor: [13 * sizeScale, 20 * sizeScale],
      })
    }).bindTooltip(name)

    markers.push({ marker, catId: categoryId })
    return
  }

  // Category > 0 = person: circle marker colored by category
  switch (categoryId) {
    case 1: color = '#0000FF'; break // Member (CAT 1-3) - blue
    case 2: color = '#0000FF'; break
    case 3: color = '#0000FF'; break
    case 4: color = '#F8F800'; break // Visitor/Guest (CAT 4-5)
    case 5: color = '#F8F800'; break
    case 6: color = '#F800F8'; break // Attendee (CAT 6-7)
    case 7: color = '#F800F8'; break
    case 8: color = '#111111'; break // Delisted (CAT 8)
    default: color = '#0000FF'; break
  }

  const marker = L.circleMarker([lat, lng], {
    radius: 6,
    color: color,
    weight: 1,
    opacity: 0.9,
    fillColor: color,
    fillOpacity: 0.7
  }).bindTooltip(name)

  markers.push({ marker, catId: categoryId })
}

onMounted(async () => {
  if (!auth.isLoggedIn.value) {
    return navigateTo({ path: '/login', query: { redirect: route.fullPath } })
  }

  await loadChurchGroups()
  await initMap()
  await loadPeople()

  // Set default selected church to user's church if not pastor
  if (!isPastor.value && auth.churchGroupId.value) {
    selectedChurchGroupId.value = auth.churchGroupId.value
  }
})

onUnmounted(() => {
  if (map) {
    map.remove()
    map = null
  }
})
</script>

<style scoped>
.spinner-small {
  border: 2px solid #f3f3f3;
  border-top: 2px solid #3498db;
  border-radius: 50%;
  width: 16px;
  height: 16px;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

:deep(.leaflet-container) {
  font-family: inherit;
}
</style>
