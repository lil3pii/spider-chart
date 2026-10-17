import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

const controlClass =
  "mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-3 py-2 text-fg placeholder:text-fg-muted";

type Shared = { id: string; label: string; hint?: string };

function Wrapper({ id, label, hint, children }: Shared & { children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block font-medium text-fg">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-sm text-fg-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextInput({ id, label, hint, ...rest }: Shared & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Wrapper id={id} label={label} hint={hint}>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={controlClass} {...rest} />
    </Wrapper>
  );
}

export function TextArea({ id, label, hint, ...rest }: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Wrapper id={id} label={label} hint={hint}>
      <textarea id={id} aria-describedby={hint ? `${id}-hint` : undefined} rows={3} className={controlClass} {...rest} />
    </Wrapper>
  );
}

export function SelectInput({ id, label, hint, children, ...rest }: Shared & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Wrapper id={id} label={label} hint={hint}>
      <select id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={controlClass} {...rest}>
        {children}
      </select>
    </Wrapper>
  );
}
