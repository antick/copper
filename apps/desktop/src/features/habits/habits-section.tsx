import { Check, ListChecks } from "lucide-react";
import { useRef, useState } from "react";
import { ManageHabits } from "@/features/habits/manage-habits";
import { useHabits } from "@/features/habits/use-habits";
import { messageOf } from "@/lib/message-of";
import { moveDay } from "../../../shared/calendar";
import { checkHabit, type Habit, habitStatus } from "../../../shared/habits";
import "./habits.css";

const WEEK = 7;

/** The habits of today, to check in with one click. */
export function HabitsSection({
  vaultId,
  today,
}: {
  vaultId: string;
  today: string;
}) {
  const { query, habits, change } = useHabits(vaultId);
  const [managing, setManaging] = useState(false);
  const manage = useRef<HTMLButtonElement>(null);
  const shown = habits.filter(({ archived }) => !archived);
  return (
    <>
      {query.isError ? (
        <p role="alert">Couldn’t load the habits: {messageOf(query.error)}</p>
      ) : shown.length ? (
        <ul className="copper-habits">
          {shown.map((habit) => (
            <li key={habit.id}>
              <HabitButton
                habit={habit}
                today={today}
                onCheck={(done) =>
                  void change((data) => checkHabit(data, habit.id, today, done))
                }
              />
            </li>
          ))}
        </ul>
      ) : query.isPending ? null : (
        <p>Small things to do again and again. Add one to check in here.</p>
      )}
      {query.isError || query.isPending ? null : (
        <button
          ref={manage}
          type="button"
          className="copper-habits-manage"
          onClick={() => setManaging(true)}
        >
          <ListChecks size={14} strokeWidth={1.75} aria-hidden />
          {habits.length ? "Manage habits…" : "Add a habit…"}
        </button>
      )}
      {managing ? (
        <ManageHabits
          vaultId={vaultId}
          today={today}
          onClose={() => setManaging(false)}
          onReturnFocus={() => manage.current?.focus()}
        />
      ) : null}
    </>
  );
}

function HabitButton({
  habit,
  today,
  onCheck,
}: {
  habit: Habit;
  today: string;
  onCheck: (done: boolean) => void;
}) {
  const days = Array.from({ length: WEEK }, (_, at) =>
    moveDay(today, at - WEEK + 1),
  );
  const done = habit.done.includes(today);
  const count = days.filter((day) => habit.done.includes(day)).length;
  return (
    <button
      type="button"
      className="copper-habit"
      aria-pressed={done}
      onClick={() => onCheck(!done)}
    >
      <span className="copper-habit-box" aria-hidden>
        {done ? <Check size={13} strokeWidth={2.5} /> : null}
      </span>
      <span className="copper-habit-text">
        <span>{habit.name}</span>
        <small>{habitStatus(habit, today)}</small>
      </span>
      <span className="copper-habit-days" aria-hidden title="Last 7 days">
        {days.map((day) => (
          <i key={day} data-done={habit.done.includes(day) || undefined} />
        ))}
      </span>
      <span className="sr-only">Done on {count} of the last 7 days</span>
    </button>
  );
}
