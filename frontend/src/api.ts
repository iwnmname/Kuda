export type Account = { id: number; name: string };
export type Circle = { id: number; name: string; invitePath: string };
export type Point = { latitude: number; longitude: number };
export type Suggestion = Point & { name: string; address: string };
export type MapConfig = { mapKey: string; search: boolean };
export type PlaceDraft = {
  name: string; address: string; comment: string;
  latitude: number | null; longitude: number | null;
};
export type Place = PlaceDraft & { id: number; category: string; author: string };

export class APIError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function errorMessage(error: unknown) {
  return error instanceof APIError ? error.message : 'Нет связи с сервером. Попробуйте ещё раз.';
}

async function request<T>(path: string, body?: unknown, key?: string, signal?: AbortSignal): Promise<T> {
  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (key) headers.set('Idempotency-Key', key);
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const message = await response.json().catch(() => null);
    throw new APIError(response.status, typeof message === 'string' ? message : 'Сервис временно недоступен. Попробуйте ещё раз.');
  }
  return response.status === 204 ? undefined as T : response.json();
}

export const api = {
  me: () => request<Account>('me'),
  authenticate: (signup: boolean, fields: Record<string, FormDataEntryValue>) =>
    request<Account>(signup ? 'signup' : 'login', fields),
  logout: () => request<void>('logout', {}),
  circles: () => request<Circle[]>('circles'),
  createCircle: (name: string) => request<Circle>('circles', { name }),
  invitation: (token: string) => request<{ name: string }>('invitations/' + encodeURIComponent(token)),
  join: (token: string) => request<Circle>('join', { token }),
  mapConfig: () => request<MapConfig>('2gis'),
  suggest: (query: string, center: Point, signal: AbortSignal) =>
    request<Suggestion[]>('2gis/suggest', { query, ...center }, undefined, signal),
  places: (id: number) => request<Place[]>(`circles/${id}/places`),
  createPlace: (id: number, fields: PlaceDraft, key: string) =>
    request<Place>(`circles/${id}/places`, fields, key),
};
