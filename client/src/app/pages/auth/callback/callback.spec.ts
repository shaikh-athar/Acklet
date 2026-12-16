// @vitest-environment jsdom
import '@angular/compiler';
import {
  createEnvironmentInjector,
  runInInjectionContext,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { AuthCallbackComponent } from './callback';

describe('AuthCallbackComponent - Tools Redirect & Cancel/Error Flows', () => {
  let mockAuthSvc: { exchangeGoogleCode: ReturnType<typeof vi.fn> };
  let mockToastSvc: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let mockRouter: { navigate: ReturnType<typeof vi.fn>; navigateByUrl: ReturnType<typeof vi.fn> };
  const originalLocation = window.location;

  function mockLocationAssign() {
    const assignSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'http://localhost:4200',
        protocol: 'http:',
        hostname: 'localhost',
        port: '4200',
        pathname: '/auth/callback',
        assign: assignSpy,
      },
      writable: true,
      configurable: true,
    });
    return assignSpy;
  }

  function runCallbackWithQueryParams(params: Record<string, string>) {
    mockAuthSvc = {
      exchangeGoogleCode: vi.fn(),
    };
    mockToastSvc = {
      success: vi.fn(),
      error: vi.fn(),
    };
    mockRouter = {
      navigate: vi.fn(),
      navigateByUrl: vi.fn(),
    };

    const rootInjector = {
      get: (token: any, notFound?: any) => {
        if (token === ActivatedRoute) return { queryParams: of(params) };
        if (token === Router) return mockRouter;
        if (token === AuthService) return mockAuthSvc;
        if (token === ToastService) return mockToastSvc;
        return notFound;
      },
    } as any;

    const envInjector = createEnvironmentInjector([], rootInjector);
    let cmp!: AuthCallbackComponent;
    runInInjectionContext(envInjector, () => {
      cmp = new AuthCallbackComponent();
    });
    return cmp;
  }

  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('redirects authenticated tools user back to exact validated returnUrl including query and hash even if new user', () => {
    const assignSpy = mockLocationAssign();
    sessionStorage.setItem('acklet_oauth_source', 'tools');
    sessionStorage.setItem('acklet_oauth_return_url', '/image-compressor?quality=80#preview');
    sessionStorage.setItem('acklet_oauth_state', 'state-123');
    sessionStorage.setItem('acklet_code_verifier', 'verifier-123');

    const cmp = runCallbackWithQueryParams({ code: 'auth-code-1', state: 'state-123' });
    mockAuthSvc.exchangeGoogleCode.mockReturnValue(
      of({ success: true, data: { isNewUser: true, accessToken: '', profile: {} } })
    );

    cmp.ngOnInit();

    expect(mockAuthSvc.exchangeGoogleCode).toHaveBeenCalledWith(
      'auth-code-1',
      'verifier-123',
      'http://localhost:4200/auth/callback'
    );
    expect(assignSpy).toHaveBeenCalledWith(
      'http://tools.localhost:4200/image-compressor?quality=80#preview'
    );
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('falls back to tools home when stored returnUrl is external or invalid', () => {
    const assignSpy = mockLocationAssign();
    sessionStorage.setItem('acklet_oauth_source', 'tools');
    sessionStorage.setItem('acklet_oauth_return_url', 'https://evil.example/phish');
    sessionStorage.setItem('acklet_oauth_state', 'state-456');

    const cmp = runCallbackWithQueryParams({ code: 'auth-code-2', state: 'state-456' });
    mockAuthSvc.exchangeGoogleCode.mockReturnValue(
      of({ success: true, data: { isNewUser: false, accessToken: '', profile: {} } })
    );

    cmp.ngOnInit();

    expect(assignSpy).toHaveBeenCalledWith('http://tools.localhost:4200/');
  });

  it('redirects back to returnUrl with authError=cancelled when Google returns access_denied', () => {
    const assignSpy = mockLocationAssign();
    sessionStorage.setItem('acklet_oauth_source', 'tools');
    sessionStorage.setItem('acklet_oauth_return_url', '/qr-generator?size=512#export');

    const cmp = runCallbackWithQueryParams({ error: 'access_denied' });
    cmp.ngOnInit();

    expect(mockAuthSvc.exchangeGoogleCode).not.toHaveBeenCalled();
    expect(assignSpy).toHaveBeenCalledWith(
      'http://tools.localhost:4200/qr-generator?size=512&authError=cancelled#export'
    );
  });

  it('redirects back to returnUrl with authError=failed when backend code exchange fails', () => {
    const assignSpy = mockLocationAssign();
    sessionStorage.setItem('acklet_oauth_source', 'tools');
    sessionStorage.setItem('acklet_oauth_return_url', '/clipboard');
    sessionStorage.setItem('acklet_oauth_state', 'state-789');

    const cmp = runCallbackWithQueryParams({ code: 'bad-code', state: 'state-789' });
    mockAuthSvc.exchangeGoogleCode.mockReturnValue(
      throwError(() => ({ error: { message: 'Invalid code' } }))
    );

    cmp.ngOnInit();

    expect(assignSpy).toHaveBeenCalledWith('http://tools.localhost:4200/clipboard?authError=failed');
  });
});
