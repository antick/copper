export interface ViewerDocument {
  id: string;
  name: string;
  text: string;
  hash: string;
}
export type ViewerEvent =
  | { file: ViewerDocument; refresh?: boolean; anchor?: string }
  | { error: string };
export interface ViewerBridge {
  request: (
    action: string,
    id?: string,
    value?: string,
    hash?: string,
  ) => Promise<string | undefined>;
  subscribe: (callback: (event: ViewerEvent) => void) => () => void;
  drop: (file: File) => Promise<void>;
}
declare global {
  interface Window {
    viewer?: ViewerBridge;
  }
}
