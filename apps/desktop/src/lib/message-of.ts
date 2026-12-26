/** What an error says, whatever was thrown. */
export const messageOf = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);
