import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload, FileSpreadsheet, CheckCircle2, AlertCircle, Loader2, Trash2, ArrowRight, History, BarChart3, FolderOpen, RefreshCw, KeyRound } from 'lucide-react';
import { ParticleBurst } from '@/components/ParticleBurst';
import { matchService, uploadToken, apiError } from '@/lib/api';
import type { UploadResult } from '@/types/analytics';

/** Same rule as the backend (app.py — MATCH_ID_RE). */
const MATCH_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/** Order and naming rules mirror backend/spovio_metrics/loader.py (CSV_KEYS, _filename_matches). */
const EXPECTED_CSV = [
  { name: 'players_frames', description: 'Positions joueurs par frame (x, y, vitesse)', required: true },
  { name: 'hits_events', description: 'Frappes détectées (coup, joueur, vitesse)', required: true },
  { name: 'ball3d_xyz', description: 'Trajectoire 3D de la balle', required: false },
  { name: 'all_events', description: 'Tous les événements du match (rebonds, vitres, filet)', required: false },
  { name: 'rallies_selected', description: 'Rallies segmentés (début, fin, durée)', required: false },
  { name: 'players_heatmap_cells', description: 'Cellules heatmap pré-calculées', required: false },
  { name: 'hits_rich', description: 'Frappes enrichies (swing, vitesse, contact)', required: false },
  { name: 'net_passes', description: 'Passages de filet (émetteur, receveur)', required: false },
  { name: 'player_hand', description: 'Main dominante par joueur', required: false },
  { name: 'players_stats', description: 'Stats joueurs (vitesse P98, sprints)', required: false },
  { name: 'serves_selected', description: 'Services sélectionnés (phase, côté)', required: false },
  { name: 'serves_all', description: 'Tous les services détectés', required: false },
];

const REQUIRED = EXPECTED_CSV.filter((c) => c.required).map((c) => c.name);

/** Client-side hint only: the server makes the final call (file name, then columns). */
function guessCsvType(filename: string): string | null {
  const low = filename.toLowerCase().replace(/[\s()]/g, '').replace(/\d+\.csv$/, '.csv');
  const rules: Record<string, (s: string) => boolean> = {
    hits_rich: (s) => s.includes('hits') && !s.includes('events') && !s.includes('candidates') && !s.includes('audio'),
    serves_selected: (s) => s.includes('serves') && s.includes('selected'),
    serves_all: (s) => s.includes('serves') && (s.includes('all') || s.includes('fused')),
    net_passes: (s) => s.includes('net') && s.includes('pass'),
    player_hand: (s) => s.includes('player') && s.includes('hand'),
    players_stats: (s) => s.includes('players') && s.includes('stats'),
  };
  for (const { name } of EXPECTED_CSV) {
    const rule = rules[name] ?? ((s: string) => name.split('_').every((part) => s.includes(part)));
    if (rule(low)) return name;
  }
  return null;
}

const isCsv = (f: File) => f.name.toLowerCase().endsWith('.csv');

interface SelectedFile {
  file: File;
  guess: string | null;
}

interface UploadErrorState {
  message: string;
  code?: string;
  status?: number;
}

export default function CsvUpload() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [files, setFiles] = useState<SelectedFile[]>([]);
  const [matchId, setMatchId] = useState('');
  const [token, setToken] = useState(uploadToken.get);
  const [showToken, setShowToken] = useState(() => !!uploadToken.get());
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState<UploadErrorState | null>(null);
  const [showBurst, setShowBurst] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const matchesQuery = useQuery({ queryKey: ['matches'], queryFn: matchService.list });
  const matches = matchesQuery.data ?? [];

  // `webkitdirectory` is not in React's input typings
  useEffect(() => {
    folderInputRef.current?.setAttribute('webkitdirectory', '');
  }, []);

  const trimmedId = matchId.trim();
  const matchIdError = trimmedId && !MATCH_ID_RE.test(trimmedId)
    ? 'Lettres, chiffres, « - » et « _ » uniquement (64 caractères max, sans espace).'
    : null;

  const addFiles = useCallback((newFiles: File[]) => {
    setError(null);
    setResult(null);
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.file.name}:${f.file.size}`));
      const added = newFiles
        .filter(isCsv)
        .filter((f) => !seen.has(`${f.name}:${f.size}`))
        .map((file) => ({ file, guess: guessCsvType(file.name) }));
      return [...prev, ...added];
    });
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    addFiles(Array.from(e.dataTransfer.files));
  }, [addFiles]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addFiles(Array.from(e.target.files));
    e.target.value = '';
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setResult(null);
  };

  const clearAll = () => {
    setFiles([]);
    setResult(null);
    setError(null);
  };

  const handleUpload = async (overwrite = false) => {
    if (files.length === 0 || matchIdError) return;
    setUploading(true);
    setError(null);
    setResult(null);
    uploadToken.set(token.trim());

    try {
      const res = await matchService.upload(files.map((f) => f.file), {
        matchId: trimmedId || undefined,
        overwrite,
        token: token.trim() || undefined,
      });
      setResult(res);
      if (res.status === 'ok') {
        setShowBurst(true);
        setTimeout(() => setShowBurst(false), 1500);
      }
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      queryClient.removeQueries({ queryKey: ['match-analytics', res.match_id] });
      queryClient.removeQueries({ queryKey: ['match-video', res.match_id] });
    } catch (err) {
      const info = apiError(err, "L'upload a échoué");
      if (info.status === 401) setShowToken(true);
      setError(info);
    } finally {
      setUploading(false);
    }
  };

  const guessedTypes = new Set(files.map((f) => f.guess).filter(Boolean));
  const recognizedCount = files.filter((f) => f.guess).length;
  const requiredGuessed = REQUIRED.every((name) => guessedTypes.has(name));
  // The browser only reads file names; the server also reads the columns of
  // the files whose name says nothing (e.g. hit_candidates_all -> hits_events)
  const hasUnrecognized = recognizedCount < files.length;
  const canUpload = !uploading && files.length > 0 && !matchIdError;
  const missingRequired = result?.missing_required ?? [];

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
            Importez vos fichiers CSV pour générer les analytics du match
          </p>
        </motion.div>

        {/* Match ID */}
        <div className="mb-6">
          <label htmlFor="match-id" className="block text-sm font-semibold mb-2">Match ID (optionnel)</label>
          <input
            id="match-id"
            type="text"
            value={matchId}
            onChange={(e) => setMatchId(e.target.value)}
            aria-invalid={!!matchIdError}
            className={`w-full px-4 py-2.5 rounded-xl bg-card border text-foreground focus:outline-none focus:ring-2 ${
              matchIdError ? 'border-destructive focus:ring-destructive/40' : 'border-border focus:ring-primary/50'
            }`}
            placeholder="généré automatiquement si vide"
          />
          {matchIdError && <p className="mt-1 text-xs text-destructive">{matchIdError}</p>}
        </div>

        {/* Upload key (only needed when the server sets SPOVIO_UPLOAD_TOKEN) */}
        {showToken ? (
          <div className="mb-6">
            <label htmlFor="upload-token" className="block text-sm font-semibold mb-2">Clé d'upload</label>
            <input
              id="upload-token"
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
              placeholder="fournie par l'administrateur du serveur"
            />
            <p className="mt-1 text-xs text-muted-foreground">Conservée uniquement pour cet onglet du navigateur.</p>
          </div>
        ) : (
          <div className="mb-6 -mt-3">
            <button
              type="button"
              onClick={() => setShowToken(true)}
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Le serveur demande une clé d'upload ?
            </button>
          </div>
        )}

        {/* Expected CSV files reference */}
        <div className="mb-6 bg-card border border-border rounded-xl p-4">
          <h3 className="text-sm font-bold mb-1 uppercase tracking-wide text-muted-foreground">
            Fichiers attendus
          </h3>
          <p className="text-xs text-muted-foreground mb-3">
            Le serveur reconnaît chaque fichier par son nom puis par ses colonnes.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXPECTED_CSV.map((csv) => {
              const isPresent = guessedTypes.has(csv.name);
              return (
                <div
                  key={csv.name}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm border ${
                    isPresent
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
                      : 'bg-muted/30 border-border/50 text-muted-foreground'
                  }`}
                >
                  {isPresent ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <span className="font-mono text-xs">{csv.name}</span>
                    {csv.required && !isPresent && (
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
          role="button"
          tabIndex={0}
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click(); }}
          className="mb-4 border-2 border-dashed border-primary/30 rounded-2xl p-8 text-center hover:border-primary/60 transition-colors bg-primary/5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50"
        >
          <Upload className="w-10 h-10 mx-auto mb-3 text-primary/60" />
          <p className="text-sm font-semibold mb-1">
            Glissez vos fichiers CSV ici
          </p>
          <p className="text-xs text-muted-foreground">
            ou cliquez pour sélectionner des fichiers
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".csv"
            className="hidden"
            onChange={handleInputChange}
          />
        </div>

        {/* Folder upload button */}
        <div className="mb-6 text-center">
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-card border border-border text-sm font-medium hover:bg-accent transition-colors"
          >
            <FolderOpen className="w-4 h-4" />
            Importer un dossier complet
          </button>
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleInputChange}
          />
        </div>

        {/* Selected files list */}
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
                  {files.length} fichier{files.length > 1 ? 's' : ''} ({recognizedCount} reconnu{recognizedCount > 1 ? 's' : ''} par leur nom)
                </h3>
                <button
                  type="button"
                  onClick={clearAll}
                  className="text-xs text-muted-foreground hover:text-destructive transition-colors"
                >
                  Tout effacer
                </button>
              </div>
              {files.map((f, i) => (
                <motion.div
                  key={`${f.file.name}:${f.file.size}`}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  className={`flex items-center justify-between px-4 py-2.5 rounded-xl border ${
                    f.guess ? 'bg-emerald-500/5 border-emerald-500/30' : 'bg-orange-500/5 border-orange-500/30'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {f.guess ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-orange-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{f.file.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {f.guess ? `→ ${f.guess}` : 'Nom non reconnu (le serveur analysera les colonnes)'}
                        {' · '}
                        {(f.file.size / 1024).toFixed(0)} Ko
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(i)}
                    aria-label={`Retirer ${f.file.name}`}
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
        <button
          type="button"
          onClick={() => handleUpload(false)}
          disabled={!canUpload}
          className={`w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-sm transition-all ${
            canUpload
              ? 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-lg shadow-primary/20'
              : 'bg-muted text-muted-foreground cursor-not-allowed'
          }`}
        >
          {uploading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Upload et calcul en cours...
            </>
          ) : (
            <>
              <Upload className="w-4 h-4" />
              Uploader & Calculer
            </>
          )}
        </button>

        {!requiredGuessed && files.length > 0 && (
          hasUnrecognized ? (
            <p className="mt-2 text-xs text-muted-foreground text-center">
              {REQUIRED.filter((name) => !guessedTypes.has(name)).join(' et ')} non reconnu(s) par le nom :
              le serveur les cherchera dans les colonnes des autres fichiers.
            </p>
          ) : (
            <p className="mt-2 text-xs text-orange-500 text-center">
              players_frames et hits_events sont requis : vérifiez qu'ils font partie de la sélection.
            </p>
          )
        )}

        {/* Error */}
        {error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-4 p-4 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-sm space-y-3"
          >
            <p>
              <AlertCircle className="w-4 h-4 inline mr-2" />
              {error.message}
            </p>
            {error.code === 'match_exists' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleUpload(true)}
                  disabled={uploading}
                  className="px-4 py-2 rounded-lg bg-destructive text-destructive-foreground text-xs font-bold hover:bg-destructive/90 transition-colors"
                >
                  Remplacer le match existant
                </button>
                <button
                  type="button"
                  onClick={() => { setMatchId(''); setError(null); }}
                  className="px-4 py-2 rounded-lg bg-card border border-border text-foreground text-xs font-bold hover:bg-accent transition-colors"
                >
                  Utiliser un nouvel identifiant
                </button>
              </div>
            )}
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
              {result.status === 'ok' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              ) : (
                <AlertCircle className="w-5 h-5 text-orange-500" />
              )}
              <h3 className="font-bold text-lg">Résultat</h3>
            </div>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="bg-muted/30 rounded-xl p-3 text-center">
                <p className="text-2xl font-extrabold text-primary">{result.files_saved.length}</p>
                <p className="text-xs text-muted-foreground">Fichiers sauvegardés</p>
              </div>
              <div className="bg-muted/30 rounded-xl p-3 text-center">
                <p className="text-2xl font-extrabold text-emerald-500">{result.players_detected}</p>
                <p className="text-xs text-muted-foreground">Joueurs détectés</p>
              </div>
            </div>
            <div className="text-sm mb-4 space-y-1">
              <p><span className="font-semibold">Match ID :</span> {result.match_id}</p>
              <p>
                <span className="font-semibold">Statut :</span>{' '}
                <span className={result.status === 'ok' ? 'text-emerald-500' : 'text-orange-500'}>
                  {result.status}
                </span>
              </p>
              {missingRequired.length > 0 && (
                <p className="text-orange-500">Fichiers requis manquants : {missingRequired.join(', ')}</p>
              )}
              {result.files_rejected.length > 0 && (
                <p className="text-muted-foreground">Ignorés (pas des CSV) : {result.files_rejected.join(', ')}</p>
              )}
            </div>
            <div className="mb-4 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {Object.entries(result.detected).map(([type, file]) => (
                <div key={type} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-muted/30 text-xs">
                  <span className="font-mono">{type}</span>
                  <span className={`truncate ${file ? 'text-emerald-600' : 'text-muted-foreground/60'}`}>{file ?? '—'}</span>
                </div>
              ))}
            </div>
            {result.status === 'ok' && result.players_detected > 0 && (
              <button
                type="button"
                onClick={() => navigate(`/analytics/${encodeURIComponent(result.match_id)}`)}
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
              type="button"
              onClick={() => matchesQuery.refetch()}
              disabled={matchesQuery.isFetching}
              className="p-2 rounded-lg hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
              aria-label="Rafraîchir"
            >
              <RefreshCw className={`w-4 h-4 ${matchesQuery.isFetching ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {matchesQuery.isError && (
            <div className="text-center py-8 text-destructive text-sm">
              Impossible de joindre le serveur d'analyse.
            </div>
          )}

          {!matchesQuery.isError && matches.length === 0 && !matchesQuery.isPending && (
            <div className="text-center py-8 text-muted-foreground text-sm">
              Aucun match analysé pour le moment
            </div>
          )}

          {matchesQuery.isPending && (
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
                  type="button"
                  onClick={() => navigate(`/analytics/${encodeURIComponent(m.match_id)}`)}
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
