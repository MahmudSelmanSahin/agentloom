import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { copyNodes, pasteNodes, removeElements, START_ID, type FlowClip } from '@shared/flows'
import type { FlowStore } from '@/lib/flow-store'

const PASTE_OFFSET = 40

/** Copied nodes stay available when another flow is opened. */
let clipboard: { clip: FlowClip; pasted: number } | null = null

/** Undo, redo, copy, paste, select all and delete. Text fields keep their own. */
export function useFlowShortcuts(store: FlowStore): void {
  const { t } = useTranslation()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null
      if (e.defaultPrevented || target?.closest('input, textarea, select, dialog')) return
      const { graph, selectedNodes, selectedEdges, commit, select, undo, redo } = store.getState()

      if (e.key === 'Delete' || e.key === 'Backspace') {
        // With the focus on a button of the panel, deleting would be a surprise.
        if (target?.closest('[data-flow-panel]')) return
        const nodes = selectedNodes.filter((id) => id !== START_ID)
        if (nodes.length === 0 && selectedEdges.length === 0) return
        e.preventDefault()
        commit(removeElements(graph, nodes, selectedEdges))
        select({})
        return
      }

      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (key === 'y' && !e.shiftKey) {
        e.preventDefault()
        redo()
      } else if (key === 'a') {
        e.preventDefault()
        select({ nodes: graph.nodes.map((node) => node.id) })
      } else if (key === 'c') {
        const clip = copyNodes(graph, selectedNodes)
        if (clip.nodes.length > 0) clipboard = { clip, pasted: 0 }
      } else if (key === 'v' && clipboard) {
        e.preventDefault()
        const offset = PASTE_OFFSET * (clipboard.pasted + 1)
        const result = pasteNodes(graph, clipboard.clip, offset)
        if (!result) {
          toast.error(t('canvas.limit'))
          return
        }
        clipboard.pasted++
        commit(result.graph)
        select({ nodes: result.ids })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store, t])
}
