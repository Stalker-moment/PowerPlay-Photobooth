/**
 * Preload script for CAM. Kiosk Lockdown Wrapper.
 * Exposes a sandboxed, secure API bridge to the photobooth web application.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kioskBridge', {
  isKiosk: true,
  version: '3.1.0',

  /**
   * Listen for external hardware trigger events (Arcade Button / Footswitch / Spacebar).
   * @param {(payload: { trigger: string, timestamp: number }) => void} callback
   */
  onHardwareTrigger: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('kiosk:hardware-trigger', handler);
    return () => ipcRenderer.removeListener('kiosk:hardware-trigger', handler);
  },

  /**
   * Query local hardware bridge health status.
   */
  getHardwareStatus: async () => {
    return ipcRenderer.invoke('kiosk:get-hardware-status');
  },

  /**
   * Trigger silent print job without OS dialog.
   */
  printSilent: async (options) => {
    return ipcRenderer.invoke('kiosk:print-silent', options);
  },

  /**
   * Exit requires account/password verification by the API in the main process.
   */
  requestAdminExit: async (credentials) => ipcRenderer.invoke('kiosk:admin-exit', credentials),
  onAdminPrompt: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('kiosk:admin-prompt', handler);
    return () => ipcRenderer.removeListener('kiosk:admin-prompt', handler);
  },
});

