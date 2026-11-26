import { analyzeWorkspace, AnalyzeOptions } from '../engine/analyzeWorkspace';
import { VirtualFileMap, WorkspaceAnalysisResult } from '../engine/types';
import type { WorkerRequest, WorkerResponse } from '../worker/hclWorker';

let workerInstance: Worker | null = null;
let seq = 0;

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../worker/hclWorker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return workerInstance;
}

export function analyzeWorkspaceAsync(
  files: VirtualFileMap,
  options: AnalyzeOptions = {},
): Promise<WorkspaceAnalysisResult> {
  const worker = getWorker();
  if (!worker) {
    return Promise.resolve(analyzeWorkspace(files, options));
  }

  return new Promise((resolve, reject) => {
    const requestId = ++seq;
    const handleMessage = (event: MessageEvent<WorkerResponse>) => {
      if (event.data.requestId !== requestId) return;
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      if (event.data.error) {
        reject(new Error(event.data.error));
      } else if (event.data.result) {
        resolve(event.data.result);
      }
    };

    const handleError = (err: ErrorEvent) => {
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      reject(new Error(err.message || 'Worker execution failed'));
    };

    worker.addEventListener('message', handleMessage);
    worker.addEventListener('error', handleError);

    const req: WorkerRequest = {
      requestId,
      files,
      selectedRoot: options.selectedRoot,
      ignoredFilesCount: options.ignoredFilesCount,
    };
    worker.postMessage(req);
  });
}

export function terminateWorkspaceWorker(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
}
