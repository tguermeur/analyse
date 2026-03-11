import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  onFrameUpdate: (callback: (base64: string) => void) => {
    ipcRenderer.on('frame-update', (_event, base64: string) => {
      callback(base64);
    });
  },
  startCapture: () => ipcRenderer.send('start-capture'),
  stopCapture: () => ipcRenderer.send('stop-capture'),
  setSource: (sourceId: string) => ipcRenderer.send('set-source', sourceId),
  getSources: () => ipcRenderer.invoke('get-sources') as Promise<Array<{
    id: string;
    name: string;
    thumbnail: string;
  }>>,
  removeFrameListener: () => {
    ipcRenderer.removeAllListeners('frame-update');
  },
});
