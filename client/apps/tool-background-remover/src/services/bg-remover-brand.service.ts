// apps/tool-background-remover/src/services/bg-remover-brand.service.ts
import { Injectable, signal } from '@angular/core';
import { BgBrandProfile, BgLogoPlacement } from '../models/bg-remover.models';

const BRAND_DB_NAME = 'acklet-bg-brands-v1';
const BRAND_STORE = 'profiles';

@Injectable({ providedIn: 'root' })
export class BgRemoverBrandService {
  readonly profiles = signal<BgBrandProfile[]>([]);

  private loaded = false;

  async loadProfiles(force = false): Promise<BgBrandProfile[]> {
    if (this.loaded && !force) return this.profiles();
    if (typeof indexedDB === 'undefined') {
      this.loaded = true;
      return [];
    }
    try {
      const db = await this.openDb();
      const rows = await new Promise<BgBrandProfile[]>((resolve, reject) => {
        const tx = db.transaction(BRAND_STORE, 'readonly');
        const req = tx.objectStore(BRAND_STORE).getAll();
        req.onsuccess = () => resolve((req.result as BgBrandProfile[]) ?? []);
        req.onerror = () => reject(req.error);
      });
      const sorted = rows.sort((a, b) => b.createdAt - a.createdAt);
      this.profiles.set(sorted);
      this.loaded = true;
      return sorted;
    } catch {
      return this.profiles();
    }
  }

  async saveProfile(params: {
    name: string;
    bgType: 'color' | 'gradient';
    bgValue: string;
    logoFile: File | null;
    logoPlacement: BgLogoPlacement;
  }): Promise<BgBrandProfile> {
    const logoDataUrl = params.logoFile ? await this.fileToDataUrl(params.logoFile) : null;
    const profile: BgBrandProfile = {
      id: `brand-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: params.name.trim().slice(0, 60) || 'Brand Profile',
      bgType: params.bgType,
      bgValue: params.bgValue,
      logoDataUrl,
      logoPlacement: params.logoPlacement,
      createdAt: Date.now(),
    };
    this.profiles.update((list) => [profile, ...list]);
    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await this.openDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(BRAND_STORE, 'readwrite');
          tx.objectStore(BRAND_STORE).put(profile);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        // Keep in memory if IndexedDB is unavailable
      }
    }
    return profile;
  }

  async deleteProfile(id: string): Promise<void> {
    this.profiles.update((list) => list.filter((p) => p.id !== id));
    if (typeof indexedDB !== 'undefined') {
      try {
        const db = await this.openDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(BRAND_STORE, 'readwrite');
          tx.objectStore(BRAND_STORE).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {
        // Ignore storage error
      }
    }
  }

  getById(id: string | null): BgBrandProfile | null {
    if (!id) return null;
    return this.profiles().find((p) => p.id === id) ?? null;
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(BRAND_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(BRAND_STORE)) {
          req.result.createObjectStore(BRAND_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
}
