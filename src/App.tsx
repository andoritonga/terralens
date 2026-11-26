import React, { Suspense, useEffect, useRef, useState } from 'react';
import { CanvasTopology } from './components/CanvasTopology';
import {
  CloseIcon,
  FolderIcon,
  GcpBrandPrism,
  MenuIcon,
  MoonIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SecurityIcon,
  SunIcon,
  UploadCloudIcon,
} from './components/GcpIcons';
import { AppMode, GcpSideNav } from './components/GcpSideNav';
import { HandoverXRayPanel } from './components/HandoverXRayPanel';
import { NodeInspectorDrawer } from './components/NodeInspectorDrawer';
import { PrintHandoverSheet } from './components/ReportExporter';
import { VirtualFileMap, WorkspaceAnalysisResult } from './engine/types';
import { Lang, TRANSLATIONS } from './i18n/translations';
import { HANDOVER_SAMPLES } from './samples/handoverSamples';
import { ingestDataTransfer, ingestFileList } from './utils/fileIngestion';
import { analyzeWorkspaceAsync } from './utils/workerClient';

const ScaffolderStudio = React.lazy(() =>
  import('./components/ScaffolderStudio').then((m) => ({ default: m.ScaffolderStudio })),
);
const DrawioStudio = React.lazy(() =>
  import('./components/DrawioStudio').then((m) => ({ default: m.DrawioStudio })),
);

function isDrawioFilename(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith('.drawio') || lower.endsWith('.drawio.xml') || lower.endsWith('.drawio.svg');
}

export default function App() {
  const [lang, setLang] = useState<Lang>('id');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [mode, setMode] = useState<AppMode>('handover');
  const [railCollapsed, setRailCollapsed] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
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
        if (mobileNavOpen) setMobileNavOpen(false);
        else if (selectedNodeId) setSelectedNodeId(null);
        else if (ingestError) setIngestError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, selectedNodeId, ingestError]);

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

  const handleModeChange = (next: AppMode) => {
    setMode(next);
  };

  const handleLogoToggleMenu = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileNavOpen((o) => !o);
    } else {
      setRailCollapsed((c) => !c);
    }
  };

  const loadSample = (sampleId: string) => {
    const found = HANDOVER_SAMPLES.find((s) => s.id === sampleId);
    if (!found) return;
    setIngestError(null);
    setIgnoredFilesCount(0);
    setSelectedRoot(undefined);
    setWorkspaceLabel(found.badge);
    setFiles(found.files);
    handleModeChange('handover');
  };

  const wipeMemory = () => {
    setFiles({});
    setAnalysis(null);
    setSelectedNodeId(null);
    setSelectedRoot(undefined);
    setIgnoredFilesCount(0);
    setIngestError(null);
    setWorkspaceLabel(t.navNoWorkspace);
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
    handleModeChange('handover');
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
      handleModeChange('drawio');
      return;
    }

    try {
      const res = await ingestDataTransfer(e.dataTransfer);
      handleIngested(res);
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'Failed to read dropped files.');
    }
  };

  const activeModeLabel =
    mode === 'handover'
      ? t.modeHandover
      : mode === 'scaffolder'
        ? t.modeScaffolder
        : t.modeDrawio;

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

      {/* Minimal GCP Console Top App Bar (48px Desktop / 52px Mobile, Max 3 Right Actions) */}
      <header className="no-print flex h-[52px] md:h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 sm:px-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <h1 className="m-0 flex min-w-0 items-center">
            <button
              id="app-logo-menu-toggle"
              type="button"
              onClick={handleLogoToggleMenu}
              aria-expanded={mobileNavOpen || !railCollapsed}
              aria-label={railCollapsed ? t.navExpandRail : t.navCollapseRail}
              title={railCollapsed ? t.navExpandRail : t.navCollapseRail}
              className="group flex min-h-[44px] md:min-h-[38px] items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gcp-blue)]"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] group-hover:border-[var(--gcp-blue)]">
                <GcpBrandPrism size={18} />
              </span>
              <span className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                TerraLens
              </span>
              <span className="hidden sm:flex gcp-spectrum-bar" aria-hidden="true">
                <span className="rounded-sm bg-[#4285F4]" />
                <span className="rounded-sm bg-[#EA4335]" />
                <span className="rounded-sm bg-[#FBBC04]" />
                <span className="rounded-sm bg-[#34A853]" />
              </span>
              <span className="hidden md:inline-flex items-center text-[var(--text-muted)] group-hover:text-[var(--gcp-blue-ink)]">
                {railCollapsed ? <PanelLeftOpenIcon size={15} /> : <PanelLeftCloseIcon size={15} />}
              </span>
              <span className="inline-flex md:hidden items-center text-[var(--text-muted)]">
                <MenuIcon size={16} />
              </span>
            </button>
          </h1>

          <span className="hidden md:inline-flex items-center truncate rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
            {activeModeLabel}
            {mode === 'handover' && Object.keys(files).length > 0 ? ` / ${workspaceLabel}` : ''}
          </span>
        </div>

        {/* Right Global Controls (Max 3 Controls for Clean GCP Top Bar) */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="hidden md:flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold shadow-sm"
            style={{
              backgroundColor: 'var(--gcp-blue)',
              color: 'var(--gcp-blue-contrast)',
            }}
          >
            <FolderIcon size={14} />
            <span>{t.uploadFolder}</span>
          </button>

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'id' ? 'en' : 'id'))}
            className="min-h-[44px] min-w-[44px] md:min-h-[34px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--gcp-blue)]"
            aria-label={`Switch language (current ${lang.toUpperCase()})`}
          >
            {lang.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="flex min-h-[44px] min-w-[44px] md:min-h-[34px] md:min-w-[34px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--gcp-blue)]"
            aria-label={darkMode ? t.themeToLight : t.themeToDark}
          >
            {darkMode ? <SunIcon size={16} /> : <MoonIcon size={16} />}
          </button>
        </div>
      </header>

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
              className="min-h-[44px] md:min-h-[34px] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--gcp-blue-ink)]"
            >
              {t.loadGcpSample}
            </button>
            <button
              type="button"
              onClick={() => setIngestError(null)}
              className="flex min-h-[44px] md:min-h-[34px] items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-semibold text-[var(--text-primary)]"
            >
              <CloseIcon size={13} />
              <span>{t.dismissError}</span>
            </button>
          </div>
        </div>
      )}

      {/* GCP Console Body: Persistent Side Navigation + Main Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <GcpSideNav
          mode={mode}
          onModeChange={handleModeChange}
          lang={lang}
          railCollapsed={railCollapsed}
          onToggleRail={() => setRailCollapsed((c) => !c)}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          hasWorkspace={Object.keys(files).length > 0}
          workspaceLabel={workspaceLabel}
          availableRoots={analysis?.detectedRoots ?? []}
          selectedRoot={analysis?.selectedRoot ?? ''}
          onSelectRoot={(r) => setSelectedRoot(r)}
          onPickFolder={() => folderInputRef.current?.click()}
          onPickZip={() => zipInputRef.current?.click()}
          onLoadSample={(key) => loadSample(key)}
          onWipeMemory={wipeMemory}
          graph={analysis?.graph ?? null}
          darkMode={darkMode}
          canvasCaptureRef={canvasCaptureRef}
        />

        {/* Main Content Landmark */}
        <main className="no-print flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden">
          {mode === 'scaffolder' ? (
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center font-mono text-xs text-[var(--gcp-blue-ink)]">
                  {t.loadingAnalysis}
                </div>
              }
            >
              <ScaffolderStudio
                lang={lang}
                onOpenInHandover={(scaffFiles, rootDir, label) => {
                  setFiles(scaffFiles);
                  setSelectedRoot(rootDir);
                  setIgnoredFilesCount(0);
                  setWorkspaceLabel(label);
                  handleModeChange('handover');
                }}
              />
            </Suspense>
          ) : mode === 'drawio' ? (
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center font-mono text-xs text-[var(--gcp-blue-ink)]">
                  {t.loadingAnalysis}
                </div>
              }
            >
              <DrawioStudio
                lang={lang}
                externalFile={droppedDrawioFile}
                onOpenInHandover={(drawioFiles, rootDir, label) => {
                  setFiles(drawioFiles);
                  setSelectedRoot(rootDir);
                  setIgnoredFilesCount(0);
                  setWorkspaceLabel(label);
                  handleModeChange('handover');
                }}
              />
            </Suspense>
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
      </div>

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
            <span>
              {analysis.graph.securityFindings.length} {t.findingsLabel}
            </span>
          </div>
        )}
      </footer>

      {/* Drag Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-md rounded-2xl border-2 border-dashed border-[var(--gcp-blue)] bg-[var(--bg-surface)] p-8 text-center shadow-2xl">
            <UploadCloudIcon size={36} className="mx-auto mb-3 text-[var(--gcp-blue-ink)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">{t.dropTitle}</h2>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">{t.dropSubtitle}</p>
          </div>
        </div>
      )}

      {/* Printable A4 Handover Report */}
      {analysis && (
        <PrintHandoverSheet
          graph={analysis.graph}
          workspaceLabel={workspaceLabel}
          lang={lang}
        />
      )}
    </div>
  );
}
