// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { PLATFORM_ID } from '@angular/core';
import { TsCloudSourceItemComponent } from './ts-cloud-source-item.component';
import { CloudAccountsService } from '../../services/cloud-accounts.service';
import { CLOUD_AUTH_TOKEN_PROVIDER } from '../../services/cloud-accept-filter';

describe('TsCloudSourceItemComponent', () => {
  beforeAll(() => {
    const testBed = getTestBed();
    if (!testBed.platform) {
      testBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    }
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          signedInWithGoogle: true,
          providers: {
            google: {
              provider: 'google',
              label: 'Google Drive',
              configured: true,
              activeAccountId: 'g-1',
              accounts: [
                {
                  id: 'g-1',
                  provider: 'google',
                  providerAccountId: 'sub-1',
                  email: 'secret-user@gmail.com',
                  displayName: 'Secret User',
                  status: 'CONNECTED',
                  connected: true,
                  active: true
                }
              ]
            },
            dropbox: { provider: 'dropbox', label: 'Dropbox', configured: true, activeAccountId: null, accounts: [] },
            onedrive: { provider: 'onedrive', label: 'Microsoft OneDrive', configured: false, activeAccountId: null, accounts: [] }
          }
        })
      })
    );

    TestBed.configureTestingModule({
      imports: [TsCloudSourceItemComponent],
      providers: [
        CloudAccountsService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: CLOUD_AUTH_TOKEN_PROVIDER, useValue: () => 'real-jwt' }
      ]
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders only the provider name and brand logo without showing email or nested dropdowns, and opens popup on click', () => {
    const fixture = TestBed.createComponent(TsCloudSourceItemComponent);
    fixture.componentRef.setInput('provider', 'google');
    fixture.componentRef.setInput('label', 'Google Drive');
    fixture.componentRef.setInput('isConfigured', true);

    const pickDefaultSpy = vi.fn();
    fixture.componentInstance.pickDefault.subscribe(pickDefaultSpy);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent || '';
    expect(text).toContain('Google Drive');
    expect(text).not.toContain('secret-user@gmail.com');
    expect(text).not.toContain('ID:');
    expect(fixture.nativeElement.querySelector('.csi-flyout')).toBeNull();

    (fixture.nativeElement.querySelector('.csi-main-btn') as HTMLButtonElement).click();
    expect(pickDefaultSpy).toHaveBeenCalledTimes(1);
  });
});
