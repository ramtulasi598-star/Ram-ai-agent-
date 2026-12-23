import type { DeviceActionProposal } from '../types.ts';

interface BatteryManagerLike {
  level: number;
  charging: boolean;
}

export async function readBatteryStatus(): Promise<{ ok: boolean; message: string }> {
  const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
  if (typeof nav.getBattery !== 'function') {
    return {
      ok: false,
      message: 'Battery Status API is not supported in this browser (available in Chrome on Android).',
    };
  }
  try {
    const battery = await nav.getBattery();
    const pct = Math.round(battery.level * 100);
    return {
      ok: true,
      message: `Battery is at ${pct}% (${battery.charging ? 'charging' : 'not charging'}).`,
    };
  } catch {
    return {
      ok: false,
      message: 'Unable to read battery status right now.',
    };
  }
}

export async function readCurrentLocation(): Promise<{
  ok: boolean;
  message: string;
  latitude?: number;
  longitude?: number;
}> {
  if (!navigator.geolocation) {
    return { ok: false, message: 'Location services are not available in this browser.' };
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        resolve({
          ok: true,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          message: `Current coordinates: ${lat}, ${lng} (±${Math.round(pos.coords.accuracy)} m).`,
        });
      },
      (err) => {
        resolve({
          ok: false,
          message:
            err.code === err.PERMISSION_DENIED
              ? 'Location permission was denied. Enable it in browser settings to check your location.'
              : 'Could not determine your location right now.',
        });
      },
      { timeout: 8000 }
    );
  });
}

export function playGentleChime(): void {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.6);
    });
  } catch {
    // Ignore audio context autoplay errors
  }
}

function openExternalLink(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.click();
}

export function resolveAppLaunchUrl(appNameRaw: string): { url: string; label: string } {
  const app = appNameRaw.trim().toLowerCase();
  if (app.includes('youtube')) return { url: 'https://m.youtube.com', label: 'YouTube' };
  if (app.includes('map')) return { url: 'https://maps.google.com', label: 'Google Maps' };
  if (app.includes('mail') || app.includes('gmail'))
    return { url: 'https://mail.google.com', label: 'Gmail' };
  if (app.includes('calendar'))
    return { url: 'https://calendar.google.com', label: 'Google Calendar' };
  if (app.includes('whatsapp')) return { url: 'https://wa.me/', label: 'WhatsApp' };
  if (app.includes('github')) return { url: 'https://github.com', label: 'GitHub' };
  if (app.includes('drive')) return { url: 'https://drive.google.com', label: 'Google Drive' };
  if (app.includes('spotify')) return { url: 'https://open.spotify.com', label: 'Spotify' };
  if (app.includes('translate'))
    return { url: 'https://translate.google.com', label: 'Google Translate' };
  return {
    url: `https://www.google.com/search?q=${encodeURIComponent(appNameRaw)}`,
    label: `Search for ${appNameRaw}`,
  };
}

export function downloadCalendarIcs(title: string, dateIso: string, notes = ''): void {
  const datePart = (dateIso || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  const safeTitle = title.replace(/[\r\n]/g, ' ');
  const safeNotes = notes.replace(/[\r\n]/g, ' ');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RAM Personal AI//EN',
    'BEGIN:VEVENT',
    `UID:ram-${Date.now()}@local`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${datePart}`,
    `SUMMARY:${safeTitle}`,
    `DESCRIPTION:${safeNotes}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeTitle.slice(0, 30).replace(/[^a-z0-9]/gi, '_') || 'event'}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function runDeviceAction(
  proposal: DeviceActionProposal,
  handlers: {
    onStartTimer: (label: string, seconds: number) => void;
    onOpenCameraTab: () => void;
  }
): Promise<{ ok: boolean; message: string }> {
  const p = proposal.payload;

  switch (proposal.action) {
    case 'web_search': {
      const q = p.query || proposal.label;
      openExternalLink(`https://www.google.com/search?q=${encodeURIComponent(q)}`);
      return { ok: true, message: `Opened web search for "${q}".` };
    }
    case 'open_url': {
      const url = p.query || '';
      if (/^https?:\/\//i.test(url)) {
        openExternalLink(url);
        return { ok: true, message: `Opened ${url}.` };
      }
      return { ok: false, message: 'Only safe http/https URLs can be opened.' };
    }
    case 'open_app': {
      const target = resolveAppLaunchUrl(p.query || proposal.label);
      openExternalLink(target.url);
      return { ok: true, message: `Launched ${target.label} in your browser or app handler.` };
    }
    case 'call_phone': {
      const phone = (p.phoneNumber || p.recipient || '').replace(/[^\d+]/g, '');
      if (!phone) {
        return {
          ok: false,
          message: 'No valid phone number was provided. Please enter a number in Device Tools.',
        };
      }
      window.location.href = `tel:${phone}`;
      return { ok: true, message: `Opened phone dialer for ${phone}.` };
    }
    case 'send_sms': {
      const phone = (p.phoneNumber || '').replace(/[^\d+]/g, '');
      const body = encodeURIComponent(p.message || '');
      window.location.href = phone ? `sms:${phone}?body=${body}` : `sms:?body=${body}`;
      return { ok: true, message: 'Opened SMS composer with your draft message for review.' };
    }
    case 'send_whatsapp': {
      const digits = (p.phoneNumber || '').replace(/\D/g, '');
      const text = encodeURIComponent(p.message || '');
      const url = digits
        ? `https://wa.me/${digits}?text=${text}`
        : `https://wa.me/?text=${text}`;
      openExternalLink(url);
      return {
        ok: true,
        message: 'Opened WhatsApp with your draft message. Tap Send inside WhatsApp after reviewing.',
      };
    }
    case 'set_timer': {
      const minutes = Math.max(0.25, Math.min(240, Number(p.minutes) || 5));
      const secs = Math.round(minutes * 60);
      handlers.onStartTimer(p.query || proposal.label || 'RAM Timer', secs);
      return { ok: true, message: `Started a ${minutes}-minute timer inside RAM.` };
    }
    case 'add_calendar_event': {
      downloadCalendarIcs(p.query || proposal.label, p.date || '', p.message || proposal.description);
      return {
        ok: true,
        message: 'Downloaded calendar event (.ics) to add to your Android or Google Calendar.',
      };
    }
    case 'check_battery':
      return readBatteryStatus();
    case 'check_location':
      return readCurrentLocation();
    case 'open_camera':
      handlers.onOpenCameraTab();
      return { ok: true, message: 'Opened camera capture inside Privacy & Device.' };
    default:
      return { ok: false, message: 'This action is not supported in the browser runtime.' };
  }
}
