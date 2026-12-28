// apps/tool-background-remover/src/services/bg-remover-api.service.ts
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, timer, switchMap, takeWhile, lastValueFrom } from 'rxjs';
import { BgJobResponse, BgQualityMode, BgType } from '../models/bg-remover.models';

@Injectable({ providedIn: 'root' })
export class BgRemoverApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/background-remover';

  submitJob(params: {
    files: File[];
    mode: BgQualityMode;
    autoEdge: boolean;
    edgeCleanup: number;
    defringe: boolean;
    bgType: BgType;
    bgValue: string;
    bgImage: File | null;
    maskBlob?: Blob | null;
    perImageMasks?: (Blob | null)[];
    perImageOptions?: {
      mode: BgQualityMode;
      autoEdge: boolean;
      edgeCleanup: number;
      defringe: boolean;
      bgType: BgType;
      bgValue: string;
    }[];
  }): Promise<BgJobResponse> {
    const form = new FormData();
    for (const file of params.files) {
      form.append('images', file, file.name);
    }
    form.append('mode', params.mode);
    form.append('autoEdge', String(params.autoEdge));
    form.append('edgeCleanup', String(params.edgeCleanup));
    form.append('defringe', String(params.defringe));
    form.append('bgType', params.bgType);
    form.append('bgValue', params.bgValue || '');
    if (params.bgType === 'image' && params.bgImage) {
      form.append('bgImage', params.bgImage, params.bgImage.name);
    }
    if (params.maskBlob) {
      form.append('mask', params.maskBlob, 'mask.png');
    }
    if (params.perImageMasks) {
      params.perImageMasks.forEach((b, i) => {
        if (b) form.append(`mask_${i}`, b, `mask_${i}.png`);
      });
    }
    if (params.perImageOptions) {
      form.append('itemOptions', JSON.stringify(params.perImageOptions));
    }
    return lastValueFrom(this.http.post<BgJobResponse>(`${this.baseUrl}/jobs`, form));
  }

  getJob(jobId: string): Observable<BgJobResponse> {
    return this.http.get<BgJobResponse>(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`);
  }

  pollJobUntilDone(jobId: string, onUpdate: (job: BgJobResponse) => void): Promise<BgJobResponse> {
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

  recomposite(
    jobId: string,
    bgType: BgType,
    bgValue: string,
    bgImage: File | null
  ): Promise<BgJobResponse> {
    const form = new FormData();
    form.append('bgType', bgType);
    form.append('bgValue', bgValue || '');
    if (bgType === 'image' && bgImage) {
      form.append('bgImage', bgImage, bgImage.name);
    }
    return lastValueFrom(
      this.http.post<BgJobResponse>(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}/recomposite`, form)
    );
  }

  deleteJob(jobId: string): Promise<void> {
    return lastValueFrom(this.http.delete<void>(`${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`));
  }
}
