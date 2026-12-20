import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, FileSpreadsheet, CheckCircle2, AlertCircle, Loader2, Trash2, ArrowRight, History, BarChart3, FolderOpen, RefreshCw } from 'lucide-react';
import axios from 'axios';
import { ParticleBurst } from '@/components/ParticleBurst';

interface MatchEntry {
  match_id: string;
  csv_count: number;
  computed: boolean;
}

const EXPECTED_CSV = [
  { name: 'players_frames', description: 'Positions joueurs par frame (x, y, speed)', required: true },
  { name: 'hits_events', description: 'Frappes detectees (stroke, player, speed)', required: true },
  { name: 'ball3d_xyz', description: 'Trajectoire 3D de la balle', required: false },
  { name: 'all_events', description: 'Tous les evenements du match', required: false },
  { name: 'rallies_selected', description: 'Rallies segmentes (debut, fin, duree)', required: false },
  { name: 'players_heatmap_cells', description: 'Cellules heatmap pre-calculees', required: false },
  { name: 'hits_rich', description: 'Frappes enrichies (swing, speed, contact)', required: false },
  { name: 'net_passes', description: 'Passages de filet (sender, receiver)', required: false },
  { name: 'player_hand', description: 'Main dominante par joueur', required: false },
  { name: 'players_stats', description: 'Stats joueurs (vitesse P98, sprints)', required: false },
  { name: 'serves_selected', description: 'Services selectionnes (phase, cote)', required: false },
];

interface UploadedFile {
  file: File;
  csvName: string;
  status: 'pending' | 'matched' | 'unknown';
}

export default function CsvUpload() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [matchId, setMatchId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchEntry[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [showBurst, setShowBurst] = useState(false);

  const fetchMatches = async () => {
    setLoadingMatches(true);
    try {
      const res = await axios.get('/api/matches');
      setMatches(res.data.matches || []);
    } catch {
      // silent
    } finally {
      setLoadingMatches(false);
    }
  };

  useEffect(() => { fetchMatches(); }, []);

  const matchFile = (filename: string): { csvName: string; status: 'matched' | 'unknown' } => {
    const lower = filename.toLowerCase().replace(/[\d]+\.csv$/, '.csv');
    for (const csv of EXPECTED_CSV) {
      if (csv.name === 'hits_rich') {
        if (lower.includes('hits') && !lower.includes('events') && !lower.includes('candidates') && !lower.includes('audio')) {
          return { csvName: csv.name, status: 'matched' };
        }
        continue;
      }
      if (csv.name === 'net_passes') {
        if (lower.includes('net') && lower.includes('pass')) {
          return { csvName: csv.name, status: 'matched' };
        }
        continue;
      }
      if (csv.name === 'player_hand') {
        if (lower.includes('player') && lower.includes('hand')) {
          return { csvName: csv.name, status: 'matched' };
        }
        continue;
      }
      if (csv.name === 'players_stats') {
        if (lower.includes('players') && lower.includes('stats')) {
          return { csvName: csv.name, status: 'matched' };
        }
        continue;
      }
      if (csv.name === 'serves_selected') {
        if (lower.includes('serves') && lower.includes('selected')) {
          return { csvName: csv.name, status: 'matched' };
        }
        continue;
      }
      const parts = csv.name.split('_');
      if (parts.every(p => lower.includes(p))) {
        return { csvName: csv.name, status: 'matched' };
      }
    }
    return { csvName: filename.replace(/\.csv$/i, ''), status: 'unknown' };
  };

  const addFiles = useCallback((newFiles: File[]) => {
    setError(null);
    setResult(null);
    const mapped = newFiles.map(f => {
      const { csvName, status } = matchFile(f.name);
      return { file: f, csvName, status } as UploadedFile;
    });
    setFiles(prev => {
      const existing = new Set(prev.map(f => f.csvName));
      const unique = mapped.filter(f => !existing.has(f.csvName));
      return [...prev, ...unique];
    });
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files).filter(f => f.name.endsWith('.csv'));
    addFiles(dropped);
  }, [addFiles]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selected = Array.from(e.target.files).filter(f => f.name.endsWith('.csv'));
      addFiles(selected);
      e.target.value = '';
    }
  };

  const handleFolderSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selected = Array.from(e.target.files).filter(f => f.name.endsWith('.csv'));
      addFiles(selected);
      e.target.value = '';
    }
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
    setResult(null);
  };

  const clearAll = () => {
    setFiles([]);
    setResult(null);
    setError(null);
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);
    setError(null);
    setResult(null);

    const id = matchId.trim() || `match-${Date.now()}`;

    const formData = new FormData();
    formData.append('match_id', id);
    files.forEach(f => {
      formData.append(f.csvName, f.file);
    });

    try {
      const res = await axios.post('/api/match/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(res.data);
      setShowBurst(true);
      setTimeout(() => setShowBurst(false), 1500);
      fetchMatches();
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const matchedCount = files.filter(f => f.status === 'matched').length;
  const requiredMatched = EXPECTED_CSV.filter(c => c.required).every(
    c => files.some(f => f.csvName === c.name)
  );

  return (
    <div className="min-h-screen bg-background text-foreground py-12">
      <ParticleBurst trigger={showBurst} />
      <div className="max-w-3xl mx-auto px-4 sm:px-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-8"
        >
          <h1 className="text-3xl font-extrabold tracking-tight mb-2">
            Spovio DataView
          </h1>
          <p className="text-muted-foreground">
            Importez vos fichiers CSV pour generer les analytics du match
          </p>
        </motion.div>

        {/* Match ID */}
        <div className="mb-6">
          <label className="block text-sm font-semibold mb-2">Match ID (optionnel)</label>
          <input
            type="text"
            value={matchId}
            onChange={e => setMatchId(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            placeholder="auto-genere si vide"
          />
        </div>

        {/* Expected CSV files reference */}
        <div className="mb-6 bg-card border border-border rounded-xl p-4">
          <h3 className="text-sm font-bold mb-3 uppercase tracking-wide text-muted-foreground">
            Fichiers attendus
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXPECTED_CSV.map(csv => {
              const isUploaded = files.some(f => f.csvName === csv.name);
              return (
                <div
                  key={csv.name}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm border ${
                    isUploaded
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
                      : 'bg-muted/30 border-border/50 text-muted-foreground'
                  }`}
                >
                  {isUploaded ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <span className="font-mono text-xs">{csv.name}</span>
                    {csv.required && !isUploaded && (
                      <span className="ml-1 text-[10px] text-orange-500 font-bold">REQUIS</span>
                    )}
                    <p className="text-[10px] text-muted-foreground/70 leading-tight">{csv.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Drop zone */}
        <div
          onDrop={handleDrop}
          onDragOver={e => e.preventDefault()}
          className="mb-4 border-2 border-dashed border-primary/30 rounded-2xl p-8 text-center hover:border-primary/60 transition-colors bg-primary/5 cursor-pointer"
          onClick={() => document.getElementById('csv-input')?.click()}
        >
          <Upload className="w-10 h-10 mx-auto mb-3 text-primary/60" />
          <p className="text-sm font-semibold mb-1">
            Glissez vos fichiers CSV ici
          </p>
          <p className="text-xs text-muted-foreground">
            ou cliquez pour selectionner des fichiers
          </p>
          <input
            id="csv-input"
            type="file"
            multiple
            accept=".csv"
            className="hidden"
            onChange={handleFileSelect}
          />
        </div>

        {/* Folder upload button */}
        <div className="mb-6 text-center">
          <button
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-card border border-border text-sm font-medium hover:bg-accent transition-colors"
          >
            <FolderOpen className="w-4 h-4" />
            Importer un dossier complet
          </button>
          <input
            ref={folderInputRef}
            type="file"
            className="hidden"
            onChange={handleFolderSelect}
            {...{ webkitdirectory: '', directory: '', multiple: true } as any}
          />
        </div>

        {/* Uploaded files list */}
        <AnimatePresence>
          {files.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-6 space-y-2"
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
                  {files.length} fichier{files.length > 1 ? 's' : ''} ({matchedCount} reconnu{matchedCount > 1 ? 's' : ''})
                </h3>
                <button
                  onClick={clearAll}
                  className="text-xs text-muted-foreground hover:text-destructive transition-colors"
                >
                  Tout effacer
                </button>
              </div>
              {files.map((f, i) => (
                <motion.div
                  key={f.csvName + i}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  className={`flex items-center justify-between px-4 py-2.5 rounded-xl border ${
                    f.status === 'matched'
                      ? 'bg-emerald-500/5 border-emerald-500/30'
                      : 'bg-orange-500/5 border-orange-500/30'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {f.status === 'matched' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-orange-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{f.file.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {f.status === 'matched' ? `→ ${f.csvName}` : 'Non reconnu'}
                        {' · '}
                        {(f.file.size / 1024).toFixed(0)} KB
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => removeFile(i)}
                    className="p-1.5 hover:bg-destructive/10 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
                  </button>
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Upload button */}
        <div className="flex gap-3">
          <button
            onClick={handleUpload}
            disabled={uploading || files.length === 0 || !requiredMatched}
            className={`flex-1 flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-sm transition-all ${
              uploading || files.length === 0 || !requiredMatched
                ? 'bg-muted text-muted-foreground cursor-not-allowed'
                : 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-lg shadow-primary/20'
            }`}
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Upload en cours...
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                Uploader & Calculer
              </>
            )}
          </button>
        </div>

        {!requiredMatched && files.length > 0 && (
          <p className="mt-2 text-xs text-orange-500 text-center">
            Les fichiers requis (players_frames, hits_events) doivent etre presents
          </p>
        )}

        {/* Error */}
        {error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-4 p-4 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-sm"
          >
            <AlertCircle className="w-4 h-4 inline mr-2" />
            {error}
          </motion.div>
        )}

        {/* Result */}
        {result && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-6 p-6 rounded-2xl bg-card border border-border"
          >
            <div className="flex items-center gap-2 mb-4">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              <h3 className="font-bold text-lg">Resultat</h3>
            </div>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="bg-muted/30 rounded-xl p-3 text-center">
                <p className="text-2xl font-extrabold text-primary">{result.files_saved?.length || 0}</p>
                <p className="text-xs text-muted-foreground">Fichiers sauvegardes</p>
              </div>
              <div className="bg-muted/30 rounded-xl p-3 text-center">
                <p className="text-2xl font-extrabold text-emerald-500">{result.players_detected || 0}</p>
                <p className="text-xs text-muted-foreground">Joueurs detectes</p>
              </div>
            </div>
            <div className="text-sm mb-4">
              <p><span className="font-semibold">Match ID:</span> {result.match_id}</p>
              <p><span className="font-semibold">Status:</span>{' '}
                <span className={result.status === 'ok' ? 'text-emerald-500' : 'text-orange-500'}>
                  {result.status}
                </span>
              </p>
              {result.files_saved && (
                <p className="mt-1 text-muted-foreground">
                  Fichiers: {result.files_saved.join(', ')}
                </p>
              )}
            </div>
            {result.status === 'ok' && result.players_detected >= 4 && (
              <button
                onClick={() => navigate(`/analytics/${result.match_id}`)}
                className="w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 text-white font-bold text-sm hover:bg-emerald-600 transition-colors shadow-lg shadow-emerald-500/20"
              >
                Voir les Analytics
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </motion.div>
        )}

        {/* Match History */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="mt-12 mb-8"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-extrabold tracking-tight">Historique des matchs</h2>
            </div>
            <button
              onClick={fetchMatches}
              disabled={loadingMatches}
              className="p-2 rounded-lg hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
              aria-label="Rafraichir"
            >
              <RefreshCw className={`w-4 h-4 ${loadingMatches ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {matches.length === 0 && !loadingMatches && (
            <div className="text-center py-8 text-muted-foreground text-sm">
              Aucun match analyse pour le moment
            </div>
          )}

          {loadingMatches && matches.length === 0 && (
            <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Chargement...
            </div>
          )}

          <div className="space-y-2">
            {matches.map((m) => (
              <motion.div
                key={m.match_id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center justify-between px-4 py-3 rounded-xl bg-card border border-border hover:border-primary/40 transition-all group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{m.match_id}</p>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <FolderOpen className="w-3 h-3" />
                      <span>{m.csv_count} fichier{m.csv_count > 1 ? 's' : ''} CSV</span>
                      {m.computed && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 text-[10px] font-bold">
                          EN CACHE
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => navigate(`/analytics/${m.match_id}`)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary/10 text-primary text-xs font-bold hover:bg-primary hover:text-primary-foreground transition-all opacity-80 group-hover:opacity-100"
                >
                  Voir Analytics
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
