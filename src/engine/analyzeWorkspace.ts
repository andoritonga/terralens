import { buildInfraGraph } from './graphBuilder';
import { resolveWorkspace } from './resolver';
import { VirtualFileMap, WorkspaceAnalysisResult } from './types';

export interface AnalyzeOptions {
  selectedRoot?: string;
  ignoredFilesCount?: number;
}

export function analyzeWorkspace(
  files: VirtualFileMap,
  options: AnalyzeOptions = {},
): WorkspaceAnalysisResult {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const resolved = resolveWorkspace(files, options.selectedRoot);
  const graph = buildInfraGraph(resolved, files);
  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    graph,
    detectedRoots: resolved.detectedRoots,
    selectedRoot: resolved.rootDirectory,
    totalFilesScanned: Object.keys(files).length,
    tfFilesParsed: resolved.tfFilesParsed,
    ignoredFilesCount: options.ignoredFilesCount ?? 0,
    parseDurationMs: Math.max(1, Math.round(end - start)),
  };
}
