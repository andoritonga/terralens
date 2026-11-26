import React, { useEffect, useRef, useState } from 'react';
import { CanvasTopology } from './components/CanvasTopology';
import { DrawioStudio } from './components/DrawioStudio';
import {
  ArchiveIcon,
  CloseIcon,
  FolderIcon,
  GcpBrandPrism,
  MoonIcon,
  SecurityIcon,
  SunIcon,
  TrashIcon,
  UploadCloudIcon,
} from './components/GcpIcons';
import { HandoverXRayPanel } from './components/HandoverXRayPanel';
import { NodeInspectorDrawer } from './components/NodeInspectorDrawer';
import { PrintHandoverSheet, ReportExporter } from './components/ReportExporter';
import { ScaffolderStudio } from './components/ScaffolderStudio';
import { VirtualFileMap, WorkspaceAnalysisResult } from './engine/types';
import { Lang, TRANSLATIONS } from './i18n/translations';
import { HANDOVER_SAMPLES } from './samples/handoverSamples';
import { ingestDataTransfer, ingestFileList } from './utils/fileIngestion';
import { analyzeWorkspaceAsync } from './utils/workerClient';

type StudioMode = 'handover' | 'scaffolder' | 'drawio';

function isDrawioFilename(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith('.drawio') || lower.endsWith('.drawio.xml') || lower.endsWith('.drawio.svg');
}

export default function App() {
  const [lang, setLang] = useState<Lang>('id');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [mode, setMode] = useState<StudioMode>('handover');
  const [droppedDrawioFile, setDroppedDrawioFile] = useState<{
    name: string;
    content: string;
    version: number;
  } | null>(null);

  const [files, setFiles] = useState<VirtualFileMap>(() => HANDOVER_SAMPLES[0].files);
  const [workspaceLabel, setWorkspaceLabel] = useState<string>(HANDOVER_SAMPLES[0].badge);
  const [selectedRoot, setSelectedRoot] = useState<string | undefined>(undefined);
  const [ignoredFilesCount, setIgnoredFilesCount] = useState<number>(0);
  const [analysis, setAnalysis] = useState<WorkspaceAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const canvasCaptureRef = useRef<HTMLDivElement>(null);

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // R-32: Escape closes Floating Inspector or error alert
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedNodeId) setSelectedNodeId(null);
        else if (ingestError) setIngestError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNodeId, ingestError]);

  useEffect(() => {
    if (Object.keys(files).length === 0) {
      setAnalysis(null);
      setIsAnalyzing(false);
      return;
    }
    let cancelled = false;
    setIsAnalyzing(true);
    analyzeWorkspaceAsync(files, { selectedRoot, ignoredFilesCount })
      .then((res) => {
        if (cancelled) return;
        setAnalysis(res);
        setSelectedNodeId(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setIngestError(
          err instanceof Error ? err.message : 'Failed to parse Terraform workspace.',
        );
      })
      .finally(() => {
        if (!cancelled) setIsAnalyzing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [files, selectedRoot, ignoredFilesCount]);

  const loadSample = (sampleId: string) => {
    const found = HANDOVER_SAMPLES.find((s) => s.id === sampleId);
    if (!found) return;
    setIngestError(null);
    setIgnoredFilesCount(0);
    setSelectedRoot(undefined);
    setWorkspaceLabel(found.badge);
    setFiles(found.files);
    setMode('handover');
  };

  const wipeMemory = () => {
    setFiles({});
    setAnalysis(null);
    setSelectedNodeId(null);
    setSelectedRoot(undefined);
    setIgnoredFilesCount(0);
    setIngestError(null);
    setWorkspaceLabel('Empty');
  };

  const handleIngested = (res: {
    files: VirtualFileMap;
    ignoredFilesCount: number;
    truncatedReason?: string;
    label: string;
  }) => {
    if (Object.keys(res.files).length === 0) {
      setIngestError(
        lang === 'id'
          ? 'Tidak ditemukan file .tf atau .tfvars pada pilihan Anda. Pilih folder proyek Terraform atau muat contoh bawaan.'
          : 'No .tf or .tfvars files found in your selection. Pick a Terraform folder or load a sample repo.',
      );
      return;
    }
    setIngestError(res.truncatedReason ?? null);
    setIgnoredFilesCount(res.ignoredFilesCount);
    setSelectedRoot(undefined);
    setWorkspaceLabel(res.label);
    setFiles(res.files);
    setMode('handover');
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (!e.dataTransfer) return;

    const rawFiles = Array.from(e.dataTransfer.files ?? []);
    if (rawFiles.length === 1 && isDrawioFilename(rawFiles[0].name)) {
      const content = await rawFiles[0].text();
      setDroppedDrawioFile((prev) => ({
        name: rawFiles[0].name,
        content,
        version: (prev?.version ?? 0) + 1,
      }));
      setIngestError(null);
      setMode('drawio');
      return;
    }

    try {
      const res = await ingestDataTransfer(e.dataTransfer);
      handleIngested(res);
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'Failed to read dropped files.');
    }
  };

  return (
    <div
      className="flex h-screen w-full max-w-full flex-col overflow-x-hidden overflow-y-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Hidden File Inputs */}
      <input
        ref={folderInputRef}
        type="file"
        className="hidden"
        aria-label={t.uploadFolder}
        // @ts-expect-error webkitdirectory is supported in Chromium/Firefox/Safari
        webkitdirectory=""
        multiple
        onChange={async (e) => {
          if (e.target.files?.length) {
            handleIngested(await ingestFileList(e.target.files));
            e.target.value = '';
          }
        }}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,.tf,.tfvars,.json"
        multiple
        className="hidden"
        aria-label={t.uploadZip}
        onChange={async (e) => {
          if (e.target.files?.length) {
            handleIngested(await ingestFileList(e.target.files));
            e.target.value = '';
          }
        }}
      />

      {/* GCP Console Top App Bar (Solid Surface) */}
      <header className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-3">
          {/* Brand with GCP Spectrum Motif */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
              <GcpBrandPrism size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                  TerraLens
                </h1>
                <div className="gcp-spectrum-bar" aria-hidden="true">
                  <span className="rounded-sm bg-[#4285F4]" />
                  <span className="rounded-sm bg-[#EA4335]" />
                  <span className="rounded-sm bg-[#FBBC04]" />
                  <span className="rounded-sm bg-[#34A853]" />
                </div>
              </div>
              <p className="hidden xl:block text-[11px] text-[var(--text-muted)]">
                {t.appTagline}
              </p>
            </div>
          </div>

          {/* Primary Mode Navigation */}
          <nav
            aria-label="Studio workspace mode"
            className="flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setMode('handover')}
              aria-pressed={mode === 'handover'}
              className="min-h-[44px] md:min-h-[34px] rounded-md px-2.5 sm:px-3 text-xs font-semibold transition-colors"
              style={
                mode === 'handover'
                  ? {
                      backgroundColor: 'var(--gcp-blue)',
                      color: 'var(--gcp-blue-contrast)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              {t.modeHandover}
            </button>
            <button
              type="button"
              onClick={() => setMode('scaffolder')}
              aria-pressed={mode === 'scaffolder'}
              className="min-h-[44px] md:min-h-[34px] rounded-md px-2.5 sm:px-3 text-xs font-semibold transition-colors"
              style={
                mode === 'scaffolder'
                  ? {
                      backgroundColor: 'var(--gcp-blue)',
                      color: 'var(--gcp-blue-contrast)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              {t.modeScaffolder}
            </button>
            <button
              type="button"
              onClick={() => setMode('drawio')}
              aria-pressed={mode === 'drawio'}
              className="min-h-[44px] md:min-h-[34px] rounded-md px-2.5 sm:px-3 text-xs font-semibold transition-colors"
              style={
                mode === 'drawio'
                  ? {
                      backgroundColor: 'var(--gcp-blue)',
                      color: 'var(--gcp-blue-contrast)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              {t.modeDrawio}
            </button>
          </nav>
        </div>

        {/* Right Global Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'handover' && (
            <>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold shadow-sm transition-colors"
                style={{
                  backgroundColor: 'var(--gcp-blue)',
                  color: 'var(--gcp-blue-contrast)',
                }}
              >
                <FolderIcon size={15} />
                <span>{t.uploadFolder}</span>
              </button>
              <button
                type="button"
                onClick={() => zipInputRef.current?.click()}
                className="flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--gcp-blue)]"
              >
                <ArchiveIcon size={15} />
                <span className="hidden sm:inline">{t.uploadZip}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'id' ? 'en' : 'id'))}
            className="min-h-[44px] min-w-[44px] md:min-h-[36px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--gcp-blue)]"
            aria-label={`Switch language (current ${lang.toUpperCase()})`}
          >
            {lang.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="flex min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--gcp-blue)]"
            aria-label={darkMode ? t.themeToLight : t.themeToDark}
          >
            {darkMode ? <SunIcon size={16} /> : <MoonIcon size={16} />}
          </button>
        </div>
      </header>

      {/* Handover Sub-toolbar: Sample Switcher, Multi-Env Selector, Export */}
      {mode === 'handover' && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-[var(--text-muted)]">
              {t.samplesLabel}
            </span>
            {HANDOVER_SAMPLES.map((sample) => {
              const active = workspaceLabel === sample.badge;
              return (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => loadSample(sample.id)}
                  className="min-h-[44px] md:min-h-[32px] rounded-lg border px-2.5 text-xs font-semibold transition-colors"
                  style={
                    active
                      ? {
                          borderColor: 'var(--gcp-blue)',
                          backgroundColor: 'var(--gcp-blue-tint)',
                          color: 'var(--gcp-blue-ink)',
                        }
                      : {
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  {sample.badge}
                </button>
              );
            })}

            {analysis && analysis.detectedRoots.length > 1 && (
              <div className="flex items-center gap-1.5 border-l border-[var(--border-subtle)] pl-2">
                <label
                  htmlFor="root-env-select"
                  className="text-xs font-semibold text-[var(--text-secondary)]"
                >
                  {t.rootEnvLabel}
                </label>
                <select
                  id="root-env-select"
                  value={analysis.selectedRoot}
                  onChange={(e) => setSelectedRoot(e.target.value)}
                  className="min-h-[44px] md:min-h-[32px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 font-mono text-xs text-[var(--text-primary)]"
                >
                  {analysis.detectedRoots.map((root) => (
                    <option key={root} value={root}>
                      {root || '.'}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {analysis && (
            <div className="flex flex-wrap items-center gap-1.5">
              <ReportExporter
                graph={analysis.graph}
                workspaceLabel={workspaceLabel}
                lang={lang}
                darkMode={darkMode}
                canvasCaptureRef={canvasCaptureRef}
              />

              <button
                type="button"
                onClick={wipeMemory}
                className="flex min-h-[44px] md:min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold"
                style={{
                  borderColor: 'var(--status-high-border)',
                  backgroundColor: 'var(--status-high-bg)',
                  color: 'var(--status-high-text)',
                }}
                aria-label={t.wipeMemory}
              >
                <TrashIcon size={14} />
                <span className="hidden md:inline">{t.wipeMemory}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Explicit Error Banner with Recovery Action (R-27) */}
      {ingestError && (
        <div
          role="alert"
          className="no-print flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs"
          style={{
            borderColor: 'var(--status-high-border)',
            backgroundColor: 'var(--status-high-bg)',
            color: 'var(--status-high-text)',
          }}
        >
          <span className="font-medium">{ingestError}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadSample(HANDOVER_SAMPLES[0].id)}
              className="min-h-[36px] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--gcp-blue-ink)]"
            >
              {t.loadGcpSample}
            </button>
            <button
              type="button"
              onClick={() => setIngestError(null)}
              className="flex min-h-[36px] items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-semibold text-[var(--text-primary)]"
            >
              <CloseIcon size={13} />
              <span>{t.dismissError}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Landmark */}
      <main className="no-print flex flex-1 min-h-0 flex-col overflow-hidden">
        {mode === 'scaffolder' ? (
          <ScaffolderStudio
            lang={lang}
            onOpenInHandover={(scaffFiles, rootDir, label) => {
              setFiles(scaffFiles);
              setSelectedRoot(rootDir);
              setIgnoredFilesCount(0);
              setWorkspaceLabel(label);
              setMode('handover');
            }}
          />
        ) : mode === 'drawio' ? (
          <DrawioStudio
            lang={lang}
            externalFile={droppedDrawioFile}
            onOpenInHandover={(drawioFiles, rootDir, label) => {
              setFiles(drawioFiles);
              setSelectedRoot(rootDir);
              setIgnoredFilesCount(0);
              setWorkspaceLabel(label);
              setMode('handover');
            }}
          />
        ) : (
          <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
            <div className="relative flex-1 min-h-0 overflow-hidden">
              {/* Explicit Loading State (R-27) */}
              {isAnalyzing && (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute bottom-3 left-3 z-30 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs font-medium text-[var(--gcp-blue-ink)] shadow-sm"
                >
                  {t.loadingAnalysis}
                </div>
              )}

              {analysis ? (
                <div className="flex h-full w-full overflow-hidden">
                  <div className="relative flex-1 min-w-0">
                    <CanvasTopology
                      graph={analysis.graph}
                      lang={lang}
                      selectedNodeId={selectedNodeId}
                      onSelectNode={setSelectedNodeId}
                      canvasCaptureRef={canvasCaptureRef}
                    />
                  </div>
                  {/* Liquid Glass Element 2/2 (R-10): Contextual Inspector */}
                  <NodeInspectorDrawer
                    graph={analysis.graph}
                    selectedNodeId={selectedNodeId}
                    lang={lang}
                    onSelectNode={setSelectedNodeId}
                  />
                </div>
              ) : (
                /* Explicit Empty Workspace State with Actionable Recovery (R-27) */
                <div className="flex h-full w-full items-center justify-center p-4 sm:p-6">
                  <div className="max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 text-center shadow-sm">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--gcp-blue-tint)] text-[var(--gcp-blue-ink)]">
                      <UploadCloudIcon size={24} />
                    </div>
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      {t.emptyWorkspaceTitle}
                    </h2>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {t.emptyWorkspaceDesc}
                    </p>
                    <p className="mt-2 font-mono text-[11px] text-[var(--text-muted)]">
                      {t.dropSecurityNote}
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => folderInputRef.current?.click()}
                        className="min-h-[44px] rounded-lg px-4 text-xs font-bold shadow-sm"
                        style={{
                          backgroundColor: 'var(--gcp-blue)',
                          color: 'var(--gcp-blue-contrast)',
                        }}
                      >
                        {t.uploadFolder}
                      </button>
                      <button
                        type="button"
                        onClick={() => zipInputRef.current?.click()}
                        className="min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {t.uploadZip}
                      </button>
                      <button
                        type="button"
                        onClick={() => loadSample(HANDOVER_SAMPLES[0].id)}
                        className="min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--gcp-blue-ink)]"
                      >
                        {t.loadGcpSample}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {analysis && (
              <HandoverXRayPanel
                graph={analysis.graph}
                lang={lang}
                onFocusNode={(nodeId) => setSelectedNodeId(nodeId)}
              />
            )}
          </div>
        )}
      </main>

      {/* Semantic Status Footer */}
      <footer className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
        <div className="flex items-center gap-1.5 font-medium">
          <SecurityIcon size={14} className="text-[var(--status-pass-text)]" />
          <span>{t.zeroUploadBadge}</span>
        </div>
        {analysis && mode === 'handover' && (
          <div className="flex items-center gap-2 font-mono">
            <span>
              {analysis.tfFilesParsed} {t.filesLabel}
            </span>
            <span>|</span>
            <span>
              {analysis.graph.nodes.length} {t.resourcesLabel}
            </span>
            <span>|</span>
            <span className="font-semibold text-[var(--gcp-blue-ink)]">
              {analysis.parseDurationMs}ms
            </span>
            {analysis.ignoredFilesCount > 0 && (
              <span className="hidden sm:inline text-[var(--text-muted)]">
                ({analysis.ignoredFilesCount} skipped)
              </span>
            )}
          </div>
        )}
      </footer>

      {/* Printable A4 Handover Report */}
      {analysis && (
        <PrintHandoverSheet
          graph={analysis.graph}
          workspaceLabel={workspaceLabel}
          lang={lang}
        />
      )}

      {/* Solid Matte Drag-and-Drop Overlay (R-10: No extra blur layer) */}
      {isDragging && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)]/95">
          <div className="mx-4 rounded-2xl border-2 border-dashed border-[var(--gcp-blue)] bg-[var(--bg-surface)] px-8 py-8 text-center shadow-lg">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--gcp-blue-tint)] text-[var(--gcp-blue-ink)]">
              <UploadCloudIcon size={26} />
            </div>
            <div className="text-base font-bold text-[var(--text-primary)]">{t.dropTitle}</div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">{t.dropSubtitle}</div>
          </div>
        </div>
      )}
    </div>
  );
}
