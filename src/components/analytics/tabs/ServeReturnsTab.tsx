import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Crosshair, Gauge, ArrowUpRight, RotateCw, Target, Shield } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { MetricCard } from '../MetricCard';

interface ServeReturnsTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function ServeReturnsTab({ player, analyticsData }: ServeReturnsTabProps) {
  const playerId = player.playerId || `J${player.id}`;
  const data = analyticsData?.serve_returns?.[playerId];

  const {
    serveCount, avgServeSpeed, maxServeSpeed, serveWinnersPct,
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
        serveAiming: srv.aiming ?? { t_pct: 33, body_pct: 34, wall_pct: 33 },
        returnCount: ret.total ?? 0,
        returnErrorsPct: ret.errors_pct ?? 0,
        returnTypes: ret.types ?? { flat_pct: 50, short_lob_pct: 30, long_lob_pct: 20 },
      };
    }
    return {
      serveCount: 12,
      avgServeSpeed: 48,
      maxServeSpeed: 65,
      serveWinnersPct: 15,
      serveAiming: { t_pct: 40, body_pct: 35, wall_pct: 25 },
      returnCount: 16,
      returnErrorsPct: 18,
      returnTypes: { flat_pct: 45, short_lob_pct: 30, long_lob_pct: 25 },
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
      {/* Serve Overview Cards */}
      <div className="grid grid-cols-2 gap-4">
        <MetricCard
          icon={<Crosshair className="w-4 h-4 text-primary" />}
          label="Services"
          value={`${serveCount}`}
          subValue="Total services effectués"
          badge={{ text: `${serveWinnersPct}% winners`, trend: 'trophy' }}
          color="primary"
        />
        <MetricCard
          icon={<Gauge className="w-4 h-4 text-emerald-500" />}
          label="Vitesse Moy. Service"
          value={`${avgServeSpeed} km/h`}
          subValue="Vitesse de sortie moyenne"
          badge={{ text: `Max: ${maxServeSpeed} km/h`, trend: 'up' }}
          color="emerald"
        />
      </div>

      {/* Serve Aiming */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="bg-card/80 backdrop-blur-md border border-border/80 rounded-2xl p-5"
      >
        <div className="flex items-center gap-2 mb-4">
          <Target className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Direction du Service
          </h3>
        </div>
        <div className="flex items-center gap-6">
          <div className="w-40 h-40 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={aimingData}
                  cx="50%"
                  cy="50%"
                  innerRadius={35}
                  outerRadius={60}
                  paddingAngle={3}
                  dataKey="value"
                  stroke="none"
                >
                  {aimingData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '12px', fontSize: '12px' }}
                  formatter={(val: number) => [`${val}%`, '']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex-1 space-y-3">
            {aimingData.map((d) => (
              <div key={d.name}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground font-medium">{d.name}</span>
                  <span className="font-bold">{d.value}%</span>
                </div>
                <div className="h-2 bg-muted/50 rounded-full overflow-hidden">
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

      {/* Serve Effectiveness */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="bg-card/80 backdrop-blur-md border border-border/80 rounded-2xl p-5"
      >
        <div className="flex items-center gap-2 mb-4">
          <ArrowUpRight className="w-4 h-4 text-emerald-500" />
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Efficacité du Service
          </h3>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-primary/10 rounded-xl p-4 text-center">
            <p className="text-2xl font-extrabold text-primary">{serveCount}</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Total Services</p>
          </div>
          <div className="bg-emerald-500/10 rounded-xl p-4 text-center">
            <p className="text-2xl font-extrabold text-emerald-500">{serveWinnersPct}%</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Aces / Winners</p>
          </div>
          <div className="bg-cyan-500/10 rounded-xl p-4 text-center">
            <p className="text-2xl font-extrabold text-cyan-500">{avgServeSpeed}</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">km/h moy.</p>
          </div>
        </div>
      </motion.div>

      {/* Returns */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-card/80 backdrop-blur-md border border-border/80 rounded-2xl p-5"
      >
        <div className="flex items-center gap-2 mb-4">
          <RotateCw className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Retours de Service
          </h3>
        </div>
        <div className="mb-4 bg-rose-500/10 rounded-xl p-3 flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase">Erreurs au retour</span>
          <span className="text-lg font-extrabold text-rose-500">{returnErrorsPct}%</span>
        </div>
        <h4 className="text-xs font-bold text-muted-foreground uppercase mb-3">Type de retour</h4>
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
        <div className="mt-3 grid grid-cols-3 gap-2">
          {returnData.map((d) => (
            <div key={d.name} className="rounded-xl p-2 text-center" style={{ backgroundColor: `${d.color}15` }}>
              <p className="text-lg font-extrabold" style={{ color: d.color }}>{d.value}%</p>
              <p className="text-[10px] text-muted-foreground font-semibold">{d.name}</p>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
