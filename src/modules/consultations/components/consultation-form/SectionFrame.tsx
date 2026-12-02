"use client";

import type { ReactNode } from "react";
import { Card, Disclosure } from "@/components/ui";
import styles from "./consultation-form.module.scss";

export type SectionFrameProps = {
  titleId: string;
  title: string;
  description?: ReactNode;
  /** Not usual for the consultation's motivos: shown as a collapsed section the user can expand. */
  collapsed: boolean;
  /** A collapsed section that already holds data starts open, so nothing stored is hidden. */
  hasData?: boolean;
  /** Extra content of the header (e.g. a section-level error). */
  header?: ReactNode;
  children: ReactNode;
};

export const UNUSUAL_SECTION_NOTE = "Poco usual para este motivo";

/**
 * One section of the consultation form: an open card when the motivos need it, or a collapsed
 * Disclosure when they usually don't, so an unusual case can still be recorded.
 */
export function SectionFrame({ titleId, title, description, collapsed, hasData = false, header, children }: SectionFrameProps) {
  if (collapsed) {
    return (
      <Disclosure title={title} description={UNUSUAL_SECTION_NOTE} meta={hasData ? "Con datos" : "Opcional"} defaultOpen={hasData}>
        {description || header ? (
          <div className={styles.sectionHeader}>
            {description ? <p className={styles.sectionDescription}>{description}</p> : null}
            {header}
          </div>
        ) : null}
        {children}
      </Disclosure>
    );
  }
  return (
    <Card as="section" aria-labelledby={titleId}>
      <div className={styles.sectionHeader}>
        <h2 id={titleId} className={styles.sectionTitle}>
          {title}
        </h2>
        {description ? <p className={styles.sectionDescription}>{description}</p> : null}
        {header}
      </div>
      {children}
    </Card>
  );
}
