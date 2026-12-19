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
  WmSensitivity,
} from '../models/wm-remover.models';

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

  submitJob(params: {
    files: File[];
    maskBlob: Blob | null;
    regions: WmDetectedRegion[];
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
      timer(0, 650).pipe(
        switchMap(() => this.getJob(jobId)),
        takeWhile((job) => {
          onUpdate(job);
          return job.status === 'QUEUED' || job.status === 'PROCESSING';
        }, true)
      )
    );
  }

  deleteJob(jobId: string): Promise<void> {
    return lastValueFrom(this.http.delete<void>(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`));
  }
}
