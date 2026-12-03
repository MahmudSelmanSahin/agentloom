import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { Toaster } from 'sonner'
import './styles/globals.css'
import './i18n'
import { queryClient } from './lib/api'
import { initTheme } from './lib/theme'
import { router } from './router'

initTheme()

const root = document.getElementById('root')
if (!root) throw new Error('Root element missing')

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster
        position="bottom-right"
        toastOptions={{
          classNames: {
            toast:
              '!rounded-lg !border !border-default !bg-surface-raised !text-primary !text-body !shadow-lg',
            success: '[&_[data-icon]]:!text-success',
            error: '[&_[data-icon]]:!text-danger'
          }
        }}
      />
    </QueryClientProvider>
  </StrictMode>
)
