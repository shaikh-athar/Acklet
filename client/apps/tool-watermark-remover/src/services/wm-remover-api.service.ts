// apps/tool-watermark-remover/src/services/wm-remover-api.service.ts
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, lastValueFrom, switchMap, takeWhile, timer } from 'rxjs';
import {
  WmDetectResponse,
  WmDetectedRegion,
  WmJobResponse,
  WmOutputFormat,
  WmRemovalMode,
  WmSavedMark,
  WmSavedMarkMatch,
  WmSensitivity,
} from '../models/wm-remover.models';

export interface WmGuestMatchCandidate {
  id: string;
  name: string;
  sourceW: number;
  sourceH: number;
  templateBase64: string;
  maskBase64: string;
}

@Injectable({ providedIn: 'root' })
export class WmRemoverApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/watermark-remover';

  detect(image: File, useOcr: boolean, sensitivity: WmSensitivity): Promise<WmDetectResponse> {
    const form = new FormData();
    form.append('image', image, image.name);
    form.append('useOcr', String(useOcr));
    form.append('sensitivity', sensitivity);
    return lastValueFrom(this.http.post<WmDetectResponse>(`${this.baseUrl}/detect`, form));
  }

  renderPreview(image: File): Promise<Blob> {
    const form = new FormData();
    form.append('image', image, image.name);
    return lastValueFrom(this.http.post(`${this.baseUrl}/preview`, form, { responseType: 'blob' }));
  }

  submitJob(params: {
    files: File[];
    maskBlob: Blob | null;
    regions: WmDetectedRegion[];
    perImageMasks?: (Blob | null)[];
    perImageRegions?: WmDetectedRegion[][];
    mode: WmRemovalMode;
    sensitivity: WmSensitivity;
    useOcr: boolean;
    outputFormat: WmOutputFormat;
  }): Promise<WmJobResponse> {
    const form = new FormData();
    for (const file of params.files) {
      form.append('images', file, file.name);
    }
    if (params.maskBlob) {
      form.append('mask', params.maskBlob, 'mask.png');
    }
    if (params.regions.length > 0) {
      form.append('regions', JSON.stringify(params.regions));
    }
    if (params.perImageMasks) {
      params.perImageMasks.forEach((blob, idx) => {
        if (blob) form.append(`mask_${idx}`, blob, `mask_${idx}.png`);
      });
    }
    if (params.perImageRegions) {
      form.append('itemRegions', JSON.stringify(params.perImageRegions));
    }
    form.append('mode', params.mode);
    form.append('sensitivity', params.sensitivity);
    form.append('useOcr', String(params.useOcr));
    form.append('outputFormat', params.outputFormat);
    return lastValueFrom(this.http.post<WmJobResponse>(`${this.baseUrl}/jobs`, form));
  }

  getJob(jobId: string): Observable<WmJobResponse> {
    return this.http.get<WmJobResponse>(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`);
  }

  pollJobUntilDone(jobId: string, onUpdate: (job: WmJobResponse) => void): Promise<WmJobResponse> {
    return lastValueFrom(
      timer(0, 350).pipe(
        switchMap(() => this.getJob(jobId)),
        takeWhile((job) => {
          onUpdate(job);
          return job.status === 'PROCESSING';
        }, true)
      )
    );
  }

  deleteJob(jobId: string): Promise<void> {
    return lastValueFrom(this.http.delete<void>(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`));
  }

  // --- Per-User Reusable Watermark Library API ---

  listSavedMarks(): Promise<WmSavedMark[]> {
    return lastValueFrom(this.http.get<WmSavedMark[]>(`${this.baseUrl}/library`));
  }

  saveLibraryMark(params: {
    image: File;
    maskBlob: Blob | null;
    name: string;
    bbox?: { x: number; y: number; width: number; height: number };
  }): Promise<WmSavedMark> {
    const form = new FormData();
    form.append('image', params.image, params.image.name);
    if (params.maskBlob) {
      form.append('mask', params.maskBlob, 'mask.png');
    }
    if (params.name.trim()) {
      form.append('name', params.name.trim());
    }
    if (params.bbox) {
      form.append('x', String(Math.round(params.bbox.x)));
      form.append('y', String(Math.round(params.bbox.y)));
      form.append('width', String(Math.round(params.bbox.width)));
      form.append('height', String(Math.round(params.bbox.height)));
    }
    return lastValueFrom(this.http.post<WmSavedMark>(`${this.baseUrl}/library`, form));
  }

  renameLibraryMark(id: string, name: string): Promise<WmSavedMark> {
    return lastValueFrom(
      this.http.patch<WmSavedMark>(`${this.baseUrl}/library/${encodeURIComponent(id)}`, { name })
    );
  }

  deleteLibraryMark(id: string): Promise<void> {
    return lastValueFrom(this.http.delete<void>(`${this.baseUrl}/library/${encodeURIComponent(id)}`));
  }

  matchSavedMarks(image: File, guestCandidates?: WmGuestMatchCandidate[]): Promise<WmSavedMarkMatch> {
    const form = new FormData();
    form.append('image', image, image.name);
    if (guestCandidates && guestCandidates.length > 0) {
      form.append('candidates', JSON.stringify(guestCandidates));
    }
    return lastValueFrom(this.http.post<WmSavedMarkMatch>(`${this.baseUrl}/library/match`, form));
  }
}
