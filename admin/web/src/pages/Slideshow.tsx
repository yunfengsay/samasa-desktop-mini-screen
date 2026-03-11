import { useEffect, useState, useCallback } from 'react'
import { useStore, type SlideshowStatus } from '../lib/store'
import { usePolling } from '../hooks/usePolling'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

export function Slideshow() {
  const { connected, client, slideshowStatus, fetchSlideshow } = useStore()
  const [uploading, setUploading] = useState(false)
  const [defaultInterval, setDefaultInterval] = useState(5000)

  useEffect(() => {
    if (connected) fetchSlideshow()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected])

  usePolling(() => fetchSlideshow(), 5000, connected)

  useEffect(() => {
    if (slideshowStatus) {
      setDefaultInterval(slideshowStatus.default_interval_ms)
    }
  }, [slideshowStatus])

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!client || !e.target.files?.length) return
    setUploading(true)
    for (const file of Array.from(e.target.files)) {
      // Resize to 960x360 on client before upload
      const blob = await resizeImage(file, 960, 360)
      const name = file.name.replace(/\.[^.]+$/, '.jpg')
      await client.uploadFile('/upload', blob, name)
    }
    e.target.value = ''
    setUploading(false)
    fetchSlideshow()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client])

  const handleDelete = async (filename: string) => {
    if (!client) return
    await client.delete(`/files?name=${encodeURIComponent(filename)}`)
    fetchSlideshow()
  }

  const handleControl = async (cmd: string) => {
    if (!client) return
    await client.post(`/slideshow/${cmd}`)
    fetchSlideshow()
  }

  const handleSaveConfig = async () => {
    if (!client || !slideshowStatus) return
    await client.post('/slideshow/config', {
      default_interval_ms: defaultInterval,
      images: slideshowStatus.images,
    })
    fetchSlideshow()
  }

  const handleIntervalChange = async (index: number, ms: number) => {
    if (!client || !slideshowStatus) return
    const images = [...slideshowStatus.images]
    images[index] = { ...images[index], interval_ms: ms }
    await client.post('/slideshow/config', {
      default_interval_ms: defaultInterval,
      images,
    })
    fetchSlideshow()
  }

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragEnd = async (event: DragEndEvent) => {
    if (!client || !slideshowStatus) return
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = slideshowStatus.images.findIndex((img) => img.filename === active.id)
    const newIndex = slideshowStatus.images.findIndex((img) => img.filename === over.id)
    const reordered = arrayMove(slideshowStatus.images, oldIndex, newIndex).map((img, i) => ({
      ...img,
      order: i,
    }))

    await client.post('/slideshow/config', {
      default_interval_ms: defaultInterval,
      images: reordered,
    })
    fetchSlideshow()
  }

  if (!connected) {
    return <p className="text-gray-500">Connect to a device first.</p>
  }

  const ss = slideshowStatus

  return (
    <div className="max-w-3xl space-y-6">
      <h2 className="text-2xl font-bold">Slideshow</h2>

      {/* Controls */}
      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm text-gray-400">
            Mode: <span className="text-white font-medium">{ss?.mode || '...'}</span>
            {ss && ss.image_count > 0 && (
              <> &middot; {ss.current_index + 1}/{ss.image_count}</>
            )}
          </span>
          <div className="flex-1" />
          <button onClick={() => handleControl('prev')} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm">Prev</button>
          <button onClick={() => handleControl('start')} className="px-3 py-1.5 bg-green-700 hover:bg-green-600 rounded text-sm">Start</button>
          <button onClick={() => handleControl('stop')} className="px-3 py-1.5 bg-yellow-700 hover:bg-yellow-600 rounded text-sm">Stop</button>
          <button onClick={() => handleControl('next')} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm">Next</button>
        </div>
      </div>

      {/* Default interval */}
      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
        <h3 className="text-sm font-medium text-gray-400 mb-2">Default Interval</h3>
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={1000}
            max={60000}
            step={1000}
            value={defaultInterval}
            onChange={(e) => setDefaultInterval(Number(e.target.value))}
            className="flex-1"
          />
          <span className="text-sm font-mono w-14 text-right">{defaultInterval / 1000}s</span>
          <button onClick={handleSaveConfig} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-sm">Save</button>
        </div>
      </div>

      {/* Upload */}
      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
        <h3 className="text-sm font-medium text-gray-400 mb-2">Upload Images</h3>
        <label className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded text-sm cursor-pointer">
          {uploading ? 'Uploading...' : 'Choose Files'}
          <input type="file" accept="image/*" multiple onChange={handleUpload} className="hidden" disabled={uploading} />
        </label>
        <p className="text-xs text-gray-500 mt-1">Images will be resized to 960x360 before upload.</p>
      </div>

      {/* Image list */}
      {ss && ss.images.length > 0 && (
        <div className="bg-gray-900 rounded-lg border border-gray-800">
          <h3 className="text-sm font-medium text-gray-400 p-4 pb-2">Images (drag to reorder)</h3>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={ss.images.map((img) => img.filename)} strategy={verticalListSortingStrategy}>
              {ss.images.map((img, i) => (
                <SortableImage
                  key={img.filename}
                  image={img}
                  index={i}
                  isCurrent={i === ss.current_index}
                  onDelete={() => handleDelete(img.filename)}
                  onIntervalChange={(ms) => handleIntervalChange(i, ms)}
                />
              ))}
            </SortableContext>
          </DndContext>
        </div>
      )}
    </div>
  )
}

function SortableImage({
  image,
  index,
  isCurrent,
  onDelete,
  onIntervalChange,
}: {
  image: SlideshowStatus['images'][0]
  index: number
  isCurrent: boolean
  onDelete: () => void
  onIntervalChange: (ms: number) => void
}) {
  const { client } = useStore()
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: image.filename })
  const style = { transform: CSS.Transform.toString(transform), transition }
  const thumbUrl = client?.fileUrl(image.filename)

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 p-3 border-b border-gray-800 last:border-0 ${isCurrent ? 'bg-blue-950/30' : ''}`}
    >
      <div {...attributes} {...listeners} className="cursor-grab text-gray-600 hover:text-gray-400 px-1">
        &#x2630;
      </div>
      <span className="text-xs text-gray-500 w-6">{index + 1}</span>
      {thumbUrl && (
        <img src={thumbUrl} alt={image.filename} className="w-24 h-9 object-cover rounded border border-gray-700" />
      )}
      <div className="flex-1 min-w-0">
        <p className="text-sm truncate">{image.filename}</p>
        <div className="flex items-center gap-2 mt-1">
          <input
            type="number"
            min={0}
            step={1000}
            value={image.interval_ms}
            onChange={(e) => onIntervalChange(Number(e.target.value))}
            placeholder="default"
            className="w-20 bg-gray-800 border border-gray-700 rounded px-2 py-0.5 text-xs"
          />
          <span className="text-xs text-gray-500">ms (0=default)</span>
        </div>
      </div>
      {isCurrent && <span className="text-xs text-blue-400 font-medium">NOW</span>}
      <button onClick={onDelete} className="text-red-500 hover:text-red-400 text-sm px-2">Delete</button>
    </div>
  )
}

// Resize image to target dimensions using canvas
function resizeImage(file: File, targetW: number, targetH: number): Promise<Blob> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = targetW
      canvas.height = targetH
      const ctx = canvas.getContext('2d')!

      // Cover crop
      const scale = Math.max(targetW / img.width, targetH / img.height)
      const sw = targetW / scale
      const sh = targetH / scale
      const sx = (img.width - sw) / 2
      const sy = (img.height - sh) / 2

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH)
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.85)
    }
    img.src = URL.createObjectURL(file)
  })
}
