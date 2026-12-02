import type { ReactNode } from 'react'

interface PageProps {
  title: string
  description: string
  children?: ReactNode
}

export function Page({ title, description, children }: PageProps) {
  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="h-11 shrink-0 [-webkit-app-region:drag]" />
      <header className="px-7 pb-4">
        <h1 className="text-display font-semibold tracking-tight">{title}</h1>
        <p className="mt-0.5 text-muted-foreground">{description}</p>
      </header>
      <div className="flex flex-1 flex-col px-7 pb-7">{children}</div>
    </main>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-strong text-muted-foreground">
      {children}
    </div>
  )
}
