import { create } from 'zustand'
import { SamansaClient } from './client'

export interface DeviceStatus {
  heap_free: number
  psram_free: number
  psram_total: number
  chip_model: string
  flash_size: number
  display_ok: boolean
  screen_w: number
  screen_h: number
  fs_total: number
  fs_used: number
  fs_free: number
  wifi_ip: string
  wifi_rssi: number
  uptime_ms: number
  mode: string
  slideshow_state: string
  slideshow_current: string
  slideshow_index: number
  slideshow_count: number
  [key: string]: unknown
}

export interface SlideshowStatus {
  mode: string
  current_index: number
  current_file: string
  image_count: number
  default_interval_ms: number
  push_timeout_ms: number
  images: Array<{
    filename: string
    interval_ms: number
    order: number
  }>
}

export interface FileEntry {
  name: string
  size: number
}

interface AppState {
  // Connection
  deviceIp: string
  connected: boolean
  client: SamansaClient | null

  // Data
  status: DeviceStatus | null
  slideshowStatus: SlideshowStatus | null
  files: FileEntry[]

  // Actions
  setDeviceIp: (ip: string) => void
  connect: (ip: string) => Promise<boolean>
  disconnect: () => void
  fetchStatus: () => Promise<void>
  fetchSlideshow: () => Promise<void>
  fetchFiles: () => Promise<void>
}

export const useStore = create<AppState>((set, get) => ({
  deviceIp: localStorage.getItem('samansa_ip') || '',
  connected: false,
  client: null,
  status: null,
  slideshowStatus: null,
  files: [],

  setDeviceIp: (ip) => {
    localStorage.setItem('samansa_ip', ip)
    set({ deviceIp: ip })
  },

  connect: async (ip) => {
    const url = ip.startsWith('http') ? ip : `http://${ip}`
    const client = new SamansaClient(url)
    try {
      const status = await client.get<DeviceStatus>('/status')
      localStorage.setItem('samansa_ip', ip)
      set({ deviceIp: ip, connected: true, client, status })
      return true
    } catch {
      set({ connected: false, client: null, status: null })
      return false
    }
  },

  disconnect: () => {
    set({ connected: false, client: null, status: null, slideshowStatus: null, files: [] })
  },

  fetchStatus: async () => {
    const { client } = get()
    if (!client) return
    try {
      const status = await client.get<DeviceStatus>('/status')
      set({ status })
    } catch {
      set({ connected: false })
    }
  },

  fetchSlideshow: async () => {
    const { client } = get()
    if (!client) return
    try {
      const ss = await client.get<SlideshowStatus>('/slideshow')
      set({ slideshowStatus: ss })
    } catch { /* ignore */ }
  },

  fetchFiles: async () => {
    const { client } = get()
    if (!client) return
    try {
      const data = await client.get<{ files: FileEntry[] }>('/files')
      set({ files: data.files })
    } catch { /* ignore */ }
  },
}))
