import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { TrendingUp, TrendingDown, Target, Shield, Zap, AlertTriangle } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { MetricCard } from '../MetricCard';

interface ContributionTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function ContributionTab({ player, analyticsData }: ContributionTabProps) {
  const playerId = player.playerId || `J${player.id}`;
  const data = analyticsData?.contribution?.[playerId];

  const { positive, negative, howWin, howLose, ralliesPlayed } = useMemo(() => {
    if (data) {
      const win = data.how_you_win || {};
      const lose = data.how_you_lose || {};
      return {
        positive: data.positive_pct ?? 0,
        negative: data.negative_pct ?? 0,
        howWin: {
          winners: win.winners_pct ?? 0,
          opponentErrors: win.opponent_errors_pct ?? 0,
        },
        howLose: {
          netErrors: lose.net_errors_pct ?? 0,
          wallErrors: lose.wall_errors_pct ?? 0,
          opponentWinners: lose.opponent_winners_pct ?? 0,
        },
        ralliesPlayed: data.points_played ?? 0,
      };
    }
    return {
      positive: 58,
      negative: 42,
      howWin: { winners: 25, opponentErrors: 33 },
      howLose: { netErrors: 15, wallErrors: 12, opponentWinners: 15 },
      ralliesPlayed: 46,
    };
  }, [data]);

  const contributionData = [
    { name: 'Positive', value: positive, color: '#10B981' },
    { name: 'Négative', value: negative, color: '#EF4444' },
  ];

  const howWinData = [
    { name: 'Winners', value: howWin.winners, color: '#10B981' },
    { name: 'Err. Adversaire', value: howWin.opponentErrors, color: '#06B6D4' },
  ];

  const howLoseData = [
    { name: 'Err. Filet', value: howLose.netErrors, color: '#EF4444' },
    { name: 'Err. Mur (Out)', value: howLose.wallErrors, color: '#F97316' },
    { name: 'Winners Adv.', value: howLose.opponentWinners, color: '#8B5CF6' },
  ];

  return (
    <div className="space-y-6">
      {/* Main Contribution */}
      <div className="grid grid-cols-2 gap-4">
        <MetricCard
          icon={<TrendingUp className="w-4 h-4 text-emerald-500" />}
          label="Contribution Positive"
          value={`${positive}%`}
          subValue="Points gagnés grâce au joueur"
          badge={{ text: `${ralliesPlayed} rallies`, trend: 'check' }}
          color="emerald"
        />
        <MetricCard
          icon={<TrendingDown className="w-4 h-4 text-rose-500" />}
          label="Contribution Négative"
          value={`${negative}%`}
          subValue="Points perdus par le joueur"
          color="purple"
        />
      </div>

      {/* Contribution Pie */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-card/80 backdrop-blur-md border border-border/80 rounded-2xl p-5"
      >
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground mb-4">
          Répartition de la Contribution
        </h3>
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={contributionData}
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={80}
                paddingAngle={4}
                dataKey="value"
                stroke="none"
              >
                {contributionData.map((entry, i) => (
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
        <div className="flex justify-center gap-6 mt-2">
          {contributionData.map((d) => (
            <div key={d.name} className="flex items-center gap-2 text-xs">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: d.color }} />
              <span className="text-muted-foreground">{d.name}</span>
              <span className="font-bold">{d.value}%</span>
            </div>
          ))}
        </div>
      </motion.div>

      {/* How You Win */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="bg-card/80 backdrop-blur-md border border-border/80 rounded-2xl p-5"
      >
        <div className="flex items-center gap-2 mb-4">
          <Target className="w-4 h-4 text-emerald-500" />
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Comment vous gagnez les points
          </h3>
        </div>
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={howWinData} layout="vertical" barSize={24}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} unit="%" />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
              <Tooltip
                contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '12px', fontSize: '12px' }}
                formatter={(val: number) => [`${val}%`, '']}
              />
              <Bar dataKey="value" radius={[0, 8, 8, 0]}>
                {howWinData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="bg-emerald-500/10 rounded-xl p-3 text-center">
            <p className="text-xl font-extrabold text-emerald-500">{howWin.winners}%</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase">Winners</p>
          </div>
          <div className="bg-cyan-500/10 rounded-xl p-3 text-center">
            <p className="text-xl font-extrabold text-cyan-500">{howWin.opponentErrors}%</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase">Err. Adversaire</p>
          </div>
        </div>
      </motion.div>

      {/* How You Lose */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-card/80 backdrop-blur-md border border-border/80 rounded-2xl p-5"
      >
        <div className="flex items-center gap-2 mb-4">
          <AlertTriangle className="w-4 h-4 text-rose-500" />
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Comment vous perdez les points
          </h3>
        </div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={howLoseData} layout="vertical" barSize={24}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} unit="%" />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
              <Tooltip
                contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '12px', fontSize: '12px' }}
                formatter={(val: number) => [`${val}%`, '']}
              />
              <Bar dataKey="value" radius={[0, 8, 8, 0]}>
                {howLoseData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="bg-rose-500/10 rounded-xl p-3 text-center">
            <p className="text-lg font-extrabold text-rose-500">{howLose.netErrors}%</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase">Err. Filet</p>
          </div>
          <div className="bg-orange-500/10 rounded-xl p-3 text-center">
            <p className="text-lg font-extrabold text-orange-500">{howLose.wallErrors}%</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase">Err. Mur</p>
          </div>
          <div className="bg-purple-500/10 rounded-xl p-3 text-center">
            <p className="text-lg font-extrabold text-purple-500">{howLose.opponentWinners}%</p>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase">Winners Adv.</p>
          </div>
        </div>
      </motion.div>

      {/* Net Approach (cross-CSV) */}
      {data?.net_approach && data.net_approach.total > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="bg-card/80 backdrop-blur-md border border-border/80 rounded-2xl p-5"
        >
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
              Montées au Filet
            </h3>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-primary/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-primary">{data.net_approach.total}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Montées</p>
            </div>
            <div className="bg-emerald-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-emerald-500">{data.net_approach.wins}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Gagnées</p>
            </div>
            <div className={`rounded-xl p-4 text-center ${data.net_approach.win_pct >= 50 ? 'bg-emerald-500/10' : 'bg-amber-500/10'}`}>
              <p className={`text-2xl font-extrabold ${data.net_approach.win_pct >= 50 ? 'text-emerald-500' : 'text-amber-500'}`}>{data.net_approach.win_pct}%</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Taux</p>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
