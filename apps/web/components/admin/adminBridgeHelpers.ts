import { getAuthedMediaUrl, recordPrintJob } from '../../lib/api';
import { decrementPaperCount } from '../../lib/photobooth/paperTracker';

export const HARDWARE_BRIDGE_BASE = 'http://127.0.0.1:8765';

export interface BridgePrinterInfo {
  name: string;
  is_online?: boolean;
  status?: string;
  is_default?: boolean;
}

export interface BridgeCameraTelemetry {
  connected?: boolean;
  model?: string;
  adapter?: string;
  usb_detected?: boolean;
  usb_mode?: string;
  is_standby_splash?: boolean;
  device_index?: number | null;
  fps?: number;
  iso?: string;
  shutter_speed?: string;
  aperture?: string;
  error?: string | null;
  hint?: string | null;
}

export interface BridgeHealthSnapshot {
  status: string;
  camera?: BridgeCameraTelemetry;
  printers?: {
    count?: number;
    available?: string[];
    detailed?: BridgePrinterInfo[];
    default?: string;
  };
}

export interface BridgeCameraDeviceItem {
  id: string;
  brand?: string;
  name: string;
  adapter: string;
  protocol?: string;
  description?: string;
  usb_mode?: string;
  status?: string;
  is_active?: boolean;
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 2500): Promise<T | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function fetchBridgeHealth(timeoutMs = 6000): Promise<BridgeHealthSnapshot | null> {
  return fetchJsonWithTimeout<BridgeHealthSnapshot>(`${HARDWARE_BRIDGE_BASE}/health`, undefined, timeoutMs);
}

export async function fetchBridgeCameraDevices(): Promise<BridgeCameraDeviceItem[]> {
  const res = await fetchJsonWithTimeout<{ devices?: BridgeCameraDeviceItem[] }>(
    `${HARDWARE_BRIDGE_BASE}/api/camera/devices`,
    undefined,
    7000
  );
  return res?.devices || [];
}

export async function switchBridgeCameraAdapter(adapter: string): Promise<{
  reachable: boolean;
  success: boolean;
  active_adapter?: BridgeCameraTelemetry;
  error?: string;
}> {
  try {
    const res = await fetch(`${HARDWARE_BRIDGE_BASE}/api/camera/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adapter }),
    });
    const data = await res.json();
    return {
      reachable: true,
      success: Boolean(res.ok && data.success),
      active_adapter: data.active_adapter,
      error: data.active_adapter?.error || data.error,
    };
  } catch {
    return { reachable: false, success: false };
  }
}

export async function testBridgeShutter(): Promise<{
  success: boolean;
  image_base64?: string;
  width?: number;
  height?: number;
  is_standby_splash?: boolean;
  telemetry?: BridgeCameraTelemetry;
  error?: string;
}> {
  try {
    const res = await fetch(`${HARDWARE_BRIDGE_BASE}/api/camera/test`, { method: 'POST' });
    return await res.json();
  } catch {
    return { success: false, error: 'Hardware Bridge (Port 8765) tidak terjangkau dari browser.' };
  }
}

export async function testBridgePrintStrip(printerName?: string | null): Promise<{
  success: boolean;
  message?: string;
  status?: string;
  printer?: string;
  dry_run?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch(`${HARDWARE_BRIDGE_BASE}/api/print/silent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        copies: 1,
        printer_name: printerName || undefined,
        layout: 'strip_2x6',
        dry_run: false,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      return {
        success: false,
        error: data.error || data.detail || `Gagal mencetak uji kalibrasi (HTTP ${res.status}).`,
      };
    }
    return {
      ...data,
      printer: data.printer_name || data.printer || printerName || undefined,
    };
  } catch {
    return { success: false, error: 'Hardware Bridge (Port 8765) tidak terjangkau dari browser.' };
  }
}

export async function dispatchAdminSessionReprint(
  sessionId: string,
  printerName: string | null | undefined,
  isId: boolean
): Promise<string> {
  const job = await recordPrintJob(sessionId, 1);
  const remoteStripUrl = job.imageUrl
    ? getAuthedMediaUrl(job.imageUrl)
    : job.imagePath
    ? getAuthedMediaUrl(`/api/booth/session/${encodeURIComponent(sessionId)}/file/final/strip.png`)
    : '';
  if (!remoteStripUrl) {
    throw new Error(
      isId
        ? 'Foto belum selesai tersimpan. Tunggu sebentar sebelum mencetak ulang.'
        : 'The photo is still being saved. Wait before reprinting.'
    );
  }
  const printResponse = await fetch(`${HARDWARE_BRIDGE_BASE}/api/print/silent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image_path: remoteStripUrl,
      copies: 1,
      printer_name: printerName || undefined,
      layout: job.printLayout || 'paper_a5',
      dry_run: false,
    }),
  });
  const result = await printResponse.json().catch(() => ({}));
  if (!printResponse.ok || !result.success || result.dry_run) {
    throw new Error(
      result.error ||
        result.detail ||
        (isId
          ? 'Printer belum mengonfirmasi cetak. Periksa printer & Hardware Bridge.'
          : 'The printer has not confirmed this job. Check printer & Hardware Bridge.')
    );
  }
  decrementPaperCount(1);
  return isId
    ? `Sesi ${sessionId.slice(0, 14)}… berhasil dikirim ke printer.`
    : `Session ${sessionId.slice(0, 14)}… sent to print queue.`;
}
