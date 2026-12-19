export type Account = { id: number; name: string; bio: string; avatar: string };
export type Author = Account & { following: boolean; publications: number };
export type Member = Pick<Account, 'id' | 'name' | 'avatar'>;
export type Circle = { id: number; name: string; invitePath: string; ownerId: number; kind: 'circle' | 'private' | 'public' };
export type Library = 'map' | 'saved' | 'mine' | 'feed';
export type Publication = { author: Account; collections: Pick<Circle, 'id' | 'name'>[]; places: Place[] };
export type Point = { latitude: number; longitude: number };
export type Suggestion = Point & { name: string; address: string; branchId: string };
export type MapConfig = { mapKey: string; search: boolean; browserSearch?: boolean };
export type PlaceDraft = {
  name: string; address: string; comment: string; branchId: string; category: string;
  latitude: number | null; longitude: number | null;
};
export type Place = PlaceDraft & {
  id: number; author: string; authorId: number; avatar: string; source: string;
  circleId: number; kind: Circle['kind']; posted: string; editable: boolean; removable: boolean; saved: boolean;
};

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
  createCircle: (name: string, kind: 'circle' | 'private') => request<Circle>('circles', { name, kind }),
  members: (id: number) => request<Member[]>(`circles/${id}/members`),
  remove: (id: number, member: number) => request(`circles/${id}/remove/${member}`, {}),
  revoke: (id: number) => request(`circles/${id}/revoke`, {}),
  updateCollection: (id: number, name: string, kind: string) => request(`circles/${id}/edit`, { name, kind }),
  deleteCollection: (id: number) => request(`circles/${id}/delete`, {}),
  editPlace: (id: number, comment: string) => request(`places/${id}/edit`, { comment }),
  deletePlace: (id: number) => request(`places/${id}/delete`, {}),
  save: (id: number, saved: boolean) => request(`places/${id}/save`, { saved }),
  profile: (name: string, bio: string, avatar: string) => request('me', { name, bio, avatar }),
  authors: () => request<Author[]>('authors'),
  author: (id: number) => request<Publication>(`authors/${id}`),
  follow: (id: number, following: boolean) => request(`authors/${id}/follow`, { following }),
  library: (scope: Library) => request<Place[]>('library/' + scope),
  invitation: (token: string) => request<{ name: string }>('invitations/' + encodeURIComponent(token)),
  join: (token: string) => request<Circle>('join', { token }),
  mapConfig: () => request<MapConfig>('2gis'),
  suggest: (query: string, center: Point, signal: AbortSignal) =>
    request<Suggestion[]>('2gis/suggest', { query, ...center }, undefined, signal),
  places: (id: number) => request<Place[]>(`circles/${id}/places`),
  createPlace: (id: number, fields: PlaceDraft, key: string) =>
    request<Place>(`circles/${id}/places`, fields, key),
};
