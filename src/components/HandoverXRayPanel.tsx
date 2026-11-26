import { useState } from 'react';
import { InfraGraph, SecuritySeverity } from '../engine/types';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import {
  AlertIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FocusTargetIcon,
} from './GcpIcons';
import { PROVIDER_META } from './providerMeta';

type XRayTab = 'overview' | 'modules' | 'variables' | 'outputs' | 'audit';

interface HandoverXRayPanelProps {
  graph: InfraGraph;
  lang: Lang;
  onFocusNode: (nodeId: string) => void;
}

export function HandoverXRayPanel({
  graph,
  lang,
  onFocusNode,
}: HandoverXRayPanelProps) {
  const t = TRANSLATIONS[lang];
  const [isOpen, setIsOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [activeTab, setActiveTab] = useState<XRayTab>('overview');
  const [sevFilter, setSevFilter] = useState<'ALL' | SecuritySeverity>('ALL');

  const highCount = graph.securityFindings.filter((f) => f.severity === 'HIGH').length;
  const medCount = graph.securityFindings.filter((f) => f.severity === 'MEDIUM').length;

  const filteredFindings =
    sevFilter === 'ALL'
      ? graph.securityFindings
      : graph.securityFindings.filter((f) => f.severity === sevFilter);

  const tabs: Array<{ id: XRayTab; label: string; badge?: number }> = [
    { id: 'overview', label: t.tabOverview },
    { id: 'modules', label: t.tabModules, badge: graph.modules.length },
    { id: 'variables', label: t.tabVariables, badge: graph.variables.length },
    { id: 'outputs', label: t.tabOutputs, badge: graph.outputs.length },
    { id: 'audit', label: t.tabAudit, badge: graph.securityFindings.length },
  ];

  return (
    <section
      aria-label={t.xrayDrawerTitle}
      className={`flex flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
        isOpen ? 'h-[235px]' : 'h-auto'
      } shrink-0`}
    >
      {/* Solid GCP Drawer Header + Tabs */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5">
        <div className="flex items-center gap-1" role="tablist" aria-label={t.xrayDrawerTitle}>
          <button
            type="button"
            onClick={() => setIsOpen((o) => !o)}
            aria-expanded={isOpen}
            aria-label={isOpen ? t.collapseDrawer : t.expandDrawer}
            className="mr-1 flex min-h-[44px] min-w-[44px] md:min-h-[34px] md:min-w-0 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
          >
            {isOpen ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
            <span className="hidden sm:inline">X-Ray</span>
          </button>

          {tabs.map((tab) => {
            const active = activeTab === tab.id && isOpen;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (!isOpen) setIsOpen(true);
                }}
                className={`flex min-h-[44px] md:min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--gcp-blue-tint)] text-[var(--gcp-blue-ink)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className="rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold"
                    style={
                      tab.id === 'audit' && highCount > 0
                        ? {
                            backgroundColor: 'var(--status-high-bg)',
                            color: 'var(--status-high-text)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {graph.parseWarnings.length > 0 && (
          <span
            className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--status-med-bg)',
              color: 'var(--status-med-text)',
            }}
          >
            <AlertIcon size={13} />
            {graph.parseWarnings.length} {t.warningsLabel}
          </span>
        )}
      </div>

      {/* Body */}
      {isOpen && (
        <div className="custom-scrollbar flex-1 overflow-y-auto p-3 text-xs">
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Provider Inventory
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {Object.entries(graph.providerBreakdown)
                    .filter(([, count]) => count > 0)
                    .map(([prov, count]) => {
                      const meta = PROVIDER_META[prov as keyof typeof PROVIDER_META];
                      return (
                        <div
                          key={prov}
                          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 ${meta.badgeBgClass} ${meta.badgeTextClass}`}
                        >
                          <span className="text-[11px] font-bold">{meta.label}</span>
                          <span className="font-mono text-[11px] font-bold">{count}</span>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  {lang === 'id' ? 'Backend Remote State Terraform' : 'Terraform Remote State Backend'}
                </div>
                {graph.backend ? (
                  <div className="mt-2 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-md px-2 py-0.5 font-mono text-[11px] font-bold uppercase"
                        style={{
                          backgroundColor: 'var(--status-pass-bg)',
                          color: 'var(--status-pass-text)',
                        }}
                      >
                        backend &quot;{graph.backend.type}&quot;
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {graph.backend.file}:{graph.backend.line}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                      {Object.entries(graph.backend.config)
                        .map(([k, v]) => `${k}=${v}`)
                        .join(' | ')}
                    </div>
                  </div>
                ) : (
                  <div
                    className="mt-2 flex items-center gap-1.5 text-[11px] font-medium"
                    style={{ color: 'var(--status-med-text)' }}
                  >
                    <AlertIcon size={14} className="shrink-0" />
                    <span>
                      {lang === 'id'
                        ? 'Tidak ada blok remote backend (verifikasi handover tfstate lokal).'
                        : 'No remote backend block found (verify local tfstate handover).'}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  {lang === 'id' ? 'Ringkasan Kesehatan Handover' : 'Handover Health Summary'}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span
                    className="rounded-md px-2 py-1 font-mono text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--status-high-bg)',
                      color: 'var(--status-high-text)',
                    }}
                  >
                    {highCount} HIGH
                  </span>
                  <span
                    className="rounded-md px-2 py-1 font-mono text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--status-med-bg)',
                      color: 'var(--status-med-text)',
                    }}
                  >
                    {medCount} MED
                  </span>
                  <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs font-bold text-[var(--text-secondary)]">
                    {graph.parseWarnings.length} WARN
                  </span>
                </div>
                {graph.parseWarnings.length > 0 && (
                  <div
                    className="mt-2 max-h-14 space-y-0.5 overflow-y-auto font-mono text-[11px]"
                    style={{ color: 'var(--status-med-text)' }}
                  >
                    {graph.parseWarnings.map((w, idx) => (
                      <div key={idx}>
                        {w.file}:{w.line}: {w.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'modules' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <th className="py-1.5 pr-3">Module</th>
                    <th className="py-1.5 pr-3">Type</th>
                    <th className="py-1.5 pr-3">Source</th>
                    <th className="py-1.5 pr-3">Resources</th>
                    <th className="py-1.5">Location</th>
                  </tr>
                </thead>
                <tbody>
                  {graph.modules.map((m) => (
                    <tr key={m.id} className="border-b border-[var(--border-subtle)]/60">
                      <td className="py-1.5 pr-3 font-mono font-semibold text-[var(--gcp-blue-ink)]">
                        {m.id}
                      </td>
                      <td className="py-1.5 pr-3">
                        <span
                          className="rounded px-1.5 py-0.5 text-[11px] font-bold"
                          style={
                            m.isLocal
                              ? {
                                  backgroundColor: 'var(--status-pass-bg)',
                                  color: 'var(--status-pass-text)',
                                }
                              : {
                                  backgroundColor: 'var(--gcp-blue-tint)',
                                  color: 'var(--gcp-blue-ink)',
                                }
                          }
                        >
                          {m.isLocal ? 'Local' : 'External'}
                        </span>
                      </td>
                      <td className="py-1.5 pr-3 font-mono text-[11px] text-[var(--text-secondary)]">
                        {m.source}
                      </td>
                      <td className="py-1.5 pr-3 font-mono">{m.resourceCount}</td>
                      <td className="py-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                        {m.file}:{m.line}
                      </td>
                    </tr>
                  ))}
                  {graph.modules.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-[var(--text-muted)]">
                        No module calls in this root directory.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'variables' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <th className="py-1.5 pr-3">Variable</th>
                    <th className="py-1.5 pr-3">Type</th>
                    <th className="py-1.5 pr-3">Effective Value (.tfvars / default)</th>
                    <th className="py-1.5">Location</th>
                  </tr>
                </thead>
                <tbody>
                  {graph.variables.map((v) => {
                    const effective = v.tfvarsValue !== undefined ? v.tfvarsValue : v.defaultValue;
                    const isMissingRequired = !v.hasDefault && v.tfvarsValue === undefined;
                    return (
                      <tr key={v.name} className="border-b border-[var(--border-subtle)]/60">
                        <td className="py-1.5 pr-3 font-mono font-semibold text-[var(--text-primary)]">
                          var.{v.name}
                        </td>
                        <td className="py-1.5 pr-3 font-mono text-[11px] text-[var(--text-muted)]">
                          {v.type ?? 'any'}
                        </td>
                        <td className="py-1.5 pr-3 font-mono text-[11px]">
                          {isMissingRequired ? (
                            <span
                              className="rounded px-1.5 py-0.5 text-[11px] font-bold"
                              style={{
                                backgroundColor: 'var(--status-med-bg)',
                                color: 'var(--status-med-text)',
                              }}
                            >
                              {lang === 'id' ? 'Wajib (Belum ada .tfvars)' : 'Required (No .tfvars)'}
                            </span>
                          ) : v.sensitive ? (
                            <span style={{ color: 'var(--status-high-text)' }}>
                              *** sensitive ***
                            </span>
                          ) : (
                            <span className="text-[var(--gcp-blue-ink)]">
                              {typeof effective === 'object'
                                ? JSON.stringify(effective)
                                : String(effective)}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                          {v.file}:{v.line}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'outputs' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <th className="py-1.5 pr-3">Output</th>
                    <th className="py-1.5 pr-3">Expression</th>
                    <th className="py-1.5">Location</th>
                  </tr>
                </thead>
                <tbody>
                  {graph.outputs.map((o) => (
                    <tr key={o.name} className="border-b border-[var(--border-subtle)]/60">
                      <td className="py-1.5 pr-3 font-mono font-semibold text-[var(--gcp-blue-ink)]">
                        {o.name}
                      </td>
                      <td className="py-1.5 pr-3 font-mono text-[11px] text-[var(--text-secondary)]">
                        {o.valueExpr}
                      </td>
                      <td className="py-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                        {o.file}:{o.line}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                {(['ALL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSevFilter(sev)}
                    className="min-h-[34px] rounded-lg border px-2.5 text-[11px] font-bold transition-colors"
                    style={
                      sevFilter === sev
                        ? {
                            backgroundColor: 'var(--gcp-blue)',
                            color: 'var(--gcp-blue-contrast)',
                            borderColor: 'var(--gcp-blue)',
                          }
                        : {
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-secondary)',
                            borderColor: 'var(--border-subtle)',
                          }
                    }
                  >
                    {sev}
                  </button>
                ))}
              </div>

              {filteredFindings.length === 0 ? (
                <div
                  className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] p-3 font-medium"
                  style={{
                    backgroundColor: 'var(--status-pass-bg)',
                    color: 'var(--status-pass-text)',
                  }}
                >
                  <CheckIcon size={16} />
                  <span>{t.noFindings}</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                  {filteredFindings.map((f) => {
                    const sevStyle =
                      f.severity === 'HIGH'
                        ? {
                            backgroundColor: 'var(--status-high-bg)',
                            color: 'var(--status-high-text)',
                          }
                        : f.severity === 'MEDIUM'
                          ? {
                              backgroundColor: 'var(--status-med-bg)',
                              color: 'var(--status-med-text)',
                            }
                          : {
                              backgroundColor: 'var(--gcp-blue-tint)',
                              color: 'var(--gcp-blue-ink)',
                            };

                    return (
                      <div
                        key={f.id}
                        className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="rounded px-1.5 py-0.5 text-[11px] font-bold" style={sevStyle}>
                                {f.severity}
                              </span>
                              <span className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                                {f.ruleId}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              {f.file}:{f.line}
                            </span>
                          </div>
                          <div className="mt-1.5 font-semibold text-[var(--text-primary)]">
                            {f.title[lang]}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            {f.description[lang]}
                          </p>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                          <span
                            className="truncate text-[11px] font-medium"
                            style={{ color: 'var(--status-pass-text)' }}
                          >
                            {f.remediation[lang]}
                          </span>
                          {f.nodeId && (
                            <button
                              type="button"
                              onClick={() => onFocusNode(f.nodeId!)}
                              className="flex min-h-[44px] md:min-h-[34px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--gcp-blue-tint)',
                                color: 'var(--gcp-blue-ink)',
                              }}
                            >
                              <FocusTargetIcon size={13} />
                              <span>{lang === 'id' ? 'Fokus Node' : 'Focus'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
