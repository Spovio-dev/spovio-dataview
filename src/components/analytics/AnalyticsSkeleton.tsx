import { motion } from 'framer-motion';

function Pulse({ className }: { className?: string }) {
  return (
    <motion.div
      className={`bg-muted rounded-lg ${className}`}
      animate={{ opacity: [0.4, 0.7, 0.4] }}
      transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
    />
  );
}

function SkeletonCard({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4 }}
      className="bg-card border border-border rounded-2xl p-6 shadow-lg space-y-4"
    >
      {children}
    </motion.div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div className="min-h-screen bg-background text-foreground pt-32 sm:pt-28 pb-12">
      {/* Header skeleton */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex items-center gap-3 mb-3">
            <Pulse className="w-8 h-8 rounded-full" />
            <Pulse className="h-6 w-64" />
          </div>
          <div className="flex gap-2">
            {Array.from({ length: 7 }).map((_, i) => (
              <Pulse key={i} className="h-10 w-16 rounded-xl" />
            ))}
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        {/* Player selector skeleton */}
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.1, duration: 0.3 }}
              className="bg-card border border-border rounded-2xl p-4 min-w-[200px] space-y-3"
            >
              <div className="flex items-center gap-2">
                <Pulse className="w-5 h-5 rounded-full" />
                <Pulse className="h-4 w-24" />
              </div>
              <div className="flex gap-4">
                <Pulse className="h-5 w-12" />
                <Pulse className="h-5 w-12" />
                <Pulse className="h-5 w-12" />
              </div>
              <Pulse className="h-2 w-full rounded-full" />
            </motion.div>
          ))}
        </div>

        {/* Content skeleton — mimics a typical tab with heatmap + stats */}
        <SkeletonCard delay={0.2}>
          <div className="flex items-center gap-2">
            <Pulse className="w-5 h-5 rounded" />
            <Pulse className="h-5 w-48" />
          </div>
          <Pulse className="h-64 w-full rounded-xl" />
          <div className="flex gap-4 justify-center">
            <Pulse className="h-4 w-20" />
            <Pulse className="h-4 w-20" />
            <Pulse className="h-4 w-20" />
          </div>
        </SkeletonCard>

        <div className="grid grid-cols-2 gap-4">
          <SkeletonCard delay={0.3}>
            <Pulse className="h-4 w-32" />
            <Pulse className="h-20 w-full rounded-xl" />
          </SkeletonCard>
          <SkeletonCard delay={0.35}>
            <Pulse className="h-4 w-32" />
            <Pulse className="h-20 w-full rounded-xl" />
          </SkeletonCard>
        </div>

        <SkeletonCard delay={0.4}>
          <div className="flex items-center gap-2">
            <Pulse className="w-5 h-5 rounded" />
            <Pulse className="h-5 w-40" />
          </div>
          <Pulse className="h-48 w-full rounded-xl" />
        </SkeletonCard>
      </main>
    </div>
  );
}
