import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { useParams, Navigate, Link } from 'react-router-dom';
import { MatchHeader } from '@/components/analytics/MatchHeader';
import { AnalyticsPlayer } from '@/components/analytics/PlayerSelector';
import { TabType, VISIBLE_TABS } from '@/components/analytics/MetricsTabs';
import { PositionTab } from '@/components/analytics/tabs/PositionTab';
import { IntensityTab } from '@/components/analytics/tabs/IntensityTab';
import { ShotsTab } from '@/components/analytics/tabs/ShotsTab';
import { ContributionTab } from '@/components/analytics/tabs/ContributionTab';
import { ServeReturnsTab } from '@/components/analytics/tabs/ServeReturnsTab';
import { TeamTab } from '@/components/analytics/tabs/TeamTab';
import { SummaryTab } from '@/components/analytics/tabs/SummaryTab';
import { TabErrorBoundary } from '@/components/analytics/ErrorBoundary';
import { AnalyticsSkeleton } from '@/components/analytics/AnalyticsSkeleton';
import { videoService, matchAnalyticsService, apiError } from '@/lib/api';
import type { PlayerCard } from '@/types/analytics';

function toAnalyticsPlayer(p: PlayerCard, idx: number): AnalyticsPlayer {
  const slot = p.player_slot || idx + 1;
  return {
    id: slot,
    name: String(p.player_name || `Player ${slot}`).toUpperCase(),
    team: p.team || (idx < 2 ? 'A' : 'B'),
    position: p.position_data?.role || '—',
    distance: p.movement_data?.distance_km ?? null,
    maxSpeed: p.movement_data?.max_speed_kmh ?? null,
    shots: p.shots_data?.total_shots ?? null,
    performanceScore: p.overall_score ?? null,
    playerId: p.player_id || `J${slot}`,
  };
}

function formatDuration(seconds: number | undefined): string {
  if (!seconds || seconds <= 0) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

function formatDate(raw: string | undefined): string {
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime())
    ? raw
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function MatchAnalytics() {
  const { matchId = '' } = useParams<{ matchId: string }>();
  const [selectedPlayerId, setSelectedPlayerId] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<TabType>('position');

  const analyticsQuery = useQuery({
    queryKey: ['match-analytics', matchId],
    queryFn: ({ signal }) => matchAnalyticsService.getMatchAnalytics(matchId, signal),
    enabled: !!matchId,
    staleTime: 5 * 60_000,
    retry: (count, err) => apiError(err).status !== 404 && count < 2,
  });

  // Header metadata is optional: the page still works without it
  const videoQuery = useQuery({
    queryKey: ['match-video', matchId],
    queryFn: ({ signal }) => videoService.getVideo(matchId, signal),
    enabled: !!matchId,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const playersList = useMemo(
    () => (analyticsQuery.data?.players ?? []).map(toAnalyticsPlayer),
    [analyticsQuery.data],
  );

  const activePlayer = useMemo(
    () => playersList.find((p) => p.id === selectedPlayerId) ?? playersList[0],
    [playersList, selectedPlayerId],
  );

  if (!matchId) return <Navigate to="/upload" replace />;

  if (analyticsQuery.isPending) return <AnalyticsSkeleton />;

  if (analyticsQuery.isError || !analyticsQuery.data?.analytics) {
    const err = apiError(analyticsQuery.error);
    const message = err.status === 404
      ? `Le match « ${matchId} » est introuvable.`
      : 'Impossible de charger les données du match.';
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-destructive font-semibold">{message}</p>
          <Link to="/upload" className="text-primary underline">Importer un match</Link>
        </div>
      </div>
    );
  }

  const analytics = analyticsQuery.data.analytics;
  // A tab hidden in this display mode is never shown
  const shownTab: TabType = VISIBLE_TABS.some((t) => t.id === activeTab) ? activeTab : 'position';

  if (!activePlayer) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="font-semibold">Aucun joueur détecté dans ce match.</p>
          <Link to="/upload" className="text-primary underline">Importer un autre match</Link>
        </div>
      </div>
    );
  }

  const video = videoQuery.data;
  const matchTitle = video?.title || `Match #${matchId}`;
  const locationStr = [video?.court_name, video?.venue, formatDate(video?.recorded_at || video?.date)]
    .filter(Boolean)
    .join(' • ');
  const formattedDuration = formatDuration(video?.duration ?? analytics.duration_s);

  return (
    <div className="min-h-screen bg-background text-foreground pt-32 sm:pt-28 pb-12">
      <MatchHeader
        matchTitle={matchTitle}
        location={locationStr}
        duration={formattedDuration}
                activeTab={shownTab}
        onTabChange={(tab) => { setActiveTab(tab); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${shownTab}-${activePlayer.id}-${matchId}`}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.25 }}
            className="w-full"
          >
            <TabErrorBoundary key={`eb-${shownTab}-${activePlayer.id}`}>
              {shownTab === 'position' && (
                <PositionTab
                  player={activePlayer}
                  players={playersList}
                  onSelectPlayer={(p) => setSelectedPlayerId(p.id)}
                  analyticsData={analytics}
                />
              )}
              {shownTab === 'intensity' && <IntensityTab player={activePlayer} analyticsData={analytics} />}
              {shownTab === 'shots' && <ShotsTab player={activePlayer} analyticsData={analytics} />}
              {shownTab === 'contribution' && <ContributionTab player={activePlayer} analyticsData={analytics} />}
              {shownTab === 'serve_returns' && <ServeReturnsTab player={activePlayer} analyticsData={analytics} />}
              {shownTab === 'team' && <TeamTab player={activePlayer} analyticsData={analytics} />}
              {shownTab === 'summary' && <SummaryTab player={activePlayer} analyticsData={analytics} />}
            </TabErrorBoundary>
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
