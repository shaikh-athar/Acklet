// packages/tool-shell/src/services/tool-event.service.ts
import { Injectable, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';

export interface ToolFileLoadedPayload {
  type: string;
  size: number;
  duration: number;
  'has-audio': boolean;
}

export interface ToolOperationCompletedPayload {
  'operation-name': string;
  'input-type': string;
  'output-type': string;
  'output-size': number;
}

export interface ToolOutputReadyPayload {
  'output-type': string;
  'output-file-reference': File;
}

export interface ToolFileLoadedEvent {
  name: 'file-loaded';
  toolId: string;
  timestamp: number;
  payload: ToolFileLoadedPayload;
}

export interface ToolOperationCompletedEvent {
  name: 'operation-completed';
  toolId: string;
  timestamp: number;
  payload: ToolOperationCompletedPayload;
}

export interface ToolOutputReadyEvent {
  name: 'output-ready';
  toolId: string;
  timestamp: number;
  payload: ToolOutputReadyPayload;
}

export type ToolLifecycleEvent =
  | ToolFileLoadedEvent
  | ToolOperationCompletedEvent
  | ToolOutputReadyEvent;

export type ToolLifecycleEventName = ToolLifecycleEvent['name'];

/**
 * Shared typed event bus in Acklet's core shell library.
 * Tools emit lifecycle events here; framework listeners consume `events$` or `lastEvent`.
 */
@Injectable({ providedIn: 'root' })
export class ToolEventService {
  private readonly subject = new Subject<ToolLifecycleEvent>();

  readonly events$: Observable<ToolLifecycleEvent> = this.subject.asObservable();
  readonly lastEvent = signal<ToolLifecycleEvent | null>(null);

  emitFileLoaded(toolId: string, payload: ToolFileLoadedPayload): void {
    this.dispatch({
      name: 'file-loaded',
      toolId,
      timestamp: Date.now(),
      payload: { ...payload },
    });
  }

  emitOperationCompleted(toolId: string, payload: ToolOperationCompletedPayload): void {
    this.dispatch({
      name: 'operation-completed',
      toolId,
      timestamp: Date.now(),
      payload: { ...payload },
    });
  }

  emitOutputReady(toolId: string, payload: ToolOutputReadyPayload): void {
    this.dispatch({
      name: 'output-ready',
      toolId,
      timestamp: Date.now(),
      payload: { ...payload },
    });
  }

  private dispatch(event: ToolLifecycleEvent): void {
    this.lastEvent.set(event);
    this.subject.next(event);
  }
}
