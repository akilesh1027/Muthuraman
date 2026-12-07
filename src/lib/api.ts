let buyerMemoryToken: string | null = null;
let ownerMemoryToken: string | null = null;

export function setBuyerToken(token: string | null): void {
  buyerMemoryToken = token;
}

export function setOwnerToken(token: string | null): void {
  ownerMemoryToken = token;
}

export function getBuyerToken(): string | null {
  return buyerMemoryToken;
}

export function getOwnerToken(): string | null {
  return ownerMemoryToken;
}

export interface ApiRequestOptions extends RequestInit {
  authScope?: 'buyer' | 'owner' | 'none';
}

export async function apiRequest<T>(
  url: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { authScope = 'buyer', headers: customHeaders, body, ...rest } = options;
  const headers = new Headers(customHeaders);
  headers.set('X-Requested-With', 'Printoo3D');

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  if (!isFormData && body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (authScope === 'owner' && ownerMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${ownerMemoryToken}`);
  } else if (authScope === 'buyer' && buyerMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${buyerMemoryToken}`);
  }

  const res = await fetch(url, {
    ...rest,
    body,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    const err = new Error(errMsg) as Error & { status?: number; payload?: unknown };
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return data as T;
}
