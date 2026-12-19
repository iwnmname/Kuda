import type { Point, Suggestion } from './api';

type Branch = {
  type?: string;
  id?: string;
  name?: string;
  name_ex?: { primary?: string };
  full_address_name?: string;
  address_name?: string;
  point?: { lat?: number; lon?: number };
};

function text(value: unknown, limit: number) {
  if (typeof value !== 'string' || value.includes('\0')) return '';
  const trimmed = value.trim();
  return Array.from(trimmed).length <= limit ? trimmed : '';
}

export async function suggestBranches(key: string, query: string, center: Point, signal: AbortSignal) {
  const url = new URL('https://catalog.api.2gis.com/3.0/suggests');
  url.search = new URLSearchParams({
    key, q: query, type: 'branch', page_size: '6',
    fields: 'items.point,items.full_address_name,items.name_ex',
    location: center.longitude.toFixed(6) + ',' + center.latitude.toFixed(6),
  }).toString();
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('2GIS request failed');
  const data: { meta?: { code: number }; result?: { items?: Branch[] } } = await response.json();
  if (data.meta?.code === 404) return [];
  if (data.meta?.code !== 200 || !Array.isArray(data.result?.items)) throw new Error('2GIS search failed');

  const suggestions: Suggestion[] = [];
  for (const item of data.result.items) {
    if (item?.type !== 'branch' || typeof item.id !== 'string' || !/^\d{1,32}$/.test(item.id)) continue;
    const { lat, lon } = item.point ?? {};
    if (typeof lat !== 'number' || typeof lon !== 'number' || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const name = text(item.name_ex?.primary, 60) || text(item.name, 60);
    const address = text(item.full_address_name, 80) || text(item.address_name, 80);
    if (name && address) suggestions.push({ name, address, branchId: item.id, latitude: lat, longitude: lon });
  }
  return suggestions;
}
