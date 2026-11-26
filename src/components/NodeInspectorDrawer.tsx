import { useState } from 'react';
import { InfraGraph, ResourceNode } from '../engine/types';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import { AlertIcon, CheckIcon, CloseIcon, CopyIcon, FileDocIcon } from './GcpIcons';
import { PROVIDER_META } from './providerMeta';

interface NodeInspectorDrawerProps {
  graph: InfraGraph;
  selectedNodeId: string | null;
  lang: Lang;
  onSelectNode: (nodeId: string | null) => void;
}

export function NodeInspectorDrawer({
  graph,
  selectedNodeId,
  lang,
  onSelectNode,
}: NodeInspectorDrawerProps) {
  const t = TRANSLATIONS[lang];
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const node: ResourceNode | undefined = graph.nodes.find((n) => n.id === selectedNodeId);
  if (!node) return null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const meta = PROVIDER_META[node.provider];
  const nodeFindings = graph.securityFindings.filter((f) => f.nodeId === node.id);

  const upstreamNodes = graph.edges
    .filter((e) => e.target === node.id)
    .map((e) => graph.nodes.find((n) => n.id === e.source))
    .filter((n): n is ResourceNode => Boolean(n));

  const downstreamNodes = graph.edges
    .filter((e) => e.source === node.id)
    .map((e) => graph.nodes.find((n) => n.id === e.target))
    .filter((n): n is ResourceNode => Boolean(n));

  const attrEntries = Object.entries(node.attributes).filter(
    ([, val]) => val !== undefined && typeof val !== 'object',
  );

  return (
    /* Liquid Glass Element 2/2 (R-10): Contextual Resource Inspector (Docked Side Panel on Desktop) */
    <aside
      aria-label={t.inspectorTitle}
      className="liquid-glass-inspector fixed inset-x-2 bottom-2 top-24 z-30 flex flex-col overflow-hidden md:static md:inset-auto md:z-auto md:h-full md:w-[360px] md:shrink-0 md:rounded-none md:border-y-0 md:border-r-0 md:border-l md:border-[var(--border-subtle)] md:shadow-none"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${meta.badgeBgClass} ${meta.badgeTextClass}`}
            >
              {meta.label}
            </span>
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {node.category}
            </span>
          </div>
          <h2 className="mt-1.5 truncate text-sm font-bold text-[var(--text-primary)]">
            {node.label}
          </h2>
          <p className="truncate font-mono text-[11px] font-medium text-[var(--gcp-blue-ink)]">
            {node.address}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSelectNode(null)}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          aria-label="Close Inspector"
        >
          <CloseIcon size={16} />
        </button>
      </div>

      {/* Body with solid high-contrast inner wells for WCAG AA readability */}
      <div className="custom-scrollbar flex-1 space-y-3.5 overflow-y-auto p-4 text-xs">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">
            {t.sourceLocation}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 truncate font-mono text-[11px] text-[var(--text-primary)]">
              <FileDocIcon size={14} className="shrink-0 text-[var(--gcp-blue-ink)]" />
              <span className="truncate">
                {node.file}:{node.startLine}-{node.endLine}
              </span>
            </span>
            <button
              type="button"
              onClick={() => copyText('loc', `${node.file}:${node.startLine}`)}
              className="flex min-h-[44px] min-w-[44px] md:min-h-[34px] md:min-w-[34px] shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              aria-label="Copy source location"
            >
              {copiedId === 'loc' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            </button>
          </div>
        </div>

        {nodeFindings.length > 0 && (
          <div className="space-y-2">
            <div
              className="flex items-center gap-1.5 text-[11px] font-bold"
              style={{ color: 'var(--status-high-text)' }}
            >
              <AlertIcon size={14} />
              <span>
                {t.securityIssues} ({nodeFindings.length})
              </span>
            </div>
            {nodeFindings.map((finding) => (
              <div
                key={finding.id}
                className="space-y-1.5 rounded-lg border p-3"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--status-high-border)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-[11px] font-bold"
                    style={{ color: 'var(--status-high-text)' }}
                  >
                    {finding.ruleId}
                  </span>
                  <span
                    className="rounded px-1.5 py-0.5 text-[11px] font-bold"
                    style={{
                      backgroundColor: 'var(--status-high-bg)',
                      color: 'var(--status-high-text)',
                    }}
                  >
                    {finding.severity}
                  </span>
                </div>
                <div className="font-semibold text-[var(--text-primary)]">
                  {finding.title[lang]}
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {finding.description[lang]}
                </p>
                <p className="text-[11px] font-medium" style={{ color: 'var(--status-pass-text)' }}>
                  {finding.remediation[lang]}
                </p>
                {finding.fixSnippet && (
                  <div className="relative mt-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-well)] p-2">
                    <button
                      type="button"
                      onClick={() => copyText(finding.id, finding.fixSnippet!)}
                      className="float-right min-h-[36px] md:min-h-[28px] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
                    >
                      {copiedId === finding.id ? t.copied : t.copyCode}
                    </button>
                    <pre className="overflow-x-auto font-mono text-[11px] text-[var(--text-primary)]">
                      {finding.fixSnippet}
                    </pre>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Blast Radius Upstream / Downstream */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5">
          <div>
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">
              {t.upstreamDeps} ({upstreamNodes.length})
            </div>
            {upstreamNodes.length === 0 ? (
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">{t.upstreamNone}</div>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {upstreamNodes.map((un) => (
                  <button
                    key={un.id}
                    type="button"
                    onClick={() => onSelectNode(un.id)}
                    className="min-h-[44px] md:min-h-[34px] rounded-md border border-[var(--border-subtle)] bg-[var(--gcp-blue-tint)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--gcp-blue-ink)]"
                  >
                    {un.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">
              {t.downstreamDeps} ({downstreamNodes.length})
            </div>
            {downstreamNodes.length === 0 ? (
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">{t.downstreamNone}</div>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {downstreamNodes.map((dn) => (
                  <button
                    key={dn.id}
                    type="button"
                    onClick={() => onSelectNode(dn.id)}
                    className="min-h-[44px] md:min-h-[34px] rounded-md border border-[var(--border-subtle)] bg-[#FFF0E6] dark:bg-[#FB923C]/15 px-2.5 py-1 font-mono text-[11px] font-medium text-[#9A3412] dark:text-[#FDBA74]"
                  >
                    {dn.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {attrEntries.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
              {t.resolvedAttrs}
            </div>
            {attrEntries.slice(0, 12).map(([k, v]) => (
              <div
                key={k}
                className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 last:border-b-0"
              >
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">{k}</span>
                <span className="max-w-[165px] truncate font-mono text-[11px] font-medium text-[var(--text-primary)]">
                  {String(v)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {lang === 'id' ? 'Blok Kode HCL' : 'HCL Block'}
            </span>
            <button
              type="button"
              onClick={() => copyText('hcl', node.sourceSnippet)}
              className="min-h-[40px] md:min-h-[30px] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--gcp-blue-ink)]"
            >
              {copiedId === 'hcl' ? t.copied : t.copyCode}
            </button>
          </div>
          <pre className="custom-scrollbar max-h-56 overflow-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-well)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
            {node.sourceSnippet}
          </pre>
        </div>
      </div>
    </aside>
  );
}
