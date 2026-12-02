import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ComponentCatalog } from './ComponentCatalog'

export const metadata: Metadata = { title: 'Componentes · Veterinaria' }

/**
 * Catalog of the shared UI components (src/components/ui) with every variant. A dev tool:
 * hidden in production unless ENABLE_COMPONENT_CATALOG=true (the visual snapshot script sets it).
 */
export default function ComponentCatalogPage() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_COMPONENT_CATALOG !== 'true') notFound()
  return <ComponentCatalog />
}
