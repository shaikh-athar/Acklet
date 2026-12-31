// apps/tool-compiler/src/config/compiler.content.ts
import type { HeroLine, PresetChipItem } from '@acklet/tool-shell';
import type { LanguageId } from '../models/compiler.models';

export interface CompilerPresetChip extends PresetChipItem {
  readonly action?: 'template' | 'import-file' | 'paste-clipboard';
  readonly languageId?: LanguageId;
  readonly filename?: string;
  readonly code?: string;
}

export const COMPILER_ACCEPTED_EXTENSIONS: readonly string[] = [
  'py',
  'js',
  'mjs',
  'java',
  'c',
  'h',
  'cpp',
  'cc',
  'cxx',
  'hpp',
  'ts',
  'go',
  'rs',
  'kt',
  'r',
  'sql',
  'html',
  'txt',
];

export const COMPILER_ACCEPTED_FORMATS_ATTR = COMPILER_ACCEPTED_EXTENSIONS.map(
  (ext) => `.${ext}`
).join(',');

export const COMPILER_ACCEPTED_MIME_TYPES: readonly string[] = [
  'text/plain',
  'text/javascript',
  'application/javascript',
  'text/x-python',
  'text/x-java-source',
  'text/x-c',
  'text/x-c++src',
  'text/html',
  'application/sql',
  'application/octet-stream',
];

export const COMPILER_CONTENT = {
  toolTitle: 'compiler.meta.landingTitle',
  landing: {
    heroHeadlines: [
      { text: 'compiler.hero.h1', highlight: 'compiler.hero.hl1' },
      { text: 'compiler.hero.h2', highlight: 'compiler.hero.hl2' },
      { text: 'compiler.hero.h3', highlight: 'compiler.hero.hl3' },
      { text: 'compiler.hero.h4', highlight: 'compiler.hero.hl4' },
      { text: 'compiler.hero.h5', highlight: 'compiler.hero.hl5' },
      { text: 'compiler.hero.h6', highlight: 'compiler.hero.hl6' },
    ] as HeroLine[],
    subtext: 'compiler.landing.subtext',
    selectButtonLabel: 'compiler.landing.importBtn',
    selectButtonAriaLabel: 'compiler.landing.importBtnAria',
    popularLabel: 'compiler.landing.popularLabel',
    popularAriaLabel: 'compiler.landing.popularAria',
    popularChipGroups: [
      [
        {
          id: 'py-hello',
          label: 'compiler.chips.pyHello',
          title: 'Python 3.12 starter script',
          action: 'template',
          languageId: 'python',
          filename: 'main.py',
        },
        {
          id: 'js-node',
          label: 'compiler.chips.jsNode',
          title: 'JavaScript Node 20 starter script',
          action: 'template',
          languageId: 'javascript',
          filename: 'main.js',
        },
        {
          id: 'java-main',
          label: 'compiler.chips.javaMain',
          title: 'Java 21 Main class template',
          action: 'template',
          languageId: 'java',
          filename: 'Main.java',
        },
        {
          id: 'c-gcc',
          label: 'compiler.chips.cGcc',
          title: 'C GCC 13 starter program',
          action: 'template',
          languageId: 'c',
          filename: 'main.c',
        },
        {
          id: 'cpp-gpp',
          label: 'compiler.chips.cppGpp',
          title: 'C++ G++ 13 starter program',
          action: 'template',
          languageId: 'cpp',
          filename: 'main.cpp',
        },
        {
          id: 'import-existing',
          label: 'compiler.chips.importFile',
          title: 'Import an existing code file from your device',
          action: 'import-file',
        },
      ],
      [
        {
          id: 'py-loops',
          label: 'compiler.chips.pyLoops',
          title: 'Python loops and list comprehension example',
          action: 'template',
          languageId: 'python',
          filename: 'loops.py',
          code: `# Loops & List Comprehension\nnumbers = [1, 2, 3, 4, 5]\nsquares = [n * n for n in numbers]\n\nfor n, sq in zip(numbers, squares):\n    print(f"{n}^2 = {sq}")\n`,
        },
        {
          id: 'js-async',
          label: 'compiler.chips.jsAsync',
          title: 'JavaScript array map and async/await example',
          action: 'template',
          languageId: 'javascript',
          filename: 'async_demo.js',
          code: `// Array & Async Demo\nasync function run() {\n  const nums = [2, 4, 6, 8];\n  const doubled = nums.map((n) => n * 2);\n  console.log('Doubled:', doubled);\n}\n\nrun();\n`,
        },
        {
          id: 'java-scanner',
          label: 'compiler.chips.javaScanner',
          title: 'Java Scanner stdin example',
          action: 'template',
          languageId: 'java',
          filename: 'InputDemo.java',
          code: `import java.util.Scanner;\n\npublic class InputDemo {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String name = sc.hasNextLine() ? sc.nextLine() : "Acklet";\n        System.out.println("Hello, " + name + "!");\n    }\n}\n`,
        },
        {
          id: 'c-pointers',
          label: 'compiler.chips.cPointers',
          title: 'C pointer swap example',
          action: 'template',
          languageId: 'c',
          filename: 'swap.c',
          code: `#include <stdio.h>\n\nvoid swap(int *a, int *b) {\n    int tmp = *a;\n    *a = *b;\n    *b = tmp;\n}\n\nint main(void) {\n    int x = 10, y = 25;\n    swap(&x, &y);\n    printf("x=%d, y=%d\\n", x, y);\n    return 0;\n}\n`,
        },
        {
          id: 'cpp-vector',
          label: 'compiler.chips.cppVector',
          title: 'C++ STL vector sort example',
          action: 'template',
          languageId: 'cpp',
          filename: 'vector_sort.cpp',
          code: `#include <algorithm>\n#include <iostream>\n#include <vector>\n\nint main() {\n    std::vector<int> nums = {5, 2, 9, 1, 7};\n    std::sort(nums.begin(), nums.end());\n    for (int n : nums) std::cout << n << " ";\n    std::cout << std::endl;\n    return 0;\n}\n`,
        },
        {
          id: 'paste-code',
          label: 'compiler.chips.pasteClipboard',
          title: 'Paste code directly from your clipboard',
          action: 'paste-clipboard',
        },
      ],
    ] as CompilerPresetChip[][],
  },
} as const;
