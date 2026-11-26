import { parseHclFile, parseTfvarsFile } from './parser';
import {
  BackendInfo,
  HclBlock,
  HclValue,
  ModuleCallInfo,
  OutputInfo,
  ParsedFileResult,
  ParseWarning,
  VariableInfo,
  VirtualFileMap,
} from './types';

const MAX_MODULE_DEPTH = 10;

export interface ExpandedBlock {
  block: HclBlock;
  modulePrefix?: string;
  resolvedAttributes: Record<string, HclValue>;
  rawAttributes: Record<string, string>;
  resolvedReferences: string[];
  providerAlias?: string;
}

export interface ResolvedWorkspace {
  rootDirectory: string;
  detectedRoots: string[];
  expandedBlocks: ExpandedBlock[];
  externalModuleCalls: ModuleCallInfo[];
  allModuleCalls: ModuleCallInfo[];
  variables: VariableInfo[];
  outputs: OutputInfo[];
  backend?: BackendInfo;
  parseWarnings: ParseWarning[];
  tfFilesParsed: number;
  defaultRegionByProvider: Record<string, string>;
}

export function normalizePath(path: string): string {
  const cleaned = path.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts: string[] = [];
  for (const part of cleaned.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join('/');
}

export function dirName(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

export function joinRelativeDir(baseDir: string, relativeSource: string): string {
  const cleanSource = relativeSource.replace(/\\/g, '/').replace(/\/+$/, '');
  const combined = baseDir ? `${baseDir}/${cleanSource}` : cleanSource;
  return normalizePath(combined);
}

export function isLocalModuleSource(source: string): boolean {
  return source.startsWith('./') || source.startsWith('../') || source.startsWith('.\\');
}

export function detectRootDirectories(files: VirtualFileMap): string[] {
  const tfDirs = new Set<string>();
  const parsedCache = new Map<string, ParsedFileResult>();

  for (const [rawPath, content] of Object.entries(files)) {
    const norm = normalizePath(rawPath);
    if (!norm.endsWith('.tf')) continue;
    tfDirs.add(dirName(norm));
    parsedCache.set(norm, parseHclFile(norm, content));
  }

  if (tfDirs.size === 0) return [''];

  // Any directory referenced by a local `module` call is a child module, not a root
  const referencedLocalModules = new Set<string>();
  const dirsWithProviderOrBackend = new Set<string>();

  for (const [filePath, parsed] of parsedCache.entries()) {
    const curDir = dirName(filePath);
    for (const block of parsed.blocks) {
      if (block.type === 'provider') {
        dirsWithProviderOrBackend.add(curDir);
      }
      if (block.type === 'terraform' && block.blocks.some((b) => b.type === 'backend')) {
        dirsWithProviderOrBackend.add(curDir);
      }
      if (block.type === 'module') {
        const src = block.attributes.source?.value;
        if (typeof src === 'string' && isLocalModuleSource(src)) {
          referencedLocalModules.add(joinRelativeDir(curDir, src));
        }
      }
    }
  }

  const candidateRoots = Array.from(tfDirs).filter((dir) => {
    if (referencedLocalModules.has(dir)) return false;
    // Also exclude subdirectories inside a `modules/` path when non-module dirs exist
    const segments = dir.split('/').filter(Boolean);
    if (segments.includes('modules') && !dirsWithProviderOrBackend.has(dir)) {
      return false;
    }
    return true;
  });

  const roots = candidateRoots.length > 0 ? candidateRoots : Array.from(tfDirs);
  return roots.sort((a, b) => a.localeCompare(b));
}

function resolveValueWithContext(
  val: HclValue,
  vars: Record<string, HclValue>,
  locals: Record<string, HclValue>,
): HclValue {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    // Direct reference: var.foo or local.bar
    if (/^var\.[a-zA-Z0-9_-]+$/.test(trimmed)) {
      const key = trimmed.slice(4);
      if (key in vars && vars[key] !== undefined) return vars[key];
    }
    if (/^local\.[a-zA-Z0-9_-]+$/.test(trimmed)) {
      const key = trimmed.slice(6);
      if (key in locals && locals[key] !== undefined) return locals[key];
    }
    // Interpolated string: "${var.project}-vpc" or "${local.prefix}-db"
    if (trimmed.includes('${')) {
      return trimmed.replace(/\$\{\s*(var|local)\.([a-zA-Z0-9_-]+)\s*\}/g, (full, kind, name) => {
        const map = kind === 'var' ? vars : locals;
        const resolved = map[name];
        if (resolved === undefined || resolved === null) return full;
        if (typeof resolved === 'string' || typeof resolved === 'number' || typeof resolved === 'boolean') {
          return String(resolved);
        }
        return full;
      });
    }
    return val;
  }

  if (Array.isArray(val)) {
    return val.map((item) => resolveValueWithContext(item, vars, locals));
  }

  if (val && typeof val === 'object') {
    const out: { [key: string]: HclValue } = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = resolveValueWithContext(v, vars, locals);
    }
    return out;
  }

  return val;
}

export function resolveWorkspace(
  rawFiles: VirtualFileMap,
  requestedRoot?: string,
): ResolvedWorkspace {
  const files: VirtualFileMap = {};
  for (const [path, content] of Object.entries(rawFiles)) {
    files[normalizePath(path)] = content;
  }

  const detectedRoots = detectRootDirectories(files);
  const rootDirectory =
    requestedRoot !== undefined && detectedRoots.includes(normalizePath(requestedRoot))
      ? normalizePath(requestedRoot)
      : detectedRoots[0] ?? '';

  // Index files by directory
  const filesByDir = new Map<string, string[]>();
  for (const path of Object.keys(files)) {
    const d = dirName(path);
    const list = filesByDir.get(d) ?? [];
    list.push(path);
    filesByDir.set(d, list);
  }

  const parsedFileCache = new Map<string, ParsedFileResult>();
  const parseWarnings: ParseWarning[] = [];
  let tfFilesParsed = 0;

  const getParsedDir = (dir: string): ParsedFileResult[] => {
    const dirFiles = (filesByDir.get(dir) ?? []).filter((f) => f.endsWith('.tf'));
    return dirFiles.sort().map((f) => {
      const existing = parsedFileCache.get(f);
      if (existing) return existing;
      const parsed = parseHclFile(f, files[f]);
      parsedFileCache.set(f, parsed);
      tfFilesParsed++;
      parseWarnings.push(...parsed.warnings);
      return parsed;
    });
  };

  // Parse root .tfvars and *.tfvars.json
  const tfvarsMap: Record<string, { value: HclValue; file: string }> = {};
  const rootFiles = (filesByDir.get(rootDirectory) ?? []).sort();
  for (const f of rootFiles) {
    if (f.endsWith('.tfvars') || f.endsWith('.tfvars.json')) {
      const { entries, warnings } = parseTfvarsFile(f, files[f]);
      parseWarnings.push(...warnings);
      for (const entry of entries) {
        tfvarsMap[entry.name] = { value: entry.value, file: entry.file };
      }
    }
  }

  const rootParsed = getParsedDir(rootDirectory);
  const rootBlocks = rootParsed.flatMap((p) => p.blocks);

  // Collect root variables, outputs, backend, and default provider regions
  const variables: VariableInfo[] = [];
  const rootVarValues: Record<string, HclValue> = {};
  const outputs: OutputInfo[] = [];
  let backend: BackendInfo | undefined;
  const defaultRegionByProvider: Record<string, string> = {};

  for (const [k, v] of Object.entries(tfvarsMap)) {
    rootVarValues[k] = v.value;
  }

  for (const block of rootBlocks) {
    if (block.type === 'variable' && block.labels[0]) {
      const name = block.labels[0];
      const hasDefault = 'default' in block.attributes;
      const defaultValue = hasDefault ? block.attributes.default.value : undefined;
      if (!(name in rootVarValues) && hasDefault) {
        rootVarValues[name] = defaultValue!;
      }
      variables.push({
        name,
        type: block.attributes.type?.rawExpr,
        description:
          typeof block.attributes.description?.value === 'string'
            ? block.attributes.description.value
            : undefined,
        defaultValue,
        hasDefault,
        sensitive: block.attributes.sensitive?.value === true,
        tfvarsValue: tfvarsMap[name]?.value,
        tfvarsFile: tfvarsMap[name]?.file,
        file: block.file,
        line: block.startLine,
      });
    } else if (block.type === 'output' && block.labels[0]) {
      outputs.push({
        name: block.labels[0],
        description:
          typeof block.attributes.description?.value === 'string'
            ? block.attributes.description.value
            : undefined,
        valueExpr: block.attributes.value?.rawExpr ?? '',
        sensitive: block.attributes.sensitive?.value === true,
        file: block.file,
        line: block.startLine,
      });
    } else if (block.type === 'terraform') {
      const backendBlock = block.blocks.find((b) => b.type === 'backend');
      if (backendBlock) {
        const config: Record<string, string> = {};
        for (const [ak, av] of Object.entries(backendBlock.attributes)) {
          config[ak] = typeof av.value === 'string' ? av.value : av.rawExpr;
        }
        backend = {
          type: backendBlock.labels[0] ?? 'unknown',
          file: backendBlock.file,
          line: backendBlock.startLine,
          config,
        };
      }
    }
  }

  // Second pass on root provider blocks with variables resolved
  const rootLocals = evaluateLocals(rootBlocks, rootVarValues);
  for (const block of rootBlocks) {
    if (block.type === 'provider' && block.labels[0]) {
      const rawProv = block.labels[0];
      const provKey =
        rawProv === 'google' || rawProv === 'google-beta'
          ? 'gcp'
          : rawProv === 'alicloud'
            ? 'alicloud'
            : rawProv;
      const regionVal = block.attributes.region?.value;
      if (regionVal !== undefined) {
        const resolvedRegion = resolveValueWithContext(regionVal, rootVarValues, rootLocals);
        if (typeof resolvedRegion === 'string' && !resolvedRegion.includes('${') && !defaultRegionByProvider[provKey]) {
          defaultRegionByProvider[provKey] = resolvedRegion;
        }
      }
    }
  }

  const expandedBlocks: ExpandedBlock[] = [];
  const externalModuleCalls: ModuleCallInfo[] = [];
  const allModuleCalls: ModuleCallInfo[] = [];

  const expandDirectory = (
    dir: string,
    vars: Record<string, HclValue>,
    modulePrefix: string | undefined,
    parentModuleId: string | undefined,
    depth: number,
    activeAncestors: Set<string>,
  ): number => {
    const parsedFiles = getParsedDir(dir);
    const blocks = parsedFiles.flatMap((p) => p.blocks);
    const locals = evaluateLocals(blocks, vars);
    let localResourceCount = 0;

    for (const block of blocks) {
      if (block.type === 'resource' || block.type === 'data') {
        localResourceCount++;
        const resolvedAttributes: Record<string, HclValue> = {};
        const rawAttributes: Record<string, string> = {};
        for (const [k, attr] of Object.entries(block.attributes)) {
          resolvedAttributes[k] = resolveValueWithContext(attr.value, vars, locals);
          rawAttributes[k] = attr.rawExpr;
        }

        const resolvedRefs = block.references.map((ref) =>
          rewriteModuleRef(ref, modulePrefix),
        );

        expandedBlocks.push({
          block,
          modulePrefix,
          resolvedAttributes,
          rawAttributes,
          resolvedReferences: resolvedRefs,
        });
      } else if (block.type === 'module' && block.labels[0]) {
        const modName = block.labels[0];
        const modId = modulePrefix ? `${modulePrefix}.module.${modName}` : `module.${modName}`;
        const sourceRaw = block.attributes.source?.value;
        const source = typeof sourceRaw === 'string' ? sourceRaw : block.attributes.source?.rawExpr ?? 'unknown';
        const versionRaw = block.attributes.version?.value;
        const version = typeof versionRaw === 'string' ? versionRaw : undefined;

        const inputs: Record<string, string> = {};
        const childVars: Record<string, HclValue> = {};
        for (const [k, attr] of Object.entries(block.attributes)) {
          if (k === 'source' || k === 'version' || k === 'providers' || k === 'depends_on' || k === 'count' || k === 'for_each') {
            continue;
          }
          const resolvedVal = resolveValueWithContext(attr.value, vars, locals);
          childVars[k] = resolvedVal;
          inputs[k] = typeof resolvedVal === 'string' ? resolvedVal : attr.rawExpr;
        }

        const isLocal = isLocalModuleSource(source);
        if (isLocal) {
          const targetDir = joinRelativeDir(dir, source);
          const hasFiles = (filesByDir.get(targetDir) ?? []).some((f) => f.endsWith('.tf'));

          if (depth >= MAX_MODULE_DEPTH || activeAncestors.has(targetDir)) {
            parseWarnings.push({
              file: block.file,
              line: block.startLine,
              message: `Module recursion guard triggered for "${source}" (depth=${depth})`,
            });
            const info: ModuleCallInfo = {
              id: modId,
              name: modName,
              source,
              version,
              isLocal: true,
              resolvedPath: targetDir,
              parentModule: parentModuleId,
              file: block.file,
              line: block.startLine,
              inputs,
              resourceCount: 0,
              cycleDetected: true,
            };
            allModuleCalls.push(info);
            externalModuleCalls.push(info);
            continue;
          }

          if (hasFiles) {
            // Seed child defaults if not overridden by caller
            const childBlocks = getParsedDir(targetDir).flatMap((p) => p.blocks);
            for (const cb of childBlocks) {
              if (cb.type === 'variable' && cb.labels[0] && !(cb.labels[0] in childVars)) {
                if ('default' in cb.attributes) {
                  childVars[cb.labels[0]] = cb.attributes.default.value;
                }
              }
            }

            const nextAncestors = new Set(activeAncestors);
            nextAncestors.add(targetDir);
            const childCount = expandDirectory(
              targetDir,
              childVars,
              modId,
              modId,
              depth + 1,
              nextAncestors,
            );
            localResourceCount += childCount;
            allModuleCalls.push({
              id: modId,
              name: modName,
              source,
              version,
              isLocal: true,
              resolvedPath: targetDir,
              parentModule: parentModuleId,
              file: block.file,
              line: block.startLine,
              inputs,
              resourceCount: childCount,
            });
            continue;
          }
        }

        // External module (Registry / Git / missing local path)
        const extInfo: ModuleCallInfo = {
          id: modId,
          name: modName,
          source,
          version,
          isLocal,
          parentModule: parentModuleId,
          file: block.file,
          line: block.startLine,
          inputs,
          resourceCount: 0,
        };
        allModuleCalls.push(extInfo);
        externalModuleCalls.push(extInfo);
      }
    }

    return localResourceCount;
  };

  expandDirectory(
    rootDirectory,
    rootVarValues,
    undefined,
    undefined,
    0,
    new Set([rootDirectory]),
  );

  return {
    rootDirectory,
    detectedRoots,
    expandedBlocks,
    externalModuleCalls,
    allModuleCalls,
    variables,
    outputs,
    backend,
    parseWarnings,
    tfFilesParsed,
    defaultRegionByProvider,
  };
}

function evaluateLocals(
  blocks: HclBlock[],
  vars: Record<string, HclValue>,
): Record<string, HclValue> {
  const locals: Record<string, HclValue> = {};
  const rawLocals: Array<{ key: string; val: HclValue }> = [];

  for (const b of blocks) {
    if (b.type === 'locals') {
      for (const [k, attr] of Object.entries(b.attributes)) {
        rawLocals.push({ key: k, val: attr.value });
      }
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    for (const item of rawLocals) {
      locals[item.key] = resolveValueWithContext(item.val, vars, locals);
    }
  }
  return locals;
}

function rewriteModuleRef(ref: string, modulePrefix?: string): string {
  if (!modulePrefix) return ref;
  // Prefix resource/data references inside local module with modulePrefix so edges stay scoped to that module instance
  const head = ref.split('.')[0];
  if (
    head === 'var' ||
    head === 'local' ||
    head === 'module' ||
    head === 'each' ||
    head === 'count' ||
    head === 'self' ||
    head === 'path'
  ) {
    return ref;
  }
  return `${modulePrefix}.${ref}`;
}
