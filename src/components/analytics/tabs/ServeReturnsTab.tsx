import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Crosshair, Gauge, ArrowUpRight, RotateCw, Target, Shield, Timer, BarChart3 } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { MetricCard } from '../MetricCard';
import { InfoPopup, SECTION_INFO } from '../InfoPopup';

interface ServeReturnsTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function ServeReturnsTab({ player, analyticsData }: ServeReturnsTabProps) {
  const playerId = player.playerId || `J${player.id}`;
  const data = analyticsData?.serve_returns?.[playerId];

  const {
    serveCount, avgServeSpeed, maxServeSpeed, serveWinnersPct,
    firstServePct, secondServeCount, faultsDetected,
    serveAiming, returnCount, returnErrorsPct, returnTypes
  } = useMemo(() => {
    if (data) {
      const srv = data.serve || {};
      const ret = data.returns || {};
      return {
        serveCount: srv.total ?? 0,
        avgServeSpeed: srv.avg_speed_kmh ?? 0,
        maxServeSpeed: srv.max_speed_kmh ?? 0,
        serveWinnersPct: srv.winners_pct ?? 0,
        firstServePct: srv.first_serve_pct ?? 0,
        secondServeCount: srv.second_serve_count ?? 0,
        faultsDetected: srv.faults_detected ?? 0,
        serveAiming: srv.aiming ?? { t_pct: 33, body_pct: 34, wall_pct: 33 },
        returnCount: ret.total ?? 0,
        returnErrorsPct: ret.errors_pct ?? 0,
        returnTypes: ret.types ?? { flat_pct: 50, short_lob_pct: 30, long_lob_pct: 20 },
      };
    }
    return {
      serveCount: 0,
      avgServeSpeed: 0,
      maxServeSpeed: 0,
      serveWinnersPct: 0,
      firstServePct: 0,
      secondServeCount: 0,
      faultsDetected: 0,
      serveAiming: { t_pct: 0, body_pct: 0, wall_pct: 0 },
      returnCount: 0,
      returnErrorsPct: 0,
      returnTypes: { flat_pct: 0, short_lob_pct: 0, long_lob_pct: 0 },
    };
  }, [data]);

  const aimingData = [
    { name: 'Au T', value: serveAiming.t_pct, color: '#0066FF' },
    { name: 'Au Corps', value: serveAiming.body_pct, color: '#8B5CF6' },
    { name: 'Au Mur', value: serveAiming.wall_pct, color: '#F97316' },
  ];

  const returnData = [
    { name: 'Retour Plat', value: returnTypes.flat_pct, color: '#0066FF' },
    { name: 'Lob Court', value: returnTypes.short_lob_pct, color: '#F97316' },
    { name: 'Lob Long', value: returnTypes.long_lob_pct, color: '#10B981' },
  ];

  return (
    <div className="space-y-6">
      {serveCount === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Services</span>
            </div>
          </div>
          <div className="p-6 text-center">
            <RotateCw className="w-10 h-10 text-cyan-500 mx-auto mb-3" />
            <p className="text-sm font-bold text-foreground">Ce joueur est receveur dans ce match</p>
            <p className="text-xs text-muted-foreground mt-1">Aucun service effectué — consultez la section Retours ci-dessous</p>
          </div>
        </motion.div>
      ) : (
      <>
      {/* Serve Overview Cards */}
      <div className="grid grid-cols-2 gap-4">
        <MetricCard
          icon={<Crosshair className="w-4 h-4 text-primary" />}
          label="Services"
          value={`${serveCount}`}
          subValue="Total services effectués"
          badge={{ text: `${serveWinnersPct}% winners`, trend: 'trophy' }}
          color="primary"
          infoKey="services_total"
        />
        <MetricCard
          icon={<Gauge className="w-4 h-4 text-emerald-500" />}
          label="Vitesse Moy. Service"
          value={`${avgServeSpeed} km/h`}
          subValue="Vitesse de sortie moyenne"
          badge={{ text: `Max: ${maxServeSpeed} km/h`, trend: 'up' }}
          color="emerald"
          infoKey="vitesse_service"
        />
      </div>

      {/* 1st / 2nd Serve Breakdown */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>1er / 2ème Service</span>
          </div>
          <InfoPopup {...SECTION_INFO.premier_deuxieme_service} />
        </div>
        <div className="p-6">
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-emerald-500/10 rounded-xl p-4 text-center">
            <p className="text-2xl font-extrabold text-emerald-500">{firstServePct}%</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">1er Service In</p>
          </div>
          <div className="bg-amber-500/10 rounded-xl p-4 text-center">
            <p className="text-2xl font-extrabold text-amber-500">{secondServeCount}</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">2ème Services</p>
          </div>
          <div className="bg-rose-500/10 rounded-xl p-4 text-center">
            <p className="text-2xl font-extrabold text-rose-500">{faultsDetected}</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Fautes</p>
          </div>
        </div>
        <div className="mt-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-muted-foreground font-medium">Taux 1er service</span>
            <span className="font-bold">{firstServePct}%</span>
          </div>
          <div className="h-3 bg-muted/50 rounded-full overflow-hidden flex">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${firstServePct}%` }}
              transition={{ duration: 0.8, delay: 0.2 }}
              className="h-full bg-emerald-500 rounded-l-full"
            />
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${100 - firstServePct}%` }}
              transition={{ duration: 0.8, delay: 0.4 }}
              className="h-full bg-amber-500 rounded-r-full"
            />
          </div>
          <div className="flex justify-between text-[10px] mt-1">
            <span className="text-emerald-500 font-semibold">1er service</span>
            <span className="text-amber-500 font-semibold">2ème service</span>
          </div>
        </div>
        </div>
      </motion.div>

      {/* Serve Aiming */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Direction du Service</span>
          </div>
          <InfoPopup {...SECTION_INFO.direction_service} />
        </div>
        <div className="p-6">
        <div className="space-y-4">
          {aimingData.map((d) => (
            <div key={d.name}>
              <div className="flex justify-between items-baseline mb-1.5">
                <span className="text-sm font-semibold text-foreground">{d.name}</span>
                <span className="text-lg font-extrabold" style={{ color: d.color }}>{d.value}%</span>
              </div>
              <div className="h-2.5 bg-muted/50 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${d.value}%` }}
                  transition={{ duration: 0.8, delay: 0.3 }}
                  className="h-full rounded-full"
                  style={{ backgroundColor: d.color }}
                />
              </div>
            </div>
          ))}
        </div>
        </div>
      </motion.div>
      </>
      )}

      {/* Returns */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
          <div className="flex items-center gap-2">
            <RotateCw className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Retours de Service</span>
          </div>
          <InfoPopup {...SECTION_INFO.retours_service} />
        </div>
        <div className="p-6">
        <div className="mb-4 bg-rose-500/10 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase">Erreurs au retour</span>
          <span className="text-lg font-extrabold text-rose-500">{returnErrorsPct}%</span>
        </div>
        <h4 className="text-xs font-bold text-muted-foreground uppercase mb-3" style={{ fontFamily: 'Montserrat, sans-serif' }}>Type de retour</h4>
        <div className="h-36">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={returnData} layout="vertical" barSize={20}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} unit="%" />
              <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
              <Tooltip
                contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '12px', fontSize: '12px' }}
                formatter={(val: number) => [`${val}%`, '']}
              />
              <Bar dataKey="value" radius={[0, 8, 8, 0]}>
                {returnData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        </div>
      </motion.div>

      {/* Serve+1 (cross-CSV) */}
      {data?.serve_plus_one && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
            <div className="flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Service +1 (Après le Service)</span>
            </div>
            <InfoPopup {...SECTION_INFO.service_plus_un} />
          </div>
          <div className="p-6">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-emerald-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-emerald-500">{data.serve_plus_one.net_approach_pct}%</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Montée au filet</p>
            </div>
            <div className="bg-cyan-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-cyan-500">{data.serve_plus_one.avg_speed_kmh} km/h</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Vitesse moy. après service</p>
            </div>
          </div>
          </div>
        </motion.div>
      )}

      {/* Enriched: Rally endings, Side, Warmup, Rally length */}
      {(() => {
        const enriched = analyticsData?.enriched?.[playerId];
        if (!enriched) return null;
        const warmup = enriched.warmup_filter;
        const side = enriched.side_performance;
        const endings = enriched.rally_endings;
        const rallyLen = enriched.rally_length;
        const hasAny = (warmup?.match_serves > 0) || (side?.deuce_rallies > 0) || (Object.keys(endings || {}).length > 0) || (rallyLen?.avg_exchanges > 0);
        if (!hasAny) return null;
        return (
          <>
            {/* Warmup filter + Side performance */}
            {(warmup?.match_serves > 0 || side?.deuce_rallies > 0) && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
                className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
                  <div className="flex items-center gap-2">
                    <Timer className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Phases & Côtés</span>
                  </div>
                  <InfoPopup {...SECTION_INFO.phases_cotes} />
                </div>
                <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {warmup?.match_serves > 0 && (
                    <>
                      <div className="bg-primary/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-primary">{warmup.match_serves}</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Services match</p>
                      </div>
                      <div className="bg-muted/50 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-muted-foreground">{warmup.warmup_serves}</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Services échauffement</p>
                      </div>
                    </>
                  )}
                  {side?.deuce_rallies > 0 && (
                    <>
                      <div className="bg-emerald-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-emerald-500">{side.deuce_rallies}</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Côté Deuce</p>
                      </div>
                      <div className="bg-orange-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-orange-500">{side.advantage_rallies}</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Côté Avantage</p>
                      </div>
                    </>
                  )}
                </div>
                </div>
              </motion.div>
            )}

            {/* Rally endings + Rally length */}
            {(Object.keys(endings || {}).length > 0 || rallyLen?.avg_exchanges > 0) && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}
                className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Structure des Rallies</span>
                  </div>
                  <InfoPopup {...SECTION_INFO.structure_rallies} />
                </div>
                <div className="p-6 space-y-4">
                {rallyLen?.avg_exchanges > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-cyan-500/10 rounded-xl p-3 text-center">
                      <p className="text-xl font-extrabold text-cyan-500">{rallyLen.avg_exchanges}</p>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase">Échanges / rally moy.</p>
                    </div>
                    <div className="bg-primary/10 rounded-xl p-3 text-center">
                      <p className="text-xl font-extrabold text-primary">{rallyLen.max_exchanges}</p>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase">Max échanges</p>
                    </div>
                    <div className="bg-orange-500/10 rounded-xl p-3 text-center">
                      <p className="text-xl font-extrabold text-orange-500">{rallyLen.short_pct}%</p>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase">Rallies courts (≤3)</p>
                    </div>
                    <div className="bg-emerald-500/10 rounded-xl p-3 text-center">
                      <p className="text-xl font-extrabold text-emerald-500">{rallyLen.long_pct}%</p>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase">Rallies longs (&gt;6)</p>
                    </div>
                  </div>
                )}
                {Object.keys(endings || {}).length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Fin de rally</p>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(endings).map(([reason, count]: [string, any]) => (
                        <span key={reason} className="bg-muted/50 rounded-lg px-3 py-1.5 text-xs font-semibold">
                          {reason}: <span className="text-primary">{count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                </div>
              </motion.div>
            )}
          </>
        );
      })()}
    </div>
  );
}
