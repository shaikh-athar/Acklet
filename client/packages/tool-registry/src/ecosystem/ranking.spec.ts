import { describe, expect, it } from 'vitest';
import type { ToolRegistryItem } from '../models';
import { VIDEO_TRIMMER_MANIFEST, IMAGE_COMPRESSOR_MANIFEST, CLIPBOARD_MANIFEST } from '../tools.manifest';
import { buildWorkflowGraph } from './graph';
import { buildTransitionKey, rankSuggestions, type EcosystemSessionSignals } from './ranking';

const emptySignals: EcosystemSessionSignals = {
  transitionCounts: {},
  combinationCounts: {},
};

describe('rankSuggestions (each scoring rule)', () => {
  it('Rule 1 (Type fit required): never returns tools that cannot accept currentOutputType', () => {
    const graph = buildWorkflowGraph();
    const ranked = rankSuggestions(
      { currentToolId: 'pdf-merge', currentOperation: 'merge', currentOutputType: 'pdf' },
      graph,
      emptySignals
    );
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked.every((r) => r.breakdown.typeFitScore > 0)).toBe(true);
    expect(ranked.map((r) => r.tool.slug)).not.toContain('audio-trimmer');
    expect(ranked.map((r) => r.tool.slug)).not.toContain('image-compressor');
  });

  it('Rule 2 (Workflow fit): ranks direct workflow edge with role progression higher than depth-2/secondary candidate', () => {
    const source: ToolRegistryItem = {
      ...VIDEO_TRIMMER_MANIFEST,
      id: 'src',
      slug: 'src',
      capabilities: {
        accepts: ['video'],
        produces: ['gif'],
        operations: ['convert'],
        workflowRole: ['source'],
        sourceHints: ['Generate gif'],
        tags: ['gif'],
      },
    };
    const directTransform: ToolRegistryItem = {
      ...IMAGE_COMPRESSOR_MANIFEST,
      id: 'direct-transform',
      slug: 'direct-transform',
      capabilities: {
        accepts: ['gif'],
        produces: ['gif'],
        operations: ['compress'],
        workflowRole: ['transform'],
        sourceHints: ['Compress gif'],
        tags: ['gif'],
      },
    };
    const indirectTransform: ToolRegistryItem = {
      ...CLIPBOARD_MANIFEST,
      id: 'secondary-transform',
      slug: 'secondary-transform',
      capabilities: {
        accepts: ['image'],
        produces: ['image'],
        operations: ['share'],
        workflowRole: ['transform'],
        sourceHints: ['Share image'],
        tags: ['image'],
      },
    };

    const graph = buildWorkflowGraph([source, directTransform, indirectTransform]);
    const ranked = rankSuggestions(
      { currentToolId: 'src', currentOperation: 'convert', currentOutputType: 'gif' },
      graph,
      emptySignals,
      { priors: { 'direct-transform': 0.5, 'secondary-transform': 0.9 } }
    );

    expect(ranked[0].tool.slug).toBe('direct-transform');
    expect(ranked[0].breakdown.totalScore).toBeGreaterThan(ranked[1].breakdown.totalScore);
  });

  it('Rule 3 (Session frequency): repeated session transitions boost the preferred candidate', () => {
    const source: ToolRegistryItem = {
      ...VIDEO_TRIMMER_MANIFEST,
      id: 'src',
      slug: 'src',
      capabilities: {
        accepts: ['video'],
        produces: ['png'],
        operations: ['extract-frame'],
        workflowRole: ['source'],
        sourceHints: ['Capture png'],
        tags: ['png'],
      },
    };
    const frequentTarget: ToolRegistryItem = {
      ...IMAGE_COMPRESSOR_MANIFEST,
      id: 'freq-a',
      slug: 'freq-a',
      capabilities: {
        accepts: ['png'],
        produces: ['png'],
        operations: ['compress'],
        workflowRole: ['transform'],
        sourceHints: ['Compress png'],
        tags: ['png'],
      },
    };
    const idleTarget: ToolRegistryItem = {
      ...CLIPBOARD_MANIFEST,
      id: 'idle-b',
      slug: 'idle-b',
      capabilities: {
        accepts: ['png'],
        produces: ['url'],
        operations: ['share'],
        workflowRole: ['sink'],
        sourceHints: ['Share png'],
        tags: ['share'],
      },
    };

    const graph = buildWorkflowGraph([source, frequentTarget, idleTarget]);
    const signals: EcosystemSessionSignals = {
      transitionCounts: {
        [buildTransitionKey('src', 'extract-frame', 'freq-a')]: 3,
      },
      combinationCounts: {},
    };

    const ranked = rankSuggestions(
      { currentToolId: 'src', currentOperation: 'extract-frame', currentOutputType: 'png' },
      graph,
      signals,
      { priors: { 'freq-a': 0.2, 'idle-b': 0.99 } }
    );

    expect(ranked[0].tool.slug).toBe('freq-a');
    expect(ranked[0].breakdown.sessionFrequencyScore).toBeGreaterThan(0);
  });

  it('Rule 4 (Popularity prior): breaks ties using configurable priors', () => {
    const source: ToolRegistryItem = {
      ...VIDEO_TRIMMER_MANIFEST,
      id: 'src',
      slug: 'src',
      capabilities: {
        accepts: ['video'],
        produces: ['png'],
        operations: ['extract'],
        workflowRole: ['transform'],
        sourceHints: ['Extract'],
        tags: ['png'],
      },
    };
    const lowPrior: ToolRegistryItem = {
      ...IMAGE_COMPRESSOR_MANIFEST,
      id: 'low-p',
      slug: 'low-p',
      capabilities: {
        accepts: ['png'],
        produces: ['png'],
        operations: ['compress'],
        workflowRole: ['transform'],
        sourceHints: ['Compress image'],
        tags: ['png'],
      },
    };
    const highPrior: ToolRegistryItem = {
      ...CLIPBOARD_MANIFEST,
      id: 'high-p',
      slug: 'high-p',
      capabilities: {
        accepts: ['png'],
        produces: ['png'],
        operations: ['share'],
        workflowRole: ['transform'],
        sourceHints: ['Share image'],
        tags: ['png'],
      },
    };

    const graph = buildWorkflowGraph([source, lowPrior, highPrior]);
    const ranked = rankSuggestions(
      { currentToolId: 'src', currentOperation: 'extract', currentOutputType: 'png' },
      graph,
      emptySignals,
      { priors: { 'low-p': 0.1, 'high-p': 0.95 } }
    );

    expect(ranked[0].tool.slug).toBe('high-p');
    expect(ranked[0].breakdown.popularityPriorScore).toBeGreaterThan(
      ranked[1].breakdown.popularityPriorScore
    );
  });

  it('Rule 5 (Diversity) & dismissals: avoids duplicate sourceHints category in one row', () => {
    const source: ToolRegistryItem = {
      ...VIDEO_TRIMMER_MANIFEST,
      id: 'src',
      slug: 'src',
      capabilities: {
        accepts: ['image'],
        produces: ['png'],
        operations: ['export'],
        workflowRole: ['source'],
        sourceHints: ['Export png'],
        tags: ['png'],
      },
    };
    const compressOne: ToolRegistryItem = {
      ...IMAGE_COMPRESSOR_MANIFEST,
      id: 'comp-1',
      slug: 'comp-1',
      capabilities: {
        accepts: ['png'],
        produces: ['png'],
        operations: ['compress'],
        workflowRole: ['transform'],
        sourceHints: ['Compress file size cleanly'],
        tags: ['compress'],
      },
    };
    const compressTwo: ToolRegistryItem = {
      ...IMAGE_COMPRESSOR_MANIFEST,
      id: 'comp-2',
      slug: 'comp-2',
      capabilities: {
        accepts: ['png'],
        produces: ['png'],
        operations: ['shrink'],
        workflowRole: ['transform'],
        sourceHints: ['Compress PNG payload further'],
        tags: ['compress'],
      },
    };
    const shareTarget: ToolRegistryItem = {
      ...CLIPBOARD_MANIFEST,
      id: 'share-1',
      slug: 'share-1',
      capabilities: {
        accepts: ['png'],
        produces: ['url'],
        operations: ['share'],
        workflowRole: ['sink'],
        sourceHints: ['Share image across devices'],
        tags: ['share'],
      },
    };

    const graph = buildWorkflowGraph([source, compressOne, compressTwo, shareTarget]);
    const ranked = rankSuggestions(
      { currentToolId: 'src', currentOperation: 'export', currentOutputType: 'png' },
      graph,
      emptySignals,
      { priors: { 'comp-1': 0.99, 'comp-2': 0.95, 'share-1': 0.4 } }
    );

    expect(ranked.map((r) => r.tool.slug)).toEqual(['comp-1', 'share-1']);
    expect(ranked[0].hintCategory).not.toBe(ranked[1].hintCategory);

    // Dismissing comp-1 keeps comp-2 + share-1 cleanly
    const afterDismiss = rankSuggestions(
      {
        currentToolId: 'src',
        currentOperation: 'export',
        currentOutputType: 'png',
        dismissedToolIds: ['comp-1'],
      },
      graph,
      emptySignals,
      { priors: { 'comp-1': 0.99, 'comp-2': 0.95, 'share-1': 0.4 } }
    );
    expect(afterDismiss.map((r) => r.tool.slug)).not.toContain('comp-1');
  });
});
