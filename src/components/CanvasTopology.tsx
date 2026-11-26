import React, { useEffect, useMemo, useState } from 'react';
import {
  Controls,
  Handle,
  MiniMap,
  NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import {
  ContainerFlowData,
  ResourceFlowData,
  TerraFlowNode,
  computeCompoundFlowLayout,
} from '../engine/layoutEngine';
import { InfraGraph, ProviderId, ServiceCategory } from '../engine/types';
import { Lang, TRANSLATIONS } from '../i18n/translations';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CollapseIcon,
  ExpandIcon,
  FitViewIcon,
  MapIcon,
  SearchIcon,
} from './GcpIcons';
import { PROVIDER_META, getCategoryIcon } from './providerMeta';

interface ContainerNodePropsWithToggle extends ContainerFlowData {
  onToggleCollapse?: (containerId: string) => void;
}

function CloudContainerNode({ data }: NodeProps<TerraFlowNode>) {
  const cData = data as ContainerNodePropsWithToggle;
  const { container, isCollapsed, childCount, findingCount, onToggleCollapse } = cData;
  const meta = PROVIDER_META[container.provider];
  const isVpc = container.kind === 'vpc';

  return (
    <div
      className="h-full w-full rounded-xl transition-colors"
      style={{
        border: `1.5px ${isVpc ? 'solid' : 'dashed'} ${meta.borderHex}`,
        backgroundColor: isVpc ? 'var(--container-vpc-bg)' : 'var(--container-sub-bg)',
      }}
    >
      <div
        className="flex items-center justify-between gap-2 rounded-t-[10px] border-b px-3 py-2"
        style={{
          borderColor: meta.borderHex,
          backgroundColor: 'var(--bg-elevated)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse?.(container.id);
            }}
            aria-label={isCollapsed ? `Expand ${container.label}` : `Collapse ${container.label}`}
            className="flex h-11 w-11 md:h-7 md:w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
          >
            {isCollapsed ? <ChevronRightIcon size={14} /> : <ChevronDownIcon size={14} />}
          </button>
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${meta.badgeBgClass} ${meta.badgeTextClass}`}
          >
            {container.kind === 'vpc' ? `${meta.short} VPC` : 'SUBNET'}
          </span>
          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
            {container.label}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {container.cidr && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--gcp-blue-ink)]">
              {container.cidr}
            </span>
          )}
          {container.region && (
            <span className="hidden sm:inline rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {container.region}
            </span>
          )}
          <span className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
            {childCount}
          </span>
          {findingCount > 0 && (
            <span
              className="flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold"
              style={{
                backgroundColor: 'var(--status-high-bg)',
                color: 'var(--status-high-text)',
              }}
            >
              <AlertIcon size={11} />
              {findingCount}
            </span>
          )}
        </div>
      </div>

      {isCollapsed && (
        <div className="truncate px-3 py-2 font-mono text-[11px] text-[var(--text-muted)]">
          {container.subtitle} ({childCount} resources)
        </div>
      )}

      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !opacity-0" />
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !opacity-0" />
    </div>
  );
}

function CloudResourceNode({ data }: NodeProps<TerraFlowNode>) {
  const rData = data as ResourceFlowData;
  const { resource, findingCount, highestSeverity, dimmed, highlightRole, onSelectResource } = rData;
  const meta = PROVIDER_META[resource.provider];
  const Icon = getCategoryIcon(resource.category);

  const ringClass =
    highlightRole === 'selected'
      ? 'ring-2 ring-[var(--gcp-blue)] border-[var(--gcp-blue)]'
      : highlightRole === 'upstream'
        ? 'ring-2 ring-[#1A73E8] border-[#1A73E8]'
        : highlightRole === 'downstream'
          ? 'ring-2 ring-[#C2410C] border-[#C2410C]'
          : highestSeverity === 'HIGH'
            ? 'border-[var(--status-high-border)] hover:border-[var(--gcp-blue)]'
            : 'border-[var(--border-subtle)] hover:border-[var(--gcp-blue)]';

  const severityStyle =
    highestSeverity === 'HIGH'
      ? { backgroundColor: 'var(--status-high-bg)', color: 'var(--status-high-text)' }
      : highestSeverity === 'MEDIUM'
        ? { backgroundColor: 'var(--status-med-bg)', color: 'var(--status-med-text)' }
        : { backgroundColor: 'var(--gcp-blue-tint)', color: 'var(--gcp-blue-ink)' };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${resource.label} (${resource.subtitle})`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onSelectResource?.(resource.id);
        }
      }}
      className={`group relative flex h-full w-full flex-col justify-between rounded-xl border bg-[var(--bg-card)] px-3 py-2 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gcp-blue)] ${ringClass}`}
      style={{ opacity: dimmed ? 0.28 : 1 }}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-0 !bg-[var(--border-strong)]"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-0 !bg-[var(--gcp-blue)]"
      />

      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${meta.badgeBgClass} ${meta.badgeTextClass}`}
          >
            <Icon size={15} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {resource.label}
            </div>
            <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
              {resource.subtitle}
            </div>
          </div>
        </div>

        {findingCount > 0 && (
          <span
            className="flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold"
            style={severityStyle}
          >
            <AlertIcon size={11} />
            {findingCount}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-1 pt-1">
        <div className="flex min-w-0 items-center gap-1 overflow-hidden">
          <span
            className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${meta.badgeBgClass} ${meta.badgeTextClass}`}
          >
            {meta.short}
          </span>
          {resource.modulePath && (
            <span className="truncate rounded bg-[var(--bg-elevated)] px-1 font-mono text-[11px] text-[var(--text-secondary)]">
              {resource.modulePath.replace(/^module\./, 'mod:')}
            </span>
          )}
          {resource.expressionBadges.slice(0, 1).map((badge) => (
            <span
              key={badge}
              className="rounded bg-[var(--bg-elevated)] px-1 font-mono text-[11px] text-[var(--text-secondary)]"
            >
              {badge}
            </span>
          ))}
        </div>

        <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
          L{resource.startLine}
        </span>
      </div>
    </div>
  );
}

const NODE_TYPES = {
  cloudContainer: CloudContainerNode,
  cloudResource: CloudResourceNode,
};

interface CanvasTopologyProps {
  graph: InfraGraph;
  lang: Lang;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  canvasCaptureRef?: React.RefObject<HTMLDivElement>;
  emptyAction?: React.ReactNode;
}

function CanvasInner({
  graph,
  lang,
  selectedNodeId,
  onSelectNode,
  canvasCaptureRef,
  emptyAction,
}: CanvasTopologyProps) {
  const t = TRANSLATIONS[lang];
  const { fitView } = useReactFlow();

  const [searchQuery, setSearchQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<'all' | ProviderId>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ServiceCategory>('all');
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const c of graph.containers) {
      if (c.collapsedByDefault) initial.add(c.id);
    }
    return initial;
  });

  useEffect(() => {
    const next = new Set<string>();
    for (const c of graph.containers) {
      if (c.collapsedByDefault) next.add(c.id);
    }
    setCollapsedIds(next);
    const timer = setTimeout(() => {
      fitView({ padding: 0.18, duration: 180 });
    }, 60);
    return () => clearTimeout(timer);
  }, [graph, fitView]);

  const toggleCollapse = (cid: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cid)) next.delete(cid);
      else next.add(cid);
      return next;
    });
  };

  const { flowNodes, flowEdges } = useMemo(() => {
    const layout = computeCompoundFlowLayout(graph, {
      collapsedIds,
      searchQuery,
      providerFilter,
      categoryFilter,
      selectedNodeId,
    });
    for (const fn of layout.flowNodes) {
      if (fn.type === 'cloudContainer') {
        (fn.data as ContainerNodePropsWithToggle).onToggleCollapse = toggleCollapse;
      } else if (fn.type === 'cloudResource') {
        (fn.data as ResourceFlowData).onSelectResource = (nodeId: string) => onSelectNode(nodeId);
      }
    }
    return layout;
  }, [graph, collapsedIds, searchQuery, providerFilter, categoryFilter, selectedNodeId, onSelectNode]);

  const hasGraphContent = graph.nodes.length > 0 || graph.containers.length > 0;
  const hasVisibleNodes = flowNodes.length > 0;
  const isFilteredOut = hasGraphContent && !hasVisibleNodes;

  const resetFilters = () => {
    setSearchQuery('');
    setProviderFilter('all');
    setCategoryFilter('all');
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Liquid Glass Element 1/2 (R-10): Docked Canvas Command Bar (0px overlap on topology) */}
      {hasGraphContent && (
        <div
          role="region"
          aria-label="Topology filter and viewport controls"
          className="liquid-glass-dock z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2"
        >
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[160px] sm:flex-initial">
              <label htmlFor="canvas-search" className="sr-only">
                {t.searchLabel}
              </label>
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
                <SearchIcon size={15} />
              </span>
              <input
                id="canvas-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="min-h-[44px] md:min-h-[36px] w-full sm:w-48 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="provider-filter" className="sr-only">
                {t.providerFilterLabel}
              </label>
              <select
                id="provider-filter"
                value={providerFilter}
                onChange={(e) => setProviderFilter(e.target.value as 'all' | ProviderId)}
                className="min-h-[44px] md:min-h-[36px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
              >
                <option value="all">{t.allProviders}</option>
                <option value="gcp">Google Cloud</option>
                <option value="alicloud">Alibaba Cloud</option>
                <option value="aws">AWS</option>
                <option value="azurerm">Azure</option>
                <option value="terraform">Modules / TF</option>
              </select>

              <label htmlFor="category-filter" className="sr-only">
                {t.categoryFilterLabel}
              </label>
              <select
                id="category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | ServiceCategory)}
                className="hidden sm:block min-h-[44px] md:min-h-[36px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
              >
                <option value="all">{t.allCategories}</option>
                <option value="network">{t.filterServiceNetwork}</option>
                <option value="kubernetes">Kubernetes (GKE / ACK)</option>
                <option value="compute">{t.filterServiceCompute}</option>
                <option value="database">{t.filterServiceDatabase}</option>
                <option value="storage">{t.filterServiceStorage}</option>
                <option value="security">{t.filterServiceSecurity}</option>
                <option value="loadbalancer">Load Balancer</option>
                <option value="serverless">Serverless</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              {graph.containers.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setCollapsedIds(new Set(graph.containers.map((c) => c.id)))}
                    className="flex min-h-[44px] min-w-[44px] md:min-h-[34px] md:min-w-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    aria-label={t.collapseAll}
                    title={t.collapseAll}
                  >
                    <CollapseIcon size={14} />
                    <span className="hidden lg:inline">{t.collapseAll}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollapsedIds(new Set())}
                    className="flex min-h-[44px] min-w-[44px] md:min-h-[34px] md:min-w-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                    aria-label={t.expandAll}
                    title={t.expandAll}
                  >
                    <ExpandIcon size={14} />
                    <span className="hidden lg:inline">{t.expandAll}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => fitView({ padding: 0.18, duration: 180 })}
                className="flex min-h-[44px] min-w-[44px] md:min-h-[34px] md:min-w-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--gcp-blue-ink)] hover:bg-[var(--gcp-blue-tint)]"
                aria-label={t.fitView}
                title={t.fitView}
              >
                <FitViewIcon size={14} />
                <span className="hidden sm:inline">{t.fitView}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMiniMap((v) => !v)}
                aria-pressed={showMiniMap}
                className={`hidden sm:flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  showMiniMap
                    ? 'border-[var(--gcp-blue)] bg-[var(--gcp-blue-tint)] text-[var(--gcp-blue-ink)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
                aria-label={t.toggleMiniMap}
              >
                <MapIcon size={14} />
                <span className="hidden xl:inline">{t.toggleMiniMap}</span>
              </button>
            </div>

            {selectedNodeId && (
              <div className="hidden xl:flex items-center gap-2 border-l border-[var(--border-subtle)] pl-2 text-[11px] font-medium">
                <span className="text-[var(--gcp-blue-ink)]">
                  {lang === 'id' ? 'Biru: Hulu' : 'Blue: Upstream'}
                </span>
                <span className="text-[#9A3412] dark:text-[#FDBA74]">
                  {lang === 'id' ? 'Oranye: Hilir' : 'Orange: Downstream'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Drafting Plane (R-07: Clean calm GCP Console matte canvas without dot-grid clutter) */}
      <div ref={canvasCaptureRef} className="relative flex-1 min-h-0 w-full">
        {!hasGraphContent ? (
          <div className="flex h-full w-full items-center justify-center p-6">
            {emptyAction ?? (
              <div className="text-center text-sm text-[var(--text-muted)]">
                {t.noResources}
              </div>
            )}
          </div>
        ) : isFilteredOut ? (
          <div className="flex h-full w-full items-center justify-center p-6">
            <div className="max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center shadow-sm">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {t.filteredEmptyTitle}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {t.filteredEmptyDesc}
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--gcp-blue)',
                  color: 'var(--gcp-blue-contrast)',
                }}
              >
                {t.resetFilters}
              </button>
            </div>
          </div>
        ) : (
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            nodesFocusable={true}
            onNodeClick={(_evt, node) => {
              if (node.type === 'cloudResource') {
                onSelectNode(node.id);
              }
            }}
            onPaneClick={() => onSelectNode(null)}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            minZoom={0.15}
            maxZoom={2}
            proOptions={{ hideAttribution: true }}
          >
            <Controls showInteractive={false} showFitView={false} />
            {showMiniMap && (
              <MiniMap
                pannable
                zoomable
                className="hidden sm:block"
                nodeColor={(n) => {
                  if (n.type === 'cloudContainer') return 'rgba(26, 115, 232, 0.22)';
                  const d = n.data as ResourceFlowData | undefined;
                  return d?.resource ? PROVIDER_META[d.resource.provider].accentHex : '#5F6368';
                }}
              />
            )}
          </ReactFlow>
        )}
      </div>
    </div>
  );
}

export function CanvasTopology(props: CanvasTopologyProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}
