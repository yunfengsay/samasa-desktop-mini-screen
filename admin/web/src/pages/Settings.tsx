import { useState } from 'react'
import { useStore } from '../lib/store'
import { usePolling } from '../hooks/usePolling'

export function Settings() {
  const { connected, client, status, fetchStatus } = useStore()
  const [brightness, setBrightness] = useState(100)

  usePolling(() => fetchStatus(), 5000, connected)

  const handleBrightness = async (val: number) => {
    setBrightness(val)
    if (!client) return
    await client.post(`/backlight?brightness=${val}`)
  }

  if (!connected) {
    return <p className="text-gray-500">Connect to a device first.</p>
  }

  return (
    <div className="max-w-3xl space-y-6">
      <h2 className="text-2xl font-bold">Settings</h2>

      {/* Backlight */}
      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
        <h3 className="text-sm font-medium text-gray-400 mb-3">Backlight</h3>
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={100}
            value={brightness}
            onChange={(e) => handleBrightness(Number(e.target.value))}
            className="flex-1"
          />
          <span className="text-sm font-mono w-12 text-right">{brightness}%</span>
        </div>
      </div>

      {/* Display test */}
      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
        <h3 className="text-sm font-medium text-gray-400 mb-3">Display Test</h3>
        <div className="flex gap-2 flex-wrap">
          {['red', 'green', 'blue', 'white', 'black', 'test'].map((color) => (
            <button
              key={color}
              onClick={() => client?.post(`/display/fill?color=${color}`)}
              className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm capitalize"
            >
              {color === 'test' ? 'Test Pattern' : color}
            </button>
          ))}
        </div>
      </div>

      {/* Device info */}
      {status && (
        <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
          <h3 className="text-sm font-medium text-gray-400 mb-3">Device Info</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-gray-500">Chip</dt>
            <dd className="font-mono">{status.chip_model}</dd>
            <dt className="text-gray-500">Flash</dt>
            <dd className="font-mono">{(status.flash_size / 1024 / 1024).toFixed(0)} MB</dd>
            <dt className="text-gray-500">Display</dt>
            <dd className="font-mono">{status.screen_w}x{status.screen_h} (rotation {status.screen_rotation})</dd>
            <dt className="text-gray-500">Display IC</dt>
            <dd className="font-mono">{String(status.display_ic || 'GC9503V')}</dd>
            <dt className="text-gray-500">WiFi IP</dt>
            <dd className="font-mono">{status.wifi_ip}</dd>
            <dt className="text-gray-500">WiFi RSSI</dt>
            <dd className="font-mono">{status.wifi_rssi} dBm</dd>
            <dt className="text-gray-500">Storage</dt>
            <dd className="font-mono">{((status.fs_used / status.fs_total) * 100).toFixed(1)}% used</dd>
          </dl>
        </div>
      )}
    </div>
  )
}
