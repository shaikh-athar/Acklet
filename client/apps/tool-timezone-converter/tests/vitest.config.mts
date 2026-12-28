import { defineConfig } from 'vite';
import * as ng from '@angular/compiler-cli';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '../../..');

function angularAotPlugin() {
  let emittedMap: Map<string, string> | null = null;
  let compilePromise: Promise<Map<string, string>> | null = null;

  const ensureCompiled = async () => {
    if (emittedMap) return emittedMap;
    if (!compilePromise) {
      compilePromise = (async () => {
        const cfg = ng.readConfiguration(path.resolve(clientRoot, 'tsconfig.app.json'));
        const options = {
          ...cfg.options,
          noEmit: false,
          declaration: false,
          sourceMap: false,
          inlineSourceMap: false,
        };
        const out = new Map<string, string>();
        const host = ng.createCompilerHost({ options });
        host.writeFile = (fileName: string, text: string) => {
          out.set(path.resolve(fileName), text);
        };
        const program = ng.createProgram({
          rootNames: [
            path.resolve(clientRoot, 'apps/tool-timezone-converter/src/components/timezone-converter.component.ts'),
            path.resolve(clientRoot, 'apps/tool-timezone-converter/src/components/dropdown/dropdown.component.ts'),
            path.resolve(clientRoot, 'apps/tool-timezone-converter/src/components/world-clock/world-clock-tab.component.ts'),
            path.resolve(clientRoot, 'apps/tool-timezone-converter/src/components/meeting-planner/meeting-planner-tab.component.ts'),
          ],
          options,
          host,
        });
        await program.loadNgStructureAsync();
        program.emit();
        emittedMap = out;
        return out;
      })();
    }
    return compilePromise;
  };

  return {
    name: 'angular-aot-test-plugin',
    enforce: 'pre' as const,
    async transform(_code: string, id: string) {
      const cleanId = id.split('?')[0];
      if (!cleanId.endsWith('.ts') || cleanId.endsWith('.spec.ts') || cleanId.includes('node_modules')) {
        return null;
      }
      const jsPath = path.resolve(cleanId.replace(/\.ts$/, '.js'));
      const map = await ensureCompiled();
      const compiled = map.get(jsPath);
      if (compiled) {
        return { code: compiled, map: null };
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [angularAotPlugin()],
  resolve: {
    alias: {
      '@acklet/tool-registry': path.resolve(clientRoot, 'packages/tool-registry/src/index.ts'),
      '@acklet/tool-shell/helm': path.resolve(clientRoot, 'packages/tool-shell/src/helm'),
      '@acklet/tool-shell': path.resolve(clientRoot, 'packages/tool-shell/src/index.ts'),
      '@acklet/shared': path.resolve(clientRoot, 'packages/shared/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
  },
});
