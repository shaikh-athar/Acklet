import { Component, ElementRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { SectionHeaderComponent } from '../../shared/components/section-header/section-header';
import { IconComponent } from '../../shared/components/icon/icon';
import { ViewportDirective } from '../../shared/viewport/viewport.directive';
import { gsap } from 'gsap';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-about',
  standalone: true,
  imports: [RouterLink, SectionHeaderComponent, CommonModule, IconComponent, ViewportDirective, TranslocoPipe],
  template: `
    <div class="about-page page-enter">

      <!-- Hero -->
      <section class="about-hero gradient-mesh" appViewport viewportId="aboutHero" (enter)="playHero()">
        <div class="orb orb-brand" style="width:500px;height:500px;top:-200px;left:-100px"></div>
        <div class="orb orb-accent" style="width:350px;height:350px;bottom:-100px;right:-50px"></div>
        <div class="container-main about-hero-inner">
          <span class="badge badge-brand mb-4">
            <app-icon name="info" class="size-3.5 mr-1.5" />
            {{ 'portal.about.aboutAcklet' | transloco }}
          </span>
          <h1 class="about-hero-title">
            {{ 'portal.about.weBelieveDigitalWork' | transloco }}<br>
            <span class="gradient-text-brand">{{ 'portal.about.shouldBeEffortless' | transloco }}</span>
          </h1>
          <p class="about-hero-sub">
            {{ 'portal.about.ackletIsADigitalSolutionPlatform' | transloco }}
          </p>
        </div>
      </section>

      <div class="container-main about-body">

        <!-- Mission & Vision -->
        <div class="mv-grid" appViewport viewportId="aboutMV" (enter)="playMV()">
          <div class="mv-card glass">
            <div class="mv-icon-wrap">
              <app-icon name="target" class="size-6 text-brand-500" />
            </div>
            <h2 class="mv-title">{{ 'portal.about.mission' | transloco }}</h2>
            <p class="mv-text">
              {{ 'portal.about.helpPeopleCompleteDigitalWorkFaster' | transloco }}
            </p>
          </div>
          <div class="mv-card glass">
            <div class="mv-icon-wrap">
              <app-icon name="compass" class="size-6 text-accent-500" />
            </div>
            <h2 class="mv-title">{{ 'portal.about.vision' | transloco }}</h2>
            <p class="mv-text">
              {{ 'portal.about.toBecomeTheMostTrustedDigital' | transloco }}
            </p>
          </div>
        </div>

        <!-- The problem we solve -->
        <div class="problem-block" appViewport viewportId="aboutProblem" (enter)="playCommitments()">
          <app-section-header [eyebrow]="'portal.about.eyebrowWhy' | transloco" [title]="'portal.about.peopleSearchForAnswersNotTools' | transloco" />
          <div class="problem-content">
            <div class="problem-text">
              <p class="problem-para">
                {{ 'portal.about.whenYouNeedToFormatJson' | transloco }}
              </p>
              <p class="problem-para">
                {{ 'portal.about.butGettingItDoneMeansOpening' | transloco }}
              </p>
              <p class="problem-para">
                {{ 'portal.about.ackletExistsToRemoveAllOf' | transloco }}
              </p>
            </div>
            <div class="problem-commitments">
              @for (c of commitments; track c.label) {
                <div class="commitment-item">
                  <div class="commitment-icon-box" [style.background]="c.iconBg">
                    <app-icon [name]="c.icon" class="size-4" [style.color]="c.color" />
                  </div>
                  <div>
                    <div class="commitment-label">{{ c.label | transloco }}</div>
                    <div class="commitment-desc">{{ c.desc | transloco }}</div>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>

        <!-- Principles -->
        <div class="principles-block" appViewport viewportId="aboutPrinciples" (enter)="playPrinciples()">
          <app-section-header [eyebrow]="'portal.about.eyebrowHow' | transloco" [title]="'portal.about.principlesWeDonTCompromiseOn' | transloco" [centered]="true" />
          <div class="principles-grid mt-12">
            @for (p of principles; track p.title) {
              <div class="principle-card">
                <div class="principle-icon" [style.color]="p.color">
                  <app-icon [name]="p.icon" class="size-5" />
                </div>
                <h3 class="principle-title">{{ p.title | transloco }}</h3>
                <p class="principle-desc">{{ p.desc | transloco }}</p>
              </div>
            }
          </div>
        </div>

        <!-- What's next -->
        <div class="roadmap-block glass" appViewport viewportId="aboutRoadmap" (enter)="playRoadmap()">
          <div class="roadmap-header">
            <app-icon name="map" class="size-5 text-brand-500" />
            <h2 class="roadmap-title">{{ 'portal.about.whatWeReBuildingToward' | transloco }}</h2>
          </div>
          <p class="roadmap-intro">
            {{ 'portal.about.ackletIsInItsEarliestStage' | transloco }}
          </p>
          <div class="roadmap-phases">
            @for (phase of roadmap; track phase.label) {
              <div class="roadmap-phase" [class.active]="phase.active">
                <div class="phase-dot" [class.active-dot]="phase.active"></div>
                <div>
                  <div class="phase-label">{{ phase.label | transloco }}</div>
                  <div class="phase-desc">{{ phase.desc | transloco }}</div>
                </div>
              </div>
            }
          </div>
        </div>

      </div>

      <!-- CTA -->
      <section class="about-cta" appViewport viewportId="aboutCTA" (enter)="playCTA()">
        <div class="container-main about-cta-inner">
          <h2 class="about-cta-title">{{ 'portal.about.readyToSolveSomething' | transloco }}</h2>
          <p class="about-cta-sub">{{ 'portal.about.noAccountNeededNoInstallationJust' | transloco }}</p>
          <div class="about-cta-btns">
            <a routerLink="/tools" class="btn btn-primary btn-lg">{{ 'portal.about.browseSolutions' | transloco }}</a>
            <a routerLink="/categories" class="btn btn-secondary btn-lg">{{ 'portal.about.exploreCategories' | transloco }}</a>
          </div>
        </div>
      </section>

    </div>
  `,
  styles: [`
    .about-page { overflow: hidden; }

    /* Hero */
    .about-hero { position: relative; padding: 8.5rem 0 6rem; overflow: hidden; }
    .about-hero-inner { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 1.25rem; max-width: 720px; margin: 0 auto; }
    .about-hero-title { font-size: clamp(2.5rem, 6vw, 4.5rem); font-weight: 700; color: var(--color-neutral-50); line-height: 1.1; letter-spacing: -0.03em; animation: var(--animate-fade-up); animation-fill-mode: both; animation-delay: 0.1s; opacity: 0; }
    .about-hero-sub { font-size: 1.1rem; color: var(--color-neutral-400); line-height: 1.75; max-width: 600px; animation: var(--animate-fade-up); animation-fill-mode: both; animation-delay: 0.2s; opacity: 0; }

    /* Body */
    .about-body { display: flex; flex-direction: column; gap: 5rem; padding: 5rem 0; }

    /* Mission & Vision */
    .mv-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1.5rem; }
    .mv-card { padding: 2.5rem; border-radius: var(--radius-xl); display: flex; flex-direction: column; gap: 1rem; border: 1px solid var(--border-soft); }
    .mv-icon-wrap { width: 48px; height: 48px; border-radius: var(--radius-lg); background: var(--surface-hover); border: 1px solid var(--border-soft); display: flex; align-items: center; justify-content: center; }
    .mv-title { font-size: 1.25rem; font-weight: 700; color: var(--color-neutral-100); }
    .mv-text { font-size: 0.9rem; color: var(--color-neutral-400); line-height: 1.75; }

    /* Problem block */
    .problem-block { display: flex; flex-direction: column; gap: 2.5rem; }
    .problem-content { display: grid; grid-template-columns: 1fr 1fr; gap: 3rem; align-items: start; }
    .problem-text { display: flex; flex-direction: column; gap: 1rem; }
    .problem-para { font-size: 0.95rem; color: var(--color-neutral-400); line-height: 1.8; }
    .problem-commitments { display: flex; flex-direction: column; gap: 1.25rem; }
    .commitment-item { display: flex; align-items: flex-start; gap: 0.875rem; }
    .commitment-icon-box { width: 38px; height: 38px; border-radius: var(--radius-lg); display: flex; align-items: center; justify-content: center; flex-shrink: 0; border: 1px solid var(--border-soft); }
    .commitment-label { font-size: 0.875rem; font-weight: 700; color: var(--color-neutral-100); }
    .commitment-desc { font-size: 0.78rem; color: var(--color-neutral-500); margin-top: 0.1rem; line-height: 1.4; }

    /* Principles */
    .principles-block { display: flex; flex-direction: column; gap: 0; }
    .principles-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.5rem; }
    .principle-card { padding: 1.75rem; border-radius: var(--radius-xl); background: var(--color-surface-900); border: 1px solid var(--border-soft); display: flex; flex-direction: column; gap: 0.75rem; }
    .principle-icon { width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; }
    .principle-title { font-size: 0.9rem; font-weight: 700; color: var(--color-neutral-100); }
    .principle-desc { font-size: 0.8rem; color: var(--color-neutral-400); line-height: 1.65; }

    /* Roadmap */
    .roadmap-block { padding: 2.5rem; border-radius: var(--radius-xl); border: 1px solid var(--border-soft); }
    .roadmap-header { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1rem; }
    .roadmap-title { font-size: 1.25rem; font-weight: 700; color: var(--color-neutral-100); }
    .roadmap-intro { font-size: 0.9rem; color: var(--color-neutral-400); line-height: 1.75; margin-bottom: 1.75rem; max-width: 600px; }
    .roadmap-phases { display: flex; flex-direction: column; gap: 0; border-left: 2px solid var(--border-soft); padding-left: 1.5rem; margin-left: 0.5rem; }
    .roadmap-phase { position: relative; padding: 0.875rem 0; display: flex; gap: 0.875rem; align-items: flex-start; }
    .phase-dot { position: absolute; left: -1.6rem; top: 1.125rem; width: 12px; height: 12px; border-radius: 50%; background: var(--color-surface-700); border: 2px solid var(--border-soft); flex-shrink: 0; }
    .phase-dot.active-dot { background: var(--color-brand-500); border-color: var(--color-brand-400); box-shadow: 0 0 8px rgba(79, 70, 229, 0.3); }
    .roadmap-phase.active .phase-label { color: var(--color-brand-600); }
    .phase-label { font-size: 0.875rem; font-weight: 700; color: var(--color-neutral-300); margin-bottom: 0.2rem; }
    .phase-desc { font-size: 0.78rem; color: var(--color-neutral-500); line-height: 1.5; }

    /* CTA */
    .about-cta { padding: 7rem 0; background: var(--color-surface-900); border-top: 1px solid var(--border-soft); }
    .about-cta-inner { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 1.25rem; }
    .about-cta-title { font-size: clamp(2rem, 5vw, 3rem); font-weight: 700; color: var(--color-neutral-100); letter-spacing: -0.03em; }
    .about-cta-sub { font-size: 1rem; color: var(--color-neutral-400); max-width: 400px; line-height: 1.7; }
    .about-cta-btns { display: flex; gap: 0.875rem; flex-wrap: wrap; justify-content: center; }

    .mv-card,
    .commitment-item,
    .principle-card,
    .roadmap-phase,
    .about-cta-inner {
      opacity: 0;
    }

    @media (max-width: 900px) {
      .mv-grid { grid-template-columns: 1fr; }
      .problem-content { grid-template-columns: 1fr; }
      .principles-grid { grid-template-columns: repeat(2, 1fr); }
    }
    @media (max-width: 600px) {
      .about-hero { padding: 6rem 0 4rem; }
      .principles-grid { grid-template-columns: 1fr; }
      .about-cta-btns { flex-direction: column; width: 100%; }
    }
  `],
})
export class AboutComponent {
  private readonly el = inject(ElementRef);

  private heroTimelinePlayed = false;
  private mvTimelinePlayed = false;
  private commitmentsTimelinePlayed = false;
  private principlesTimelinePlayed = false;
  private roadmapTimelinePlayed = false;
  private ctaTimelinePlayed = false;

  playHero(): void {
    if (this.heroTimelinePlayed) return;
    this.heroTimelinePlayed = true;

    const root = this.el.nativeElement;
    const title = root.querySelector('.about-hero h1');
    const subtitle = root.querySelector('.about-hero p');

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    if (title) {
      tl.fromTo(title,
        { clipPath: 'polygon(0 100%, 100% 100%, 100% 100%, 0% 100%)', y: 30 },
        { clipPath: 'polygon(0 0%, 100% 0%, 100% 100%, 0% 100%)', y: 0, duration: 0.8 }
      );
    }
    if (subtitle) {
      tl.fromTo(subtitle,
        { filter: 'blur(8px)', opacity: 0, y: 15 },
        { filter: 'blur(0px)', opacity: 1, y: 0, duration: 0.6 },
        '-=0.45'
      );
    }
  }

  playMV(): void {
    if (this.mvTimelinePlayed) return;
    this.mvTimelinePlayed = true;

    const root = this.el.nativeElement;
    const mvCards = root.querySelectorAll('.mv-card');
    if (mvCards.length > 0) {
      gsap.fromTo(mvCards,
        { rotateX: -20, scale: 0.95, opacity: 0, y: 40 },
        {
          rotateX: 0,
          scale: 1,
          opacity: 1,
          y: 0,
          duration: 0.8,
          stagger: 0.1,
          ease: 'power2.out',
          transformOrigin: 'top center'
        }
      );
    }
  }

  playCommitments(): void {
    if (this.commitmentsTimelinePlayed) return;
    this.commitmentsTimelinePlayed = true;

    const root = this.el.nativeElement;
    const commitments = root.querySelectorAll('.commitment-item');
    if (commitments.length > 0) {
      gsap.fromTo(commitments,
        { clipPath: 'inset(0% 100% 0% 0%)', opacity: 0, x: -20 },
        {
          clipPath: 'inset(0% 0% 0% 0%)',
          opacity: 1,
          x: 0,
          duration: 0.7,
          stagger: 0.08,
          ease: 'power3.out'
        }
      );
    }
  }

  playPrinciples(): void {
    if (this.principlesTimelinePlayed) return;
    this.principlesTimelinePlayed = true;

    const root = this.el.nativeElement;
    const principles = root.querySelectorAll('.principle-card');
    if (principles.length > 0) {
      gsap.fromTo(principles,
        { scale: 0.88, opacity: 0 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.7,
          stagger: 0.08,
          ease: 'back.out(1.4)'
        }
      );
    }
  }

  playRoadmap(): void {
    if (this.roadmapTimelinePlayed) return;
    this.roadmapTimelinePlayed = true;

    const root = this.el.nativeElement;
    const phases = root.querySelectorAll('.roadmap-phase');
    if (phases.length > 0) {
      gsap.fromTo(phases,
        { clipPath: 'inset(0% 100% 0% 0%)', opacity: 0, x: -15 },
        {
          clipPath: 'inset(0% 0% 0% 0%)',
          opacity: 1,
          x: 0,
          duration: 0.8,
          stagger: 0.12,
          ease: 'power3.out'
        }
      );
    }
  }

  playCTA(): void {
    if (this.ctaTimelinePlayed) return;
    this.ctaTimelinePlayed = true;

    const root = this.el.nativeElement;
    const ctaInner = root.querySelector('.about-cta-inner');
    const ctaBtns = root.querySelector('.about-cta-btns');

    if (ctaInner) {
      gsap.fromTo(ctaInner,
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, duration: 0.7, ease: 'power2.out' }
      );
    }
    if (ctaBtns) {
      gsap.fromTo(ctaBtns,
        { scale: 0.94, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.7, ease: 'back.out(1.5)' }
      );
    }
  }

  readonly commitments = [
    {
      icon: 'shield-check',
      label: 'portal.about.commitments.c1.label',
      desc: 'portal.about.commitments.c1.desc',
      color: '#10b981',
      iconBg: 'rgba(16, 185, 129, 0.08)',
    },
    {
      icon: 'user-x',
      label: 'portal.about.commitments.c2.label',
      desc: 'portal.about.commitments.c2.desc',
      color: '#6366f1',
      iconBg: 'rgba(99, 102, 241, 0.08)',
    },
    {
      icon: 'check-circle',
      label: 'portal.about.commitments.c3.label',
      desc: 'portal.about.commitments.c3.desc',
      color: '#06b6d4',
      iconBg: 'rgba(6, 182, 212, 0.08)',
    },
    {
      icon: 'ban',
      label: 'portal.about.commitments.c4.label',
      desc: 'portal.about.commitments.c4.desc',
      color: '#f59e0b',
      iconBg: 'rgba(245, 158, 11, 0.08)',
    },
  ];

  readonly principles = [
    { icon: 'target', title: 'portal.about.principles.p1.title', desc: 'portal.about.principles.p1.desc', color: '#6366f1' },
    { icon: 'clock', title: 'portal.about.principles.p2.title', desc: 'portal.about.principles.p2.desc', color: '#10b981' },
    { icon: 'zap', title: 'portal.about.principles.p3.title', desc: 'portal.about.principles.p3.desc', color: '#f59e0b' },
    { icon: 'shield', title: 'portal.about.principles.p4.title', desc: 'portal.about.principles.p4.desc', color: '#06b6d4' },
    { icon: 'layers', title: 'portal.about.principles.p5.title', desc: 'portal.about.principles.p5.desc', color: '#8b5cf6' },
    { icon: 'accessibility', title: 'portal.about.principles.p6.title', desc: 'portal.about.principles.p6.desc', color: '#ec4899' },
  ];

  readonly roadmap = [
    {
      label: 'portal.about.roadmap.s1.label',
      desc: 'portal.about.roadmap.s1.desc',
      active: true,
    },
    {
      label: 'portal.about.roadmap.s2.label',
      desc: 'portal.about.roadmap.s2.desc',
      active: false,
    },
    {
      label: 'portal.about.roadmap.s3.label',
      desc: 'portal.about.roadmap.s3.desc',
      active: false,
    },
    {
      label: 'portal.about.roadmap.s4.label',
      desc: 'portal.about.roadmap.s4.desc',
      active: false,
    },
  ];
}
