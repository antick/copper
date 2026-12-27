declare global {
  interface Window {
    copperDesktop?: {
      pathForFile?: (file: File) => string;
      spelling?: (word: string) => string[] | null;
      setFocusSaving?: (pending: boolean) => void;
      run?: string;
      setRecording?: (active: boolean) => void;
      packaged: boolean;
      capture?: boolean;
      /** This page makes an export for the terminal, and nobody sees it. */
      exports?: boolean;
      note?: import("../../shared/note-window").NoteWindowTarget;
      updatesSupported: boolean;
      invoke: <T>(
        command: string,
        args?: Record<string, unknown>,
      ) => Promise<T>;
      on: (channel: string, handler: (payload: unknown) => void) => () => void;
      openExternal?: (url: string) => Promise<void>;
    };
  }
}

export {};
