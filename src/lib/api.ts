import axios, { AxiosError } from 'axios';
import type { AnalyticsResponse, MatchEntry, UploadResult, VideoMeta } from '@/types/analytics';

/**
 * Backend base URL. Unset → "/api", served by the Vite proxy in development
 * and by the hosting rewrite (vercel.json) in production.
 */
const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({ baseURL: API_BASE_URL });

const UPLOAD_TOKEN_KEY = 'spovio-upload-token';

/** Upload key (SPOVIO_UPLOAD_TOKEN on the server), kept for the browser session only. */
export const uploadToken = {
  get: (): string => sessionStorage.getItem(UPLOAD_TOKEN_KEY) ?? '',
  set: (token: string) => {
    if (token) sessionStorage.setItem(UPLOAD_TOKEN_KEY, token);
    else sessionStorage.removeItem(UPLOAD_TOKEN_KEY);
  },
};

export const videoService = {
  getVideo: (matchId: string, signal?: AbortSignal) =>
    api.get<VideoMeta>(`/videos/${encodeURIComponent(matchId)}`, { signal }).then((r) => r.data),
};

export const matchAnalyticsService = {
  getMatchAnalytics: (matchId: string, signal?: AbortSignal) =>
    api
      .get<AnalyticsResponse>(`/analytics/match/${encodeURIComponent(matchId)}`, { signal })
      .then((r) => r.data),
};

export interface UploadOptions {
  matchId?: string;
  overwrite?: boolean;
  token?: string;
}

export const matchService = {
  list: () => api.get<{ matches: MatchEntry[] }>('/matches').then((r) => r.data.matches ?? []),

  /** Files keep their original names: the server detects each CSV type (name, then columns). */
  upload: (files: File[], { matchId, overwrite, token }: UploadOptions = {}) => {
    const form = new FormData();
    if (matchId) form.append('match_id', matchId);
    if (overwrite) form.append('overwrite', '1');
    files.forEach((file) => form.append('files', file, file.name));
    return api
      .post<UploadResult>('/match/upload', form, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
      .then((r) => r.data);
  },
};

export interface ApiErrorInfo {
  status?: number;
  code?: string;
  message: string;
}

/** Normalize an API/network error into something the UI can display. */
export function apiError(err: unknown, fallback = 'Erreur réseau'): ApiErrorInfo {
  if (err instanceof AxiosError) {
    const data = err.response?.data as { error?: string; code?: string } | undefined;
    return {
      status: err.response?.status,
      code: data?.code,
      message: data?.error || err.message || fallback,
    };
  }
  return { message: err instanceof Error ? err.message : fallback };
}
