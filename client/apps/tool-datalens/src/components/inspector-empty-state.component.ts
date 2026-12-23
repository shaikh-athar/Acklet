import { Component, ChangeDetectionStrategy, input, output, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolI18nService } from '@acklet/tool-shell';
import { IconComponent } from './icon.component';

import { TranslocoPipe } from '@jsverse/transloco';
export interface TabEmptyConfig {
  icon: string;
  titleKey: string;
  subtitleKey: string;
  accentColor: string;
}

@Component({
  selector: 'app-inspector-empty-state',
  standalone: true,
  imports: [CommonModule, IconComponent, TranslocoPipe],
  template: `
    <div
      class="inspector-empty-dropzone"
      [class.is-drag-over]="isDraggingOver()"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave($event)"
      (drop)="onDrop($event)"
    >
      <div class="empty-watermark-container">
        <div class="empty-watermark-icon-box">
          <app-icon [name]="activeConfig().icon" class="empty-watermark-icon"></app-icon>
        </div>
        <div class="empty-watermark-title">{{ customTitle() || activeConfig().title }}</div>
        <div class="empty-watermark-subtitle">{{ customSubtitle() || activeConfig().subtitle }}</div>
      </div>
    </div>
  `,
  styleUrls: ['../data-lens.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InspectorEmptyStateComponent {
  private readonly i18n = inject(ToolI18nService, { optional: true });

  tab = input<string>('tree');
  activeFormat = input<string>('json');
  customTitle = input<string>('');
  customSubtitle = input<string>('');

  fileContentDropped = output<string>();

  isDraggingOver = signal<boolean>(false);

  readonly formatLabel = computed(() => {
    this.i18n?.locale();
    const fmt = this.activeFormat();
    if (fmt === 'yaml') return 'YAML';
    if (fmt === 'xml') return 'XML';
    if (fmt === 'csv') return 'CSV';
    if (fmt === 'toml') return 'TOML';
    if (fmt === 'curl') return this.i18n ? this.i18n.t('datalens.dataLensEditor.formatCurl') : 'cURL command';
    return 'JSON';
  });

  readonly tabConfigs: Record<string, TabEmptyConfig> = {
    tree: {
      icon: 'folder-tree',
      titleKey: 'datalens.inspectorEmpty.treeTitle',
      subtitleKey: 'datalens.inspectorEmpty.treeSubtitle',
      accentColor: 'var(--tool-accent, rgba(37, 99, 235, 0.4))'
    },
    table: {
      icon: 'table-2',
      titleKey: 'datalens.inspectorEmpty.tableTitle',
      subtitleKey: 'datalens.inspectorEmpty.tableSubtitle',
      accentColor: 'rgba(59, 130, 246, 0.4)'
    },
    stats: {
      icon: 'bar-chart-2',
      titleKey: 'datalens.inspectorEmpty.statsTitle',
      subtitleKey: 'datalens.inspectorEmpty.statsSubtitle',
      accentColor: 'rgba(139, 92, 246, 0.4)'
    },
    graph: {
      icon: 'network',
      titleKey: 'datalens.inspectorEmpty.graphTitle',
      subtitleKey: 'datalens.inspectorEmpty.graphSubtitle',
      accentColor: 'rgba(16, 185, 129, 0.4)'
    },
    jsonpath: {
      icon: 'search-code',
      titleKey: 'datalens.inspectorEmpty.jsonpathTitle',
      subtitleKey: 'datalens.inspectorEmpty.jsonpathSubtitle',
      accentColor: 'rgba(245, 158, 11, 0.4)'
    },
    codegen: {
      icon: 'code-2',
      titleKey: 'datalens.inspectorEmpty.codegenTitle',
      subtitleKey: 'datalens.inspectorEmpty.codegenSubtitle',
      accentColor: 'rgba(236, 72, 153, 0.4)'
    }
  };

  readonly activeConfig = computed(() => {
    this.i18n?.locale();
    const key = this.tab().toLowerCase();
    const base = this.tabConfigs[key] || this.tabConfigs['tree'];
    const fmt = this.formatLabel();
    const rawTitle = this.i18n ? this.i18n.t(base.titleKey) : '';
    const rawSubtitle = this.i18n ? this.i18n.t(base.subtitleKey) : '';
    return {
      ...base,
      title: rawTitle.replace('JSON', fmt),
      subtitle: rawSubtitle.replace('JSON', fmt)
    };
  });

  onDragOver(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    this.isDraggingOver.set(true);
  }

  onDragLeave(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    this.isDraggingOver.set(false);
  }

  onDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    this.isDraggingOver.set(false);

    if (e.dataTransfer && e.dataTransfer.files.length > 0) {
      this.readFile(e.dataTransfer.files[0]);
    }
  }

  onFileChange(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.readFile(input.files[0]);
    }
  }

  private readFile(file: File) {
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (text) {
        this.fileContentDropped.emit(text);
      }
    };
    reader.readAsText(file);
  }
}
