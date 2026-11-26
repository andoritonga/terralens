import JSZip from 'jszip';
import { VirtualFileMap } from '../engine/types';

export const MAX_ALLOWED_FILES = 1000;
export const MAX_TOTAL_TEXT_BYTES = 20 * 1024 * 1024; // 20 MB safety cap

const IGNORED_PATH_SEGMENTS = [
  '/.terraform/',
  '.terraform/',
  '/.git/',
  '.git/',
  '/node_modules/',
  'node_modules/',
];

const ALLOWED_EXTENSIONS = ['.tf', '.tfvars', '.tfvars.json', '.tf.json'];

export interface IngestionResult {
  files: VirtualFileMap;
  ignoredFilesCount: number;
  truncatedReason?: string;
  label: string;
}

export function shouldIgnorePath(rawPath: string): boolean {
  const norm = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  for (const seg of IGNORED_PATH_SEGMENTS) {
    if (norm.startsWith(seg) || norm.includes(seg)) return true;
  }
  const lower = norm.toLowerCase();
  if (lower.endsWith('.tfstate') || lower.includes('.tfstate.')) return true;
  if (lower.endsWith('.lock.hcl')) return true;
  return !ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function stripCommonTopFolder(files: VirtualFileMap): VirtualFileMap {
  const paths = Object.keys(files);
  if (paths.length === 0) return files;
  const firstSegs = paths.map((p) => p.split('/')[0]);
  const candidate = firstSegs[0];
  if (
    candidate &&
    paths.every((p) => p.includes('/') && p.startsWith(`${candidate}/`))
  ) {
    const out: VirtualFileMap = {};
    for (const [k, v] of Object.entries(files)) {
      out[k.slice(candidate.length + 1)] = v;
    }
    return out;
  }
  return files;
}

export async function ingestZipBlob(file: File): Promise<IngestionResult> {
  const zip = await JSZip.loadAsync(file);
  const rawFiles: VirtualFileMap = {};
  let ignoredFilesCount = 0;
  let totalBytes = 0;
  let fileCount = 0;
  let truncatedReason: string | undefined;

  const entries = Object.values(zip.files).filter((e) => !e.dir);
  for (const entry of entries) {
    if (shouldIgnorePath(entry.name)) {
      ignoredFilesCount++;
      continue;
    }
    if (fileCount >= MAX_ALLOWED_FILES) {
      truncatedReason = `Exceeded maximum limit of ${MAX_ALLOWED_FILES} Terraform files.`;
      break;
    }
    const content = await entry.async('string');
    const byteSize = new Blob([content]).size;
    if (totalBytes + byteSize > MAX_TOTAL_TEXT_BYTES) {
      truncatedReason = 'Exceeded 20 MB total HCL text safety limit.';
      break;
    }
    totalBytes += byteSize;
    fileCount++;
    rawFiles[entry.name.replace(/\\/g, '/').replace(/^\/+/, '')] = content;
  }

  return {
    files: stripCommonTopFolder(rawFiles),
    ignoredFilesCount,
    truncatedReason,
    label: file.name,
  };
}

export async function ingestFileList(fileList: FileList | File[]): Promise<IngestionResult> {
  const list = Array.from(fileList);
  if (list.length === 1 && list[0].name.toLowerCase().endsWith('.zip')) {
    return ingestZipBlob(list[0]);
  }

  const rawFiles: VirtualFileMap = {};
  let ignoredFilesCount = 0;
  let totalBytes = 0;
  let fileCount = 0;
  let truncatedReason: string | undefined;

  for (const file of list) {
    const relPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
      file.name;
    if (shouldIgnorePath(relPath)) {
      ignoredFilesCount++;
      continue;
    }
    if (fileCount >= MAX_ALLOWED_FILES) {
      truncatedReason = `Exceeded maximum limit of ${MAX_ALLOWED_FILES} Terraform files.`;
      break;
    }
    if (totalBytes + file.size > MAX_TOTAL_TEXT_BYTES) {
      truncatedReason = 'Exceeded 20 MB total HCL text safety limit.';
      break;
    }
    const content = await file.text();
    totalBytes += file.size;
    fileCount++;
    rawFiles[relPath.replace(/\\/g, '/').replace(/^\/+/, '')] = content;
  }

  const firstRel = (list[0] as File & { webkitRelativePath?: string })?.webkitRelativePath;
  const folderLabel = firstRel && firstRel.includes('/') ? firstRel.split('/')[0] : `${fileCount} files`;

  return {
    files: stripCommonTopFolder(rawFiles),
    ignoredFilesCount,
    truncatedReason,
    label: folderLabel,
  };
}

// Recursive FileSystemEntry traversal for Chromium/Firefox folder drag-and-drop
async function readAllDirectoryEntries(
  reader: FileSystemDirectoryReader,
): Promise<FileSystemEntry[]> {
  const all: FileSystemEntry[] = [];
  let batch: FileSystemEntry[];
  do {
    batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    all.push(...batch);
  } while (batch.length > 0);
  return all;
}

async function collectEntriesRecursively(
  entry: FileSystemEntry,
  prefix: string,
  acc: Array<{ path: string; file: File }>,
): Promise<void> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    acc.push({ path: prefix ? `${prefix}/${file.name}` : file.name, file });
  } else if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const dirName = dirEntry.name;
    if (dirName === '.terraform' || dirName === '.git' || dirName === 'node_modules') {
      return;
    }
    const children = await readAllDirectoryEntries(dirEntry.createReader());
    const nextPrefix = prefix ? `${prefix}/${dirName}` : dirName;
    for (const child of children) {
      await collectEntriesRecursively(child, nextPrefix, acc);
    }
  }
}

export async function ingestDataTransfer(dataTransfer: DataTransfer): Promise<IngestionResult> {
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const entries = items
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => e != null);

  if (entries.length === 0) {
    return ingestFileList(dataTransfer.files);
  }

  // Single .zip drop
  if (entries.length === 1 && entries[0].isFile && entries[0].name.toLowerCase().endsWith('.zip')) {
    const file = await new Promise<File>((resolve, reject) => {
      (entries[0] as FileSystemFileEntry).file(resolve, reject);
    });
    return ingestZipBlob(file);
  }

  const collected: Array<{ path: string; file: File }> = [];
  for (const entry of entries) {
    await collectEntriesRecursively(entry, '', collected);
  }

  const rawFiles: VirtualFileMap = {};
  let ignoredFilesCount = 0;
  let totalBytes = 0;
  let fileCount = 0;
  let truncatedReason: string | undefined;

  for (const item of collected) {
    if (shouldIgnorePath(item.path)) {
      ignoredFilesCount++;
      continue;
    }
    if (fileCount >= MAX_ALLOWED_FILES) {
      truncatedReason = `Exceeded maximum limit of ${MAX_ALLOWED_FILES} Terraform files.`;
      break;
    }
    if (totalBytes + item.file.size > MAX_TOTAL_TEXT_BYTES) {
      truncatedReason = 'Exceeded 20 MB total HCL text safety limit.';
      break;
    }
    rawFiles[item.path] = await item.file.text();
    totalBytes += item.file.size;
    fileCount++;
  }

  return {
    files: stripCommonTopFolder(rawFiles),
    ignoredFilesCount,
    truncatedReason,
    label: entries.length === 1 ? entries[0].name : `${fileCount} dropped files`,
  };
}
