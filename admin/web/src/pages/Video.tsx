import { useRef, useState, useCallback } from 'react'
import { useStore } from '../lib/store'

const TARGET_W = 960
const TARGET_H = 360

export function Video() {
  const { connected, client } = useStore()
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [playing, setPlaying] = useState(false)
  const [fps, setFps] = useState(10)
  const [quality, setQuality] = useState(0.8)
  const [stats, setStats] = useState({ frame: 0, dropped: 0 })
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const abortRef = useRef(false)

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (videoUrl) URL.revokeObjectURL(videoUrl)
    const url = URL.createObjectURL(file)
    setVideoUrl(url)
    setStats({ frame: 0, dropped: 0 })
  }

  const startStreaming = useCallback(async () => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || !client) return

    const ctx = canvas.getContext('2d')!
    canvas.width = TARGET_W
    canvas.height = TARGET_H

    video.currentTime = 0
    await video.play()
    setPlaying(true)
    abortRef.current = false

    let frameCount = 0
    let dropped = 0
    const intervalMs = 1000 / fps

    const sendFrame = async () => {
      if (abortRef.current || video.paused || video.ended) {
        setPlaying(false)
        return
      }

      // Draw current video frame to canvas (cover crop to 960x360)
      const scale = Math.max(TARGET_W / video.videoWidth, TARGET_H / video.videoHeight)
      const sw = TARGET_W / scale
      const sh = TARGET_H / scale
      const sx = (video.videoWidth - sw) / 2
      const sy = (video.videoHeight - sh) / 2
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, TARGET_W, TARGET_H)

      // Convert to JPEG blob and push
      try {
        const blob = await new Promise<Blob>((resolve) => {
          canvas.toBlob((b) => resolve(b!), 'image/jpeg', quality)
        })
        await client.uploadFile('/push', blob, 'frame.jpg')
        frameCount++
      } catch {
        dropped++
      }

      setStats({ frame: frameCount, dropped })
      setTimeout(sendFrame, intervalMs)
    }

    sendFrame()
  }, [client, fps, quality])

  const stopStreaming = () => {
    abortRef.current = true
    videoRef.current?.pause()
    setPlaying(false)
  }

  if (!connected) {
    return <p className="text-gray-500">Connect to a device first.</p>
  }

  return (
    <div className="max-w-4xl space-y-6">
      <h2 className="text-2xl font-bold">Video Streaming</h2>

      {/* File select */}
      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
        <label className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded text-sm cursor-pointer">
          Choose Video
          <input type="file" accept="video/*" onChange={handleFile} className="hidden" />
        </label>
        <p className="text-xs text-gray-500 mt-1">Select an MP4/WebM file. Frames will be extracted and pushed to the device.</p>
      </div>

      {/* Controls */}
      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800 space-y-3">
        <div className="flex items-center gap-4">
          <label className="text-sm text-gray-400">FPS</label>
          <input type="range" min={1} max={30} value={fps} onChange={(e) => setFps(Number(e.target.value))} className="flex-1" />
          <span className="text-sm font-mono w-8">{fps}</span>
        </div>
        <div className="flex items-center gap-4">
          <label className="text-sm text-gray-400">Quality</label>
          <input type="range" min={0.1} max={1} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="flex-1" />
          <span className="text-sm font-mono w-8">{Math.round(quality * 100)}%</span>
        </div>
        <div className="flex gap-2">
          {!playing ? (
            <button
              onClick={startStreaming}
              disabled={!videoUrl}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded text-sm font-medium disabled:opacity-50"
            >
              Start Streaming
            </button>
          ) : (
            <button onClick={stopStreaming} className="px-4 py-2 bg-red-600 hover:bg-red-700 rounded text-sm font-medium">
              Stop
            </button>
          )}
          <span className="text-sm text-gray-400 self-center">
            Frames: {stats.frame} {stats.dropped > 0 && `(${stats.dropped} dropped)`}
          </span>
        </div>
      </div>

      {/* Video preview + canvas */}
      {videoUrl && (
        <div className="space-y-2">
          <video
            ref={videoRef}
            src={videoUrl}
            className="w-full max-w-[960px] rounded border border-gray-800"
            muted
            playsInline
          />
          <canvas ref={canvasRef} className="hidden" />
        </div>
      )}
    </div>
  )
}
