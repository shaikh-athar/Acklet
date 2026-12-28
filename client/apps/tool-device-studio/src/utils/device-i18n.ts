import { tKey } from '@acklet/shared';

export function translateDeviceEnum(value: string | null | undefined, fallback = '--'): string {
  if (!value) return fallback;
  const v = value.toLowerCase().trim();
  switch (v) {
    case 'soft': return tKey('device-studio.dynamic.enums.soft');
    case 'moderate': return tKey('device-studio.dynamic.enums.moderate');
    case 'sharp': return tKey('device-studio.dynamic.enums.sharp');
    case 'warm': return tKey('device-studio.dynamic.enums.warm');
    case 'neutral': return tKey('device-studio.dynamic.enums.neutral');
    case 'cool': return tKey('device-studio.dynamic.enums.cool');
    case 'underexposed': return tKey('device-studio.dynamic.enums.underexposed');
    case 'good': return tKey('device-studio.dynamic.enums.good');
    case 'overexposed': return tKey('device-studio.dynamic.enums.overexposed');
    case 'clear': return tKey('device-studio.dynamic.enums.clear');
    case 'muffled': return tKey('device-studio.dynamic.enums.muffled');
    case 'silent': return tKey('device-studio.dynamic.enums.silent');
    case 'quiet': return tKey('device-studio.dynamic.enums.quiet');
    case 'noisy': return tKey('device-studio.dynamic.enums.noisy');
    case 'user': return tKey('device-studio.dynamic.enums.userFacing');
    case 'environment': return tKey('device-studio.dynamic.enums.environmentFacing');
    case 'excellent': return tKey('device-studio.dynamic.enums.excellent');
    case 'fair': return tKey('device-studio.dynamic.enums.fair');
    case 'unstable': return tKey('device-studio.dynamic.enums.unstable');
    case 'exposed': return tKey('device-studio.dynamic.enums.exposed');
    case 'exceptional': return tKey('device-studio.dynamic.enums.exceptional');
    case 'crisp': return tKey('device-studio.dynamic.enums.crisp');
    case 'acceptable': return tKey('device-studio.dynamic.enums.acceptable');
    case 'improved': return tKey('device-studio.dynamic.enums.improved');
    case 'regressed': return tKey('device-studio.dynamic.enums.regressed');
    case 'unknown': return tKey('device-studio.dynamic.enums.unknown');
    case 'untested': return tKey('device-studio.meetingReadiness.statusNotTested');
    case 'default camera':
    case 'default system camera': return tKey('device-studio.dynamic.defaults.defaultCamera');
    case 'not connected': return tKey('device-studio.dynamic.defaults.notConnected');
    case 'ready to test your connection': return tKey('device-studio.dynamic.speed.readyToTest');
    case 'awaiting channel verification': return tKey('device-studio.dynamic.speaker.awaitingVerification');
    case 'residential / broadband': return tKey('device-studio.dynamic.ip.residentialBroadband');
    case 'datacenter / hosting network': return tKey('device-studio.dynamic.ip.datacenterNetwork');
    case 'vpn / proxy': return tKey('device-studio.dynamic.ip.vpnProxy');
    default: return value;
  }
}

export function translateResolutionLabel(label: string | null | undefined): string {
  if (!label) return '--';
  if (label === 'Not Connected') return tKey('device-studio.dynamic.defaults.notConnected');
  let out = label;
  out = out.replace('Full HD', tKey('device-studio.dynamic.res.fullHd'));
  out = out.replace('4K UHD', `4K ${tKey('device-studio.dynamic.res.uhd')}`);
  out = out.replace('2K QHD', `2K ${tKey('device-studio.dynamic.res.qhd')}`);
  out = out.replace('720p HD', `720p ${tKey('device-studio.dynamic.res.hd')}`);
  out = out.replace('480p SD', `480p ${tKey('device-studio.dynamic.res.sd')}`);
  out = out.replace('Default Camera', tKey('device-studio.dynamic.defaults.defaultCamera'));
  return out;
}

export function translateHistoryTimestamp(ts: string): string {
  if (ts === 'Earlier today') return tKey('device-studio.dynamic.history.earlierToday');
  if (ts === 'Yesterday') return tKey('device-studio.dynamic.history.yesterday');
  return ts;
}

export function translateHistoryMetricText(raw: string): string {
  if (!raw) return raw;
  const speed = /^Down: ([\d.]+) Mbps • Up: ([\d.]+) Mbps$/.exec(raw);
  if (speed) return tKey('device-studio.dynamic.history.speedPrimary', { v0: speed[1], v1: speed[2] });
  const ping = /^Ping: ([\d.]+) ms • Jitter: ([\d.]+) ms$/.exec(raw);
  if (ping) return tKey('device-studio.dynamic.history.speedSecondary', { v0: ping[1], v1: ping[2] });
  if (raw === 'IPv4 Active (Dual-Stack Verified)') return tKey('device-studio.dynamic.history.ipPrimary');
  const leak = /^WebRTC Leak Protected • Score: (\d+\/\d+)$/.exec(raw);
  if (leak) return tKey('device-studio.dynamic.history.ipSecondary', { v0: leak[1] });
  const cam = /^(.+?) \((\d+) FPS\)$/.exec(raw);
  if (cam) return tKey('device-studio.dynamic.history.camPrimary', { v0: translateResolutionLabel(cam[1]), v1: cam[2] });
  if (raw === 'Clarity: Sharp • Grade: A') return tKey('device-studio.dynamic.history.camSecondary');
  const mic = /^Peak: ([-\d.]+) dBFS • RMS: (\d+%)$/.exec(raw);
  if (mic) return tKey('device-studio.dynamic.history.micPrimary', { v0: mic[1], v1: mic[2] });
  if (raw === 'Zero Clipping • Noise Floor: Quiet') return tKey('device-studio.dynamic.history.micSecondary');
  const spk = /^Stereo Separation: (\d+%)$/.exec(raw);
  if (spk) return tKey('device-studio.dynamic.history.spkPrimary', { v0: spk[1] });
  if (raw === 'Both Channels Confirmed Balanced') return tKey('device-studio.dynamic.history.spkSecondary');
  const rdy = /^Readiness Score: (\d+\/\d+)$/.exec(raw);
  if (rdy) return tKey('device-studio.dynamic.history.readinessPrimary', { v0: rdy[1] });
  if (raw === 'Zoom, Google Meet, Teams: Ready') return tKey('device-studio.dynamic.history.readinessSecondary');
  return raw;
}

export function translateComparisonMetricLabel(label: string): string {
  switch (label) {
    case 'Download Speed': return tKey('device-studio.dynamic.compare.downloadSpeed');
    case 'Upload Speed': return tKey('device-studio.dynamic.compare.uploadSpeed');
    case 'Latency (Ping)': return tKey('device-studio.dynamic.compare.latencyPing');
    case 'Connection Jitter': return tKey('device-studio.dynamic.compare.connectionJitter');
    default: return label;
  }
}

export function translateModuleTypeName(mod: string): string {
  switch ((mod || '').toLowerCase()) {
    case 'speed': return tKey('device-studio.historyReportsModule.internetSpeedTest');
    case 'ip': return tKey('device-studio.historyReportsModule.publicIpNetwork');
    case 'webcam': return tKey('device-studio.historyReportsModule.webcamVideo');
    case 'microphone': return tKey('device-studio.historyReportsModule.microphoneAudio');
    case 'speaker': return tKey('device-studio.historyReportsModule.speakerHeadphones');
    case 'screen': return tKey('device-studio.historyReportsModule.screenSharing');
    case 'readiness': return tKey('device-studio.meetingReadiness.meetingReadinessTest');
    default: return mod;
  }
}

export function translateComparisonSummaryText(summary: string): string {
  const m = /^Performance improved between (.+?) and (.+?)\. Key parameters showed positive gains\.$/.exec(summary);
  if (m) {
    return tKey('device-studio.dynamic.compare.improvedBetween', {
      v0: translateHistoryTimestamp(m[1]),
      v1: translateHistoryTimestamp(m[2]),
    });
  }
  const m2 = /^Performance declined between (.+?) and (.+?)\./.exec(summary);
  if (m2) {
    return tKey('device-studio.dynamic.compare.declinedBetween', {
      v0: translateHistoryTimestamp(m2[1]),
      v1: translateHistoryTimestamp(m2[2]),
    });
  }
  return summary;
}
