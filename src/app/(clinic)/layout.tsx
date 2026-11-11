import { AppShell } from '@/components/shell/AppShell'
import { requirePageUser } from '@/lib/auth/current-user'
import { readThemePreference } from '@/lib/theme-preference'

export default async function ClinicLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // Each page checks too; this keeps the shell itself from rendering for strangers.
  await requirePageUser()
  const theme = await readThemePreference()

  return <AppShell theme={theme}>{children}</AppShell>
}
