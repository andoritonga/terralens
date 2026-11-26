import { analyzeWorkspace } from '../engine/analyzeWorkspace';
import { VirtualFileMap, WorkspaceAnalysisResult } from '../engine/types';

export interface WorkerRequest {
  requestId: number;
  files: VirtualFileMap;
  selectedRoot?: string;
  ignoredFilesCount?: number;
}

export interface WorkerResponse {
  requestId: number;
  result?: WorkspaceAnalysisResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { requestId, files, selectedRoot, ignoredFilesCount } = event.data;
  try {
    const result = analyzeWorkspace(files, { selectedRoot, ignoredFilesCount });
    const response: WorkerResponse = { requestId, result };
    self.postMessage(response);
  } catch (err) {
    const response: WorkerResponse = {
      requestId,
      error: err instanceof Error ? err.message : 'Failed to analyze Terraform workspace',
    };
    self.postMessage(response);
  }
};
