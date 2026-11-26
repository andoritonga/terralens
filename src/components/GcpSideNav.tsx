import React, { useEffect, useRef } from 'react';
import { exportGraphAsDrawioFile } from '../drawio/drawioExporter';
import { InfraGraph } from '../engine/types';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import {
  ArchiveIcon,
  CloseIcon,
  DiagramIcon,
  DownloadIcon,
  FileDocIcon,
  FolderIcon,
  ImageIcon,
  ModuleIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PrintIcon,
  SecurityIcon,
  TrashIcon,
  VpcIcon,
} from './GcpIcons';
import { exportHandoverMarkdown, exportTopologyImage } from './ReportExporter';

export type AppMode = 'handover' | 'scaffolder' | 'drawio';

interface GcpSideNavProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  lang: Lang;
  railCollapsed: boolean;
  onToggleRail: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  hasWorkspace: boolean;
  workspaceLabel: string;
  availableRoots: string[];
  selectedRoot: string;
  onSelectRoot: (root: string) => void;
  onPickFolder: () => void;
  onPickZip: () => void;
  onLoadSample: (key: 'gcp' | 'alicloud' | 'multicloud') => void;
  onWipeMemory: () => void;
  graph: InfraGraph | null;
  darkMode: boolean;
  canvasCaptureRef: React.RefObject<HTMLDivElement>;
}

function SideSectionHeading({ label, collapsed }: { label: string; collapsed: boolean }) {
  if (collapsed) {
    return <div className="my-2 border-t border-[var(--border-subtle)]" aria-hidden="true" />;
  }
  return (
    <div className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
      {label}
    </div>
  );
}

export function GcpSideNav({
  mode,
  onModeChange,
  lang,
  railCollapsed,
  onToggleRail,
  mobileOpen,
  onCloseMobile,
  hasWorkspace,
  workspaceLabel,
  availableRoots,
  selectedRoot,
  onSelectRoot,
  onPickFolder,
  onPickZip,
  onLoadSample,
  onWipeMemory,
  graph,
  darkMode,
  canvasCaptureRef,
}: GcpSideNavProps) {
  const t = TRANSLATIONS[lang];
  const mobileCloseBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    mobileCloseBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const canExport = Boolean(graph && graph.nodes.length > 0 && mode === 'handover');

  const navItemClass = (active: boolean, compact: boolean) =>
    `flex w-full items-center ${compact ? 'justify-center px-2' : 'gap-2.5 px-3'} min-h-[44px] md:min-h-[36px] text-left text-xs transition-colors border-l-[3px] ${
      active
        ? 'border-[var(--gcp-blue-ink)] bg-[#E8F0FE] text-[#174EA6] dark:bg-[#1E3A5F]/70 dark:text-[#8AB4F8] font-semibold'
        : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] font-medium'
    }`;

  const renderContent = (compact: boolean, isMobile: boolean) => {
    const closeIfMobile = () => {
      if (isMobile) onCloseMobile();
    };

    const handleMode = (next: AppMode) => {
      onModeChange(next);
      closeIfMobile();
    };

    return (
      <div className="flex h-full flex-col justify-between overflow-y-auto overflow-x-hidden py-1.5">
        <div>
          {/* 1. Studio Modes */}
          <SideSectionHeading label={t.navStudioGroup} collapsed={compact} />
          <nav aria-label={t.navStudioGroup} className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleMode('handover')}
              aria-current={mode === 'handover' ? 'page' : undefined}
              title={compact ? t.modeHandover : undefined}
              aria-label={t.modeHandover}
              className={navItemClass(mode === 'handover', compact)}
            >
              <VpcIcon size={16} className="shrink-0" />
              {!compact && <span className="truncate">{t.modeHandover}</span>}
            </button>

            <button
              type="button"
              onClick={() => handleMode('scaffolder')}
              aria-current={mode === 'scaffolder' ? 'page' : undefined}
              title={compact ? t.modeScaffolder : undefined}
              aria-label={t.modeScaffolder}
              className={navItemClass(mode === 'scaffolder', compact)}
            >
              <ModuleIcon size={16} className="shrink-0" />
              {!compact && <span className="truncate">{t.modeScaffolder}</span>}
            </button>

            <button
              type="button"
              onClick={() => handleMode('drawio')}
              aria-current={mode === 'drawio' ? 'page' : undefined}
              title={compact ? t.modeDrawio : undefined}
              aria-label={t.modeDrawio}
              className={navItemClass(mode === 'drawio', compact)}
            >
              <DiagramIcon size={16} className="shrink-0" />
              {!compact && <span className="truncate">{t.modeDrawio}</span>}
            </button>
          </nav>

          {/* 2. Workspace & Source Files */}
          <SideSectionHeading label={t.navWorkspaceGroup} collapsed={compact} />
          <div className="space-y-0.5">
            {!compact && hasWorkspace && (
              <div className="mx-3 mb-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  {t.navWorkspaceActive}
                </div>
                <div className="truncate font-mono text-xs font-medium text-[var(--text-primary)]">
                  {workspaceLabel}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onPickFolder();
                closeIfMobile();
              }}
              title={compact ? t.uploadFolder : undefined}
              aria-label={t.uploadFolder}
              className={navItemClass(false, compact)}
            >
              <FolderIcon size={16} className="shrink-0 text-[var(--gcp-blue-ink)]" />
              {!compact && <span className="truncate">{t.uploadFolder}</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                onPickZip();
                closeIfMobile();
              }}
              title={compact ? t.uploadZip : undefined}
              aria-label={t.uploadZip}
              className={navItemClass(false, compact)}
            >
              <ArchiveIcon size={16} className="shrink-0 text-[var(--gcp-blue-ink)]" />
              {!compact && <span className="truncate">{t.uploadZip}</span>}
            </button>

            {!compact && availableRoots.length > 1 && (
              <div className="px-3 py-1.5">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                    {t.rootEnvLabel}
                  </span>
                  <select
                    value={selectedRoot}
                    onChange={(e) => {
                      onSelectRoot(e.target.value);
                      closeIfMobile();
                    }}
                    className="min-h-[44px] md:min-h-[34px] w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono text-xs text-[var(--text-primary)]"
                    aria-label={t.rootEnvLabel}
                  >
                    {availableRoots.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>

          {/* 3. Sample Repositories */}
          <SideSectionHeading label={t.navSamplesGroup} collapsed={compact} />
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onLoadSample('gcp');
                closeIfMobile();
              }}
              title={compact ? 'Sample: GCP Handover' : undefined}
              aria-label="Sample GCP Handover"
              className={navItemClass(false, compact)}
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#E8F0FE] text-[11px] font-bold text-[#174EA6] dark:bg-[#1E3A5F] dark:text-[#8AB4F8]">
                G
              </span>
              {!compact && <span className="truncate">GCP Handover</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                onLoadSample('alicloud');
                closeIfMobile();
              }}
              title={compact ? 'Sample: Alibaba Cloud' : undefined}
              aria-label="Sample Alibaba Cloud"
              className={navItemClass(false, compact)}
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#FFF7ED] text-[11px] font-bold text-[#9A3412] dark:bg-[#431407] dark:text-[#FDBA74]">
                A
              </span>
              {!compact && <span className="truncate">Alibaba Cloud</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                onLoadSample('multicloud');
                closeIfMobile();
              }}
              title={compact ? 'Sample: Multi-Cloud Hub' : undefined}
              aria-label="Sample Multi-Cloud Hub"
              className={navItemClass(false, compact)}
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--bg-elevated)] text-[11px] font-bold text-[var(--text-primary)]">
                M
              </span>
              {!compact && <span className="truncate">Multi-Cloud Hub</span>}
            </button>
          </div>

          {/* 4. Export Center (Visible when a topology graph is loaded in Handover mode) */}
          {canExport && graph && (
            <>
              <SideSectionHeading label={t.navExportGroup} collapsed={compact} />
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    void exportTopologyImage(canvasCaptureRef.current, 'png', darkMode);
                    closeIfMobile();
                  }}
                  title={compact ? t.exportPng : undefined}
                  aria-label="Export PNG"
                  className={navItemClass(false, compact)}
                >
                  <ImageIcon size={16} className="shrink-0 text-[var(--gcp-blue-ink)]" />
                  {!compact && <span className="truncate">{t.exportPng}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void exportTopologyImage(canvasCaptureRef.current, 'svg', darkMode);
                    closeIfMobile();
                  }}
                  title={compact ? t.exportSvg : undefined}
                  aria-label="Export SVG"
                  className={navItemClass(false, compact)}
                >
                  <DownloadIcon size={16} className="shrink-0 text-[var(--gcp-blue-ink)]" />
                  {!compact && <span className="truncate">{t.exportSvg}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportGraphAsDrawioFile(graph, workspaceLabel);
                    closeIfMobile();
                  }}
                  title={compact ? t.exportDrawio : undefined}
                  aria-label="Export Draw.io XML"
                  className={navItemClass(false, compact)}
                >
                  <DiagramIcon size={16} className="shrink-0 text-[var(--gcp-blue-ink)]" />
                  {!compact && <span className="truncate">{t.exportDrawio}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportHandoverMarkdown(graph, workspaceLabel, lang);
                    closeIfMobile();
                  }}
                  title={compact ? t.exportMd : undefined}
                  aria-label="Export Handover Markdown"
                  className={navItemClass(false, compact)}
                >
                  <FileDocIcon size={16} className="shrink-0 text-[var(--text-secondary)]" />
                  {!compact && <span className="truncate">{t.exportMd}</span>}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeIfMobile();
                    window.print();
                  }}
                  title={compact ? t.exportPdf : undefined}
                  aria-label="Print A4 Handover PDF"
                  className={navItemClass(false, compact)}
                >
                  <PrintIcon size={16} className="shrink-0 text-[var(--text-secondary)]" />
                  {!compact && <span className="truncate">{t.exportPdf}</span>}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Bottom: Privacy + Wipe Memory + Collapse Toggle */}
        <div className="mt-2 border-t border-[var(--border-subtle)] pt-1.5">
          {!compact && (
            <div className="mx-3 mb-1.5 flex items-center gap-1.5 rounded bg-[#E6F4EA] px-2.5 py-1.5 text-[11px] font-medium text-[#137333] dark:bg-[#0D652D]/35 dark:text-[#81C995]">
              <SecurityIcon size={14} className="shrink-0" />
              <span className="truncate">{t.zeroUploadBadge}</span>
            </div>
          )}

          {hasWorkspace && (
            <button
              type="button"
              onClick={() => {
                onWipeMemory();
                closeIfMobile();
              }}
              title={compact ? t.wipeMemory : undefined}
              aria-label={t.wipeMemory}
              className={`flex w-full items-center ${compact ? 'justify-center px-2' : 'gap-2.5 px-3'} min-h-[44px] md:min-h-[36px] text-left text-xs font-medium text-[#B3261E] hover:bg-[#FCE8E6]/70 dark:text-[#F28B82] dark:hover:bg-[#5C1919]/40`}
            >
              <TrashIcon size={16} className="shrink-0" />
              {!compact && <span className="truncate">{t.wipeMemory}</span>}
            </button>
          )}

          {!isMobile && (
            <button
              type="button"
              onClick={onToggleRail}
              title={compact ? t.navExpandRail : t.navCollapseRail}
              aria-label={compact ? t.navExpandRail : t.navCollapseRail}
              className={`flex w-full items-center ${compact ? 'justify-center px-2' : 'gap-2.5 px-3'} min-h-[40px] border-t border-[var(--border-subtle)] text-left text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]`}
            >
              {compact ? <PanelLeftOpenIcon size={16} /> : <PanelLeftCloseIcon size={16} />}
              {!compact && <span className="truncate">{t.navCollapseRail}</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Persistent GCP Rail */}
      <aside
        aria-label="Side navigation"
        className={`no-print hidden md:flex flex-col shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-[width] duration-200 ${
          railCollapsed ? 'w-[60px]' : 'w-[248px]'
        }`}
      >
        {renderContent(railCollapsed, false)}
      </aside>

      {/* Mobile Slide-Over GCP Drawer */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3">
              <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
                TerraLens Console
              </span>
              <button
                ref={mobileCloseBtnRef}
                type="button"
                onClick={onCloseMobile}
                aria-label={t.navCloseDrawer}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1">{renderContent(false, true)}</div>
          </aside>
        </div>
      )}
    </>
  );
}
