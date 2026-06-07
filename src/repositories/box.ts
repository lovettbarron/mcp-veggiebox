import { eq, desc } from 'drizzle-orm';
import { db } from '../db/index.js';
import { deliveries, boxItems } from '../db/schema.js';

export interface DeliveryRecord {
  boxUrl: string;
  itemCount: number;
  rawJson?: string;
}

export interface BoxItemRecord {
  nameDanish: string;
  nameEnglish?: string;
  quantity?: string;
  freshnessMin?: number;
  freshnessMax?: number;
  storageLocation?: string;
  storageTip?: string;
  freshnessSource?: string;
}

export function saveDelivery(delivery: DeliveryRecord): number {
  const result = db
    .insert(deliveries)
    .values({
      fetchedAt: new Date().toISOString(),
      boxUrl: delivery.boxUrl,
      itemCount: delivery.itemCount,
      rawJson: delivery.rawJson ?? null,
    })
    .returning({ id: deliveries.id })
    .get();
  return result.id;
}

export function getLatestDelivery() {
  return db
    .select()
    .from(deliveries)
    .orderBy(desc(deliveries.fetchedAt))
    .limit(1)
    .get();
}

export function getItems(deliveryId: number) {
  return db
    .select()
    .from(boxItems)
    .where(eq(boxItems.deliveryId, deliveryId))
    .all();
}

export function markItemUsed(itemId: number): void {
  db.update(boxItems)
    .set({ usedAt: new Date().toISOString() })
    .where(eq(boxItems.id, itemId))
    .run();
}

export function saveItems(deliveryId: number, items: BoxItemRecord[]): void {
  for (const item of items) {
    db.insert(boxItems)
      .values({
        deliveryId,
        nameDanish: item.nameDanish,
        nameEnglish: item.nameEnglish ?? null,
        quantity: item.quantity ?? null,
        freshnessMin: item.freshnessMin ?? null,
        freshnessMax: item.freshnessMax ?? null,
        storageLocation: item.storageLocation ?? null,
        storageTip: item.storageTip ?? null,
        freshnessSource: item.freshnessSource ?? null,
      })
      .run();
  }
}
