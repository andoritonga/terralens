import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATALOG_BY_TYPE,
  TERRAFORM_TARGET_CATALOG,
  buildInitialMappings,
  inferDominantCloud,
  resolveMappingHierarchy,
} from '../drawio/catalog';
import { emitTerraformFromDrawio } from '../drawio/hclEmitter';
import { DRAWIO_SAMPLES, DrawioSampleItem } from '../drawio/samples';
import {
  DrawioCloud,
  DrawioConvertConfig,
  DrawioDiagramPage,
  MappedDrawioItem,
  MappingConfidence,
  TerraformTargetType,
} from '../drawio/types';
import { parseDrawioDocument } from '../drawio/xmlParser';
import { analyzeWorkspace } from '../engine/analyzeWorkspace';
import { VirtualFileMap } from '../engine/types';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import { buildBlueprintZipBlob, triggerBlobDownload } from '../scaffolder/zipExporter';
import { CanvasTopology } from './CanvasTopology';
import {
  CheckIcon,
  CloseIcon,
  CodeIcon,
  CopyIcon,
  DiagramIcon,
  DownloadIcon,
  FileDocIcon,
  SecurityIcon,
  UploadCloudIcon,
  VpcIcon,
} from './GcpIcons';
import { NodeInspectorDrawer } from './NodeInspectorDrawer';

interface DrawioStudioProps {
  lang: Lang;
  externalFile?: { name: string; content: string; version: number } | null;
  onOpenInHandover: (files: VirtualFileMap, rootDirectory: string, label: string) => void;
}

const GCP_CATALOG = TERRAFORM_TARGET_CATALOG.filter((c) => c.provider === 'gcp');
const ALI_CATALOG = TERRAFORM_TARGET_CATALOG.filter((c) => c.provider === 'alicloud');

const GCP_REGIONS = ['asia-southeast2', 'asia-southeast1', 'us-central1', 'europe-west1'];
const ALI_REGIONS = ['ap-southeast-5', 'ap-southeast-1', 'ap-southeast-3', 'cn-hongkong'];

function getConfidenceLabel(
  conf: MappingConfidence,
  t: (typeof TRANSLATIONS)['id'] | (typeof TRANSLATIONS)['en'],
): string {
  switch (conf) {
    case 'exact':
      return t.drawioBadgeExact;
    case 'stencil':
      return t.drawioBadgeStencil;
    case 'keyword':
      return t.drawioBadgeKeyword;
    case 'manual':
      return t.drawioBadgeManual;
    default:
      return t.drawioBadgeSkipped;
  }
}

export function DrawioStudio({
  lang,
  externalFile,
  onOpenInHandover,
}: DrawioStudioProps) {
  const t = TRANSLATIONS[lang];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sourceLabel, setSourceLabel] = useState<string>(DRAWIO_SAMPLES[0].badge);
  const [pages, setPages] = useState<DrawioDiagramPage[]>([]);
  const [selectedPageIdx, setSelectedPageIdx] = useState<number>(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [mappings, setMappings] = useState<MappedDrawioItem[]>([]);

  const [config, setConfig] = useState<DrawioConvertConfig>({
    defaultCloud: 'gcp',
    projectName: 'nusantara-diagram',
    environment: 'prod',
    gcpRegion: 'asia-southeast2',
    alicloudRegion: 'ap-southeast-5',
    defaultVpcCidr: '10.20.0.0/16',
    includeBackend: true,
  });

  const [rightTab, setRightTab] = useState<'canvas' | 'code'>('canvas');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>('network.tf');
  const [copied, setCopied] = useState<boolean>(false);

  const loadXmlDocument = async (
    xmlText: string,
    label: string,
    preferredCloud?: DrawioCloud,
  ) => {
    try {
      const parsedPages = await parseDrawioDocument(xmlText);
      const firstPage = parsedPages[0];
      const detectedCloud = preferredCloud ?? inferDominantCloud(firstPage, config.defaultCloud);

      setParseError(null);
      setSourceLabel(label);
      setPages(parsedPages);
      setSelectedPageIdx(0);
      setSelectedNodeId(null);
      setConfig((prev) => ({
        ...prev,
        defaultCloud: detectedCloud,
        defaultVpcCidr: detectedCloud === 'alicloud' ? '10.30.0.0/16' : '10.20.0.0/16',
      }));
      setMappings(buildInitialMappings(firstPage, detectedCloud));
    } catch (err) {
      setParseError(
        `${t.drawioErrorPrefix} ${err instanceof Error ? err.message : 'Invalid Draw.io XML'}`,
      );
    }
  };

  // Load default GCP .drawio sample on initial mount
  useEffect(() => {
    void loadXmlDocument(
      DRAWIO_SAMPLES[0].xml,
      DRAWIO_SAMPLES[0].badge,
      DRAWIO_SAMPLES[0].cloud,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load dropped/uploaded .drawio file handed over from App
  useEffect(() => {
    if (!externalFile) return;
    void loadXmlDocument(externalFile.content, externalFile.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalFile?.version]);

  const activePage: DrawioDiagramPage | undefined = pages[selectedPageIdx] ?? pages[0];

  const handlePageChange = (nextIdx: number) => {
    const targetPage = pages[nextIdx];
    if (!targetPage) return;
    const dominant = inferDominantCloud(targetPage, config.defaultCloud);
    setSelectedPageIdx(nextIdx);
    setSelectedNodeId(null);
    setConfig((prev) => ({ ...prev, defaultCloud: dominant }));
    setMappings(buildInitialMappings(targetPage, dominant));
  };

  const handleDefaultCloudChange = (cloud: DrawioCloud) => {
    setConfig((prev) => ({
      ...prev,
      defaultCloud: cloud,
      defaultVpcCidr: cloud === 'alicloud' ? '10.30.0.0/16' : '10.20.0.0/16',
    }));
    if (activePage) {
      setMappings(buildInitialMappings(activePage, cloud));
    }
  };

  const handleOverrideTarget = (cellId: string, nextType: TerraformTargetType) => {
    setMappings((prev) => {
      const updated = prev.map((item) => {
        if (item.cellId !== cellId) return item;
        const cat = nextType === 'skip' ? undefined : CATALOG_BY_TYPE.get(nextType);
        return {
          ...item,
          targetType: nextType,
          confidence: (nextType === 'skip' ? 'skipped' : 'manual') as MappingConfidence,
          provider: (cat ? cat.provider : 'skip') as DrawioCloud | 'skip',
        };
      });
      return activePage ? resolveMappingHierarchy(activePage, updated) : updated;
    });
  };

  const loadSampleDiagram = (sample: DrawioSampleItem) => {
    void loadXmlDocument(sample.xml, sample.badge, sample.cloud);
  };

  const bundle = useMemo(() => {
    if (!activePage) {
      return {
        files: {} as VirtualFileMap,
        rootDirectory: '.',
        archiveFilename: `${config.projectName || 'terralens'}-from-drawio.zip`,
      };
    }
    return emitTerraformFromDrawio(activePage, mappings, config);
  }, [activePage, mappings, config]);

  const filePaths = useMemo(() => Object.keys(bundle.files).sort(), [bundle.files]);

  const activeFilePath = bundle.files[selectedFile]
    ? selectedFile
    : filePaths.find((p) => p === 'network.tf') ??
      filePaths.find((p) => p === 'workloads.tf') ??
      filePaths[0];

  const analysis = useMemo(() => {
    if (Object.keys(bundle.files).length === 0) return null;
    return analyzeWorkspace(bundle.files, { selectedRoot: '.' });
  }, [bundle.files]);

  const handleDownloadZip = async () => {
    if (Object.keys(bundle.files).length === 0) return;
    const blob = await buildBlueprintZipBlob(bundle.files);
    triggerBlobDownload(blob, bundle.archiveFilename);
  };

  const handleCopyFile = async () => {
    if (!activeFilePath) return;
    try {
      await navigator.clipboard.writeText(bundle.files[activeFilePath]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const labelByCellId = useMemo(
    () => new Map(mappings.map((m) => [m.cellId, m.originalLabel])),
    [mappings],
  );

  const mappedCount = mappings.filter((m) => m.targetType !== 'skip').length;
  const skippedCount = mappings.length - mappedCount;
  const highFindingsCount =
    analysis?.graph.securityFindings.filter((f) => f.severity === 'HIGH').length ?? 0;

  return (
    <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".drawio,.xml,.svg,.drawio.svg"
        className="hidden"
        aria-label={t.drawioUploadBtn}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const text = await file.text();
          await loadXmlDocument(text, file.name);
          e.target.value = '';
        }}
      />

      {/* Left Sidebar: Upload, Config & Mapping Review */}
      <aside
        aria-label={t.drawioTitle}
        className="custom-scrollbar w-full lg:w-[390px] shrink-0 lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4"
      >
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <DiagramIcon size={16} className="text-[var(--gcp-blue-ink)]" />
            <span>{t.drawioTitle}</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t.drawioSubtitle}</p>
        </div>

        {/* File Upload + Sample Diagrams */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold shadow-sm transition-colors"
            style={{
              backgroundColor: 'var(--gcp-blue)',
              color: 'var(--gcp-blue-contrast)',
            }}
          >
            <UploadCloudIcon size={16} />
            <span>{t.drawioUploadBtn}</span>
          </button>

          <div>
            <div className="mb-1 text-[11px] font-semibold text-[var(--text-muted)]">
              {t.drawioSamplesLabel}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DRAWIO_SAMPLES.map((s) => {
                const active = sourceLabel === s.badge;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => loadSampleDiagram(s)}
                    className="min-h-[44px] md:min-h-[34px] rounded-lg border px-2 text-xs font-semibold truncate transition-colors"
                    style={
                      active
                        ? {
                            borderColor: 'var(--gcp-blue)',
                            backgroundColor: 'var(--gcp-blue-tint)',
                            color: 'var(--gcp-blue-ink)',
                          }
                        : {
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-secondary)',
                          }
                    }
                    title={s.badge}
                  >
                    {s.badge}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {parseError && (
          <div
            role="alert"
            className="rounded-xl border p-3 text-xs space-y-2"
            style={{
              borderColor: 'var(--status-high-border)',
              backgroundColor: 'var(--status-high-bg)',
              color: 'var(--status-high-text)',
            }}
          >
            <p className="font-medium leading-snug">{parseError}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => loadSampleDiagram(DRAWIO_SAMPLES[0])}
                className="min-h-[36px] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--gcp-blue-ink)]"
              >
                {t.drawioRestoreSample}
              </button>
              <button
                type="button"
                onClick={() => setParseError(null)}
                className="flex min-h-[36px] items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-semibold text-[var(--text-primary)]"
              >
                <CloseIcon size={12} />
                <span>{t.dismissError}</span>
              </button>
            </div>
          </div>
        )}

        {/* Diagram Page Selector (if multi-page) */}
        {pages.length > 1 && (
          <div>
            <label
              htmlFor="drawio-page-select"
              className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {t.drawioPageLabel}
            </label>
            <select
              id="drawio-page-select"
              value={selectedPageIdx}
              onChange={(e) => handlePageChange(Number(e.target.value))}
              className="min-h-[44px] md:min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
            >
              {pages.map((p, idx) => (
                <option key={p.id} value={idx}>
                  {p.name} ({p.vertices.length})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Default Cloud Provider + Basic Config */}
        <div>
          <div className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            {t.drawioDefaultCloud}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleDefaultCloudChange('gcp')}
              className="min-h-[44px] md:min-h-[38px] rounded-lg border px-3 text-xs font-bold transition-colors"
              style={
                config.defaultCloud === 'gcp'
                  ? {
                      borderColor: 'var(--gcp-blue)',
                      backgroundColor: 'var(--gcp-blue-tint)',
                      color: 'var(--gcp-blue-ink)',
                    }
                  : {
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              Google Cloud
            </button>
            <button
              type="button"
              onClick={() => handleDefaultCloudChange('alicloud')}
              className={`min-h-[44px] md:min-h-[38px] rounded-lg border px-3 text-xs font-bold transition-colors ${
                config.defaultCloud === 'alicloud'
                  ? 'border-[#C2410C] bg-[#FFF0E6] text-[#9A3412] dark:border-[#FB923C] dark:bg-[#FB923C]/15 dark:text-[#FDBA74]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              Alibaba Cloud
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2">
            <label
              htmlFor="drawio-project"
              className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {t.projectName}
            </label>
            <input
              id="drawio-project"
              type="text"
              value={config.projectName}
              onChange={(e) => setConfig((p) => ({ ...p, projectName: e.target.value }))}
              className="min-h-[44px] md:min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-xs text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="drawio-env"
              className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {t.environment}
            </label>
            <select
              id="drawio-env"
              value={config.environment}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  environment: e.target.value as DrawioConvertConfig['environment'],
                }))
              }
              className="min-h-[44px] md:min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-xs text-[var(--text-primary)]"
            >
              <option value="prod">prod</option>
              <option value="staging">staging</option>
              <option value="dev">dev</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="drawio-region"
              className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {config.defaultCloud === 'alicloud' ? t.drawioAliRegion : t.drawioGcpRegion}
            </label>
            <select
              id="drawio-region"
              value={config.defaultCloud === 'alicloud' ? config.alicloudRegion : config.gcpRegion}
              onChange={(e) =>
                setConfig((p) =>
                  config.defaultCloud === 'alicloud'
                    ? { ...p, alicloudRegion: e.target.value }
                    : { ...p, gcpRegion: e.target.value },
                )
              }
              className="min-h-[44px] md:min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-xs text-[var(--text-primary)]"
            >
              {(config.defaultCloud === 'alicloud' ? ALI_REGIONS : GCP_REGIONS).map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>

          <button
            id="drawio-backend-toggle"
            type="button"
            role="switch"
            aria-checked={config.includeBackend}
            onClick={() => setConfig((p) => ({ ...p, includeBackend: !p.includeBackend }))}
            className="col-span-2 flex w-full min-h-[44px] md:min-h-[38px] items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-left text-xs"
          >
            <span className="font-medium text-[var(--text-primary)]">
              {t.drawioIncludeBackend}
            </span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                config.includeBackend ? 'bg-[#1A73E8]' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                  config.includeBackend ? 'translate-x-[18px]' : 'translate-x-[3px]'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Shape -> Terraform Mapping List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              {t.drawioMappingTitle}
            </span>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              {mappedCount} {t.drawioActiveSuffix}, {skippedCount} {t.drawioSkippedSuffix}
            </span>
          </div>

          {mappings.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-muted)]">
              {t.drawioNoShapes}
            </div>
          ) : (
            <div className="custom-scrollbar max-h-[260px] space-y-2 overflow-y-auto pr-1">
              {mappings.map((item) => {
                const parentName = item.parentCellId
                  ? labelByCellId.get(item.parentCellId)?.split('\n')[0]
                  : undefined;

                return (
                  <div
                    key={item.cellId}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className="truncate text-xs font-bold text-[var(--text-primary)]"
                          title={item.originalLabel}
                        >
                          {item.originalLabel.split('\n')[0]}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[11px] text-[var(--text-muted)]">
                          <span>{item.logicalName}</span>
                          {item.cidr && (
                            <span className="rounded bg-[var(--bg-surface)] px-1 py-0.5 border border-[var(--border-subtle)]">
                              {item.cidr}
                            </span>
                          )}
                          {item.specs?.dbVersion && (
                            <span className="rounded bg-[var(--bg-surface)] px-1 py-0.5 border border-[var(--border-subtle)] text-[var(--gcp-blue-ink)]">
                              {item.specs.dbVersion}
                            </span>
                          )}
                          {item.specs?.machineType && (
                            <span className="rounded bg-[var(--bg-surface)] px-1 py-0.5 border border-[var(--border-subtle)]">
                              {item.specs.machineType}
                            </span>
                          )}
                          {item.specs?.zoneSuffix && (
                            <span className="rounded bg-[var(--bg-surface)] px-1 py-0.5 border border-[var(--border-subtle)]">
                              zone-{item.specs.zoneSuffix}
                            </span>
                          )}
                          {item.specs?.ports && item.specs.ports.length > 0 && (
                            <span className="rounded bg-[var(--bg-surface)] px-1 py-0.5 border border-[var(--border-subtle)]">
                              :{item.specs.ports.join(',')}
                            </span>
                          )}
                          {parentName && (
                            <span className="truncate max-w-[140px]">
                              ({t.drawioInContainer} {parentName})
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      >
                        {getConfidenceLabel(item.confidence, t)}
                      </span>
                    </div>

                    <select
                      aria-label={`Terraform resource for ${item.originalLabel.split('\n')[0]}`}
                      value={item.targetType}
                      onChange={(e) =>
                        handleOverrideTarget(item.cellId, e.target.value as TerraformTargetType)
                      }
                      className="min-h-[44px] md:min-h-[34px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 font-mono text-[11px] text-[var(--text-primary)]"
                    >
                      <option value="skip">{t.drawioSkipOption}</option>
                      <optgroup label="Google Cloud (GCP)">
                        {GCP_CATALOG.map((opt) => (
                          <option key={opt.type} value={opt.type}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Alibaba Cloud">
                        {ALI_CATALOG.map((opt) => (
                          <option key={opt.type} value={opt.type}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Security Status Pill */}
        <div
          className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold"
          style={{
            backgroundColor:
              highFindingsCount === 0 ? 'var(--status-pass-bg)' : 'var(--status-high-bg)',
            color:
              highFindingsCount === 0 ? 'var(--status-pass-text)' : 'var(--status-high-text)',
          }}
        >
          <span className="flex items-center gap-1.5">
            <SecurityIcon size={15} />
            <span>Static Audit Result</span>
          </span>
          <span className="font-mono">{highFindingsCount} HIGH</span>
        </div>

        {/* Export Actions */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={filePaths.length === 0}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
            style={{
              backgroundColor: 'var(--gcp-blue)',
              color: 'var(--gcp-blue-contrast)',
            }}
          >
            <DownloadIcon size={16} />
            <span>
              {t.downloadZip} ({filePaths.length} {t.filesLabel})
            </span>
          </button>

          <button
            type="button"
            disabled={filePaths.length === 0}
            onClick={() =>
              onOpenInHandover(
                bundle.files,
                '.',
                `${sourceLabel} (Terraform)`,
              )
            }
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--gcp-blue)] disabled:opacity-50"
          >
            <span>{t.openInVisualizer}</span>
          </button>
        </div>
      </aside>

      {/* Right Preview: Live Topology Canvas + Generated .tf Explorer */}
      <div className="flex flex-1 min-h-[440px] min-w-0 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
          <div className="flex items-center gap-1" role="tablist" aria-label="Draw.io converter preview">
            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'canvas'}
              onClick={() => setRightTab('canvas')}
              className="flex min-h-[44px] md:min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors"
              style={
                rightTab === 'canvas'
                  ? {
                      backgroundColor: 'var(--gcp-blue-tint)',
                      color: 'var(--gcp-blue-ink)',
                    }
                  : {
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <VpcIcon size={15} />
              <span>{t.tabLiveCanvas}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'code'}
              onClick={() => setRightTab('code')}
              className="flex min-h-[44px] md:min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors"
              style={
                rightTab === 'code'
                  ? {
                      backgroundColor: 'var(--gcp-blue-tint)',
                      color: 'var(--gcp-blue-ink)',
                    }
                  : {
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <CodeIcon size={15} />
              <span>
                {t.tabCodeExplorer} ({filePaths.length})
              </span>
            </button>
          </div>

          {analysis && (
            <div className="hidden sm:flex items-center gap-3 font-mono text-[11px] text-[var(--text-muted)]">
              <span>{analysis.graph.containers.length} VPC/Subnet</span>
              <span>
                {analysis.graph.nodes.length} {t.resourcesLabel}
              </span>
              <span>{analysis.graph.edges.length} edges</span>
            </div>
          )}
        </div>

        {rightTab === 'canvas' ? (
          analysis ? (
            <div className="flex flex-1 min-h-0 overflow-hidden">
              <div className="relative flex-1 min-w-0">
                <CanvasTopology
                  graph={analysis.graph}
                  lang={lang}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                />
              </div>
              <NodeInspectorDrawer
                graph={analysis.graph}
                selectedNodeId={selectedNodeId}
                lang={lang}
                onSelectNode={setSelectedNodeId}
              />
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-xs text-[var(--text-muted)]">
              {t.drawioNoShapes}
            </div>
          )
        ) : (
          <div className="flex flex-1 min-h-0 flex-col md:flex-row overflow-hidden">
            <div className="custom-scrollbar w-full md:w-64 shrink-0 overflow-y-auto border-b md:border-b-0 md:border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
              <div className="mb-1.5 px-2 text-xs font-semibold text-[var(--text-muted)]">
                {lang === 'id' ? 'File Dihasilkan' : 'Generated Files'}
              </div>
              <div className="space-y-0.5">
                {filePaths.map((fp) => (
                  <button
                    key={fp}
                    type="button"
                    onClick={() => setSelectedFile(fp)}
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 text-left font-mono text-[11px]"
                    style={
                      fp === activeFilePath
                        ? {
                            backgroundColor: 'var(--gcp-blue-tint)',
                            color: 'var(--gcp-blue-ink)',
                            fontWeight: 600,
                          }
                        : {
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    <FileDocIcon size={14} className="shrink-0" />
                    <span className="truncate">{fp}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-1 min-w-0 flex-col bg-[var(--bg-canvas)]">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2">
                <span className="font-mono text-xs font-semibold text-[var(--gcp-blue-ink)]">
                  {activeFilePath}
                </span>
                <button
                  type="button"
                  onClick={handleCopyFile}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)]"
                >
                  {copied ? (
                    <>
                      <CheckIcon size={14} />
                      <span>{t.copied}</span>
                    </>
                  ) : (
                    <>
                      <CopyIcon size={14} />
                      <span>{t.copyCode}</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="custom-scrollbar flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                {activeFilePath ? bundle.files[activeFilePath] : ''}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
