import axios from 'axios';
import type { AnalyticsResponse } from '@/types/analytics';

const api = axios.create({ baseURL: '/api' });

export const videoService = {
  getVideo: (matchId: string) => api.get(`/videos/${matchId}`),
};

export const matchAnalyticsService = {
  getMatchAnalytics: (matchId: string) => api.get<AnalyticsResponse>(`/analytics/match/${matchId}`),
};
