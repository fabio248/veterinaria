"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import styles from "./ThemeToggle.module.scss";

const OPTIONS = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
  { value: "system", label: "Sistema" },
] as const;

const subscribe = () => () => {};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <div role="group" aria-label="Tema de color" className={styles.group}>
      {OPTIONS.map(({ value, label }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            aria-label={`Tema ${label.toLowerCase()}`}
            aria-pressed={active}
            className={styles.button}
            data-active={active}
            onClick={() => setTheme(value)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
