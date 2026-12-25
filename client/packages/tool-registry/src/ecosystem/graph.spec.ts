import { describe, expect, it } from 'vitest';
import { getAllTools, VIDEO_TRIMMER_MANIFEST, GIF_MAKER_MANIFEST, IMAGE_COMPRESSOR_MANIFEST } from '../tools.manifest';
import type { ToolRegistryItem } from '../models';
import {
  buildWorkflowGraph,
  getArtifactMatchSpecificity,
  getNextWorkflowSteps,
  groupWorkflowTargetsByRole,
  isArtifactTypeCompatible,
} from './graph';

describe('Workflow Graph (pure TypeScript)', () => {
  it('validates that every live manifest defines full capability metadata', () => {
    const tools = getAllTools();
    expect(tools.length).toBeGreaterThanOrEqual(24);

    for (const tool of tools) {
      const cap = tool.capabilities;
      expect(cap, `Missing capabilities on ${tool.slug}`).toBeDefined();
      expect(cap!.accepts.length, `Empty accepts on ${tool.slug}`).toBeGreaterThan(0);
      expect(cap!.produces.length, `Empty produces on ${tool.slug}`).toBeGreaterThan(0);
      expect(cap!.operations.length, `Empty operations on ${tool.slug}`).toBeGreaterThan(0);
      expect(cap!.workflowRole.length, `Empty workflowRole on ${tool.slug}`).toBeGreaterThan(0);
      expect(cap!.sourceHints.length, `Empty sourceHints on ${tool.slug}`).toBeGreaterThan(0);
    }
  });

  it('builds edges from produced artifact types to compatible accepting tools', () => {
    const graph = buildWorkflowGraph();
    const gifTargets = graph.adjacency['gif-maker'].map((e) => e.to);
    expect(gifTargets).toContain('image-compressor');
    expect(gifTargets).toContain('clipboard');
    expect(gifTargets).not.toContain('gif-maker');
    expect(gifTargets).not.toContain('audio-trimmer');

    expect(isArtifactTypeCompatible('png', ['image'])).toBe(true);
    expect(getArtifactMatchSpecificity('gif', ['gif'])).toBe(3);
    expect(getArtifactMatchSpecificity('gif', ['image'])).toBe(2);
    expect(getArtifactMatchSpecificity('file-any', ['file-any'])).toBe(3);
    expect(getArtifactMatchSpecificity('none', ['image'])).toBe(0);
  });

  it('handles cycles safely, never suggests current tool, and enforces depth limit of 2', () => {
    const toolA: ToolRegistryItem = {
      ...VIDEO_TRIMMER_MANIFEST,
      id: 'tool-a',
      slug: 'tool-a',
      capabilities: {
        accepts: ['video'],
        produces: ['gif', 'video'],
        operations: ['trim'],
        workflowRole: ['source'],
        sourceHints: ['Edit video'],
        tags: ['video'],
      },
    };
    const toolB: ToolRegistryItem = {
      ...GIF_MAKER_MANIFEST,
      id: 'tool-b',
      slug: 'tool-b',
      capabilities: {
        accepts: ['gif', 'video'],
        produces: ['gif', 'png'],
        operations: ['convert'],
        workflowRole: ['transform'],
        sourceHints: ['Convert gif'],
        tags: ['gif'],
      },
    };
    const toolC: ToolRegistryItem = {
      ...IMAGE_COMPRESSOR_MANIFEST,
      id: 'tool-c',
      slug: 'tool-c',
      capabilities: {
        accepts: ['png', 'gif'],
        produces: ['png'],
        operations: ['compress'],
        workflowRole: ['sink'],
        sourceHints: ['Compress output'],
        tags: ['compress'],
      },
    };
    const toolD: ToolRegistryItem = {
      ...IMAGE_COMPRESSOR_MANIFEST,
      id: 'tool-d',
      slug: 'tool-d',
      capabilities: {
        accepts: ['pdf'],
        produces: ['text'],
        operations: ['extract'],
        workflowRole: ['sink'],
        sourceHints: ['Inspect pdf'],
        tags: ['pdf'],
      },
    };

    const graph = buildWorkflowGraph([toolA, toolB, toolC, toolD]);
    const steps = getNextWorkflowSteps('tool-a', 'gif', graph, { maxDepth: 2 });

    expect(steps.map((s) => s.tool.slug)).not.toContain('tool-a');
    expect(steps.map((s) => s.tool.slug)).toContain('tool-b');
    expect(steps.map((s) => s.tool.slug)).toContain('tool-c');
    expect(steps.map((s) => s.tool.slug)).not.toContain('tool-d');

    const cStep = steps.find((s) => s.tool.slug === 'tool-c')!;
    expect(cStep.chain.length).toBeLessThanOrEqual(3); // A -> B -> C (depth <= 2)
  });

  it('groups valid next workflow targets by workflowRole (source, transform, sink)', () => {
    const graph = buildWorkflowGraph();
    const grouped = groupWorkflowTargetsByRole('gif-maker', graph);
    expect(grouped.transform.length).toBeGreaterThan(0);
    expect(grouped.sink.length).toBeGreaterThan(0);
  });
});
