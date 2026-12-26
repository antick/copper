import { Check, Coffee } from "lucide-react";
import type { Progress, Timer } from "../../../shared/focus";
import { useTime } from "./provider";

/** All steps of a plan in order. The current one is wider and fills up. */
export function Timeline({
  t,
  steps,
  index,
  name,
}: Progress & { t: Timer | null }) {
  const seconds = useTime(t);
  return (
    <ol className="focus-timeline" aria-label={`Steps of ${name}`}>
      {steps.map(({ kind, minutes }, at) => {
        const done = at < index;
        const current = at === index;
        const share = current && t?.limit ? (seconds / t.limit) * 100 : 0;
        const state = done ? ", done" : current ? (t ? ", now" : ", next") : "";
        const label = `${kind === "break" ? "Break" : "Focus"}, ${minutes} min${state}`;
        return (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: a step is its place
            key={at}
            title={label}
            data-kind={kind}
            data-done={done || undefined}
            aria-current={current ? "step" : undefined}
            style={{ flexGrow: Math.max(8, minutes) * (current ? 1.8 : 1) }}
          >
            <span className="sr-only">{label}</span>
            <i style={{ width: `${done ? 100 : share}%` }} />
            <span aria-hidden="true">
              {done ? (
                <Check size={12} strokeWidth={2.5} />
              ) : kind === "break" && !current ? (
                <Coffee size={12} />
              ) : (
                minutes
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
