import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..');

const require = createRequire(import.meta.url);
const ts = require(path.join(REPO_ROOT, 'client', 'node_modules', 'typescript'));

/**
 * Evaluates client/packages/shared/src/operations.config.ts + tools.config.ts
 * directly from TypeScript source so scripts share the exact single source of truth.
 */
export function loadReadyOperations() {
  const sharedDir = path.join(REPO_ROOT, 'client', 'packages', 'shared', 'src');
  const toolsPath = path.join(sharedDir, 'tools.config.ts');
  const opsPath = path.join(sharedDir, 'operations.config.ts');

  const toolsSource = fs.readFileSync(toolsPath, 'utf-8');
  const opsSource = fs.readFileSync(opsPath, 'utf-8');

  // Extract TOOLS_CONFIG array & OPERATIONS_CONFIG array cleanly via TS AST evaluation
  const loadArrayFromTs = (source, exportName) => {
    const sf = ts.createSourceFile('file.ts', source, ts.ScriptTarget.ES2022, true);
    let arrayText = null;
    ts.forEachChild(sf, node => {
      if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.name.text === exportName && decl.initializer) {
            const raw = source.slice(decl.initializer.pos, decl.initializer.end);
            const transpiled = ts.transpileModule(`export default ${raw};`, {
              compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
            });
            const mod = { exports: {} };
            const fn = new Function('exports', 'module', transpiled.outputText);
            fn(mod.exports, mod);
            arrayText = mod.exports.default;
          }
        }
      }
    });
    if (!Array.isArray(arrayText)) {
      throw new Error(`Could not extract ${exportName} from TypeScript source.`);
    }
    return arrayText;
  };

  const toolsConfig = loadArrayFromTs(toolsSource, 'TOOLS_CONFIG');
  const opsConfig = loadArrayFromTs(opsSource, 'OPERATIONS_CONFIG');
  const activeToolSlugs = new Set(toolsConfig.map(t => t.slug));

  const readyOperations = opsConfig.filter(
    op => op.status === 'ready' && activeToolSlugs.has(op.toolSlug)
  );

  return { toolsConfig, opsConfig, readyOperations };
}
