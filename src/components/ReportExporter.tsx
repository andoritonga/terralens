import React from 'react';
import { exportGraphAsDrawioFile } from '../drawio/drawioExporter';
import { InfraGraph } from '../engine/types';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import { DiagramIcon, DownloadIcon, FileDocIcon, ImageIcon, PrintIcon } from './GcpIcons';
import { PROVIDER_META } from './providerMeta';

interface ReportExporterProps {
  graph: InfraGraph;
  workspaceLabel: string;
  lang: Lang;
  darkMode: boolean;
  canvasCaptureRef: React.RefObject<HTMLDivElement>;
}

export async function exportTopologyImage(
  el: HTMLElement | null,
  format: 'png' | 'svg',
  darkMode: boolean,
): Promise<void> {
  if (!el) return;
  const bg = darkMode ? '#17181b' : '#f1f3f4';
  try {
    const { toPng, toSvg } = await import('html-to-image');
    const dataUrl =
      format === 'png'
        ? await toPng(el, { pixelRatio: 2, backgroundColor: bg })
        : await toSvg(el, { backgroundColor: bg });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `terralens-topology.${format}`;
    a.click();
  } catch {
    // Capture skipped if canvas is empty
  }
}

export function exportHandoverMarkdown(
  graph: InfraGraph,
  workspaceLabel: string,
  lang: Lang,
): void {
  const md = buildHandoverMarkdown(graph, workspaceLabel, lang);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'terralens-handover-report.md';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildHandoverMarkdown(
  graph: InfraGraph,
  workspaceLabel: string,
  lang: Lang,
): string {
  const lines: string[] = [];
  lines.push(`# TerraLens Handover Report: ${workspaceLabel}`);
  lines.push('');
  lines.push(`- **Root Directory:** \`${graph.rootDirectory || '.'}\``);
  lines.push(`- **Containers (VPC / Subnet):** ${graph.containers.length}`);
  lines.push(`- **Resources & Data Sources:** ${graph.nodes.length}`);
  lines.push(`- **Modules Called:** ${graph.modules.length}`);
  lines.push(
    `- **Remote Backend:** ${
      graph.backend
        ? `\`${graph.backend.type}\` (${graph.backend.file}:${graph.backend.line})`
        : 'None configured'
    }`,
  );
  lines.push('');

  lines.push('## Provider Inventory');
  for (const [prov, count] of Object.entries(graph.providerBreakdown)) {
    if (count > 0) {
      lines.push(`- **${PROVIDER_META[prov as keyof typeof PROVIDER_META].label}:** ${count}`);
    }
  }
  lines.push('');

  lines.push('## Modules');
  if (graph.modules.length === 0) {
    lines.push('_None_');
  } else {
    lines.push('| Module | Source | Type | Resources | Location |');
    lines.push('|---|---|---|---|---|');
    for (const m of graph.modules) {
      lines.push(
        `| \`${m.id}\` | \`${m.source}\` | ${m.isLocal ? 'Local' : 'External'} | ${m.resourceCount} | \`${m.file}:${m.line}\` |`,
      );
    }
  }
  lines.push('');

  lines.push('## Security & Handover Findings');
  if (graph.securityFindings.length === 0) {
    lines.push('No security findings detected.');
  } else {
    for (const f of graph.securityFindings) {
      lines.push(
        `- **[${f.severity}] ${f.ruleId}: ${f.title[lang]}** (\`${f.file}:${f.line}\`): ${f.description[lang]} *Remediation:* ${f.remediation[lang]}`,
      );
    }
  }
  lines.push('');
  return lines.join('\n');
}

export function ReportExporter({
  graph,
  workspaceLabel,
  lang,
  darkMode,
  canvasCaptureRef,
}: ReportExporterProps) {
  const t = TRANSLATIONS[lang];

  const exportImage = (format: 'png' | 'svg') => {
    void exportTopologyImage(canvasCaptureRef.current, format, darkMode);
  };

  const exportMarkdown = () => {
    exportHandoverMarkdown(graph, workspaceLabel, lang);
  };

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => exportImage('png')}
        className="flex min-h-[44px] md:min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        aria-label="Export PNG"
      >
        <ImageIcon size={14} className="text-[var(--gcp-blue-ink)]" />
        <span>{t.exportPng}</span>
      </button>
      <button
        type="button"
        onClick={() => exportImage('svg')}
        className="hidden sm:flex min-h-[44px] md:min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        aria-label="Export SVG"
      >
        <DownloadIcon size={14} className="text-[var(--gcp-blue-ink)]" />
        <span>{t.exportSvg}</span>
      </button>
      <button
        type="button"
        onClick={() => exportGraphAsDrawioFile(graph, workspaceLabel)}
        className="flex min-h-[44px] md:min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        aria-label="Export Draw.io XML"
      >
        <DiagramIcon size={14} className="text-[var(--gcp-blue-ink)]" />
        <span>{t.exportDrawio}</span>
      </button>
      <button
        type="button"
        onClick={exportMarkdown}
        className="flex min-h-[44px] md:min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        aria-label="Export Handover Markdown"
      >
        <FileDocIcon size={14} />
        <span className="hidden md:inline">{t.exportMd}</span>
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        className="flex min-h-[44px] md:min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        aria-label="Print A4 Handover PDF"
      >
        <PrintIcon size={14} />
        <span className="hidden lg:inline">{t.exportPdf}</span>
      </button>
    </div>
  );
}

export function PrintHandoverSheet({
  graph,
  workspaceLabel,
  lang,
}: {
  graph: InfraGraph;
  workspaceLabel: string;
  lang: Lang;
}) {
  return (
    <div className="print-report-sheet p-6 text-slate-900">
      <div className="mb-4 flex items-end justify-between border-b-2 border-slate-900 pb-3">
        <div>
          <div className="text-2xl font-bold">TerraLens Handover &amp; Audit Report</div>
          <p className="text-sm text-slate-600">
            Workspace: {workspaceLabel} | Root: {graph.rootDirectory || '.'}
          </p>
        </div>
        <div className="font-mono text-xs text-slate-500">Zero-Upload Client Analysis</div>
      </div>

      <div className="mb-5 grid grid-cols-4 gap-3 text-center">
        <div className="rounded border border-slate-300 p-2">
          <div className="text-lg font-bold">{graph.containers.length}</div>
          <div className="text-xs text-slate-600">VPC / Subnets</div>
        </div>
        <div className="rounded border border-slate-300 p-2">
          <div className="text-lg font-bold">{graph.nodes.length}</div>
          <div className="text-xs text-slate-600">Resources</div>
        </div>
        <div className="rounded border border-slate-300 p-2">
          <div className="text-lg font-bold">{graph.modules.length}</div>
          <div className="text-xs text-slate-600">Modules</div>
        </div>
        <div className="rounded border border-slate-300 p-2">
          <div className="text-lg font-bold">{graph.securityFindings.length}</div>
          <div className="text-xs text-slate-600">Findings</div>
        </div>
      </div>

      <h2 className="mb-2 text-base font-bold">Remote State &amp; Modules</h2>
      <p className="mb-3 font-mono text-xs">
        Backend:{' '}
        {graph.backend
          ? `${graph.backend.type} (${Object.entries(graph.backend.config)
              .map(([k, v]) => `${k}=${v}`)
              .join(', ')})`
          : 'Not configured'}
      </p>

      <h2 className="mb-2 text-base font-bold">Security Audit Findings</h2>
      <table className="mb-4 w-full border-collapse border border-slate-300 text-xs">
        <thead>
          <tr className="bg-slate-100">
            <th className="border border-slate-300 p-1.5 text-left">Severity</th>
            <th className="border border-slate-300 p-1.5 text-left">Rule</th>
            <th className="border border-slate-300 p-1.5 text-left">Finding &amp; Location</th>
            <th className="border border-slate-300 p-1.5 text-left">Remediation</th>
          </tr>
        </thead>
        <tbody>
          {graph.securityFindings.map((f) => (
            <tr key={f.id}>
              <td className="border border-slate-300 p-1.5 font-bold">{f.severity}</td>
              <td className="border border-slate-300 p-1.5 font-mono">{f.ruleId}</td>
              <td className="border border-slate-300 p-1.5">
                <div className="font-semibold">{f.title[lang]}</div>
                <div className="font-mono text-[11px] text-slate-600">
                  {f.file}:{f.line}
                </div>
              </td>
              <td className="border border-slate-300 p-1.5">{f.remediation[lang]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
