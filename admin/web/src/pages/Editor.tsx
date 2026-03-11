import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { Leafer, Rect, Text, Image as LeaferImage } from 'leafer-ui'
import '@leafer-in/export'

const CANVAS_W = 960
const CANVAS_H = 360

export function Editor() {
  const { connected, client } = useStore()
  const containerRef = useRef<HTMLDivElement>(null)
  const appRef = useRef<Leafer | null>(null)
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!containerRef.current) return
    if (appRef.current) {
      appRef.current.destroy()
    }
    const leafer = new Leafer({
      view: containerRef.current,
      width: CANVAS_W,
      height: CANVAS_H,
      fill: '#1a1a2e',
    })
    leafer.add(new Rect({ x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, fill: '#1a1a2e' }))
    appRef.current = leafer

    return () => {
      leafer.destroy()
      appRef.current = null
    }
  }, [])

  const handleLoadLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !appRef.current) return
    const url = URL.createObjectURL(file)
    loadImageToCanvas(url)
    e.target.value = ''
  }

  const handleLoadFromDevice = async () => {
    if (!client || !appRef.current) return
    // Prompt for filename
    const name = prompt('Enter filename on device:')
    if (!name) return
    const url = client.fileUrl(name)
    loadImageToCanvas(url)
  }

  const loadImageToCanvas = (url: string) => {
    const app = appRef.current
    if (!app) return
    app.clear()
    app.add(new Rect({ x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, fill: '#1a1a2e' }))
    app.add(new LeaferImage({ url, x: 0, y: 0, width: CANVAS_W, height: CANVAS_H }))
    setStatus('Image loaded')
  }

  const handleAddText = () => {
    const app = appRef.current
    if (!app) return
    const content = prompt('Enter text:')
    if (!content) return
    app.add(
      new Text({
        text: content,
        x: CANVAS_W / 2,
        y: CANVAS_H / 2,
        fontSize: 32,
        fill: '#ffffff',
        draggable: true,
      })
    )
  }

  const handleExport = async (action: 'push' | 'upload') => {
    const app = appRef.current
    if (!app || !client) return
    setStatus('Exporting...')
    try {
      const result = await app.export('jpg', { quality: 0.85 })
      // Leafer returns a base64 data URL — convert to Blob
      const res = await fetch(result.data as string)
      const blob = await res.blob()
      if (action === 'push') {
        await client.uploadFile('/push', blob, 'editor.jpg')
        setStatus('Pushed to display')
      } else {
        const name = prompt('Save as filename:', 'editor.jpg')
        if (!name) return
        await client.uploadFile('/upload', blob, name)
        setStatus(`Uploaded as ${name}`)
      }
    } catch (err) {
      setStatus(`Export error: ${err}`)
    }
  }

  if (!connected) {
    return <p className="text-gray-500">Connect to a device first.</p>
  }

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Image Editor</h2>

      {/* Toolbar */}
      <div className="flex gap-2 flex-wrap">
        <label className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm cursor-pointer">
          Load Local
          <input type="file" accept="image/*" onChange={handleLoadLocal} className="hidden" />
        </label>
        <button onClick={handleLoadFromDevice} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm">Load from Device</button>
        <button onClick={handleAddText} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm">Add Text</button>
        <div className="flex-1" />
        <button onClick={() => handleExport('push')} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-sm">Push to Display</button>
        <button onClick={() => handleExport('upload')} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 rounded text-sm">Upload to Device</button>
      </div>

      {/* Canvas */}
      <div className="bg-gray-900 rounded-lg border border-gray-800 p-4 overflow-auto">
        <div ref={containerRef} style={{ width: CANVAS_W, height: CANVAS_H }} className="border border-gray-700" />
      </div>

      {status && <p className="text-sm text-gray-400">{status}</p>}
      <p className="text-xs text-gray-600">Canvas: {CANVAS_W}x{CANVAS_H} &middot; Text elements are draggable</p>
    </div>
  )
}
