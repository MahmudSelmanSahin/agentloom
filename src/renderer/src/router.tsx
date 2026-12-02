import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect
} from '@tanstack/react-router'
import { Sidebar } from '@/components/sidebar'
import { PlaceholderPage, type SectionKey } from '@/routes/placeholder'
import { SettingsPage } from '@/routes/settings'

const rootRoute = createRootRoute({
  component: () => (
    <div className="flex h-full">
      <Sidebar />
      <Outlet />
    </div>
  )
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/agents' })
  }
})

const section = (key: SectionKey) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path: `/${key}`,
    component: () => <PlaceholderPage section={key} />
  })

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  section('agents'),
  section('flows'),
  section('runs'),
  section('triggers'),
  settingsRoute
])

// Hash history works with file:// URLs in the packaged app.
export const router = createRouter({ routeTree, history: createHashHistory() })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
