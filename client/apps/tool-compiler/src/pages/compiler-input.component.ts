// apps/tool-compiler/src/pages/compiler-input.component.ts
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CompilerWorkspaceComponent } from '../components/compiler-workspace/compiler-workspace.component';

@Component({
  selector: 'tc-compiler-input',
  standalone: true,
  imports: [CompilerWorkspaceComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<tc-compiler-workspace [embeddedInShell]="true" />`,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      flex: 1 1 0%;
      width: 100%;
      height: 100%;
      min-height: 0;
      overflow: hidden;
    }
  `],
})
export class CompilerInputComponent {}
