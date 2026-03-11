export class SamansaClient {
  constructor(private baseUrl: string) {}

  private url(path: string): string {
    return `${this.baseUrl}${path}`
  }

  async get<T>(path: string): Promise<T> {
    const res = await fetch(this.url(path))
    if (!res.ok) throw new Error(`GET ${path}: ${res.status}`)
    return res.json()
  }

  async post<T = string>(path: string, body?: unknown): Promise<T> {
    const opts: RequestInit = { method: 'POST' }
    if (body !== undefined) {
      opts.headers = { 'Content-Type': 'application/json' }
      opts.body = JSON.stringify(body)
    }
    const res = await fetch(this.url(path), opts)
    if (!res.ok) throw new Error(`POST ${path}: ${res.status}`)
    const ct = res.headers.get('content-type') || ''
    if (ct.includes('application/json')) return res.json()
    return (await res.text()) as unknown as T
  }

  async uploadFile(path: string, file: Blob, filename: string): Promise<string> {
    const fd = new FormData()
    fd.append('file', file, filename)
    const res = await fetch(this.url(path), { method: 'POST', body: fd })
    if (!res.ok) throw new Error(`UPLOAD ${path}: ${res.status}`)
    return res.text()
  }

  async delete(path: string): Promise<void> {
    const res = await fetch(this.url(path), { method: 'DELETE' })
    if (!res.ok && res.status !== 404) throw new Error(`DELETE ${path}: ${res.status}`)
  }

  fileUrl(filename: string): string {
    return this.url(`/file?name=${encodeURIComponent(filename)}`)
  }
}
