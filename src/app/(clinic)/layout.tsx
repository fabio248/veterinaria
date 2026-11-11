import { AppShell } from '@/components/shell/AppShell'
import { requirePageUser } from '@/lib/auth/current-user'

export default async function ClinicLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // Each page checks too; this keeps the shell itself from rendering for strangers.
  await requirePageUser()

  return <AppShell>{children}</AppShell>
}
