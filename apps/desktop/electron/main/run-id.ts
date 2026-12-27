import { randomUUID } from "node:crypto";
import { runArgument } from "../../shared/run-id";

/** The same for all windows, and another one after each start. */
export const THIS_RUN = runArgument(randomUUID());
