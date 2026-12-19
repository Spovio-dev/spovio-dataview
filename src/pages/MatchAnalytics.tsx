import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MatchHeader } from '@/components/analytics/MatchHeader';
import { PlayerSelector, AnalyticsPlayer } from '@/components/analytics/PlayerSelector';
import { TabType } from '@/components/analytics/MetricsTabs';
import { PositionTab } from '@/components/analytics/tabs/PositionTab';
import { IntensityTab } from '@/components/analytics/tabs/IntensityTab';
import { ShotsTab } from '@/components/analytics/tabs/ShotsTab';
import { ContributionTab } from '@/components/analytics/tabs/ContributionTab';
import { ServeReturnsTab } from '@/components/analytics/tabs/ServeReturnsTab';
import { TeamTab } from '@/components/analytics/tabs/TeamTab';
import { SummaryTab } from '@/components/analytics/tabs/SummaryTab';
import { useParams, Navigate } from 'react-router-dom';
import { videoService, matchAnalyticsService } from '@/lib/api';
import { Loader2 } from 'lucide-react';

export default function MatchAnalytics() {
  const { matchId } = useParams<{ matchId?: string }>();
  const [videoData, setVideoData] = useState<any | null>(null);
  const [matchAnalyticsData, setMatchAnalyticsData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<TabType>('position');

  // Redirect if no matchId
  if (!matchId) {
    return <Navigate to="/analytics" replace />;
  }

  useEffect(() => {
    setLoading(true);
    setError(null);

    const videoPromise = videoService.getVideo(matchId)
      .then((res) => {
        if (res.data) setVideoData(res.data.video || res.data);
      })
      .catch(() => {});

    const analyticsPromise = matchAnalyticsService.getMatchAnalytics(matchId)
      .then((res) => {
        if (res.data?.analytics) setMatchAnalyticsData(res.data);
      })
      .catch((err) => {
        setError("Impossible de charger les données du match.");
        console.warn("Could not fetch match analytics:", err);
      });

    Promise.all([videoPromise, analyticsPromise]).finally(() => setLoading(false));
  }, [matchId]);

  const playersList = useMemo(() => {
    if (!matchAnalyticsData?.players || !Array.isArray(matchAnalyticsData.players)) return [];

    return matchAnalyticsData.players.map((p: any, idx: number) => {
      const mov = p.movement_data || {};
      const shots = p.shots_data || {};
      const pos = p.position_data || {};
      const slot = p.player_slot || idx + 1;
      const team = p.team || (idx < 2 ? 'A' : 'B');
      const rawName = p.player_name || `Player ${slot}`;
      return {
        id: slot,
        name: String(rawName).toUpperCase(),
        team,
        position: pos.role || '—',
        distance: mov.distance_km ?? 0,
        maxSpeed: mov.max_speed_kmh ?? 0,
        shots: shots.total_shots ?? 0,
        performanceScore: p.overall_score ?? 0,
        playerId: p.player_id || `J${slot}`,
      } as AnalyticsPlayer;
    });
  }, [matchAnalyticsData]);

  const activePlayer = useMemo(() => {
    return playersList.find(p => p.id === selectedPlayerId) || playersList[0];
  }, [playersList, selectedPlayerId]);

  // Derived Header Fields — no fake fallbacks
  const matchTitle = videoData?.title || `Match #${matchId}`;
  const venue = videoData?.venue || '';
  const courtName = videoData?.court_name || '';
  const rawDate = videoData?.recorded_at || videoData?.date || videoData?.created_at;
  const formattedDate = rawDate
    ? new Date(rawDate).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })
    : '';
  const locationParts = [courtName, venue, formattedDate].filter(Boolean);
  const locationStr = locationParts.length > 0 ? locationParts.join(' • ') : '';

  const rawDuration = videoData?.duration;
  const formattedDuration = rawDuration && rawDuration > 0
    ? Math.floor(rawDuration / 3600) > 0
      ? `${Math.floor(rawDuration / 3600)}h ${Math.floor((rawDuration % 3600) / 60)}min`
      : `${Math.floor(rawDuration / 60)}min`
    : '';

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
        <div className="text-center space-y-4">
          <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto" />
          <p className="text-muted-foreground">Chargement des données du match...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (error && !matchAnalyticsData) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-destructive font-semibold">{error}</p>
          <a href="/analytics" className="text-primary underline">Retour à la liste des matchs</a>
        </div>
      </div>
    );
  }

  if (!activePlayer) return null;

  return (
    <div className="min-h-screen bg-background text-foreground pt-24 sm:pt-28 pb-12">

      <MatchHeader
        matchTitle={matchTitle}
        location={locationStr}
        duration={formattedDuration}
        intensityScore={activePlayer.performanceScore}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <PlayerSelector
          players={playersList}
          selectedPlayer={activePlayer}
          onSelectPlayer={(p) => setSelectedPlayerId(p.id)}
        />

        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeTab}-${activePlayer.id}-${matchId}`}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.25 }}
            className="w-full"
          >
            {activeTab === 'position' && <PositionTab player={activePlayer} analyticsData={matchAnalyticsData?.analytics} />}
            {activeTab === 'intensity' && <IntensityTab player={activePlayer} analyticsData={matchAnalyticsData?.analytics} />}
            {activeTab === 'shots' && <ShotsTab player={activePlayer} analyticsData={matchAnalyticsData?.analytics} />}
            {activeTab === 'contribution' && <ContributionTab player={activePlayer} analyticsData={matchAnalyticsData?.analytics} />}
            {activeTab === 'serve_returns' && <ServeReturnsTab player={activePlayer} analyticsData={matchAnalyticsData?.analytics} />}
            {activeTab === 'team' && <TeamTab player={activePlayer} analyticsData={matchAnalyticsData?.analytics} />}
            {activeTab === 'summary' && <SummaryTab player={activePlayer} analyticsData={matchAnalyticsData?.analytics} />}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

