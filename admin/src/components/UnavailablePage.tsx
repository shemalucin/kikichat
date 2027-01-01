import { CircleHelp } from 'lucide-react'
import { EmptyState, PageTitle } from './shared'

export function UnavailablePage({ title, detail }: { title: string; detail: string }) {
  return <>
    <PageTitle title={title} description="This module is intentionally read-only until the existing backend exposes a safe, authorized operation." />
    <section className="panel"><EmptyState title="No compatible backend endpoint" detail={detail} icon={CircleHelp} /></section>
  </>
}
