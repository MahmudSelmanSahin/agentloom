import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type { FlowGraph } from '@shared/flows'

export const agents = sqliteTable('agents', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  role: text('role').notNull().default(''),
  color: text('color').notNull(),
  systemPrompt: text('system_prompt').notNull().default(''),
  provider: text('provider').notNull().default('anthropic'),
  model: text('model').notNull(),
  effort: text('effort').notNull(),
  maxSteps: integer('max_steps').notNull(),
  maxCostUsd: real('max_cost_usd').notNull(),
  tools: text('tools', { mode: 'json' }).$type<string[]>().notNull().default([]),
  workspacePath: text('workspace_path'),
  confirmWrites: integer('confirm_writes', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
})

/** The graph is always read and written as a whole, so it is one JSON value. */
export const flows = sqliteTable('flows', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  graph: text('graph', { mode: 'json' }).$type<FlowGraph>().notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
})

/** Key–value store for preferences and encrypted secrets (values are JSON). */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull()
})
