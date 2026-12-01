// client/apps/tool-docs/src/app/services/tool-management.service.ts

import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import {
  ToolItem,
  CategoryItem,
  CreateToolPayload,
  UpdateToolPayload,
  SaveToolDocumentationPayload
} from '../models/content-management.model';
import { DocPage, MediaUploadResult } from '../models/doc.model';

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

@Injectable({
  providedIn: 'root'
})
export class ToolManagementService {
  private readonly http = inject(HttpClient);
  private readonly publisherUrl = '/api/v1/publisher/tools';
  private readonly publicToolsUrl = '/api/v1/tools';
  private readonly categoriesUrl = '/api/v1/categories';

  readonly tools = signal<ToolItem[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly totalElements = signal<number>(0);
  readonly categories = signal<CategoryItem[]>([]);

  getMyTools(
    query = '',
    status = 'ALL',
    page = 0,
    size = 12
  ): Observable<ApiResponse<DocPage<ToolItem>>> {
    this.loading.set(true);
    this.error.set(null);

    let params = new HttpParams()
      .set('page', page.toString())
      .set('size', size.toString());

    if (query && query.trim()) {
      params = params.set('q', query.trim());
    }
    if (status && status !== 'ALL') {
      params = params.set('status', status.trim());
    }

    return this.http.get<ApiResponse<DocPage<ToolItem>>>(this.publisherUrl, { params }).pipe(
      tap({
        next: (res) => {
          this.loading.set(false);
          if (res.data?.content) {
            this.tools.set(res.data.content);
            this.totalElements.set(res.data.totalElements || 0);
          } else {
            this.tools.set([]);
            this.totalElements.set(0);
          }
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(err?.error?.message || 'Failed to load tools');
        }
      })
    );
  }

  getToolBySlug(slug: string): Observable<ApiResponse<ToolItem>> {
    return this.http.get<ApiResponse<ToolItem>>(`${this.publicToolsUrl}/${slug}`);
  }

  getMyToolBySlug(slug: string): Observable<ApiResponse<ToolItem>> {
    return this.http.get<ApiResponse<ToolItem>>(`${this.publisherUrl}/${slug}`);
  }

  checkSlugAvailability(slug: string): Observable<ApiResponse<{ slug: string; available: boolean }>> {
    const params = new HttpParams().set('slug', slug);
    return this.http.get<ApiResponse<{ slug: string; available: boolean }>>(`${this.publisherUrl}/check-slug`, { params });
  }

  createTool(payload: CreateToolPayload): Observable<ApiResponse<ToolItem>> {
    return this.http.post<ApiResponse<ToolItem>>(this.publisherUrl, payload);
  }

  updateTool(slug: string, payload: UpdateToolPayload): Observable<ApiResponse<ToolItem>> {
    return this.http.put<ApiResponse<ToolItem>>(`${this.publisherUrl}/${slug}`, payload);
  }

  saveToolDocumentation(slug: string, payload: SaveToolDocumentationPayload): Observable<ApiResponse<ToolItem>> {
    return this.http.put<ApiResponse<ToolItem>>(`${this.publisherUrl}/${slug}/documentation`, payload);
  }

  publishTool(slug: string): Observable<ApiResponse<ToolItem>> {
    return this.http.post<ApiResponse<ToolItem>>(`${this.publisherUrl}/${slug}/publish`, {});
  }

  uploadToolMedia(slug: string, file: File, mediaType: 'IMAGE' | 'VIDEO' = 'IMAGE'): Observable<ApiResponse<MediaUploadResult>> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', mediaType);
    return this.http.post<ApiResponse<MediaUploadResult>>(`${this.publisherUrl}/${slug}/media`, formData);
  }

  duplicateTool(slug: string): Observable<ApiResponse<ToolItem>> {
    return this.http.post<ApiResponse<ToolItem>>(`${this.publisherUrl}/${slug}/duplicate`, {});
  }

  submitTool(slug: string): Observable<ApiResponse<ToolItem>> {
    return this.http.post<ApiResponse<ToolItem>>(`${this.publisherUrl}/${slug}/submit`, {});
  }

  unpublishTool(slug: string): Observable<ApiResponse<ToolItem>> {
    return this.http.post<ApiResponse<ToolItem>>(`${this.publisherUrl}/${slug}/unpublish`, {});
  }

  archiveTool(slug: string): Observable<ApiResponse<ToolItem>> {
    return this.http.post<ApiResponse<ToolItem>>(`${this.publisherUrl}/${slug}/archive`, {});
  }

  deleteTool(slug: string): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.publisherUrl}/${slug}`);
  }

  loadCategories(): Observable<ApiResponse<CategoryItem[]>> {
    return this.http.get<ApiResponse<CategoryItem[]>>(this.categoriesUrl).pipe(
      tap({
        next: (res) => {
          if (res.data) {
            this.categories.set(res.data);
          }
        }
      })
    );
  }

  searchCatalogTools(query = ''): Observable<ApiResponse<DocPage<ToolItem>>> {
    let params = new HttpParams().set('size', '30');
    if (query && query.trim()) {
      params = params.set('q', query.trim());
    }
    return this.http.get<ApiResponse<DocPage<ToolItem>>>(this.publicToolsUrl, { params });
  }
}
