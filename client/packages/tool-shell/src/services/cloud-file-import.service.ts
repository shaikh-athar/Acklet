import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  CLOUD_AUTH_TOKEN_PROVIDER,
  CloudImportSourceId,
  CloudProviderId,
  buildCloudFetchInitAsync,
  normalizeAcceptTokens
} from './cloud-accept-filter';

export interface CloudImportSelectionItem {
  id: string;
  fileName?: string;
  mimeType?: string;
}

export interface CloudImportFailure {
  id: string;
  fileName: string;
  code?: string;
  message: string;
}

export interface CloudBatchImportOutcome {
  imported: File[];
  failed: CloudImportFailure[];
}

export interface CloudImportPipelineOptions {
  accept?: readonly string[];
  acceptExtensions?: readonly string[];
  multiple?: boolean;
}

@Injectable({ providedIn: 'root' })
export class CloudFileImportService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly getToken = inject(CLOUD_AUTH_TOKEN_PROVIDER, { optional: true });
  private readonly importEndpoint = '/api/v1/cloud/import';

  async importCloudSelections(
    provider: CloudProviderId,
    accountId: string | undefined,
    items: CloudImportSelectionItem[],
    options: CloudImportPipelineOptions = {}
  ): Promise<CloudBatchImportOutcome> {
    if (!isPlatformBrowser(this.platformId) || items.length === 0) {
      return { imported: [], failed: [] };
    }

    const acceptTokens = normalizeAcceptTokens([
      ...(options.accept || []),
      ...(options.acceptExtensions || [])
    ]);
    const allowedMimeTypes = acceptTokens.filter((t) => t.includes('/'));
    const allowedExtensions = acceptTokens.filter((t) => !t.includes('/')).map((t) => t.replace(/^\./, ''));
    const effectiveItems = options.multiple === false ? items.slice(0, 1) : items;

    const imported: File[] = [];
    const failed: CloudImportFailure[] = [];

    for (const item of effectiveItems) {
      if (!item.id) continue;
      try {
        const body = {
          provider,
          accountId: accountId || undefined,
          fileId: provider !== 'dropbox' ? item.id : undefined,
          path: provider === 'dropbox' ? item.id : undefined,
          fileName: item.fileName,
          mimeType: item.mimeType,
          allowedExtensions,
          allowedMimeTypes
        };
        const resp = await fetch(
          this.importEndpoint,
          await buildCloudFetchInitAsync(this.getToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          })
        );

        if (!resp.ok) {
          const errPayload = await resp.json().catch(() => ({}));
          failed.push({
            id: item.id,
            fileName: item.fileName || item.id,
            code: errPayload?.code,
            message: errPayload?.message || `Failed to import ${item.fileName || 'file'} (${resp.status}).`
          });
          continue;
        }

        const blob = await resp.blob();
        const headerName = resp.headers.get('X-Cloud-Filename')
          || resp.headers.get('X-Drive-Filename')
          || resp.headers.get('X-Dropbox-Filename');
        const resolvedName = headerName || item.fileName || 'cloud-file';
        const resolvedType = blob.type || resp.headers.get('Content-Type') || item.mimeType || 'application/octet-stream';
        imported.push(new File([blob], resolvedName, { type: resolvedType }));
      } catch {
        failed.push({
          id: item.id,
          fileName: item.fileName || item.id,
          code: 'NETWORK_ERROR',
          message: `Network error importing ${item.fileName || 'file'}.`
        });
      }
    }

    return { imported, failed };
  }

  wrapLocalFiles(files: File[] | FileList | null | undefined): File[] {
    if (!files) return [];
    return Array.from(files);
  }

  sourceDisplayLabel(source: CloudImportSourceId): string {
    switch (source) {
      case 'google': return 'Google Drive';
      case 'dropbox': return 'Dropbox';
      case 'onedrive': return 'Microsoft OneDrive';
      case 'local': return 'Local Device';
    }
  }
}
