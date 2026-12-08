import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { FLOW_DESCRIPTION_MAX, FLOW_NAME_MAX, type Flow } from '@shared/flows'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useUpdateFlow } from '@/lib/api'

/** Edits a flow's name and description. Open while `flow` is set. */
export function FlowDetailsDialog({ flow, onClose }: { flow: Flow | null; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Dialog open={flow !== null} title={t('flows.detailsTitle')} onClose={onClose}>
      {flow && <DetailsForm flow={flow} onClose={onClose} />}
    </Dialog>
  )
}

function DetailsForm({ flow, onClose }: { flow: Flow; onClose: () => void }) {
  const { t } = useTranslation()
  const update = useUpdateFlow()
  const [name, setName] = useState(flow.name)
  const [description, setDescription] = useState(flow.description)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    update.mutate(
      { id: flow.id, patch: { name, description } },
      { onSuccess: onClose, onError: () => toast.error(t('errors.unknown')) }
    )
  }

  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
      <Field label={t('flows.name')} htmlFor="flow-name">
        <Input
          id="flow-name"
          autoFocus
          maxLength={FLOW_NAME_MAX}
          value={name}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label={t('flows.description')} htmlFor="flow-description">
        <Input
          id="flow-description"
          maxLength={FLOW_DESCRIPTION_MAX}
          placeholder={t('flows.descriptionPlaceholder')}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={!name.trim() || update.isPending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
