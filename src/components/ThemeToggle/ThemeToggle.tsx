"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { SegmentedControl } from "@/components/ui";

const OPTIONS = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
  { value: "system", label: "Sistema" },
] as const;

type ThemeValue = (typeof OPTIONS)[number]["value"];

const subscribe = () => () => {};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  // The stored theme is only known on the client: nothing is pressed until hydration.
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const value = mounted && OPTIONS.some((option) => option.value === theme) ? (theme as ThemeValue) : null;

  return <SegmentedControl label="Tema de color" appearance="segmented" options={OPTIONS} value={value} onChange={setTheme} />;
}
