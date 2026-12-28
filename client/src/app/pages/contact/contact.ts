import { Component, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IconComponent } from '../../shared/components/icon/icon';
import { ViewportDirective } from '../../shared/viewport/viewport.directive';
import { gsap } from 'gsap';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [CommonModule, IconComponent, ViewportDirective, TranslocoPipe],
  template: `
    <div class="contact-root page-enter">

      <!-- ══ HERO ══════════════════════════════════════════════ -->
      <section class="contact-hero gradient-mesh" appViewport viewportId="contactHero" (enter)="playHero()">
        <div class="orb orb-brand" style="width:600px;height:600px;top:-200px;left:-100px;"></div>
        <div class="orb orb-accent" style="width:400px;height:400px;bottom:-100px;right:-50px;"></div>
        <div class="container-main contact-hero-inner">
          <span class="badge badge-brand">
            <app-icon name="message-circle" class="size-3.5 text-brand-300 mr-1.5" />
            {{ 'portal.contact.getInTouch' | transloco }}
          </span>
          <h1 class="contact-hero-title">{{ 'portal.contact.weDLoveTo' | transloco }} <span class="gradient-text-brand">{{ 'portal.contact.hearFromYou' | transloco }}</span></h1>
          <p class="contact-hero-sub">
            {{ 'portal.contact.haveASolutionRequestBugReport' | transloco }}
          </p>
        </div>
      </section>

      <!-- ══ MAIN CONTENT ═══════════════════════════════════════ -->
      <div class="container-main contact-layout" appViewport viewportId="contactLayout" (enter)="playLayout()">

        <!-- Contact form -->
        <div class="contact-form-col">
          @if (!submitted()) {
            <div class="contact-card glass-strong">
              <h2 class="contact-card-title">{{ 'portal.contact.sendAMessage' | transloco }}</h2>
              <form class="contact-form" (submit)="onSubmit($event)">

                <div class="form-row">
                  <div class="form-group">
                    <label class="form-label" for="cf-name">{{ 'portal.contact.fullName' | transloco }}</label>
                    <input id="cf-name" type="text" class="form-input" [placeholder]="'portal.contact.yourNamePlaceholder' | transloco" required />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="cf-email">{{ 'portal.contact.emailAddress' | transloco }}</label>
                    <input id="cf-email" type="email" class="form-input" placeholder="you@example.com" required />
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label" for="cf-subject">{{ 'portal.help.subjectPlaceholder' | transloco }}</label>
                  <select id="cf-subject" class="form-input form-select">
                    <option value="">{{ 'portal.contact.selectATopic' | transloco }}</option>
                    <option value="solution-request">{{ 'portal.contact.solutionRequest' | transloco }}</option>
                    <option value="bug-report">{{ 'portal.contact.bugReport' | transloco }}</option>
                    <option value="feedback">{{ 'portal.contact.generalFeedback' | transloco }}</option>
                    <option value="partnership">{{ 'portal.contact.partnership' | transloco }}</option>
                    <option value="other">{{ 'portal.contact.other' | transloco }}</option>
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label" for="cf-message">{{ 'portal.contact.message' | transloco }}</label>
                  <textarea id="cf-message" class="form-input form-textarea" rows="5" [placeholder]="'portal.contact.tellUsWhatSOnYour' | transloco" required></textarea>
                </div>

                <button type="submit" class="btn btn-primary contact-submit-btn" [class.loading]="submitting()">
                  @if (submitting()) {
                    <span class="submit-spinner"></span>
                    {{ 'portal.contact.sending' | transloco }}
                  } @else {
                    <app-icon name="send" class="size-4 mr-2" />
                    {{ 'portal.contact.sendMessage' | transloco }}
                  }
                </button>
              </form>
            </div>
          } @else {
            <!-- Success state -->
            <div class="contact-success glass-strong">
              <div class="success-icon-ring">
                <app-icon name="check" class="size-8 text-success-400" />
              </div>
              <h2 class="success-title">{{ 'portal.contact.messageSent' | transloco }}</h2>
              <p class="success-sub">{{ 'portal.contact.thanksForReachingOutWeLl' | transloco }}</p>
              <button class="btn btn-secondary" (click)="resetForm()">{{ 'portal.contact.sendAnotherMessage' | transloco }}</button>
            </div>
          }
        </div>

        <!-- Sidebar info -->
        <aside class="contact-info-col">

          <!-- Contact channels -->
          <div class="contact-channels glass">
            <div class="cc-title">{{ 'portal.contact.otherWaysToReachUs' | transloco }}</div>
            @for (ch of channels; track ch.label) {
              <a [href]="ch.href" class="channel-row" target="_blank" rel="noopener">
                <div class="channel-icon-box" [style.background]="ch.bg">
                  <app-icon [name]="ch.icon" class="size-4 text-white" />
                </div>
                <div>
                  <div class="channel-label">{{ ch.label | transloco }}</div>
                  <div class="channel-value">{{ ch.value }}</div>
                </div>
                <app-icon name="external-link" class="size-3.5 text-neutral-600 ml-auto" />
              </a>
            }
          </div>

          <!-- FAQs -->
          <div class="contact-faq glass">
            <div class="cc-title">{{ 'portal.contact.frequentlyAsked' | transloco }}</div>
            @for (faq of faqs; track faq.q) {
              <div class="faq-item" [class.open]="openFaq() === faq.q" (click)="toggleFaq(faq.q)">
                <div class="faq-q">
                  {{ faq.q | transloco }}
                  <app-icon [name]="openFaq() === faq.q ? 'chevron-up' : 'chevron-down'" class="size-4 ml-auto flex-shrink-0" />
                </div>
                @if (openFaq() === faq.q) {
                  <div class="faq-a">{{ faq.a | transloco }}</div>
                }
              </div>
            }
          </div>

          <!-- Response time badge -->
          <div class="response-badge glass">
            <app-icon name="zap" class="size-5 text-brand-400" />
            <div>
              <div class="rb-title">{{ 'portal.contact.averageResponseTime' | transloco }}</div>
              <div class="rb-val">{{ 'portal.contact.under24Hours' | transloco }}</div>
            </div>
          </div>

        </aside>
      </div>

    </div>
  `,
  styles: [`
    .contact-root { overflow: hidden; }

    /* Hero */
    .contact-hero { position: relative; padding: 8.5rem 0 5rem; overflow: hidden; }
    .contact-hero-inner { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 1.25rem; max-width: 680px; margin: 0 auto; }
    .contact-hero-title { font-size: clamp(2.5rem, 6vw, 4rem); font-family: var(--font-hero); font-weight: 500; color: var(--color-brand-900); line-height: 1.1; letter-spacing: -0.02em; animation: var(--animate-fade-up); animation-fill-mode: both; animation-delay: 0.2s; opacity: 0; }
    .contact-hero-sub { font-size: 1.05rem; color: var(--color-brand-600); line-height: 1.75; max-width: 540px; animation: var(--animate-fade-up); animation-fill-mode: both; animation-delay: 0.3s; opacity: 0; }

    /* Layout */
    .contact-layout { display: grid; grid-template-columns: 1fr 380px; gap: 2rem; padding: 3rem 0 6rem; align-items: start; }

    /* Form card */
    .contact-card { border-radius: var(--radius-xl); padding: 2.25rem; border: 1px solid rgba(255,255,255,0.08); }
    .contact-card-title { font-size: 1.25rem; font-weight: 700; color: var(--color-neutral-100); margin-bottom: 1.75rem; letter-spacing: -0.02em; }

    .contact-form { display: flex; flex-direction: column; gap: 1.25rem; }
    .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    .form-group { display: flex; flex-direction: column; gap: 0.375rem; }
    .form-label { font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.07em; color: var(--color-neutral-400); }
    .form-input {
      background: var(--color-surface-800); border: 1px solid rgba(255,255,255,0.06);
      border-radius: var(--radius-lg); padding: 0.75rem 1rem;
      font-size: 0.875rem; color: var(--color-neutral-100); font-family: inherit;
      outline: none; transition: all 0.2s; width: 100%;
    }
    .form-input::placeholder { color: var(--color-neutral-600); }
    .form-input:focus { border-color: rgba(99,102,241,0.4); box-shadow: 0 0 0 3px rgba(99,102,241,0.1); background: var(--color-surface-700); }
    .form-select { cursor: pointer; appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' fill='none' viewBox='0 0 24 24'%3E%3Cpath stroke='%236b7280' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 1rem center; padding-right: 2.5rem; }
    .form-select option { background: #1a1a2e; color: #e2e8f0; }
    .form-textarea { resize: vertical; min-height: 140px; }

    .contact-submit-btn { width: 100%; justify-content: center; position: relative; }
    .contact-submit-btn.loading { opacity: 0.7; pointer-events: none; }
    .submit-spinner { width: 16px; height: 16px; border: 2px solid rgba(255,255,255,0.3); border-top-color: white; border-radius: 50%; animation: spin 0.7s linear infinite; margin-right: 0.5rem; }
    @keyframes spin { to { transform: rotate(360deg); } }

    /* Success state */
    .contact-success { border-radius: var(--radius-xl); padding: 3rem 2.25rem; border: 1px solid rgba(16,185,129,0.2); display: flex; flex-direction: column; align-items: center; text-align: center; gap: 1.25rem; }
    .success-icon-ring { width: 72px; height: 72px; border-radius: 50%; border: 2px solid rgba(16,185,129,0.3); background: rgba(16,185,129,0.08); display: flex; align-items: center; justify-content: center; }
    .success-title { font-size: 1.625rem; font-weight: 800; color: var(--color-neutral-100); letter-spacing: -0.03em; }
    .success-sub { font-size: 0.9rem; color: var(--color-neutral-400); line-height: 1.7; max-width: 380px; }

    /* Info sidebar */
    .contact-info-col { display: flex; flex-direction: column; gap: 1.25rem; }

    .contact-channels { border-radius: var(--radius-xl); padding: 1.5rem; border: 1px solid rgba(255,255,255,0.06); display: flex; flex-direction: column; gap: 0; }
    .cc-title { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--color-neutral-500); margin-bottom: 1rem; }
    .channel-row { display: flex; align-items: center; gap: 0.875rem; padding: 0.875rem 0; border-bottom: 1px solid rgba(255,255,255,0.04); text-decoration: none; transition: all 0.2s; border-radius: var(--radius-md); }
    .channel-row:last-child { border-bottom: none; padding-bottom: 0; }
    .channel-row:hover { opacity: 0.8; }
    .channel-icon-box { width: 34px; height: 34px; border-radius: var(--radius-md); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .channel-label { font-size: 0.8rem; font-weight: 600; color: var(--color-neutral-200); }
    .channel-value { font-size: 0.72rem; color: var(--color-neutral-500); margin-top: 0.1rem; }

    /* FAQ */
    .contact-faq { border-radius: var(--radius-xl); padding: 1.5rem; border: 1px solid rgba(255,255,255,0.06); }
    .faq-item { border-bottom: 1px solid rgba(255,255,255,0.04); cursor: pointer; }
    .faq-item:last-child { border-bottom: none; }
    .faq-q { display: flex; align-items: center; gap: 0.5rem; font-size: 0.85rem; font-weight: 600; color: var(--color-neutral-200); padding: 0.875rem 0; transition: color 0.2s; }
    .faq-item.open .faq-q { color: var(--color-brand-400); }
    .faq-a { font-size: 0.8rem; color: var(--color-neutral-500); line-height: 1.65; padding-bottom: 0.875rem; animation: var(--animate-fade-up); }

    /* Response badge */
    .response-badge { border-radius: var(--radius-xl); padding: 1.25rem 1.5rem; border: 1px solid rgba(99,102,241,0.2); display: flex; align-items: center; gap: 1rem; background: rgba(99,102,241,0.05); }
    .rb-title { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.07em; color: var(--color-neutral-500); }
    .rb-val { font-size: 0.9rem; font-weight: 700; color: var(--color-brand-400); margin-top: 0.125rem; }

    .contact-hero .badge,
    .contact-card,
    .contact-success,
    .contact-channels,
    .contact-faq,
    .response-badge {
      opacity: 0;
    }

    @media (max-width: 1024px) {
      .contact-layout { grid-template-columns: 1fr; }
      .contact-info-col { grid-row: 1; }
    }
    @media (max-width: 600px) {
      .form-row { grid-template-columns: 1fr; }
      .contact-hero { padding: 6rem 0 3rem; }
    }
  `],
})
export class ContactComponent {
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly openFaq = signal<string | null>(null);

  private heroTimelinePlayed = false;
  private layoutTimelinePlayed = false;

  playHero(): void {
    if (this.heroTimelinePlayed) return;
    this.heroTimelinePlayed = true;

    const title = document.querySelector('.contact-hero-title');
    const sub = document.querySelector('.contact-hero-sub');
    const badge = document.querySelector('.contact-hero .badge');

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    if (badge) tl.fromTo(badge, { opacity: 0, y: 15 }, { opacity: 1, y: 0, duration: 0.5 });
    if (title) tl.fromTo(title, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.7 }, '-=0.3');
    if (sub) tl.fromTo(sub, { opacity: 0, filter: 'blur(8px)', y: 15 }, { opacity: 1, filter: 'blur(0px)', y: 0, duration: 0.6 }, '-=0.4');
  }

  playLayout(): void {
    if (this.layoutTimelinePlayed) return;
    this.layoutTimelinePlayed = true;

    const formCard = document.querySelector('.contact-card');
    const successCard = document.querySelector('.contact-success');
    const channels = document.querySelector('.contact-channels');
    const faq = document.querySelector('.contact-faq');
    const responseBadge = document.querySelector('.response-badge');

    const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });
    if (formCard) tl.fromTo(formCard, { opacity: 0, scale: 0.96, y: 25 }, { opacity: 1, scale: 1, y: 0, duration: 0.7 });
    if (successCard) tl.fromTo(successCard, { opacity: 0, scale: 0.96, y: 25 }, { opacity: 1, scale: 1, y: 0, duration: 0.7 });
    if (channels) tl.fromTo(channels, { opacity: 0, y: 15 }, { opacity: 1, y: 0, duration: 0.5 }, '-=0.5');
    if (faq) tl.fromTo(faq, { opacity: 0, y: 15 }, { opacity: 1, y: 0, duration: 0.5 }, '-=0.4');
    if (responseBadge) tl.fromTo(responseBadge, { opacity: 0, scale: 0.95 }, { opacity: 1, scale: 1, duration: 0.4 }, '-=0.3');
  }

  readonly channels = [
    { label: 'portal.contact.channels.email', value: 'hello@acklet.io', icon: 'mail', href: 'mailto:hello@acklet.io', bg: 'linear-gradient(135deg,#6366f1,#8b5cf6)' },
    { label: 'portal.contact.channels.github', value: 'github.com/acklet', icon: 'github', href: 'https://github.com', bg: 'linear-gradient(135deg,#374151,#1f2937)' },
    { label: 'portal.contact.channels.twitter', value: '@acklet_io', icon: 'twitter', href: 'https://twitter.com', bg: 'linear-gradient(135deg,#0284c7,#0369a1)' },
    { label: 'portal.contact.channels.discord', value: 'discord.gg/acklet', icon: 'message-square', href: '#', bg: 'linear-gradient(135deg,#5865f2,#7c3aed)' },
  ];

  readonly faqs = [
    { q: 'portal.contact.faqs.q1.q', a: 'portal.contact.faqs.q1.a' },
    { q: 'portal.contact.faqs.q2.q', a: 'portal.contact.faqs.q2.a' },
    { q: 'portal.contact.faqs.q3.q', a: 'portal.contact.faqs.q3.a' },
    { q: 'portal.contact.faqs.q4.q', a: 'portal.contact.faqs.q4.a' },
  ];

  onSubmit(event: Event): void {
    event.preventDefault();
    this.submitting.set(true);
    setTimeout(() => {
      this.submitting.set(false);
      this.submitted.set(true);
    }, 1800);
  }

  resetForm(): void {
    this.submitted.set(false);
  }

  toggleFaq(q: string): void {
    this.openFaq.set(this.openFaq() === q ? null : q);
  }
}
