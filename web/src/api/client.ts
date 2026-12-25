import type {
  CityEventDto,
  CompareManifest,
  Lang,
  NodeTimings,
  SearchResponse,
  StopGraph,
  ToursResponse,
} from '../types/guide';

export async function fetchTours(): Promise<ToursResponse> {
  const res = await fetch('/api/tours');
  if (!res.ok) throw new Error(`Failed to fetch tours (${res.status})`);
  return res.json();
}

export async function fetchStop(stopId: string): Promise<StopGraph> {
  const res = await fetch(`/api/tours/${encodeURIComponent(stopId)}`);
  if (!res.ok) throw new Error(`Failed to fetch stop ${stopId} (${res.status})`);
  return res.json();
}

export async function fetchTimings(assetRelPath: string): Promise<NodeTimings> {
  const res = await fetch(`/assets/${assetRelPath}`);
  if (!res.ok) throw new Error(`Failed to fetch timings ${assetRelPath} (${res.status})`);
  return res.json();
}

export async function searchGuide(
  query: string,
  lang: Lang,
  limit = 6,
): Promise<SearchResponse> {
  const res = await fetch('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, lang, limit }),
  });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  return res.json();
}

export async function fetchEvents(category?: string): Promise<CityEventDto[]> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  const res = await fetch(`/api/events${qs}`);
  if (!res.ok) throw new Error(`Failed to fetch events (${res.status})`);
  const data = (await res.json()) as { events: CityEventDto[] };
  return data.events;
}

export async function fetchCompareManifest(): Promise<CompareManifest> {
  const res = await fetch('/api/compare');
  if (!res.ok) throw new Error(`Failed to fetch compare manifest (${res.status})`);
  return res.json();
}
