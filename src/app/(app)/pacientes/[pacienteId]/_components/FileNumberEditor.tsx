'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { TextField } from '@/components/form/TextField'
import { Button, Icon } from '@/components/ui'
import { errorMessage } from '@/i18n/es/errors'
import { fileNumberEditCopy as copy, recordCopy } from '@/i18n/es/queue'
import { api } from '@/lib/http/api-client'
import { API_ROUTES } from '@/lib/routes'
import { canonicalFileNumber } from '@/modules/patients/file-number'
import { arrivalKeys } from '@/modules/arrival/query/arrival.query'
import { patientKeys } from '@/modules/patients/query/patient.query'
import { queueKeys } from '@/modules/queue/query/queue.query'

import styles from './file-number-editor.module.scss'

/** Expediente number in the record header, with «Cambiar nº» (e.g. the paper number turns up). */
export function FileNumberEditor({ patientId, fileNumber }: { patientId: string; fileNumber: string }) {
  const router = useRouter()
  const statusId = useId()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(fileNumber)
  const [saved, setSaved] = useState<string | null>(null)

  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: (next: string) =>
      api.patch<{ fileNumber: string }>(API_ROUTES.patientFileNumber(patientId), { fileNumber: next }),
    onSuccess: (result) => {
      setEditing(false)
      setSaved(result.fileNumber)
      // The number shows in reception searches and in the queue rows; the expediente is server-rendered.
      void queryClient.invalidateQueries({ queryKey: patientKeys.all })
      void queryClient.invalidateQueries({ queryKey: arrivalKeys.searches() })
      void queryClient.invalidateQueries({ queryKey: queueKeys.all })
      router.refresh()
    },
  })

  if (!editing) {
    return (
      <p className={styles['file-number-editor']}>
        <span>
          {recordCopy.title} <strong className={styles['file-number-editor__value']}>{fileNumber}</strong>
        </span>
        <Button
          variant="text"
          size="sm"
          onClick={() => {
            setValue(fileNumber)
            setEditing(true)
          }}
        >
          {copy.change}
        </Button>
        {saved ? (
          <span role="status" id={statusId} className={styles['file-number-editor__saved']}>
            <Icon name="check" />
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
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending || undefined}>
          {save.isPending ? copy.saving : copy.save}
        </Button>
        <Button variant="ghost" onClick={() => setEditing(false)}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  )
}
