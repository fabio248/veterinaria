import { AppShell } from '@/components/shell/AppShell'
import { readThemePreference } from '@/lib/theme-preference'

export default async function ClinicLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const theme = await readThemePreference()

  return <AppShell theme={theme}>{children}</AppShell>
}
