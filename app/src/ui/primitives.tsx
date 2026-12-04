// The few controls the whole app is built from.
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";

const buttonBase =
  "inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-medium " +
  "transition-[background-color,border-color,color,scale] duration-150 ease-settle " +
  "active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";

const buttonTones = {
  primary: "bg-accent text-on-accent hover:bg-accent-strong disabled:hover:bg-accent",
  secondary: "border border-line-strong bg-canvas text-ink hover:bg-surface",
  quiet: "text-muted hover:bg-surface hover:text-ink",
};

export function Button({
  tone = "secondary",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof buttonTones }) {
  return <button type={type} className={`${buttonBase} ${buttonTones[tone]} ${className}`} {...props} />;
}

const noticeTones = {
  info: "border-line bg-surface text-ink",
  warn: "border-warn-line bg-warn-soft text-warn",
  danger: "border-danger-line bg-danger-soft text-danger",
};

export function Notice({
  tone = "info",
  children,
  role,
}: {
  tone?: keyof typeof noticeTones;
  children: ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div role={role} className={`rounded-lg border px-4 py-3 text-sm ${noticeTones[tone]}`}>
      {children}
    </div>
  );
}

/** Label and value rows separated by hairlines. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line border-y border-line">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-2">
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="min-w-0 break-words text-right text-sm font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Choices<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div
        className={`gap-1 rounded-xl border border-line bg-surface p-1 ${
          options.length > 3 ? "grid grid-cols-2" : "flex"
        }`}
      >
        {options.map((option) => (
          <label key={option.value} className="flex-1">
            <input
              type="radio"
              className="peer sr-only"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span className="flex h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-muted transition-colors duration-150 ease-settle hover:text-ink peer-checked:bg-canvas peer-checked:text-ink peer-checked:shadow-raised peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 rounded-lg border border-line-strong bg-canvas px-3 text-sm text-ink hover:bg-surface"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function PageHeading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="max-w-[64ch] text-muted">{children}</p>
    </header>
  );
}
