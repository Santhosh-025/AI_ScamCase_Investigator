import {
  boolean,
  customType,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type {
  ExtractedEntities,
  NextStepItem,
  ToolCallRecord,
  UrlCheckFindings,
} from '@scamcase/shared';

export const vector1536 = customType<{ data: number[]; driverData: string }>({
  dataType() {
    return 'vector(1536)';
  },
  toDriver(value: number[]): string {
    return `[${value.join(',')}]`;
  },
  fromDriver(value: string): number[] {
    return value
      .replace(/^\[|\]$/g, '')
      .split(',')
      .filter(Boolean)
      .map(Number);
  },
});

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const cases = pgTable('cases', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description').default('').notNull(),
  status: varchar('status', { length: 32 }).default('open').notNull(),
  isArchived: boolean('is_archived').default(false).notNull(),
  riskScore: integer('risk_score'),
  verdict: varchar('verdict', { length: 32 }).default('pending').notNull(),
  summary: text('summary'),
  nextStepsJson: jsonb('next_steps_json').$type<NextStepItem[]>().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const evidenceItems = pgTable('evidence_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  type: varchar('type', { length: 32 }).notNull(),
  rawContent: text('raw_content'),
  fileUrl: text('file_url'),
  extractedText: text('extracted_text'),
  extractedEntitiesJson: jsonb('extracted_entities_json')
    .$type<ExtractedEntities>()
    .default({
      names: [],
      claimedBrands: [],
      phoneNumbers: [],
      emails: [],
      upiIds: [],
      amounts: [],
      dates: [],
      urls: [],
      claims: [],
    })
    .notNull(),
  eventTimestamp: timestamp('event_timestamp', { withTimezone: true }),
  embedding: vector1536('embedding'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const suspiciousSignals = pgTable('suspicious_signals', {
  id: uuid('id').defaultRandom().primaryKey(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  severity: varchar('severity', { length: 16 }).notNull(),
  category: varchar('category', { length: 80 }).notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  explanation: text('explanation').notNull(),
  evidenceIdsJson: jsonb('evidence_ids_json').$type<string[]>().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const urlChecks = pgTable('url_checks', {
  id: uuid('id').defaultRandom().primaryKey(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  evidenceId: uuid('evidence_id').references(() => evidenceItems.id, {
    onDelete: 'set null',
  }),
  url: text('url').notNull(),
  domain: varchar('domain', { length: 255 }).notNull(),
  isSuspicious: boolean('is_suspicious').default(false).notNull(),
  findingsJson: jsonb('findings_json').$type<UrlCheckFindings>().notNull(),
  checkedAt: timestamp('checked_at', { withTimezone: true }).defaultNow().notNull(),
});

export const analysisRuns = pgTable('analysis_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  status: varchar('status', { length: 24 }).default('running').notNull(),
  routingDecision: varchar('routing_decision', { length: 32 }),
  toolCallsJson: jsonb('tool_calls_json').$type<ToolCallRecord[]>().default([]).notNull(),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});
