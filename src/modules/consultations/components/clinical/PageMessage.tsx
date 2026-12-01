import { ButtonLink, EmptyState, type IconName, type Tone } from "@/components/ui";

/** The glyphs callers pass, mapped to the shared tones and icons. */
const ICONS = {
  "ℹ": { tone: "neutral", icon: "info" },
  "⚠": { tone: "warning", icon: "warning" },
  "✖": { tone: "error", icon: "error" },
  "⛔": { tone: "error", icon: "error" },
} as const satisfies Record<string, { tone: Tone | "neutral"; icon: IconName }>;

export type PageMessageProps = {
  title: string;
  message: string;
  /** "alert" for errors the user should notice; plain region otherwise (empty states). */
  urgent?: boolean;
  icon?: keyof typeof ICONS;
  action?: { href: string; label: string };
};

/** Full-width state panel: empty, not found, forbidden, unexpected error (shared EmptyState). */
export function PageMessage({ title, message, urgent = false, icon = "ℹ", action }: PageMessageProps) {
  const { tone, icon: iconName } = ICONS[icon];
  const panel = (
    <EmptyState
      title={title}
      description={message}
      tone={tone}
      icon={iconName}
      action={action ? <ButtonLink href={action.href} variant="secondary">{action.label}</ButtonLink> : undefined}
    />
  );
  return urgent ? <section role="alert">{panel}</section> : <section aria-label={title}>{panel}</section>;
}
