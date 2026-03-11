export {};

declare global {
  interface Window {
    electronAPI: {
      onFrameUpdate: (callback: (base64: string) => void) => void;
      startCapture: () => void;
      stopCapture: () => void;
      setSource: (sourceId: string) => void;
      getSources: () => Promise<Array<{ id: string; name: string; thumbnail: string }>>;
      removeFrameListener: () => void;
    };
  }
}
