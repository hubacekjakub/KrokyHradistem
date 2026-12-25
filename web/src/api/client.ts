import { searchStaticIndex, type StaticSearchIndex } from '../engine/search';
import type {
  CityEventDto,
  CompareManifest,
  Lang,
  NodeTimings,
  SearchResponse,
  StopGraph,
  ToursResponse,
} from '../types/guide';

const BASE = import.meta.env.BASE_URL;

export function assetUrl(relPath: string): string {
  return `${BASE}assets/${relPath.replace(/^\/+/, '')}`;
}

export function dataUrl(relPath: string): string {
  return `${BASE}data/${relPath.replace(/^\/+/, '')}`;
}

let toursPromise: Promise<ToursResponse> | null = null;
const stopPromises = new Map<string, Promise<StopGraph>>();
const timingsPromises = new Map<string, Promise<NodeTimings>>();
let eventsPromise: Promise<CityEventDto[]> | null = null;
let comparePromise: Promise<CompareManifest> | null = null;
let searchIndexPromise: Promise<StaticSearchIndex> | null = null;

async function fetchJson<T>(url: string, label: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${label} (${res.status})`);
  return (await res.json()) as T;
}

export function fetchTours(): Promise<ToursResponse> {
  if (!toursPromise) {
    toursPromise = fetchJson<ToursResponse>(dataUrl('tours.json'), 'tours').catch((err) => {
      toursPromise = null;
      throw err;
    });
  }
  return toursPromise;
}

export function fetchStop(stopId: string): Promise<StopGraph> {
  let cached = stopPromises.get(stopId);
  if (!cached) {
    cached = fetchJson<StopGraph>(
      dataUrl(`stops/${encodeURIComponent(stopId)}.json`),
      `stop ${stopId}`,
    ).catch((err) => {
      stopPromises.delete(stopId);
      throw err;
    });
    stopPromises.set(stopId, cached);
  }
  return cached;
}

export function fetchTimings(assetRelPath: string): Promise<NodeTimings> {
  let cached = timingsPromises.get(assetRelPath);
  if (!cached) {
    cached = fetchJson<NodeTimings>(assetUrl(assetRelPath), `timings ${assetRelPath}`).catch(
      (err) => {
        timingsPromises.delete(assetRelPath);
        throw err;
      },
    );
    timingsPromises.set(assetRelPath, cached);
  }
  return cached;
}

export async function searchGuide(
  query: string,
  lang: Lang,
  limit = 6,
): Promise<SearchResponse> {
  if (!searchIndexPromise) {
    searchIndexPromise = fetchJson<StaticSearchIndex>(
      dataUrl('search_index.json'),
      'search index',
    ).catch((err) => {
      searchIndexPromise = null;
      throw err;
    });
  }
  const index = await searchIndexPromise;
  return searchStaticIndex(index, query, lang, limit);
}

export async function fetchEvents(category?: string): Promise<CityEventDto[]> {
  if (!eventsPromise) {
    eventsPromise = fetchJson<{ events: CityEventDto[] }>(dataUrl('events.json'), 'events')
      .then((data) => data.events)
      .catch((err) => {
        eventsPromise = null;
        throw err;
      });
  }
  const all = await eventsPromise;
  return category ? all.filter((ev) => ev.category === category) : all;
}

export function fetchCompareManifest(): Promise<CompareManifest> {
  if (!comparePromise) {
    comparePromise = fetchJson<CompareManifest>(
      dataUrl('compare.json'),
      'compare manifest',
    ).catch((err) => {
      comparePromise = null;
      throw err;
    });
  }
  return comparePromise;
}
