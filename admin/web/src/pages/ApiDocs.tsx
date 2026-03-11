import { useState } from 'react'
import { useStore } from '../lib/store'

export function ApiDocs() {
  const { deviceIp } = useStore()
  const base = deviceIp ? `http://${deviceIp}` : 'http://<DEVICE_IP>'
  const [copied, setCopied] = useState(false)

  const endpoints = [
    {
      method: 'GET', path: '/status', desc: 'Device status (heap, PSRAM, display, WiFi, slideshow state)',
      curl: `curl ${base}/status`,
      python: `import requests\nr = requests.get("${base}/status")\nprint(r.json())`,
      js: `const r = await fetch("${base}/status")\nconst data = await r.json()`,
    },
    {
      method: 'POST', path: '/push', desc: 'Push JPEG or raw RGB565 frame to display',
      curl: `curl -X POST -F "file=@image.jpg" ${base}/push`,
      python: `import requests\nwith open("image.jpg", "rb") as f:\n    r = requests.post("${base}/push", files={"file": f})`,
      js: `const fd = new FormData()\nfd.append("file", blob, "frame.jpg")\nawait fetch("${base}/push", { method: "POST", body: fd })`,
    },
    {
      method: 'POST', path: '/upload', desc: 'Upload file to LittleFS storage',
      curl: `curl -X POST -F "file=@photo.jpg" ${base}/upload`,
      python: `import requests\nwith open("photo.jpg", "rb") as f:\n    r = requests.post("${base}/upload", files={"file": f})`,
      js: `const fd = new FormData()\nfd.append("file", file, file.name)\nawait fetch("${base}/upload", { method: "POST", body: fd })`,
    },
    {
      method: 'GET', path: '/files', desc: 'List all files on LittleFS',
      curl: `curl ${base}/files`,
      python: `r = requests.get("${base}/files")\nfor f in r.json()["files"]:\n    print(f["name"], f["size"])`,
      js: `const { files } = await (await fetch("${base}/files")).json()`,
    },
    {
      method: 'DELETE', path: '/files?name=photo.jpg', desc: 'Delete a file from LittleFS',
      curl: `curl -X DELETE "${base}/files?name=photo.jpg"`,
      python: `requests.delete("${base}/files", params={"name": "photo.jpg"})`,
      js: `await fetch("${base}/files?name=photo.jpg", { method: "DELETE" })`,
    },
    {
      method: 'GET', path: '/file?name=photo.jpg', desc: 'Download file binary from LittleFS',
      curl: `curl "${base}/file?name=photo.jpg" -o photo.jpg`,
      python: `r = requests.get("${base}/file", params={"name": "photo.jpg"})\nwith open("photo.jpg", "wb") as f:\n    f.write(r.content)`,
      js: `const blob = await (await fetch("${base}/file?name=photo.jpg")).blob()`,
    },
    {
      method: 'GET', path: '/slideshow', desc: 'Get slideshow config and state',
      curl: `curl ${base}/slideshow`,
      python: `r = requests.get("${base}/slideshow")\nprint(r.json())`,
      js: `const ss = await (await fetch("${base}/slideshow")).json()`,
    },
    {
      method: 'POST', path: '/slideshow/start', desc: 'Start/resume slideshow. Optional {"index": N}',
      curl: `curl -X POST ${base}/slideshow/start`,
      python: `requests.post("${base}/slideshow/start")`,
      js: `await fetch("${base}/slideshow/start", { method: "POST" })`,
    },
    {
      method: 'POST', path: '/slideshow/stop', desc: 'Stop slideshow (keep current image)',
      curl: `curl -X POST ${base}/slideshow/stop`,
      python: `requests.post("${base}/slideshow/stop")`,
      js: `await fetch("${base}/slideshow/stop", { method: "POST" })`,
    },
    {
      method: 'POST', path: '/slideshow/next', desc: 'Next image',
      curl: `curl -X POST ${base}/slideshow/next`,
      python: `requests.post("${base}/slideshow/next")`,
      js: `await fetch("${base}/slideshow/next", { method: "POST" })`,
    },
    {
      method: 'POST', path: '/slideshow/prev', desc: 'Previous image',
      curl: `curl -X POST ${base}/slideshow/prev`,
      python: `requests.post("${base}/slideshow/prev")`,
      js: `await fetch("${base}/slideshow/prev", { method: "POST" })`,
    },
    {
      method: 'POST', path: '/slideshow/config', desc: 'Update slideshow config (intervals, image order)',
      curl: `curl -X POST -H "Content-Type: application/json" -d '{"default_interval_ms":5000}' ${base}/slideshow/config`,
      python: `requests.post("${base}/slideshow/config", json={"default_interval_ms": 5000})`,
      js: `await fetch("${base}/slideshow/config", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({ default_interval_ms: 5000 })\n})`,
    },
    {
      method: 'POST', path: '/backlight?brightness=100', desc: 'Set backlight brightness (0-100%)',
      curl: `curl -X POST "${base}/backlight?brightness=80"`,
      python: `requests.post("${base}/backlight", params={"brightness": 80})`,
      js: `await fetch("${base}/backlight?brightness=80", { method: "POST" })`,
    },
  ]

  const copyAll = () => {
    const lines = [`# Samansa API Documentation\n`, `Base URL: \`${base}\`\n`, `All endpoints support CORS.\n`]
    for (const ep of endpoints) {
      lines.push(`## ${ep.method} \`${ep.path}\`\n`)
      lines.push(`${ep.desc}\n`)
      lines.push(`### curl\n\`\`\`bash\n${ep.curl}\n\`\`\`\n`)
      lines.push(`### Python\n\`\`\`python\n${ep.python}\n\`\`\`\n`)
      lines.push(`### JavaScript\n\`\`\`javascript\n${ep.js}\n\`\`\`\n`)
    }
    navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <h2 className="text-2xl font-bold">API Documentation</h2>
        <button onClick={copyAll} className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-sm">
          {copied ? 'Copied!' : 'Copy All'}
        </button>
      </div>
      <p className="text-sm text-gray-400">
        Base URL: <code className="bg-gray-800 px-2 py-0.5 rounded">{base}</code>
        &nbsp;&middot; All endpoints support CORS.
      </p>

      <div className="space-y-4">
        {endpoints.map((ep) => (
          <details key={ep.method + ep.path} className="bg-gray-900 rounded-lg border border-gray-800 group">
            <summary className="flex items-center gap-3 p-4 cursor-pointer">
              <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                ep.method === 'GET' ? 'bg-green-900 text-green-300' :
                ep.method === 'POST' ? 'bg-blue-900 text-blue-300' :
                'bg-red-900 text-red-300'
              }`}>
                {ep.method}
              </span>
              <code className="text-sm">{ep.path}</code>
              <span className="text-xs text-gray-500 ml-auto">{ep.desc}</span>
            </summary>
            <div className="px-4 pb-4 space-y-2">
              <CodeBlock label="curl" code={ep.curl} />
              <CodeBlock label="Python" code={ep.python} />
              <CodeBlock label="JavaScript" code={ep.js} />
            </div>
          </details>
        ))}
      </div>
    </div>
  )
}

function CodeBlock({ label, code }: { label: string; code: string }) {
  return (
    <div>
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <pre className="bg-gray-800 rounded p-3 text-xs overflow-x-auto whitespace-pre-wrap">{code}</pre>
    </div>
  )
}
