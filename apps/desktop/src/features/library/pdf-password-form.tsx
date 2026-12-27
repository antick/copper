import { useId, useState } from "react";

export function PasswordForm({
  filename,
  wrong,
  onSubmit,
}: {
  filename: string;
  wrong: boolean;
  onSubmit: (password: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  return (
    <div className="copper-image-state copper-pdf-locked">
      <strong>{filename} is protected</strong>
      <form
        className="copper-pdf-password"
        onSubmit={(event) => {
          event.preventDefault();
          if (text) onSubmit(text);
        }}
      >
        <label htmlFor={id}>Password</label>
        <input
          id={id}
          autoFocus
          type="password"
          autoComplete="off"
          value={text}
          aria-invalid={wrong || undefined}
          aria-describedby={`${id}-about`}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="copper-text-button" disabled={!text}>
          Open
        </button>
      </form>
      <span id={`${id}-about`} role={wrong ? "alert" : undefined}>
        {wrong
          ? "That password is wrong. Try again."
          : "Copper does not save the password."}
      </span>
    </div>
  );
}
