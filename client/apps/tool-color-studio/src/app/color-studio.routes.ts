// apps/tool-color-studio/src/app/color-studio.routes.ts
import { Routes } from '@angular/router';

export const COLOR_STUDIO_MODULE_ROUTES: Routes = [
  {
    path: 'color-picker',
    loadComponent: () =>
      import('../components/picker/color-picker-module.component').then(
        m => m.ColorPickerModuleComponent
      ),
    title: 'color-studio.routes.colorPickerAckletColorStudio'
  },
  {
    path: 'image-extractor',
    loadComponent: () =>
      import('../components/extractor/image-extractor-module.component').then(
        m => m.ImageExtractorModuleComponent
      ),
    title: 'color-studio.routes.imageExtractorAckletColorStudio'
  },
  {
    path: 'gradient-generator',
    loadComponent: () =>
      import('../components/gradient/gradient-module.component').then(
        m => m.GradientModuleComponent
      ),
    title: 'color-studio.routes.gradientGeneratorAckletColorStudio'
  },
  {
    path: 'contrast-checker',
    loadComponent: () =>
      import('../components/contrast/contrast-module.component').then(
        m => m.ContrastModuleComponent
      ),
    title: 'color-studio.routes.contrastCheckerAckletColorStudio'
  },
  {
    path: 'palette-generator',
    loadComponent: () =>
      import('../components/palette/palette-module.component').then(
        m => m.PaletteModuleComponent
      ),
    title: 'color-studio.routes.paletteGeneratorAckletColorStudio'
  },
  {
    path: 'vision-simulator',
    loadComponent: () =>
      import('../components/simulator/simulator-module.component').then(
        m => m.SimulatorModuleComponent
      ),
    title: 'color-studio.routes.visionSimulatorAckletColorStudio'
  },
  // Operation pages (canonical English slugs, no "Acklet" in title)
  {
    path: 'hex-to-rgb-converter',
    loadComponent: () =>
      import('../components/picker/color-picker-module.component').then(
        m => m.ColorPickerModuleComponent
      ),
    title: 'color-studio.routes.hexToRgbColorConverterColor'
  },
  {
    path: 'extract-colors-from-image',
    loadComponent: () =>
      import('../components/extractor/image-extractor-module.component').then(
        m => m.ImageExtractorModuleComponent
      ),
    title: 'color-studio.routes.extractColorsFromImageColorStudio'
  },
  {
    path: 'css-gradient-generator',
    loadComponent: () =>
      import('../components/gradient/gradient-module.component').then(
        m => m.GradientModuleComponent
      ),
    title: 'color-studio.routes.cssGradientGeneratorColorStudio'
  },
  {
    path: 'wcag-contrast-checker',
    loadComponent: () =>
      import('../components/contrast/contrast-module.component').then(
        m => m.ContrastModuleComponent
      ),
    title: 'color-studio.routes.wcagColorContrastCheckerColorStudio'
  },
  {
    path: 'color-palette-generator',
    loadComponent: () =>
      import('../components/palette/palette-module.component').then(
        m => m.PaletteModuleComponent
      ),
    title: 'color-studio.routes.colorPaletteGeneratorColorStudio'
  },
  // Shorthand aliases
  { path: 'picker', redirectTo: 'color-picker', pathMatch: 'full' },
  { path: 'extractor', redirectTo: 'image-extractor', pathMatch: 'full' },
  { path: 'gradient', redirectTo: 'gradient-generator', pathMatch: 'full' },
  { path: 'contrast', redirectTo: 'contrast-checker', pathMatch: 'full' },
  { path: 'palette', redirectTo: 'palette-generator', pathMatch: 'full' },
  { path: 'simulator', redirectTo: 'vision-simulator', pathMatch: 'full' }
];

export const colorStudioRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('../components/landing/color-studio-landing.component').then(
        m => m.ColorStudioLandingComponent
      ),
    title: 'color-studio.routes.ackletColorStudioProfessionalColorTools'
  },
  {
    path: 'landing',
    redirectTo: '',
    pathMatch: 'full'
  },
  ...COLOR_STUDIO_MODULE_ROUTES,
  // Canonical /color-studio prefix on tools host (tools.acklet.com/color-studio/...)
  {
    path: 'color-studio',
    children: [
      {
        path: '',
        loadComponent: () =>
          import('../components/landing/color-studio-landing.component').then(
            m => m.ColorStudioLandingComponent
          ),
        title: 'color-studio.routes.ackletColorStudioProfessionalColorTools'
      },
      ...COLOR_STUDIO_MODULE_ROUTES
    ]
  },
  {
    path: 'colorstudio',
    redirectTo: 'color-studio'
  },
  {
    path: 'tools/colorstudio',
    redirectTo: 'color-studio'
  },
  {
    path: 'tools/color-studio',
    redirectTo: 'color-studio'
  },
  // Fallback for invalid routes
  { path: '**', redirectTo: '' }
];
