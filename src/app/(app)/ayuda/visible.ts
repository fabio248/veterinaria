import type { HelpGate, HelpSection } from '@/i18n/es/help'
import type { PermissionKey } from '@/lib/auth/types'

type Has = (permission: PermissionKey) => boolean

/** Whether a gated item of the guide is for this reader. */
export function isForReader(gate: HelpGate, has: Has): boolean {
  if (gate.anyPermission && !gate.anyPermission.some(has)) return false
  if (gate.nonePermission?.some(has)) return false
  return true
}

/**
 * The guide as this reader should see it: sections, steps and notes they don't have the
 * permissions for are dropped. A section left with no steps is dropped too.
 *
 * Hiding is a convenience, not access control: the guide holds no clinical data, and every page
 * it describes checks its own permission.
 */
export function helpForReader(sections: readonly HelpSection[], has: Has): HelpSection[] {
  const keep = <T extends HelpGate>(items: readonly T[] | undefined) => items?.filter((item) => isForReader(item, has))

  return sections
    .filter((section) => isForReader(section, has))
    .map((section) => ({
      ...section,
      notes: keep(section.notes),
      steps: section.steps
        .filter((step) => isForReader(step, has))
        .map((step) => ({ ...step, notes: keep(step.notes) })),
    }))
    .filter((section) => section.steps.length > 0)
}
