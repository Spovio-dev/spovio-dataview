import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Info, BookOpen, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface InfoPopupProps {
  title: string;
  paragraphs: string[];
  variant?: 'banner' | 'inline';
}

export function InfoPopup({ title, paragraphs, variant = 'banner' }: InfoPopupProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  return (
    <>
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
        className={`rounded-full p-0.5 transition-all cursor-pointer ${
          variant === 'banner'
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground'
        }`}
        aria-label={`Info: ${title}`}
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/30 p-4"
              onClick={() => setOpen(false)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-[calc(100vw-2rem)] sm:max-w-sm bg-card border border-border rounded-xl shadow-2xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Détails</span>
                  </div>
                  <button
                    onClick={() => setOpen(false)}
                    className="rounded-full p-0.5 bg-white/20 hover:bg-white/30 text-white transition-all cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
                  <h4 className="text-sm font-bold text-foreground">{title}</h4>
                  {paragraphs.map((p, i) => (
                    <p key={i} className="text-xs leading-relaxed text-muted-foreground">{p}</p>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
