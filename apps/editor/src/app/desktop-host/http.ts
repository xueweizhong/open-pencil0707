import { requestDesktopHost } from '@/app/desktop-host/bridge'

interface DesktopHostHttpHeader {
  name: string
  value: string
}

interface DesktopHostHttpRequest {
  url: string
  method: string
  headers: DesktopHostHttpHeader[]
  body?: ArrayBuffer
}

interface DesktopHostHttpResponse {
  status: number
  headers: DesktopHostHttpHeader[]
  body: ArrayBuffer
}

function headersToDesktopHostHeaders(headers: Headers): DesktopHostHttpHeader[] {
  return [...headers.entries()].map(([name, value]) => ({ name, value }))
}

async function requestBody(input: Request): Promise<ArrayBuffer | undefined> {
  if (input.method === 'GET' || input.method === 'HEAD') return undefined
  return input.arrayBuffer()
}

export async function desktopHostFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const request = new Request(input, init)
  const body = await requestBody(request.clone())
  const payload: DesktopHostHttpRequest = {
    url: request.url,
    method: request.method,
    headers: headersToDesktopHostHeaders(request.headers),
    ...(body ? { body } : {})
  }
  const response = await requestDesktopHost<DesktopHostHttpResponse>(
    'proxyHttpRequest',
    payload as unknown as Record<string, unknown>,
    body ? [body] : []
  )
  return new Response(response.body, {
    status: response.status,
    headers: response.headers.map(({ name, value }): [string, string] => [name, value])
  })
}
