import { AppShell } from '@/components/shell/AppShell'
import { requireUser } from '@/lib/auth/authorize'

export default async function ClinicLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // Each page checks its own permission too (layouts don't re-run on navigation).
  await requireUser()

  return <AppShell>{children}</AppShell>
}
