/** The `copper` command that Settings can add for the terminal. */
export interface TerminalCommand {
  name: string;
  path: string;
  /** Copper's own file is there and starts this copy. */
  added: boolean;
  /** False on Windows, where Copper can't answer in a terminal. */
  supported: boolean;
}
