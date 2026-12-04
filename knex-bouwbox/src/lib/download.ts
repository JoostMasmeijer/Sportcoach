// Fetches a booklet straight from the original site. basicfun.com allows this
// (Access-Control-Allow-Origin: *) as long as the request is a plain GET without
// extra headers; a "preflight" check would be refused (405).

export type DownloadError = 'offline' | 'blocked' | 'not-found' | 'not-pdf' | 'failed'

export class BookletDownloadError extends Error {
  constructor(public kind: DownloadError) { super(kind) }
}

export async function downloadPdf(url: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<Blob> {
  if (!navigator.onLine) throw new BookletDownloadError('offline')
  let res: Response
  try {
    res = await fetch(url, { mode: 'cors', credentials: 'omit', redirect: 'follow', signal })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    // A TypeError here means the site does not allow us (CORS) or the network failed.
    throw new BookletDownloadError(navigator.onLine ? 'blocked' : 'offline')
  }
  if (res.status === 404 || res.status === 410) throw new BookletDownloadError('not-found')
  if (!res.ok) throw new BookletDownloadError('failed')
  const total = Number(res.headers.get('content-length')) || 0
  let blob: Blob
  if (res.body && total && onProgress) {
    const reader = res.body.getReader()
    const parts: Uint8Array[] = []
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      got += value.length
      onProgress(Math.min(1, got / total))
    }
    blob = new Blob(parts as BlobPart[], { type: 'application/pdf' })
  } else {
    blob = await res.blob()
  }
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer())
  if (String.fromCharCode(...head) !== '%PDF-') throw new BookletDownloadError('not-pdf')
  return blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' })
}

export const downloadMessage: Record<DownloadError, string> = {
  offline: 'Je bent offline. Dit boekje is nog niet op dit apparaat bewaard.',
  blocked: 'Deze website laat de app het boekje niet ophalen.',
  'not-found': 'Het boekje staat niet meer op deze plek.',
  'not-pdf': 'Deze link geeft geen PDF.',
  failed: 'Ophalen lukte niet. Probeer het zo nog eens.',
}
