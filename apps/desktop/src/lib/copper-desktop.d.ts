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
      /** An export for the terminal, in a page that nobody sees. */
      exportJob?: import("../../shared/export-job").ExportJob | null;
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
