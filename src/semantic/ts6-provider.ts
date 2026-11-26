import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';
import type {
  BypassOccurrence,
  SemanticAnalysisRequest,
  SemanticAnalysisResult,
  SemanticIssueEvent,
  SemanticProvider,
  SymbolProvenance
} from '../contracts/index.js';
import { ProvenanceResolver } from '../provenance/resolver.js';
import { SandboxedFs } from '../workspace/sandbox-fs.js';

const BUNDLED_TS_LIB_DIR = path.dirname(ts.getDefaultLibFilePath({ target: ts.ScriptTarget.ES2023 }));

const DEFAULT_EXCLUDE_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '.next', 'coverage', '.versionguard']);

function getImportSpecifiers(sf: ts.SourceFile): string[] {
  const specifiers: string[] = [];
  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      specifiers.push(stmt.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
      specifiers.push(stmt.moduleSpecifier.text);
    }
  }
  return specifiers;
}

function findDeepestNodeAtPosition(sourceFile: ts.SourceFile, pos: number): ts.Node | undefined {
  function find(node: ts.Node): ts.Node | undefined {
    if (pos >= node.getStart(sourceFile) && pos < node.getEnd()) {
      return ts.forEachChild(node, find) ?? node;
    }
    return undefined;
  }
  return find(sourceFile);
}

function isAnyOrUnknownOrErrorType(type: ts.Type): boolean {
  const flags = type.flags;
  if ((flags & ts.TypeFlags.Any) !== 0 || (flags & ts.TypeFlags.Unknown) !== 0) {
    return true;
  }
  if (type.isUnion()) {
    return type.types.some((t) => (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0);
  }
  return false;
}

function resolveTypeDeclarationFile(type: ts.Type): { typeName: string | null; declFile: string | null } {
  const sym = type.getSymbol() ?? type.aliasSymbol;
  if (sym) {
    const decl = sym.declarations?.[0] ?? sym.valueDeclaration;
    return {
      typeName: sym.getName(),
      declFile: decl ? decl.getSourceFile().fileName : null
    };
  }
  return { typeName: null, declFile: null };
}

function resolveAliasedSymbolDeclaration(checker: ts.TypeChecker, sym: ts.Symbol | undefined): {
  symbolName: string | null;
  declFile: string | null;
} {
  if (!sym) return { symbolName: null, declFile: null };
  let resolved = sym;
  if ((resolved.flags & ts.SymbolFlags.Alias) !== 0) {
    try {
      resolved = checker.getAliasedSymbol(resolved);
    } catch {
      // Keep original symbol if alias cannot be resolved
    }
  }
  const decl = resolved.declarations?.[0] ?? resolved.valueDeclaration;
  return {
    symbolName: resolved.getName(),
    declFile: decl ? decl.getSourceFile().fileName : null
  };
}

function buildSandboxedParseConfigHost(sandbox: SandboxedFs): ts.ParseConfigHost {
  return {
    useCaseSensitiveFileNames: ts.sys.useCaseSensitiveFileNames,
    fileExists: (p) => sandbox.fileExists(p),
    readFile: (p) => sandbox.readTextFile(p).content ?? undefined,
    readDirectory: (rootDir, extensions, _excludes, _includes, _depth) => {
      const exts = extensions ?? ['.ts', '.tsx', '.d.ts'];
      return sandbox.listFilesRecursive(rootDir, exts, DEFAULT_EXCLUDE_DIRS, 5000).files;
    }
  };
}

export function loadEffectiveTsConfigOptions(
  projectRoot: string,
  tsconfigPath: string | null,
  sandbox: SandboxedFs
): { options: ts.CompilerOptions; rootNames: string[]; parseErrors: string[] } {
  const fallbackOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    esModuleInterop: true
  };

  if (!tsconfigPath) {
    const listed = sandbox.listFilesRecursive(projectRoot, ['.ts', '.tsx'], DEFAULT_EXCLUDE_DIRS, 5000);
    return { options: fallbackOptions, rootNames: listed.files, parseErrors: [] };
  }

  const readRes = ts.readConfigFile(tsconfigPath, (p) => sandbox.readTextFile(p).content ?? undefined);
  if (readRes.error) {
    const listed = sandbox.listFilesRecursive(projectRoot, ['.ts', '.tsx'], DEFAULT_EXCLUDE_DIRS, 5000);
    return {
      options: fallbackOptions,
      rootNames: listed.files,
      parseErrors: [ts.flattenDiagnosticMessageText(readRes.error.messageText, ' ')]
    };
  }

  const host = buildSandboxedParseConfigHost(sandbox);
  const parsed = ts.parseJsonConfigFileContent(readRes.config, host, path.dirname(tsconfigPath));
  return {
    options: { ...parsed.options, noEmit: true, skipLibCheck: true },
    rootNames: parsed.fileNames,
    parseErrors: parsed.errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, ' '))
  };
}

export function extractEffectiveTsConfigFlagsFromContent(
  projectRoot: string,
  tsconfigPath: string,
  overrideContent?: string,
  extraRoots?: readonly string[]
): Record<string, boolean | string | undefined> {
  const sandbox = new SandboxedFs({
    projectRoot,
    extraAllowedRoots: [BUNDLED_TS_LIB_DIR, ...(extraRoots ?? [])]
  });

  const readFile = (p: string): string | undefined => {
    if (overrideContent !== undefined && path.resolve(p).toLowerCase() === path.resolve(tsconfigPath).toLowerCase()) {
      return overrideContent;
    }
    return sandbox.readTextFile(p).content ?? undefined;
  };

  const readRes = ts.readConfigFile(tsconfigPath, readFile);
  if (readRes.error || !readRes.config) return {};

  const parseHost: ts.ParseConfigHost = {
    useCaseSensitiveFileNames: ts.sys.useCaseSensitiveFileNames,
    fileExists: (p) =>
      (overrideContent !== undefined && path.resolve(p).toLowerCase() === path.resolve(tsconfigPath).toLowerCase()) ||
      sandbox.fileExists(p),
    readFile,
    readDirectory: () => []
  };

  const parsed = ts.parseJsonConfigFileContent(readRes.config, parseHost, path.dirname(tsconfigPath));
  const opts = parsed.options;
  // Resolve effective strict-family flags (strict:true implies noImplicitAny, strictNullChecks, etc. unless explicitly false)
  const strict = opts.strict === true;
  return {
    strict,
    noImplicitAny: opts.noImplicitAny ?? strict,
    strictNullChecks: opts.strictNullChecks ?? strict,
    strictFunctionTypes: opts.strictFunctionTypes ?? strict,
    strictBindCallApply: opts.strictBindCallApply ?? strict,
    strictPropertyInitialization: opts.strictPropertyInitialization ?? strict,
    useUnknownInCatchVariables: opts.useUnknownInCatchVariables ?? strict,
    skipLibCheck: opts.skipLibCheck === true
  };
}

function computeEnclosingScopeKey(node: ts.Node): string {
  const segments: string[] = [];
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isFunctionDeclaration(cur) && cur.name) {
      segments.push(`fn:${cur.name.text}`);
    } else if (ts.isMethodDeclaration(cur) && ts.isIdentifier(cur.name)) {
      segments.push(`method:${cur.name.text}`);
    } else if (ts.isClassDeclaration(cur) && cur.name) {
      segments.push(`class:${cur.name.text}`);
    } else if (ts.isVariableDeclaration(cur) && ts.isIdentifier(cur.name)) {
      segments.push(`var:${cur.name.text}`);
    }
    cur = cur.parent;
  }
  return segments.length > 0 ? segments.reverse().join('>') : '<module>';
}

export function scanFileForTypeBypasses(filePath: string, content: string): readonly BypassOccurrence[] {
  const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);
  const occurrences: BypassOccurrence[] = [];

  const getLineCol = (pos: number): { line: number; column: number } => {
    const lc = sf.getLineAndCharacterOfPosition(pos);
    return { line: lc.line + 1, column: lc.character + 1 };
  };

  // 1. AST scan for `as any` and `<any>` casts
  const visit = (node: ts.Node): void => {
    if (ts.isAsExpression(node) && node.type.kind === ts.SyntaxKind.AnyKeyword) {
      const { line, column } = getLineCol(node.getStart(sf));
      const normalizedSnippet = node.expression.getText(sf).replace(/\s+/g, ' ').slice(0, 60);
      occurrences.push({
        kind: 'as-any',
        scopeKey: computeEnclosingScopeKey(node),
        line,
        column,
        normalizedSnippet
      });
    } else if (ts.isTypeAssertionExpression(node) && node.type.kind === ts.SyntaxKind.AnyKeyword) {
      const { line, column } = getLineCol(node.getStart(sf));
      const normalizedSnippet = node.expression.getText(sf).replace(/\s+/g, ' ').slice(0, 60);
      occurrences.push({
        kind: 'angle-any',
        scopeKey: computeEnclosingScopeKey(node),
        line,
        column,
        normalizedSnippet
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  // 2. Comment ranges from parsed AST (100% safe across template literals, regexes, and JSX)
  const seenCommentPositions = new Set<number>();
  const inspectCommentRange = (range: ts.CommentRange, anchorNode: ts.Node): void => {
    if (seenCommentPositions.has(range.pos)) return;
    seenCommentPositions.add(range.pos);
    const text = content.slice(range.pos, range.end);
    const hasIgnore = /@ts-ignore\b/.test(text);
    const hasNoCheck = /@ts-nocheck\b/.test(text);
    if (hasIgnore || hasNoCheck) {
      const { line, column } = getLineCol(range.pos);
      occurrences.push({
        kind: hasNoCheck ? 'ts-nocheck' : 'ts-ignore',
        scopeKey: computeEnclosingScopeKey(anchorNode),
        line,
        column,
        normalizedSnippet: hasNoCheck ? '@ts-nocheck' : '@ts-ignore'
      });
    }
  };

  const visitComments = (node: ts.Node): void => {
    const leading = ts.getLeadingCommentRanges(content, node.pos);
    if (leading) {
      for (const r of leading) inspectCommentRange(r, node);
    }
    const trailing = ts.getTrailingCommentRanges(content, node.end);
    if (trailing) {
      for (const r of trailing) inspectCommentRange(r, node);
    }
    ts.forEachChild(node, visitComments);
  };
  visitComments(sf);

  return occurrences;
}

export class Ts6SemanticProvider implements SemanticProvider {
  readonly providerId = `typescript-${ts.version}-sandboxed-ls`;

  async analyze(request: SemanticAnalysisRequest): Promise<SemanticAnalysisResult> {
    const t0 = performance.now();
    const extraAllowedRoots = [BUNDLED_TS_LIB_DIR];
    if (request.workspaceRoot && request.workspaceRoot !== request.projectRoot) {
      extraAllowedRoots.push(request.workspaceRoot);
    }

    const sandbox = new SandboxedFs({
      projectRoot: request.projectRoot,
      extraAllowedRoots,
      ...(request.maxFileBytes !== undefined ? { maxSourceFileBytes: request.maxFileBytes } : {})
    });

    const provenanceResolver = new ProvenanceResolver(sandbox);
    const { options, rootNames } = loadEffectiveTsConfigOptions(
      request.projectRoot,
      request.tsconfigPath,
      sandbox
    );

    const maxFiles = request.maxFiles ?? 5000;
    const filesSkipped: { filePath: string; reason: string }[] = [];
    const safeRootNames: string[] = [];

    for (const rawFile of rootNames) {
      if (safeRootNames.length >= maxFiles) {
        filesSkipped.push({ filePath: rawFile, reason: `exceeds_max_files_${maxFiles}` });
        continue;
      }
      const safe = sandbox.resolveSafePath(rawFile, true);
      if (!safe) {
        filesSkipped.push({ filePath: rawFile, reason: 'outside_sandbox_or_unreadable' });
        continue;
      }
      safeRootNames.push(safe);
    }

    // Build strictly sandboxed LanguageServiceHost (AMEND-005)
    const snapshotCache = new Map<string, ts.IScriptSnapshot | undefined>();
    const lsHost: ts.LanguageServiceHost = {
      getScriptFileNames: () => safeRootNames,
      getScriptVersion: () => '1',
      getScriptSnapshot: (fileName) => {
        if (snapshotCache.has(fileName)) return snapshotCache.get(fileName);
        const read = sandbox.readTextFile(fileName);
        const snap = read.content !== null ? ts.ScriptSnapshot.fromString(read.content) : undefined;
        snapshotCache.set(fileName, snap);
        return snap;
      },
      getCurrentDirectory: () => sandbox.canonicalProjectRoot,
      getCompilationSettings: () => options,
      getDefaultLibFileName: (opts) => ts.getDefaultLibFilePath(opts),
      fileExists: (p) => sandbox.fileExists(p),
      readFile: (p) => sandbox.readTextFile(p).content ?? undefined,
      directoryExists: (p) => sandbox.directoryExists(p),
      getDirectories: (p) => sandbox.getDirectories(p),
      realpath: (p) => sandbox.resolveSafePath(p, false) ?? p,
      readDirectory: (rootDir, exts) =>
        sandbox.listFilesRecursive(rootDir, exts ?? ['.ts', '.tsx', '.d.ts'], DEFAULT_EXCLUDE_DIRS, maxFiles).files
    };

    const ls = ts.createLanguageService(lsHost, ts.createDocumentRegistry());
    const events: SemanticIssueEvent[] = [];
    const abstentionReasons: Record<string, number> = {};
    let resolvedSymbolsCount = 0;
    let abstentionCount = 0;

    const recordAbstention = (reason: string): void => {
      abstentionCount += 1;
      abstentionReasons[reason] = (abstentionReasons[reason] ?? 0) + 1;
    };

    const targetFileSet = request.targetFiles
      ? new Set(
          request.targetFiles
            .map((f) => sandbox.resolveSafePath(f, true))
            .filter((f): f is string => f !== null)
            .map((f) => (process.platform === 'win32' ? f.toLowerCase() : f))
        )
      : null;

    const filesToInspect = safeRootNames.filter((f) => {
      if (f.endsWith('.d.ts') || f.endsWith('.d.cts') || f.endsWith('.d.mts')) return false;
      if (!targetFileSet) return true;
      const key = process.platform === 'win32' ? f.toLowerCase() : f;
      return targetFileSet.has(key);
    });

    try {
      const program = ls.getProgram();
      if (program) {
        const checker = program.getTypeChecker();

        for (const filePath of filesToInspect) {
          const sf = program.getSourceFile(filePath);
          if (!sf) continue;
          const importSpecifiers = getImportSpecifiers(sf);

          // 1. Semantic diagnostics (removed members, removed exports, removed option props, arity changes)
          const semDiags = ls.getSemanticDiagnostics(filePath);
          for (const diag of semDiags) {
            if (diag.start === undefined) continue;
            const lc = sf.getLineAndCharacterOfPosition(diag.start);
            const line = lc.line + 1;
            const column = lc.character + 1;
            const node = findDeepestNodeAtPosition(sf, diag.start);
            if (!node) continue;

            // Case 1A: TS2339 / TS2551 (Property does not exist on receiver type, e.g., error.errors or schema.deepPartial())
            if (diag.code === 2339 || diag.code === 2551) {
              const propAccess = ts.isPropertyAccessExpression(node.parent)
                ? node.parent
                : ts.isPropertyAccessExpression(node)
                  ? node
                  : null;
              if (!propAccess) continue;

              const receiverType = checker.getTypeAtLocation(propAccess.expression);
              if (isAnyOrUnknownOrErrorType(receiverType)) {
                recordAbstention('unnarrowed_or_any_receiver');
                continue;
              }
              const { typeName, declFile } = resolveTypeDeclarationFile(receiverType);
              if (!declFile) {
                recordAbstention('receiver_declaration_unresolved');
                continue;
              }
              const provenance = provenanceResolver.resolveFromDeclarationFile(declFile, importSpecifiers);
              if (provenance.status !== 'resolved') {
                recordAbstention(provenance.reasonIfUnresolved ?? 'provenance_unresolved');
                continue;
              }
              resolvedSymbolsCount += 1;
              events.push({
                kind: 'missing_member',
                filePath,
                line,
                column,
                tsDiagnosticCode: diag.code,
                symbolName: propAccess.name.text,
                receiverTypeName: typeName,
                receiverIsAmbiguousOrAny: false,
                provenance
              });
            }

            // Case 1B: TS2353 (Removed option property in object literal) OR TS2769/TS2345 (overloaded call wrapping excess property)
            if (diag.code === 2353 || diag.code === 2769 || diag.code === 2345) {
              // Extract excess property names either from the node itself (TS2353) or from the offending ObjectLiteralExpression (TS2769/TS2345)
              const callExpr = (() => {
                let c: ts.Node | undefined = node;
                while (c && !ts.isCallExpression(c)) c = c.parent;
                return c && ts.isCallExpression(c) ? c : null;
              })();
              if (!callExpr) continue;

              const calleeSym = checker.getSymbolAtLocation(callExpr.expression);
              const { symbolName, declFile } = resolveAliasedSymbolDeclaration(checker, calleeSym);
              if (!declFile) {
                recordAbstention('callee_declaration_unresolved');
                continue;
              }
              const provenance = provenanceResolver.resolveFromDeclarationFile(declFile, importSpecifiers);
              if (provenance.status !== 'resolved') {
                recordAbstention(provenance.reasonIfUnresolved ?? 'provenance_unresolved');
                continue;
              }

              const offendingProps: Array<{ propName: string; propLine: number; propCol: number }> = [];
              if (diag.code === 2353) {
                const propAssign = ts.isPropertyAssignment(node.parent)
                  ? node.parent
                  : ts.isPropertyAssignment(node)
                    ? node
                    : null;
                if (propAssign && ts.isIdentifier(propAssign.name)) {
                  const plc = sf.getLineAndCharacterOfPosition(propAssign.name.getStart(sf));
                  offendingProps.push({
                    propName: propAssign.name.text,
                    propLine: plc.line + 1,
                    propCol: plc.character + 1
                  });
                }
              } else {
                // For TS2769 / TS2345, inspect flattened error text for "'prop' does not exist in type" and match properties in object literal args
                const flatMsg = ts.flattenDiagnosticMessageText(diag.messageText, '\n');
                const missingNames = new Set<string>();
                const re = /'([A-Za-z0-9_$]+)' does not exist in type/g;
                let m: RegExpExecArray | null;
                while ((m = re.exec(flatMsg)) !== null) {
                  if (m[1]) missingNames.add(m[1]);
                }
                for (const arg of callExpr.arguments) {
                  if (!ts.isObjectLiteralExpression(arg)) continue;
                  for (const prop of arg.properties) {
                    if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name)) {
                      if (missingNames.has(prop.name.text)) {
                        const plc = sf.getLineAndCharacterOfPosition(prop.name.getStart(sf));
                        offendingProps.push({
                          propName: prop.name.text,
                          propLine: plc.line + 1,
                          propCol: plc.character + 1
                        });
                      }
                    }
                  }
                }
              }

              for (const op of offendingProps) {
                resolvedSymbolsCount += 1;
                events.push({
                  kind: 'signature_mismatch',
                  filePath,
                  line: op.propLine,
                  column: op.propCol,
                  tsDiagnosticCode: diag.code,
                  symbolName: symbolName ?? callExpr.expression.getText(sf),
                  propertyName: op.propName,
                  receiverTypeName: null,
                  receiverIsAmbiguousOrAny: false,
                  provenance
                });
              }
            }

            // Case 1C: TS2554 (Argument arity change, e.g., z.record(z.string()) in Zod v4 requiring 2 args)
            if (diag.code === 2554) {
              let cur: ts.Node | undefined = node;
              while (cur && !ts.isCallExpression(cur)) cur = cur.parent;
              if (!cur || !ts.isCallExpression(cur)) continue;

              const calleeSym = checker.getSymbolAtLocation(cur.expression);
              const { symbolName, declFile } = resolveAliasedSymbolDeclaration(checker, calleeSym);
              if (!declFile) {
                recordAbstention('callee_declaration_unresolved');
                continue;
              }
              const provenance = provenanceResolver.resolveFromDeclarationFile(declFile, importSpecifiers);
              if (provenance.status !== 'resolved') {
                recordAbstention(provenance.reasonIfUnresolved ?? 'provenance_unresolved');
                continue;
              }
              resolvedSymbolsCount += 1;
              events.push({
                kind: 'signature_mismatch',
                filePath,
                line,
                column,
                tsDiagnosticCode: diag.code,
                symbolName: symbolName ?? cur.expression.getText(sf),
                receiverTypeName: null,
                receiverIsAmbiguousOrAny: false,
                provenance
              });
            }

            // Case 1D: TS2305 / TS2724 (Removed named export from module)
            if (diag.code === 2305 || diag.code === 2724) {
              let cur: ts.Node | undefined = node;
              while (cur && !ts.isImportDeclaration(cur)) cur = cur.parent;
              if (!cur || !ts.isImportDeclaration(cur) || !ts.isStringLiteral(cur.moduleSpecifier)) continue;
              const modSpec = cur.moduleSpecifier.text;
              const resolvedMod = ts.resolveModuleName(modSpec, filePath, options, {
                fileExists: (p) => sandbox.fileExists(p),
                readFile: (p) => sandbox.readTextFile(p).content ?? undefined,
                directoryExists: (p) => sandbox.directoryExists(p),
                getDirectories: (p) => sandbox.getDirectories(p),
                realpath: (p) => sandbox.resolveSafePath(p, false) ?? p
              });
              const resolvedFile = resolvedMod.resolvedModule?.resolvedFileName;
              if (!resolvedFile) {
                recordAbstention('module_unresolved');
                continue;
              }
              const provenance = provenanceResolver.resolveFromDeclarationFile(resolvedFile, importSpecifiers);
              if (provenance.status !== 'resolved') {
                recordAbstention(provenance.reasonIfUnresolved ?? 'provenance_unresolved');
                continue;
              }
              resolvedSymbolsCount += 1;
              events.push({
                kind: 'missing_export',
                filePath,
                line,
                column,
                tsDiagnosticCode: diag.code,
                symbolName: node.getText(sf),
                receiverTypeName: null,
                receiverIsAmbiguousOrAny: false,
                provenance
              });
            }

            // Case 1E: TS18046 (Object is of type 'unknown', e.g., catch (e) { e.errors })
            if (diag.code === 18046) {
              recordAbstention('unknown_catch_or_expression');
            }
          }

          // 2. Suggestion diagnostics: TS6385 (deprecated symbol) & TS6387 (deprecated call signature)
          const sugDiags = ls.getSuggestionDiagnostics(filePath);
          const rawDepEvents: Array<{ event: SemanticIssueEvent; isImportSpecifier: boolean }> = [];
          for (const diag of sugDiags) {
            if ((diag.code !== 6385 && diag.code !== 6387) || diag.start === undefined) continue;
            const lc = sf.getLineAndCharacterOfPosition(diag.start);
            const line = lc.line + 1;
            const column = lc.character + 1;
            const node = findDeepestNodeAtPosition(sf, diag.start);
            if (!node) continue;

            const isImportSpec = Boolean(node.parent && ts.isImportSpecifier(node.parent));
            let symbolName = node.getText(sf);
            let receiverTypeName: string | null = null;
            let provenance: SymbolProvenance | null = null;

            const propAccess = ts.isPropertyAccessExpression(node.parent)
              ? node.parent
              : ts.isPropertyAccessExpression(node)
                ? node
                : null;

            if (propAccess) {
              symbolName = propAccess.name.text;
              const receiverType = checker.getTypeAtLocation(propAccess.expression);
              const { typeName, declFile: recvDecl } = resolveTypeDeclarationFile(receiverType);
              receiverTypeName = typeName;
              const propSym = checker.getSymbolAtLocation(propAccess.name);
              const { declFile: symDecl } = resolveAliasedSymbolDeclaration(checker, propSym);
              const declFile = symDecl ?? recvDecl;
              if (declFile) {
                provenance = provenanceResolver.resolveFromDeclarationFile(declFile, importSpecifiers);
              }
            } else {
              const sym = checker.getSymbolAtLocation(node);
              const { symbolName: sName, declFile } = resolveAliasedSymbolDeclaration(checker, sym);
              if (sName) symbolName = sName;
              if (declFile) {
                provenance = provenanceResolver.resolveFromDeclarationFile(declFile, importSpecifiers);
              }
            }

            if (!provenance || provenance.status !== 'resolved') {
              recordAbstention('deprecated_symbol_non_dependency');
              continue;
            }
            rawDepEvents.push({
              isImportSpecifier: isImportSpec,
              event: {
                kind: 'deprecated_symbol',
                filePath,
                line,
                column,
                tsDiagnosticCode: diag.code,
                symbolName,
                receiverTypeName,
                receiverIsAmbiguousOrAny: false,
                provenance
              }
            });
          }

          // Prefer usage-site deprecation diagnostics over redundant import-specifier duplicates
          const usageDepSymbols = new Set(
            rawDepEvents.filter((r) => !r.isImportSpecifier).map((r) => r.event.symbolName)
          );
          for (const item of rawDepEvents) {
            if (item.isImportSpecifier && usageDepSymbols.has(item.event.symbolName)) continue;
            resolvedSymbolsCount += 1;
            events.push(item.event);
          }

          // 3. Resolved-receiver call patterns for valid-but-discouraged modernization advisories (Category 3)
          const MODERNIZATION_CANDIDATE_METHODS = new Set(['strict', 'passthrough']);
          const visitModernizationCalls = (n: ts.Node): void => {
            if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
              const methodName = n.expression.name.text;
              if (MODERNIZATION_CANDIDATE_METHODS.has(methodName)) {
                const receiverType = checker.getTypeAtLocation(n.expression.expression);
                if (!isAnyOrUnknownOrErrorType(receiverType)) {
                  const { typeName, declFile } = resolveTypeDeclarationFile(receiverType);
                  if (declFile) {
                    const provenance = provenanceResolver.resolveFromDeclarationFile(declFile, importSpecifiers);
                    if (provenance.status === 'resolved') {
                      const lc = sf.getLineAndCharacterOfPosition(n.expression.name.getStart(sf));
                      resolvedSymbolsCount += 1;
                      events.push({
                        kind: 'call_expression_pattern',
                        filePath,
                        line: lc.line + 1,
                        column: lc.character + 1,
                        symbolName: methodName,
                        receiverTypeName: typeName,
                        receiverIsAmbiguousOrAny: false,
                        provenance
                      });
                    }
                  }
                }
              }
            }
            ts.forEachChild(n, visitModernizationCalls);
          };
          visitModernizationCalls(sf);
        }
      }
    } finally {
      ls.dispose();
    }

    const durationMs = Number((performance.now() - t0).toFixed(1));
    const peakRssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));

    return {
      providerId: this.providerId,
      events,
      filesAnalyzed: filesToInspect,
      filesSkipped,
      sandboxViolations: sandbox.getViolations(),
      resolvedSymbolsCount,
      abstentionCount,
      abstentionReasons,
      durationMs,
      peakRssMb
    };
  }
}

export function isReadableFsFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}
