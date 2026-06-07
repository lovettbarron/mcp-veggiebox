import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const boxItems = sqliteTable('box_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  deliveryId: integer('delivery_id').notNull(),
  nameDanish: text('name_danish').notNull(),
  nameEnglish: text('name_english'),
  quantity: text('quantity'),
  usedAt: text('used_at'),
  freshnessMin: integer('freshness_min'),
  freshnessMax: integer('freshness_max'),
  storageLocation: text('storage_location'),
  storageTip: text('storage_tip'),
  freshnessSource: text('freshness_source'),
});

export const translations = sqliteTable('translations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  danish: text('danish').notNull().unique(),
  english: text('english').notNull(),
  source: text('source').notNull(), // 'seed' | 'llm'
  createdAt: text('created_at').notNull(),
});

export const freshnessReference = sqliteTable('freshness_reference', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nameEnglish: text('name_english').notNull().unique(),
  refrigerateMin: integer('refrigerate_min'),
  refrigerateMax: integer('refrigerate_max'),
  refrigerateMetric: text('refrigerate_metric'),
  refrigerateTip: text('refrigerate_tip'),
  pantryMin: integer('pantry_min'),
  pantryMax: integer('pantry_max'),
  freezeMin: integer('freeze_min'),
  freezeMax: integer('freeze_max'),
  freezeTip: text('freeze_tip'),
  source: text('source').notNull(), // 'usda' | 'manual' | 'llm'
});

export const cache = sqliteTable('cache', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  fetchedAt: text('fetched_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

export const config = sqliteTable('config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const deliveries = sqliteTable('deliveries', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  fetchedAt: text('fetched_at').notNull(),
  boxUrl: text('box_url').notNull(),
  itemCount: integer('item_count').notNull(),
  rawJson: text('raw_json'),
});
