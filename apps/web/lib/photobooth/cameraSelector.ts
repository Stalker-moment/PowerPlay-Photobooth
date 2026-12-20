/**
 * Browser Camera Enumeration & External DSLR/UVC Auto-Preference Helper.
 * Prioritizes connected Sony (Imaging Edge), Canon (EOS Webcam), HDMI Capture Cards,
 * and external USB cameras ahead of integrated laptop webcams without rejecting 576p/720p streams.
 */

export const CAMERA_DEVICE_STORAGE_KEY = 'cam_booth_camera_device_id';
export const CAMERA_CHANGED_EVENT = 'cam-camera-device-changed';
export const BRIDGE_DSLR_CAMERA_ID = '__bridge_dslr__';

export interface BrowserVideoDevice {
  deviceId: string;
  label: string;
  isExternal: boolean;
  isSony: boolean;
  isVirtual: boolean;
}

export function classifyBrowserCameraLabel(label: string): {
  isExternal: boolean;
  isSony: boolean;
  isVirtual: boolean;
} {
  const low = (label || '').toLowerCase();
  const isSony =
    low.includes('sony') || low.includes('imaging edge') || low.includes('ilce') || low.includes('zv-');
  const isVirtual =
    !isSony &&
    (low.includes('nvidia broadcast') ||
      low.includes('obs virtual') ||
      low.includes('snap camera') ||
      low.includes('manycam'));
  const isIntegrated =
    low.includes('integrated') ||
    low.includes('built-in') ||
    low.includes('internal') ||
    low.includes('facetime') ||
    low.includes('hp wide') ||
    low.includes('hd user facing') ||
    low.includes('easycamera');
  const isExternal =
    isSony ||
    (!isVirtual &&
      !isIntegrated &&
      Boolean(low) &&
      (low.includes('eos webcam') ||
        low.includes('canon') ||
        low.includes('nikon') ||
        low.includes('fujifilm') ||
        low.includes('lumix') ||
        low.includes('cam link') ||
        low.includes('camlink') ||
        low.includes('capture') ||
        low.includes('hdmi') ||
        low.includes('usb video') ||
        low.includes('magewell') ||
        low.includes('mirabox') ||
        low.includes('elgato') ||
        low.includes('logitech') ||
        low.includes('brio') ||
        low.includes('c920') ||
        low.includes('c922') ||
        low.includes('insta360') ||
        low.includes('obsbot')));

  return { isExternal, isSony, isVirtual };
}

export async function listBrowserVideoDevices(): Promise<BrowserVideoDevice[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'videoinput')
      .map((d, idx) => {
        const label = d.label || `Kamera #${idx + 1}`;
        const cls = classifyBrowserCameraLabel(label);
        return {
          deviceId: d.deviceId,
          label,
          ...cls,
        };
      });
  } catch {
    return [];
  }
}

export function getSavedCameraDeviceId(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(CAMERA_DEVICE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveCameraDeviceId(deviceId: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (deviceId) {
      window.localStorage.setItem(CAMERA_DEVICE_STORAGE_KEY, deviceId);
    } else {
      window.localStorage.removeItem(CAMERA_DEVICE_STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent(CAMERA_CHANGED_EVENT, { detail: { deviceId } }));
  } catch {
    // ignore storage errors
  }
}

export function pickPreferredBrowserCamera(
  devices: BrowserVideoDevice[],
  explicitDeviceId?: string | null,
  adapterHint?: string | null
): BrowserVideoDevice | null {
  if (!devices || devices.length === 0) return null;

  if (explicitDeviceId && explicitDeviceId !== BRIDGE_DSLR_CAMERA_ID) {
    const matched = devices.find((d) => d.deviceId === explicitDeviceId);
    if (matched) return matched;
  }

  const hint = (adapterHint || 'auto').toLowerCase();

  if (hint.includes('sony')) {
    const sonyDev = devices.find((d) => d.isSony);
    if (sonyDev) return sonyDev;
  }

  if (hint.includes('canon') && !hint.includes('edsdk')) {
    const canonDev = devices.find((d) => d.label.toLowerCase().includes('canon') || d.label.toLowerCase().includes('eos'));
    if (canonDev) return canonDev;
  }

  if (hint.includes('camlink') || hint.includes('hdmi') || hint.includes('capture')) {
    const hdmiDev = devices.find((d) =>
      /cam ?link|capture|hdmi|magewell|mirabox|usb video|elgato/i.test(d.label)
    );
    if (hdmiDev) return hdmiDev;
  }

  // Prefer real external UVC / HDMI capture cards ahead of integrated laptop webcams,
  // but avoid auto-selecting idle virtual camera drivers (Sony Imaging Edge / EOS Webcam Utility)
  // unless explicitly requested by adapterHint or user choice.
  const isIdleCameraVirtualDriver = (d: BrowserVideoDevice) =>
    d.isSony || /eos webcam/i.test(d.label);

  if (hint === 'auto' || hint === 'opencv' || hint === '' || hint.includes('auto') || hint.includes('edsdk')) {
    const extHardware = devices.find(
      (d) => d.isExternal && !d.isVirtual && !isIdleCameraVirtualDriver(d)
    );
    if (extHardware) return extHardware;
  }

  // Fall back to built-in physical webcam before idle virtual drivers
  return (
    devices.find((d) => !d.isVirtual && !isIdleCameraVirtualDriver(d)) ||
    devices.find((d) => !d.isVirtual) ||
    devices[0]
  );
}

export function buildFlexibleVideoConstraints(deviceId?: string | null): MediaTrackConstraints {
  // Never force `facingMode: 'user'` or `min: 1280`, which rejects Sony Imaging Edge Webcam (1024x576)
  // and locks out external USB / HDMI cameras.
  if (deviceId) {
    return {
      deviceId: { exact: deviceId },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
    };
  }
  return {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 30 },
  };
}
