'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { BUILDER_AUTOSAVE_MS } from '@/modules/forms/constants'
import { DynamicFields } from '@/modules/forms/components/DynamicFields'
import type { FormDefinitionV1 } from '@/modules/forms/definition/schema'
import { allFields } from '@/modules/forms/definition/schema'
import { isEmptyUi, uiPatch, type UiValue, type UiValues } from '@/modules/forms/definition/ui-values'
import type { FieldValueErrors } from '@/modules/forms/definition/values'

import { savePatientProfileAction } from '../actions/profile.actions'
import styles from './patient-profile.module.scss'

type Status = { tone: 'saving' | 'saved' | 'error' | 'pending'; message: string } | null

export type PatientProfileFormProps = {
  patientId: string
  form: { versionId: string; definition: FormDefinitionV1 }
  initialValues: UiValues
  /** Read-only values of retired fields, rendered after the fields. */
  afterFields?: ReactNode
}

/**
 * «Datos del paciente»: configurable fields that save themselves a moment
 * after the last change (no button to forget). Only the changed fields are
 * sent; the server merges them under a lock. Required fields are flagged, not
 * enforced (an autosave that refuses to save would lose typed data).
 */
export function PatientProfileForm({ patientId, form, initialValues, afterFields }: PatientProfileFormProps) {
  const [values, setValues] = useState<UiValues>(initialValues)
  const [baseline, setBaseline] = useState<UiValues>(initialValues)
  const [errors, setErrors] = useState<FieldValueErrors>({})
  const [status, setStatus] = useState<Status>(null)
  const saving = useRef(false)
  const latest = useRef(values)
  useEffect(() => {
    latest.current = values
  }, [values])

  const patch = useMemo(() => uiPatch(baseline, values), [baseline, values])
  const dirty = Object.keys(patch).length > 0

  const save = useCallback(async () => {
    if (saving.current) return
    const snapshot = latest.current
    const toSend = uiPatch(baseline, snapshot)
    if (Object.keys(toSend).length === 0) return
    saving.current = true
    setStatus({ tone: 'saving', message: 'Guardando…' })
    try {
      const result = await savePatientProfileAction({ patientId, formVersionId: form.versionId, fieldValues: toSend })
      if (result.ok) {
        setBaseline(snapshot)
        setErrors({})
        const time = new Date(result.data.savedAt).toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })
        setStatus({ tone: 'saved', message: `Guardado a las ${time}.` })
      } else {
        setErrors(result.fieldErrors ?? {})
        setStatus({ tone: 'error', message: result.message })
      }
    } catch {
      setStatus({ tone: 'error', message: 'No se pudo guardar. Revisa tu conexión; tus datos siguen aquí y se guardarán al cambiar algo.' })
    } finally {
      saving.current = false
    }
  }, [baseline, form.versionId, patientId])

  // Debounced autosave after the last change.
  useEffect(() => {
    if (!dirty) return
    const timer = setTimeout(save, BUILDER_AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [dirty, values, save])

  // Unsaved changes: ask before closing or reloading the tab.
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const missing = allFields(form.definition).filter((field) => field.required && isEmptyUi(values[field.key]))

  return (
    <div className={styles.profile}>
      {missing.length > 0 && (
        <p className={styles.missing}>
          <span aria-hidden="true">ⓘ</span> Faltan datos obligatorios: {missing.map((field) => field.label).join(', ')}.
        </p>
      )}
      <DynamicFields
        definition={form.definition}
        values={values}
        onChange={(key: string, value: UiValue | undefined) => {
          setValues((current) => ({ ...current, [key]: value }))
          setStatus({ tone: 'pending', message: 'Cambios sin guardar…' })
        }}
        errors={errors}
        idPrefix="datos-paciente"
        requiredLabel="Obligatorio"
      />
      {afterFields}
      <p className={styles.status} role="status" data-tone={status?.tone}>
        {status ? (
          <>
            <span aria-hidden="true">{status.tone === 'error' ? '⚠' : status.tone === 'saved' ? '✓' : '…'}</span> {status.message}
          </>
        ) : (
          'Los cambios se guardan solos.'
        )}
      </p>
    </div>
  )
}
