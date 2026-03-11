import { useState, useEffect } from 'react'
import { useStore } from '../lib/store'
import { usePolling } from '../hooks/usePolling'

export function Dashboard() {
  const { connected, deviceIp, status, connect, disconnect, fetchStatus, setDeviceIp } = useStore()
  const [ip, setIp] = useState(deviceIp || '')
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState('')

  // Auto-connect on mount if we have a saved IP
  useEffect(() => {
    if (deviceIp && !connected) {
      handleConnect()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  usePolling(() => fetchStatus(), 3000, connected)

  async function handleConnect() {
    const target = ip || deviceIp
    if (!target) return
    setConnecting(true)
    setError('')
    const ok = await connect(target)
    setConnecting(false)
    if (!ok) setError('Failed to connect')
  }

  const fmt = (bytes: number) => {
    if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    if (bytes > 1024) return `${(bytes / 1024).toFixed(0)} KB`
    return `${bytes} B`
  }

  const uptime = (ms: number) => {
    const s = Math.floor(ms / 1000)
    const m = Math.floor(s / 60)
    const h = Math.floor(m / 60)
    if (h > 0) return `${h}h ${m % 60}m`
    if (m > 0) return `${m}m ${s % 60}s`
    return `${s}s`
  }

  return (
    <div className="max-w-3xl space-y-6">
      <h2 className="text-2xl font-bold">Dashboard</h2>

      {/* Connection */}
      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
        <h3 className="text-sm font-medium text-gray-400 mb-3">Device Connection</h3>
        <div className="flex gap-2">
          <input
            type="text"
            value={ip}
            onChange={(e) => { setIp(e.target.value); setDeviceIp(e.target.value) }}
            placeholder="192.168.0.70"
            className="flex-1 bg-gray-800 border border-gray-700 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
          />
          {connected ? (
            <button onClick={disconnect} className="px-4 py-2 bg-red-600 hover:bg-red-700 rounded text-sm font-medium">
              Disconnect
            </button>
          ) : (
            <button
              onClick={handleConnect}
              disabled={connecting}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded text-sm font-medium disabled:opacity-50"
            >
              {connecting ? 'Connecting...' : 'Connect'}
            </button>
          )}
        </div>
        {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
      </div>

      {/* Status cards */}
      {connected && status && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <Card label="Mode" value={status.mode} />
          <Card label="Display" value={`${status.screen_w}x${status.screen_h}`} />
          <Card label="Slideshow" value={`${status.slideshow_index + 1}/${status.slideshow_count}`} />
          <Card label="Uptime" value={uptime(status.uptime_ms)} />
          <Card label="WiFi RSSI" value={`${status.wifi_rssi} dBm`} />
          <Card label="Free Heap" value={fmt(status.heap_free)} />
          <Card label="PSRAM" value={`${fmt(status.psram_free)} / ${fmt(status.psram_total)}`} />
          <Card label="Storage" value={`${fmt(status.fs_used)} / ${fmt(status.fs_total)}`} />
          <Card label="Chip" value={status.chip_model} />
        </div>
      )}

      {!connected && !connecting && (
        <p className="text-gray-500 text-sm">Enter your device IP address and click Connect.</p>
      )}
    </div>
  )
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className="text-sm font-mono">{value}</p>
    </div>
  )
}
