import { useEffect, useRef, useState, useCallback } from 'react'
import { useStore } from '../lib/store'
import { App, Rect, Text, Image as LeaferImage, EditorEvent } from 'leafer-editor'

const CANVAS_W = 960
const CANVAS_H = 360

type SelectedInfo = {
  count: number
  tag: string
  fill: string
  fontSize: number
  fontFamily: string
  fontWeight: string
  opacity: number
}

const defaultInfo: SelectedInfo = { count: 0, tag: '', fill: '', fontSize: 24, fontFamily: 'Arial', fontWeight: 'normal', opacity: 1 }

export function Editor() {
  const { connected, client, files, fetchFiles } = useStore()
  const containerRef = useRef<HTMLDivElement>(null)
  const appRef = useRef<App | null>(null)
  const [status, setStatus] = useState('')
  const [sel, setSel] = useState<SelectedInfo>(defaultInfo)

  useEffect(() => {
    if (connected) fetchFiles()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected])

  useEffect(() => {
    if (!containerRef.current) return
    if (appRef.current) appRef.current.destroy()

    const app = new App({
      view: containerRef.current,
      width: CANVAS_W,
      height: CANVAS_H,
      editor: {
        stroke: '#6366f1',
        pointSize: 8,
        pointRadius: 2,
        middlePoint: { width: 10, height: 4, cornerRadius: 2 },
        rotatePoint: {},
        buttonsFixed: true,
        hover: true,
        hoverStyle: { stroke: '#6366f1', strokeWidth: 1 },
      },
    })

    // Background (not editable)
    app.tree.add(new Rect({ x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, fill: '#1a1a2e' }))
    appRef.current = app

    // Selection listener
    app.editor.on(EditorEvent.SELECT, () => {
      const list = app.editor.list
      if (list.length === 0) {
        setSel(defaultInfo)
      } else {
        const el = list[0] as any
        setSel({
          count: list.length,
          tag: el.tag || '',
          fill: typeof el.fill === 'string' ? el.fill : '',
          fontSize: el.fontSize || 24,
          fontFamily: el.fontFamily || 'Arial',
          fontWeight: el.fontWeight || 'normal',
          opacity: el.opacity ?? 1,
        })
      }
    })

    // Keyboard shortcuts
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (app.editor.editing) return // inline text editing
        const selected = [...app.editor.list]
        if (selected.length === 0) return
        app.editor.cancel()
        selected.forEach(el => el.remove())
        setSel(defaultInfo)
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', onKey)

    return () => {
      window.removeEventListener('keydown', onKey)
      app.destroy()
      appRef.current = null
    }
  }, [])

  const addText = () => {
    const app = appRef.current
    if (!app) return
    const text = new Text({
      x: CANVAS_W / 2 - 100,
      y: CANVAS_H / 2 - 20,
      text: 'New Text',
      fontSize: 32,
      fontFamily: 'Arial',
      fill: '#ffffff',
      editable: true,
    })
    app.tree.add(text)
    app.editor.select(text)
  }

  const addLocalImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !appRef.current) return
    const url = URL.createObjectURL(file)
    addImageElement(url)
    e.target.value = ''
  }

  const addDeviceImage = (filename: string) => {
    if (!client) return
    addImageElement(client.fileUrl(filename))
  }

  const addImageElement = (url: string) => {
    const app = appRef.current
    if (!app) return
    const img = new LeaferImage({
      x: 0, y: 0,
      width: CANVAS_W, height: CANVAS_H,
      url,
      editable: true,
    })
    app.tree.add(img)
    app.editor.select(img)
    setStatus('Image added')
  }

  const addRect = () => {
    const app = appRef.current
    if (!app) return
    const rect = new Rect({
      x: CANVAS_W / 2 - 75,
      y: CANVAS_H / 2 - 50,
      width: 150, height: 100,
      fill: '#6366f1',
      cornerRadius: 8,
      editable: true,
    })
    app.tree.add(rect)
    app.editor.select(rect)
  }

  const deleteSelected = () => {
    const app = appRef.current
    if (!app) return
    const selected = [...app.editor.list]
    app.editor.cancel()
    selected.forEach(el => el.remove())
    setSel(defaultInfo)
  }

  const updateProp = useCallback((prop: string, value: unknown) => {
    const app = appRef.current
    if (!app) return
    app.editor.list.forEach(el => { (el as any)[prop] = value })
    setSel(prev => ({ ...prev, [prop]: value }))
  }, [])

  const handleExport = async (action: 'push' | 'upload') => {
    const app = appRef.current
    if (!app || !client) return
    setStatus('Exporting...')
    try {
      const result = await app.tree.export('jpg', { quality: 0.85 })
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

  // Device images for the picker
  const deviceImages = files.filter(f => /\.(jpe?g|png)$/i.test(f.name))

  if (!connected) {
    return <p className="text-gray-500">Connect to a device first.</p>
  }

  return (
    <div className="space-y-3">
      <h2 className="text-2xl font-bold">Image Editor</h2>

      {/* Toolbar row 1: Add elements */}
      <div className="flex gap-2 flex-wrap items-center">
        <label className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm cursor-pointer">
          + Image
          <input type="file" accept="image/*" onChange={addLocalImage} className="hidden" />
        </label>

        {/* Device image picker */}
        {deviceImages.length > 0 && (
          <select
            onChange={(e) => { if (e.target.value) { addDeviceImage(e.target.value); e.target.value = '' } }}
            className="bg-gray-700 text-sm rounded px-2 py-1.5 border-0"
            defaultValue=""
          >
            <option value="" disabled>+ From Device</option>
            {deviceImages.map(f => <option key={f.name} value={f.name}>{f.name}</option>)}
          </select>
        )}

        <button onClick={addText} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm">+ Text</button>
        <button onClick={addRect} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm">+ Rect</button>

        <div className="flex-1" />
        <button onClick={() => handleExport('push')} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-sm">Push to Display</button>
        <button onClick={() => handleExport('upload')} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 rounded text-sm">Upload to Device</button>
      </div>

      {/* Toolbar row 2: Properties (shown when something selected) */}
      {sel.count > 0 && (
        <div className="flex gap-3 flex-wrap items-center bg-gray-900 rounded-lg px-4 py-2 border border-gray-800">
          <span className="text-xs text-gray-500">{sel.count > 1 ? `${sel.count} selected` : sel.tag}</span>

          {/* Color */}
          <label className="flex items-center gap-1 text-xs text-gray-400">
            Fill
            <input
              type="color"
              value={sel.fill || '#ffffff'}
              onChange={(e) => updateProp('fill', e.target.value)}
              className="w-7 h-7 bg-transparent border-0 cursor-pointer"
            />
          </label>

          {/* Opacity */}
          <label className="flex items-center gap-1 text-xs text-gray-400">
            Opacity
            <input type="range" min={0} max={1} step={0.05} value={sel.opacity}
              onChange={(e) => updateProp('opacity', Number(e.target.value))}
              className="w-20" />
            <span className="w-8 text-right">{Math.round(sel.opacity * 100)}%</span>
          </label>

          {/* Text-specific props */}
          {sel.tag === 'Text' && (
            <>
              <label className="flex items-center gap-1 text-xs text-gray-400">
                Size
                <input type="number" min={8} max={200} value={sel.fontSize}
                  onChange={(e) => updateProp('fontSize', Number(e.target.value))}
                  className="w-14 bg-gray-800 border border-gray-700 rounded px-1.5 py-0.5 text-xs" />
              </label>
              <select value={sel.fontFamily}
                onChange={(e) => updateProp('fontFamily', e.target.value)}
                className="bg-gray-800 text-xs rounded px-2 py-1 border border-gray-700">
                {['Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Impact'].map(f =>
                  <option key={f} value={f}>{f}</option>
                )}
              </select>
              <button
                onClick={() => updateProp('fontWeight', sel.fontWeight === 'bold' ? 'normal' : 'bold')}
                className={`px-2 py-0.5 rounded text-xs font-bold ${sel.fontWeight === 'bold' ? 'bg-indigo-600' : 'bg-gray-800'}`}
              >B</button>
            </>
          )}

          <div className="flex-1" />
          <button onClick={deleteSelected} className="px-2 py-1 text-red-400 hover:text-red-300 text-xs">Delete</button>
        </div>
      )}

      {/* Canvas */}
      <div className="bg-gray-900 rounded-lg border border-gray-800 p-4 overflow-auto">
        <div ref={containerRef} style={{ width: CANVAS_W, height: CANVAS_H }} className="border border-gray-700" />
      </div>

      {status && <p className="text-sm text-gray-400">{status}</p>}
      <p className="text-xs text-gray-600">
        {CANVAS_W}x{CANVAS_H} &middot; Double-click text to edit inline &middot; Delete/Backspace to remove &middot; Drag corners to resize
      </p>
    </div>
  )
}
