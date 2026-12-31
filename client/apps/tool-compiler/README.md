# Acklet Online Compiler (`client/apps/tool-compiler`)

Browser-first IDE with self-hosted Monaco Editor (`0.58.0`), isolated Web Worker browser runners, and a locked-down local Docker runner service (`code-runner/`) for compiled languages.

## Language Registry
The single source of truth for all languages lives in [src/config/language-registry.ts](src/config/language-registry.ts).
The language sidebar, extension auto-detection, starter code, runner routing (`browser` | `server`), timeouts, and error-line regexes all read directly from `LANGUAGE_REGISTRY`.

## Cross-Origin Isolation (COOP / COEP) for R (WebR)
- R uses **WebR `0.6.1`** configured with **`ChannelType.PostMessage`** inside its Web Worker (`https://webr.r-wasm.org/v0.6.1/`).
- **`PostMessage` does NOT require COOP/COEP headers** (`SharedArrayBuffer` is not needed).
- We intentionally keep COOP/COEP **off** on `tools.localhost:4202` so Google Sign-In popups, cloud pickers, and embedded iframes continue working unaffected.
- WebR is lazy-loaded only when the user first runs R code; subsequent runs reuse the warm WebR session and execute quickly.

## How to add a language

### Adding a Browser-runner language
1. Add one entry to `LANGUAGE_REGISTRY` in `src/config/language-registry.ts`:
   ```ts
   {
     id: 'ruby',
     name: 'Ruby',
     label: 'Ruby 3.3',
     shortLabel: 'Rb',
     monacoId: 'ruby',
     defaultFilename: 'main.rb',
     fileName: 'main.rb',
     extension: 'rb',
     version: '3.3',
     status: 'active',
     runner: 'browser',
     timeoutMs: 10000,
     errorRegex: /:(\d+):/,
     accentColor: '#dc2626',
     starterCode: 'puts "Hello, World!"\n'
   }
   ```
2. Add the icon entry to `src/components/lang-icon/lang-icon.component.ts` (if new).
3. Add a branch for `request.language === 'ruby'` in `src/services/browser-runner.factory.ts` returning the standard `CodeRunResult`.

### Adding a Server-runner language
1. Add the language entry to `LANGUAGE_REGISTRY` in `src/config/language-registry.ts` with `runner: 'server'`.
2. Add the matching container config (`image`, `fileName`, `cmd`, `memory`, `timeoutMs`, `errorRegex`, `env`) to `code-runner/languages.mjs` (and update `code-runner/scripts/pull-images.sh` if it needs a custom local image).
3. Add the icon entry to `src/components/lang-icon/lang-icon.component.ts` (if new).
4. Restart `code-runner` (`npm start` on port `5050`). No changes to workspace UI components are needed.
