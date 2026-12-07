import { Copy, ExternalLink, Globe } from 'lucide-react'
import { toast } from 'sonner'
import { useApi } from '@/api/hooks'
import { Button, Card, PageHeader, Spinner } from '@/components/ui'

export default function PublicPageLink() {
  const { data: club, isLoading } = useApi('club', '/club')
  if (isLoading || !club) return <Spinner />
  const url = `${window.location.origin}/c/${club.slug}`

  return (
    <div>
      <PageHeader title="Публичная страница" description="Страница клуба для клиентов: тарифы, расписание, тренеры и запись на пробную тренировку" />
      <Card className="max-w-2xl p-6">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-xl bg-brand-50">
            <Globe className="size-5 text-brand-600" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-slate-900">Ссылка для клиентов</p>
            <p className="truncate font-mono text-sm text-slate-500">{url}</p>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <Button
            variant="secondary"
            icon={Copy}
            onClick={() => {
              navigator.clipboard.writeText(url)
              toast.success('Ссылка скопирована')
            }}
          >
            Копировать
          </Button>
          <a href={url} target="_blank" rel="noreferrer">
            <Button icon={ExternalLink}>Открыть</Button>
          </a>
        </div>
        <p className="mt-5 text-sm text-slate-500">Заявки с этой страницы попадают в CRM на этап «Новые».</p>
      </Card>
    </div>
  )
}
