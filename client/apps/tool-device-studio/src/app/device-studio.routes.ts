// apps/tool-device-studio/src/app/device-studio.routes.ts
import { Routes } from '@angular/router';

export const DEVICE_STUDIO_MODULE_ROUTES: Routes = [
  {
    path: 'webcam',
    loadComponent: () =>
      import('../components/webcam/webcam-module.component').then(
        m => m.WebcamModuleComponent
      ),
    title: 'device-studio.routes.webcamTestAckletDeviceStudio'
  },
  {
    path: 'microphone',
    loadComponent: () =>
      import('../components/microphone/microphone-module.component').then(
        m => m.MicrophoneModuleComponent
      ),
    title: 'device-studio.routes.microphoneTestAckletDeviceStudio'
  },
  {
    path: 'speaker',
    loadComponent: () =>
      import('../components/speaker/speaker-module.component').then(
        m => m.SpeakerModuleComponent
      ),
    title: 'device-studio.routes.speakerHeadphoneTestAckletDeviceStudio'
  },
  {
    path: 'speed',
    loadComponent: () =>
      import('../components/speed/speed-test-module.component').then(
        m => m.SpeedTestModuleComponent
      ),
    title: 'device-studio.routes.internetSpeedTestAckletDeviceStudio'
  },
  {
    path: 'ip',
    loadComponent: () =>
      import('../components/ip/ip-checker-module.component').then(
        m => m.IpCheckerModuleComponent
      ),
    title: 'device-studio.routes.publicIpCheckerAckletDeviceStudio'
  },
  {
    path: 'screen',
    loadComponent: () =>
      import('../components/screen/screen-share-module.component').then(
        m => m.ScreenShareModuleComponent
      ),
    title: 'device-studio.routes.screenSharingTestAckletDeviceStudio'
  },
  {
    path: 'history',
    loadComponent: () =>
      import('../components/history/history-reports-module.component').then(
        m => m.HistoryReportsModuleComponent
      ),
    title: 'device-studio.routes.diagnosticHistoryReportsAckletDeviceStud'
  },
  // Operation pages (canonical English slugs, no "Acklet" in title)
  {
    path: 'online-webcam-test',
    loadComponent: () =>
      import('../components/webcam/webcam-module.component').then(
        m => m.WebcamModuleComponent
      ),
    title: 'device-studio.routes.onlineWebcamCameraTestDeviceStudio'
  },
  {
    path: 'online-mic-test',
    loadComponent: () =>
      import('../components/microphone/microphone-module.component').then(
        m => m.MicrophoneModuleComponent
      ),
    title: 'device-studio.routes.onlineMicrophoneTestDeviceStudio'
  },
  {
    path: 'speaker-sound-test',
    loadComponent: () =>
      import('../components/speaker/speaker-module.component').then(
        m => m.SpeakerModuleComponent
      ),
    title: 'device-studio.routes.speakerHeadphoneAudioTestDeviceStudio'
  },
  {
    path: 'internet-speed-test',
    loadComponent: () =>
      import('../components/speed/speed-test-module.component').then(
        m => m.SpeedTestModuleComponent
      ),
    title: 'device-studio.routes.internetSpeedTestDeviceStudio'
  },
  {
    path: 'check-my-ip-address',
    loadComponent: () =>
      import('../components/ip/ip-checker-module.component').then(
        m => m.IpCheckerModuleComponent
      ),
    title: 'device-studio.routes.publicIpAddressLookupDeviceStudio'
  },
  {
    path: 'screen-share-test',
    loadComponent: () =>
      import('../components/screen/screen-share-module.component').then(
        m => m.ScreenShareModuleComponent
      ),
    title: 'device-studio.routes.screenSharingDisplayTestDeviceStudio'
  },
  // Shorthand aliases
  { path: 'reports', redirectTo: 'history', pathMatch: 'full' },
  { path: 'diagnostic-history', redirectTo: 'history', pathMatch: 'full' },
  { path: 'webcam-test', redirectTo: 'webcam', pathMatch: 'full' },
  { path: 'camera', redirectTo: 'webcam', pathMatch: 'full' },
  { path: 'mic-test', redirectTo: 'microphone', pathMatch: 'full' },
  { path: 'microphone-test', redirectTo: 'microphone', pathMatch: 'full' },
  { path: 'mic', redirectTo: 'microphone', pathMatch: 'full' },
  { path: 'speaker-test', redirectTo: 'speaker', pathMatch: 'full' },
  { path: 'audio-test', redirectTo: 'speaker', pathMatch: 'full' },
  { path: 'audio', redirectTo: 'speaker', pathMatch: 'full' },
  { path: 'speed-test', redirectTo: 'speed', pathMatch: 'full' },
  { path: 'ip-checker', redirectTo: 'ip', pathMatch: 'full' },
  { path: 'ip-lookup', redirectTo: 'ip', pathMatch: 'full' },
  { path: 'screen-test', redirectTo: 'screen', pathMatch: 'full' },
  { path: 'screenshare-test', redirectTo: 'screen', pathMatch: 'full' }
];

export const deviceStudioRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('../components/landing/device-studio-landing.component').then(
        m => m.DeviceStudioLandingComponent
      ),
    title: 'device-studio.routes.ackletDeviceStudioHardwareNetworkDiagnos'
  },
  {
    path: 'landing',
    redirectTo: '',
    pathMatch: 'full'
  },
  ...DEVICE_STUDIO_MODULE_ROUTES,
  // Canonical /device-studio prefix on tools host (tools.acklet.com/device-studio/...)
  {
    path: 'device-studio',
    children: [
      {
        path: '',
        loadComponent: () =>
          import('../components/landing/device-studio-landing.component').then(
            m => m.DeviceStudioLandingComponent
          ),
        title: 'device-studio.routes.ackletDeviceStudioHardwareNetworkDiagnos'
      },
      ...DEVICE_STUDIO_MODULE_ROUTES
    ]
  },
  {
    path: 'devicestudio',
    redirectTo: 'device-studio'
  },
  {
    path: 'tools/devicestudio',
    redirectTo: 'device-studio'
  },
  {
    path: 'tools/device-studio',
    redirectTo: 'device-studio'
  },
  {
    path: '**',
    redirectTo: ''
  }
];

