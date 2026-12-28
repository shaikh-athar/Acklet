// apps/tool-device-studio/src/components/shared/platform-brand-icon.component.ts
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type MeetingPlatformId = 'zoom' | 'meet' | 'teams' | 'webex';

/**
 * Renders crisp inline brand logos for meeting platform compatibility badges.
 * Preserves brand geometry and colors cleanly across light and dark themes.
 */
@Component({
  selector: 'app-platform-brand-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (platform()) {
      @case ('zoom') {
        <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" aria-hidden="true" class="brand-svg">
          <circle cx="12" cy="12" r="11" fill="#2D8CFF" />
          <path
            d="M5.6 9.1c0-.95.77-1.72 1.72-1.72h4.78c1.38 0 2.5 1.12 2.5 2.5v4.6c0 .95-.77 1.72-1.72 1.72H8.1c-1.38 0-2.5-1.12-2.5-2.5V9.1Zm9.75 1.38 3.25-2.18c.35-.23.82.02.82.44v6.52c0 .42-.47.67-.82.44l-3.25-2.18v-3.04Z"
            fill="#FFFFFF"
          />
        </svg>
      }
      @case ('meet') {
        <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" aria-hidden="true" class="brand-svg">
          <path d="M5.6 5.2 2 8.8h3.6V5.2Z" fill="#EA4335" />
          <path d="M2 8.8h3.6v6.4H2V8.8Z" fill="#2684FC" />
          <path d="M2 15.2v2.4c0 .99.81 1.8 1.8 1.8h1.8v-4.2H2Z" fill="#0066DA" />
          <path d="M5.6 5.2v3.6h8.2v3.2l3.8-3.05V7c0-.99-.81-1.8-1.8-1.8H5.6Z" fill="#FFBA00" />
          <path d="M5.6 19.4h10.2c.99 0 1.8-.81 1.8-1.8v-2.4l-3.8-3.05v3.05H5.6v4.2Z" fill="#00AC47" />
          <path d="M17.6 15.2 13.8 12l3.8-3.2v6.4Z" fill="#00832D" />
          <path
            d="M20.4 7.05c.65-.52 1.6-.06 1.6.78v8.34c0 .84-.95 1.3-1.6.78L17.6 15.2V8.8l2.8-1.75Z"
            fill="#34A853"
          />
        </svg>
      }
      @case ('teams') {
        <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" aria-hidden="true" class="brand-svg">
          <circle cx="17.2" cy="7.4" r="2.2" fill="#5059C9" />
          <path d="M14.2 10.6h4.2c1.21 0 2.2.99 2.2 2.2v3.5a2.7 2.7 0 0 1-2.7 2.7h-1.8v-8.4h-1.9Z" fill="#5059C9" />
          <circle cx="11.8" cy="6.2" r="2.8" fill="#7B83EB" />
          <path
            d="M7.2 10.2h7.6c1.22 0 2.2.98 2.2 2.2v4.3c0 2.15-1.75 3.9-3.9 3.9H10.7c-1.93 0-3.5-1.57-3.5-3.5v-6.9Z"
            fill="#7B83EB"
          />
          <rect x="2.2" y="8.2" width="9.2" height="9.2" rx="1.9" fill="#4B53BC" />
          <path d="M4.6 10.5h4.4v1.1H7.45v4h-1.3v-4H4.6v-1.1Z" fill="#FFFFFF" />
        </svg>
      }
      @case ('webex') {
        <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" aria-hidden="true" class="brand-svg">
          <path
            d="M6.4 16.3a6.5 6.5 0 0 0 10.7-7.1 5.1 5.1 0 0 1-10.7 7.1Z"
            fill="#6CC04A"
          />
          <path
            d="M5.7 17.6A8.6 8.6 0 1 1 17.6 5.7"
            fill="none"
            stroke="#00BCEB"
            stroke-width="3.2"
            stroke-linecap="round"
          />
          <path
            d="M17.6 5.7A8.6 8.6 0 0 1 5.7 17.6"
            fill="none"
            stroke="#1E4471"
            stroke-width="3.2"
            stroke-linecap="round"
          />
        </svg>
      }
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 0;
        flex-shrink: 0;
      }

      .brand-svg {
        display: block;
        flex-shrink: 0;
      }
    `,
  ],
})
export class PlatformBrandIconComponent {
  readonly platform = input.required<MeetingPlatformId>();
  readonly size = input<number>(15);
}
