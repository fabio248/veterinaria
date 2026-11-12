'use client'

import { useMutation } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { TextField } from '@/components/form/TextField'
import { errorMessage } from '@/i18n/es/errors'
import { fileNumberEditCopy as copy, recordCopy } from '@/i18n/es/queue'
import { api } from '@/lib/http/api-client'
import { API_ROUTES } from '@/lib/routes'
import { canonicalFileNumber } from '@/modules/patients/file-number'

import styles from './file-number-editor.module.scss'

/** Expediente number in the record header, with «Cambiar nº» (e.g. the paper number turns up). */
export function FileNumberEditor({ patientId, fileNumber }: { patientId: string; fileNumber: string }) {
  const router = useRouter()
  const statusId = useId()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(fileNumber)
  const [saved, setSaved] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: (next: string) =>
      api.patch<{ fileNumber: string }>(API_ROUTES.patientFileNumber(patientId), { fileNumber: next }),
    onSuccess: (result) => {
      setEditing(false)
      setSaved(result.fileNumber)
      router.refresh()
    },
  })

  if (!editing) {
    return (
      <p className={styles['file-number-editor']}>
        <span className={styles['file-number-editor__value']}>
          {recordCopy.title} {fileNumber}
        </span>
        <button
          type="button"
          onClick={() => {
            setValue(fileNumber)
            setEditing(true)
          }}
          className={styles['file-number-editor__link']}
        >
          {copy.change}
        </button>
        {saved ? (
          <span role="status" id={statusId} className={styles['file-number-editor__saved']}>
            {copy.saved(saved)}
          </span>
        ) : null}
      </p>
    )
  }

  return (
    <form
      className={styles['file-number-editor__form']}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(canonicalFileNumber(value))
      }}
    >
      <TextField
        label={copy.label}
        required
        autoFocus
        autoComplete="off"
        autoCapitalize="characters"
        maxLength={40}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        error={save.isError ? errorMessage(save.error) : undefined}
      />
      <div className={styles['file-number-editor__actions']}>
        <button type="submit" disabled={save.isPending} className={styles['file-number-editor__save']}>
          {save.isPending ? copy.saving : copy.save}
        </button>
        <button type="button" onClick={() => setEditing(false)} className={styles['file-number-editor__link']}>
          {copy.cancel}
        </button>
      </div>
    </form>
  )
}
