import { Link } from 'react-router-dom'
import { Button } from '@/components/ui'

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <p className="text-gradient text-7xl font-extrabold">404</p>
      <h1 className="mt-4 text-xl font-semibold text-slate-900">Страница не найдена</h1>
      <p className="mt-1 text-sm text-slate-500">Возможно, она была перемещена или удалена</p>
      <Link to="/" className="mt-6">
        <Button>На главную</Button>
      </Link>
    </div>
  )
}
