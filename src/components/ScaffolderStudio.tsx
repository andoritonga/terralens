import { useMemo, useState } from 'react';
import { exportGraphAsDrawioFile } from '../drawio/drawioExporter';
import { analyzeWorkspace } from '../engine/analyzeWorkspace';
import { VirtualFileMap } from '../engine/types';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import { SCAFFOLDER_PRESETS, generateLandingZoneFiles } from '../scaffolder/generator';
import { ScaffolderCloud, ScaffolderConfig } from '../scaffolder/types';
import { buildBlueprintZipBlob, triggerBlobDownload } from '../scaffolder/zipExporter';
import { CanvasTopology } from './CanvasTopology';
import {
  CheckIcon,
  CodeIcon,
  CopyIcon,
  DiagramIcon,
  DownloadIcon,
  FileDocIcon,
  SecurityIcon,
  VpcIcon,
} from './GcpIcons';
import { NodeInspectorDrawer } from './NodeInspectorDrawer';

interface ScaffolderStudioProps {
  lang: Lang;
  onOpenInHandover: (files: VirtualFileMap, rootDirectory: string, label: string) => void;
}

export function ScaffolderStudio({ lang, onOpenInHandover }: ScaffolderStudioProps) {
  const t = TRANSLATIONS[lang];

  const [config, setConfig] = useState<ScaffolderConfig>({
    cloud: 'gcp',
    presetId: 'gcp-gke-landing-zone',
    projectName: 'nusantara-core',
    environment: 'prod',
    region: 'asia-southeast2',
    vpcCidr: '10.20.0.0/16',
    enableKubernetes: true,
    enableDatabase: true,
    enableObjectStorage: true,
    enableNatGateway: true,
    highAvailability: true,
  });

  const [rightTab, setRightTab] = useState<'canvas' | 'code'>('canvas');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>('envs/prod/main.tf');
  const [copied, setCopied] = useState(false);

  const cloudPresets = useMemo(
    () => SCAFFOLDER_PRESETS.filter((p) => p.cloud === config.cloud),
    [config.cloud],
  );

  const currentPreset = useMemo(
    () => SCAFFOLDER_PRESETS.find((p) => p.id === config.presetId) ?? cloudPresets[0],
    [config.presetId, cloudPresets],
  );

  const blueprint = useMemo(() => generateLandingZoneFiles(config), [config]);
  const filePaths = useMemo(() => Object.keys(blueprint.files).sort(), [blueprint]);

  const activeFilePath = blueprint.files[selectedFile]
    ? selectedFile
    : filePaths.find((p) => p.endsWith('main.tf')) ?? filePaths[0];

  const analysis = useMemo(
    () =>
      analyzeWorkspace(blueprint.files, {
        selectedRoot: blueprint.rootDirectory,
      }),
    [blueprint],
  );

  const switchCloud = (cloud: ScaffolderCloud) => {
    const first = SCAFFOLDER_PRESETS.find((p) => p.cloud === cloud)!;
    setConfig((prev) => ({
      ...prev,
      cloud,
      presetId: first.id,
      region: first.defaultRegion,
      vpcCidr: first.defaultCidr,
    }));
    setSelectedNodeId(null);
  };

  const handleDownloadZip = async () => {
    const blob = await buildBlueprintZipBlob(blueprint.files);
    triggerBlobDownload(blob, blueprint.archiveFilename);
  };

  const handleCopyFile = async () => {
    if (!activeFilePath) return;
    try {
      await navigator.clipboard.writeText(blueprint.files[activeFilePath]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const highFindingsCount = analysis.graph.securityFindings.filter(
    (f) => f.severity === 'HIGH',
  ).length;

  return (
    <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
      {/* Left Configurator (Solid GCP Surface) */}
      <aside
        aria-label={t.scaffolderTitle}
        className="custom-scrollbar w-full lg:w-[350px] shrink-0 lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4"
      >
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{t.scaffolderTitle}</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t.scaffolderSubtitle}</p>
        </div>

        {/* Cloud Target */}
        <div>
          <div className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            {t.cloudTarget}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => switchCloud('gcp')}
              className="min-h-[44px] rounded-lg border px-3 text-xs font-bold transition-colors"
              style={
                config.cloud === 'gcp'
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
              onClick={() => switchCloud('alicloud')}
              className={`min-h-[44px] rounded-lg border px-3 text-xs font-bold transition-colors ${
                config.cloud === 'alicloud'
                  ? 'border-[#C2410C] bg-[#FFF0E6] text-[#9A3412] dark:border-[#FB923C] dark:bg-[#FB923C]/15 dark:text-[#FDBA74]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              Alibaba Cloud
            </button>
          </div>
        </div>

        {/* Preset Selection */}
        <div>
          <div className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            {t.presetTemplate}
          </div>
          <div className="space-y-2">
            {cloudPresets.map((preset) => {
              const selected = config.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      presetId: preset.id,
                      region: preset.defaultRegion,
                      vpcCidr: preset.defaultCidr,
                    }))
                  }
                  className="w-full min-h-[44px] rounded-xl border p-3 text-left transition-colors"
                  style={
                    selected
                      ? {
                          borderColor: 'var(--gcp-blue)',
                          backgroundColor: 'var(--gcp-blue-tint)',
                        }
                      : {
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-elevated)',
                        }
                  }
                >
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    {preset.title[lang]}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                    {preset.summary[lang]}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Core Parameters */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="col-span-2">
            <label
              htmlFor="scaffolder-project"
              className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {t.projectName}
            </label>
            <input
              id="scaffolder-project"
              type="text"
              value={config.projectName}
              onChange={(e) => setConfig((p) => ({ ...p, projectName: e.target.value }))}
              className="min-h-[44px] md:min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-xs text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="scaffolder-env"
              className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {t.environment}
            </label>
            <select
              id="scaffolder-env"
              value={config.environment}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  environment: e.target.value as ScaffolderConfig['environment'],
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
              htmlFor="scaffolder-region"
              className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {t.region}
            </label>
            <select
              id="scaffolder-region"
              value={config.region}
              onChange={(e) => setConfig((p) => ({ ...p, region: e.target.value }))}
              className="min-h-[44px] md:min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-xs text-[var(--text-primary)]"
            >
              {currentPreset.regions.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-2">
            <label
              htmlFor="scaffolder-cidr"
              className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {t.vpcCidr}
            </label>
            <input
              id="scaffolder-cidr"
              type="text"
              value={config.vpcCidr}
              onChange={(e) => setConfig((p) => ({ ...p, vpcCidr: e.target.value }))}
              className="min-h-[44px] md:min-h-[38px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono text-xs text-[var(--text-primary)]"
            />
          </div>
        </div>

        {/* Component Toggles */}
        <div>
          <div className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            {t.optionalModules}
          </div>
          <div className="space-y-1.5 text-xs">
            {[
              {
                key: 'enableNatGateway' as const,
                label: config.cloud === 'gcp' ? 'Cloud Router + Cloud NAT' : 'NAT Gateway + EIP',
              },
              {
                key: 'enableKubernetes' as const,
                label: config.cloud === 'gcp' ? 'Private GKE Cluster' : 'Managed ACK Cluster',
              },
              {
                key: 'enableDatabase' as const,
                label:
                  config.cloud === 'gcp'
                    ? 'Private Cloud SQL PostgreSQL'
                    : 'Private ApsaraDB RDS',
              },
              {
                key: 'enableObjectStorage' as const,
                label:
                  config.cloud === 'gcp'
                    ? 'KMS Encrypted GCS Bucket'
                    : 'AES256 Private OSS Bucket',
              },
              {
                key: 'highAvailability' as const,
                label: 'Multi-Zone / HA Sizing',
              },
            ].map((item) => {
              const checked = config[item.key];
              return (
                <button
                  key={item.key}
                  id={`toggle-${item.key}`}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() =>
                    setConfig((p) => ({ ...p, [item.key]: !p[item.key] }))
                  }
                  className="flex w-full min-h-[44px] md:min-h-[38px] items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-left"
                >
                  <span className="font-medium text-[var(--text-primary)]">{item.label}</span>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      checked ? 'bg-[#1A73E8]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Real Audited CIS Status */}
        <div
          className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold"
          style={{
            backgroundColor: 'var(--status-pass-bg)',
            color: 'var(--status-pass-text)',
          }}
        >
          <span className="flex items-center gap-1.5">
            <SecurityIcon size={15} />
            <span>{lang === 'id' ? 'Hasil Audit Statis' : 'Static Audit Result'}</span>
          </span>
          <span className="font-mono">{highFindingsCount} HIGH</span>
        </div>

        {/* Export Actions */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleDownloadZip}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold shadow-sm transition-colors"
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
            onClick={() =>
              exportGraphAsDrawioFile(
                analysis.graph,
                `${config.projectName}-${config.cloud}-${config.environment}`,
              )
            }
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--gcp-blue)]"
            aria-label="Export Blueprint as Draw.io"
          >
            <DiagramIcon size={15} className="text-[var(--gcp-blue-ink)]" />
            <span>
              {t.exportDrawio} Diagram
            </span>
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenInHandover(
                blueprint.files,
                blueprint.rootDirectory,
                `${config.projectName} (${config.cloud.toUpperCase()})`,
              )
            }
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--gcp-blue)]"
          >
            <span>{t.openInVisualizer}</span>
          </button>
        </div>
      </aside>

      {/* Right Preview: Live Canvas or Generated .tf Explorer */}
      <div className="flex flex-1 min-h-[440px] min-w-0 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
          <div className="flex items-center gap-1" role="tablist" aria-label="Scaffolder view">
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

          <div className="hidden sm:flex items-center gap-3 font-mono text-[11px] text-[var(--text-muted)]">
            <span>{analysis.graph.containers.length} VPC/Subnet</span>
            <span>
              {analysis.graph.nodes.length} {t.resourcesLabel}
            </span>
            <span>{analysis.graph.modules.length} modules</span>
          </div>
        </div>

        {rightTab === 'canvas' ? (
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
                {activeFilePath ? blueprint.files[activeFilePath] : ''}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
