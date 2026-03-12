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

    app.tree.add(new Rect({ x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, fill: '#1a1a2e' }))
    appRef.current = app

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

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (app.editor.editing) return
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
      x: CANVAS_W / 2 - 100, y: CANVAS_H / 2 - 20,
      text: 'New Text', fontSize: 32, fontFamily: 'Arial', fill: '#ffffff', editable: true,
    })
    app.tree.add(text)
    app.editor.select(text)
  }

  const addLocalImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !appRef.current) return
    addImageElement(URL.createObjectURL(file))
    e.target.value = ''
  }

  const addDeviceImage = (filename: string) => {
    if (!client) return
    addImageElement(client.fileUrl(filename))
  }

  const addImageElement = (url: string) => {
    const app = appRef.current
    if (!app) return
    const img = new LeaferImage({ x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, url, editable: true })
    app.tree.add(img)
    app.editor.select(img)
  }

  const addRect = () => {
    const app = appRef.current
    if (!app) return
    const rect = new Rect({
      x: CANVAS_W / 2 - 75, y: CANVAS_H / 2 - 50,
      width: 150, height: 100, fill: '#6366f1', cornerRadius: 8, editable: true,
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
    setTimeout(() => setStatus(''), 3000)
  }

  const deviceImages = files.filter(f => /\.(jpe?g|png)$/i.test(f.name))

  if (!connected) {
    return <p className="text-gray-500">Connect to a device first.</p>
  }

  return (
    <div className="flex flex-col h-full -m-6">
      {/* Top bar */}
      <div className="flex items-center gap-2 px-4 py-2 bg-gray-900 border-b border-gray-800 shrink-0 flex-wrap">
        <label className="px-2.5 py-1 bg-gray-700 hover:bg-gray-600 rounded text-xs cursor-pointer">
          + Image
          <input type="file" accept="image/*" onChange={addLocalImage} className="hidden" />
        </label>
        {deviceImages.length > 0 && (
          <select
            onChange={(e) => { if (e.target.value) { addDeviceImage(e.target.value); e.target.value = '' } }}
            className="bg-gray-700 text-xs rounded px-2 py-1 border-0"
            defaultValue=""
          >
            <option value="" disabled>+ From Device</option>
            {deviceImages.map(f => <option key={f.name} value={f.name}>{f.name}</option>)}
          </select>
        )}
        <button onClick={addText} className="px-2.5 py-1 bg-gray-700 hover:bg-gray-600 rounded text-xs">+ Text</button>
        <button onClick={addRect} className="px-2.5 py-1 bg-gray-700 hover:bg-gray-600 rounded text-xs">+ Rect</button>

        {sel.count > 0 && (
          <>
            <div className="w-px h-5 bg-gray-700 mx-1" />
            <span className="text-[10px] text-gray-500">{sel.count > 1 ? `${sel.count} sel` : sel.tag}</span>
            <label className="flex items-center gap-1 text-[10px] text-gray-400">
              <input type="color" value={sel.fill || '#ffffff'} onChange={(e) => updateProp('fill', e.target.value)}
                className="w-5 h-5 bg-transparent border-0 cursor-pointer rounded" />
            </label>
            <label className="flex items-center gap-0.5 text-[10px] text-gray-400">
              Op
              <input type="range" min={0} max={1} step={0.05} value={sel.opacity}
                onChange={(e) => updateProp('opacity', Number(e.target.value))} className="w-14" />
            </label>
            {sel.tag === 'Text' && (
              <>
                <input type="number" min={8} max={200} value={sel.fontSize}
                  onChange={(e) => updateProp('fontSize', Number(e.target.value))}
                  className="w-12 bg-gray-800 border border-gray-700 rounded px-1 py-0.5 text-[10px]" />
                <select value={sel.fontFamily} onChange={(e) => updateProp('fontFamily', e.target.value)}
                  className="bg-gray-800 text-[10px] rounded px-1 py-0.5 border border-gray-700">
                  {['Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Impact'].map(f =>
                    <option key={f} value={f}>{f}</option>
                  )}
                </select>
                <button onClick={() => updateProp('fontWeight', sel.fontWeight === 'bold' ? 'normal' : 'bold')}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${sel.fontWeight === 'bold' ? 'bg-indigo-600' : 'bg-gray-800'}`}>B</button>
              </>
            )}
            <button onClick={deleteSelected} className="px-1.5 py-0.5 text-red-400 hover:text-red-300 text-[10px]">Del</button>
          </>
        )}

        <div className="flex-1" />
        {status && <span className="text-[10px] text-gray-500">{status}</span>}
        <button onClick={() => handleExport('push')} className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 rounded text-xs">Push</button>
        <button onClick={() => handleExport('upload')} className="px-2.5 py-1 bg-green-600 hover:bg-green-700 rounded text-xs">Upload</button>
      </div>

      {/* Canvas area */}
      <div className="flex-1 flex items-center justify-center bg-gray-950 min-h-0 overflow-hidden">
        <div
          ref={containerRef}
          style={{
            width: CANVAS_W,
            height: CANVAS_H,
            boxShadow: '0 0 0 1px rgba(99,102,241,0.3), 0 4px 24px rgba(0,0,0,0.5)',
          }}
        />
      </div>

      {/* Footer hint */}
      <div className="px-4 py-1 text-[10px] text-gray-600 bg-gray-900 border-t border-gray-800 shrink-0">
        {CANVAS_W}x{CANVAS_H} &middot; Double-click text to edit &middot; Del to remove &middot; Drag corners to resize/rotate
      </div>
    </div>
  )
}
