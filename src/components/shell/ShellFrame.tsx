'use client'

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

import { serializeSidebarCookie, type SidebarState } from './sidebar-cookie'

type SidebarContextValue = {
  state: SidebarState
  toggle: () => void
}

const SidebarContext = createContext<SidebarContextValue | null>(null)

/** The desktop sidebar's state. Only valid inside <ShellFrame>. */
export function useShellSidebar(): SidebarContextValue {
  const value = useContext(SidebarContext)
  if (!value) throw new Error('useShellSidebar must be used inside <ShellFrame>.')
  return value
}

type ShellFrameProps = {
  /** State read from the cookie on the server, so the first paint has the right width. */
  initialSidebarState: SidebarState
  /** Per-user cookie that remembers the state (see sidebar-cookie.ts). */
  sidebarCookieName: string
  className?: string
  children: ReactNode
}

/**
 * Root of the app shell. Owns the sidebar's collapsed/expanded state and exposes it as
 * `data-sidebar`, which the shell's styles use for the column width. Children stay server
 * components; only the sidebar reads the context.
 */
export function ShellFrame({ initialSidebarState, sidebarCookieName, className, children }: ShellFrameProps) {
  const [state, setState] = useState<SidebarState>(initialSidebarState)

  const toggle = useCallback(() => {
    const next = state === 'collapsed' ? 'expanded' : 'collapsed'
    setState(next)
    document.cookie = serializeSidebarCookie(sidebarCookieName, next, window.location.protocol === 'https:')
  }, [state, sidebarCookieName])

  const value = useMemo(() => ({ state, toggle }), [state, toggle])

  return (
    <SidebarContext.Provider value={value}>
      <div className={className} data-sidebar={state}>
        {children}
      </div>
    </SidebarContext.Provider>
  )
}
