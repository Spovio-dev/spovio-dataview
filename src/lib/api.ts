import axios from 'axios';

const api = axios.create({ baseURL: '/api' });

export const videoService = {
  getVideo: (matchId: string) => api.get(`/videos/${matchId}`),
};

export const matchAnalyticsService = {
  getMatchAnalytics: (matchId: string) => api.get(`/analytics/match/${matchId}`),
};
