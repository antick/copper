import { useEffect, useId, useState } from "react";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import {
  fillTemplate,
  type TemplateQuestion,
  templateQuestions,
} from "@/features/templates/template";
import "@/features/file-tree/file-name-dialog.css";

type Answers = Record<string, string>;
interface Asked {
  questions: TemplateQuestion[];
  answer: (answers: Answers | null) => void;
}
let ask: ((asked: Asked) => void) | undefined;

/** Leaving the questions stops what the template was for. */
export class TemplateCanceled extends Error {
  override name = "TemplateCanceled";
}

/** Fills in a template, and asks its questions first when it has any. */
export async function fillAsking(
  template: string,
  title: string,
  now = new Date(),
): Promise<string> {
  const questions = templateQuestions(template);
  if (!questions.length || !ask) return fillTemplate(template, { title, now });
  const show = ask;
  const answers = await new Promise<Answers | null>((answer) =>
    show({ questions, answer }),
  );
  if (!answers) throw new TemplateCanceled("The template was not used.");
  return fillTemplate(template, { title, now, answers });
}

/** Asks the questions of templates. The app shows it once. */
export function TemplateQuestions() {
  const [asked, setAsked] = useState<Asked>();
  const [answers, setAnswers] = useState<Answers>({});
  const id = useId();
  useEffect(() => {
    ask = (next) => {
      setAnswers(
        Object.fromEntries(
          next.questions.map(({ name, first, choices }) => [
            name,
            // The list can only show one of its own choices.
            choices.find(
              (choice) => choice.toLowerCase() === first.toLowerCase(),
            ) ??
              choices[0] ??
              first,
          ]),
        ),
      );
      setAsked(next);
    };
    return () => {
      ask = undefined;
    };
  }, []);
  if (!asked) return null;
  const finish = (result: Answers | null) => {
    setAsked(undefined);
    asked.answer(result);
  };
  return (
    <SettingsDialog
      title="Fill in the template"
      description="Your answers go into the text. You can leave a field empty."
      open
      onOpenChange={(open) => {
        if (!open) finish(null);
      }}
    >
      <form
        className="copper-file-name-form"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          finish(answers);
        }}
      >
        <div className="copper-file-name-field">
          {asked.questions.map(({ name, choices }, index) => {
            const field = `${id}-${index}`;
            const change = (value: string) =>
              setAnswers((current) => ({ ...current, [name]: value }));
            return (
              <div key={name}>
                <label htmlFor={field}>{name}</label>
                {choices.length ? (
                  <select
                    id={field}
                    className="copper-settings-select"
                    value={answers[name]}
                    onChange={(event) => change(event.target.value)}
                  >
                    {choices.map((choice) => (
                      <option key={choice}>{choice}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={field}
                    value={answers[name] ?? ""}
                    onChange={(event) => change(event.target.value)}
                  />
                )}
              </div>
            );
          })}
        </div>
        <footer>
          <button
            type="button"
            className="copper-text-button"
            onClick={() => finish(null)}
          >
            Cancel
          </button>
          <SettingsButton type="submit">Use template</SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}
