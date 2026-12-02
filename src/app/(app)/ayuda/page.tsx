import type { Metadata } from 'next'

import { PageContainer, PageHeader } from '@/components/ui'
import { helpCopy, helpSections } from '@/i18n/es/help'
import { can, requireUser } from '@/lib/auth/authorize'
import type { PermissionKey } from '@/lib/auth/types'

import { HelpGuide } from './HelpGuide'
import { helpForReader, isForReader } from './visible'

export const metadata: Metadata = { title: helpCopy.metaTitle }

/**
 * User guide: the main flows step by step. Any signed-in user; sections, steps and tips follow
 * their permissions (see visible.ts), so each role only reads (and searches) what it can do.
 */
export default async function HelpPage() {
  const user = await requireUser()
  const has = (permission: PermissionKey) => can(user, permission)
  const sections = helpForReader(helpSections, has)
  const journey = helpCopy.summary.items.filter((item) => isForReader(item, has))

  return (
    <PageContainer width="lg">
      <PageHeader title={helpCopy.title} description={helpCopy.description} />
      <HelpGuide sections={sections} journey={journey} />
    </PageContainer>
  )
}
