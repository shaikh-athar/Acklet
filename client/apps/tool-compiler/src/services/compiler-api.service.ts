// apps/tool-compiler/src/services/compiler-api.service.ts
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LanguageId } from '../models/compiler.models';

export interface SnippetFilePayload {
  readonly filename: string;
  readonly languageId: LanguageId;
  readonly code: string;
}

export interface SnippetResponse {
  readonly id: string;
  readonly shortCode: string;
  readonly title: string;
  readonly languageId: LanguageId;
  readonly files: ReadonlyArray<SnippetFilePayload>;
  readonly stdin: string;
  readonly isPublic: boolean;
  readonly forkedFromId?: string | null;
  readonly viewCount: number;
  readonly shareUrl: string;
  readonly ownedByCurrentUser: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CompilerPackageDto {
  readonly id: string;
  readonly languageId: LanguageId;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly enabled: boolean;
}

export interface PackageInstallResponse {
  readonly packageId: string;
  readonly languageId: LanguageId;
  readonly name: string;
  readonly version: string;
  readonly installed: boolean;
  readonly message: string;
}

export interface ContactSubmission {
  readonly name: string;
  readonly email: string;
  readonly subject: string;
  readonly message: string;
  readonly languageId?: LanguageId;
}

export interface ContactResponse {
  readonly id: string;
  readonly emailSent: boolean;
  readonly message: string;
  readonly createdAt: string;
}

export interface ApiResult<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
  readonly status?: number;
}

@Injectable({ providedIn: 'root' })
export class CompilerApiService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly baseUrl = '/api/v1/compiler';

  async createSnippet(payload: {
    title: string;
    languageId: LanguageId;
    files: ReadonlyArray<SnippetFilePayload>;
    stdin: string;
    isPublic?: boolean;
  }): Promise<ApiResult<SnippetResponse>> {
    if (!this.http) return { ok: false, error: 'Sharing service is unavailable right now.' };
    try {
      const data = await firstValueFrom(
        this.http.post<SnippetResponse>(`${this.baseUrl}/snippets`, {
          ...payload,
          isPublic: payload.isPublic ?? true
        })
      );
      return { ok: true, data };
    } catch (err) {
      return this.mapError(err, 'Could not create share link right now. Please try again.');
    }
  }

  async getSnippet(code: string): Promise<ApiResult<SnippetResponse>> {
    if (!this.http) return { ok: false, error: 'Sharing service is unavailable right now.' };
    try {
      const data = await firstValueFrom(
        this.http.get<SnippetResponse>(`${this.baseUrl}/snippets/${encodeURIComponent(code)}`)
      );
      return { ok: true, data };
    } catch (err) {
      return this.mapError(err, 'Snippet not found or unavailable.');
    }
  }

  async forkSnippet(code: string): Promise<ApiResult<SnippetResponse>> {
    if (!this.http) return { ok: false, error: 'Sharing service is unavailable right now.' };
    try {
      const data = await firstValueFrom(
        this.http.post<SnippetResponse>(`${this.baseUrl}/snippets/${encodeURIComponent(code)}/fork`, {})
      );
      return { ok: true, data };
    } catch (err) {
      return this.mapError(err, 'Could not fork snippet right now.');
    }
  }

  async listMySnippets(): Promise<ApiResult<SnippetResponse[]>> {
    if (!this.http) return { ok: false, error: 'Snippets service is unavailable right now.' };
    try {
      const data = await firstValueFrom(
        this.http.get<SnippetResponse[]>(`${this.baseUrl}/my-snippets`)
      );
      return { ok: true, data };
    } catch (err) {
      return this.mapError(err, 'Sign in to view your saved snippets.');
    }
  }

  async deleteSnippet(id: string): Promise<ApiResult<void>> {
    if (!this.http) return { ok: false, error: 'Snippets service is unavailable right now.' };
    try {
      await firstValueFrom(this.http.delete<void>(`${this.baseUrl}/snippets/${encodeURIComponent(id)}`));
      return { ok: true };
    } catch (err) {
      return this.mapError(err, 'Could not delete snippet.');
    }
  }

  async listPackages(languageId: LanguageId): Promise<ApiResult<CompilerPackageDto[]>> {
    if (!this.http) return { ok: false, error: 'Package catalog is unavailable right now.' };
    try {
      const data = await firstValueFrom(
        this.http.get<CompilerPackageDto[]>(`${this.baseUrl}/packages`, {
          params: { languageId }
        })
      );
      return { ok: true, data };
    } catch (err) {
      return this.mapError(err, 'Could not load whitelisted packages.');
    }
  }

  async installPackage(languageId: LanguageId, name: string): Promise<ApiResult<PackageInstallResponse>> {
    if (!this.http) return { ok: false, error: 'Package service is unavailable right now.' };
    try {
      const data = await firstValueFrom(
        this.http.post<PackageInstallResponse>(`${this.baseUrl}/packages/install`, { languageId, name })
      );
      return { ok: true, data };
    } catch (err) {
      return this.mapError(err, `Could not enable ${name}.`);
    }
  }

  async submitContact(payload: ContactSubmission): Promise<ApiResult<ContactResponse>> {
    if (!this.http) return { ok: false, error: 'Contact service is unavailable right now.' };
    try {
      const data = await firstValueFrom(
        this.http.post<ContactResponse>(`${this.baseUrl}/contact`, payload)
      );
      return { ok: true, data };
    } catch (err) {
      return this.mapError(err, 'Could not send message right now. Please try again.');
    }
  }

  private mapError<T>(err: unknown, fallback: string): ApiResult<T> {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401) {
        return { ok: false, status: 401, error: 'Sign in with your Acklet account to access saved snippets.' };
      }
      if (err.status === 429) {
        return { ok: false, status: 429, error: 'Too many requests right now. Please wait a moment.' };
      }
      const msg =
        typeof err.error === 'object' && err.error && 'message' in err.error
          ? String((err.error as { message?: unknown }).message ?? '')
          : '';
      return { ok: false, status: err.status, error: msg || fallback };
    }
    return { ok: false, error: fallback };
  }
}
