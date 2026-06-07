import { describe, it, expect, beforeEach } from 'vitest';
import { AlertService } from '../src/services/alerts.js';
import type { EnrichedBox, Schedule } from '../src/types.js';

// Mock DeliveryService
function createMockDeliveryService(box: EnrichedBox, schedule: Schedule) {
  return {
    getCurrentBox: async () => box,
    getDeliverySchedule: async () => schedule,
  };
}

function makeBox(shipmentDate: string, items: EnrichedBox['items']): EnrichedBox {
  return {
    items,
    fetchedAt: shipmentDate,
    boxUrl: 'https://example.com/box',
    weekNumber: 23,
    shipmentDate,
    productTitle: 'Test Box',
  };
}

function makeItem(name: string, freshnessMin: number, usedAt?: string | null) {
  return {
    id: 1,
    nameDanish: `${name} (da)`,
    nameEnglish: name,
    quantity: '1 stk.',
    freshness: {
      refrigerateMin: freshnessMin,
      refrigerateMax: freshnessMin + 2,
      storageLocation: 'refrigerator',
      storageTip: 'Keep in fridge.',
      source: 'usda',
    },
    usedAt: usedAt ?? null,
  };
}

describe('AlertService.checkAlerts', () => {
  it('returns items where freshnessMin - daysElapsed <= 2', () => {
    // Box delivered 5 days ago, item with freshnessMin=6 => daysRemaining=1 (should alert)
    const fiveDaysAgo = new Date(Date.now() - 5 * 86400000).toISOString();
    const box = makeBox(fiveDaysAgo, [
      makeItem('Spinach', 6), // 6-5=1 day remaining => alert
      makeItem('Carrots', 14), // 14-5=9 days remaining => no alert
    ]);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery: '2026-06-10' };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.checkAlerts().then((alerts) => {
      expect(alerts.length).toBe(1);
      expect(alerts[0]!.nameEnglish).toBe('Spinach');
      expect(alerts[0]!.daysRemaining).toBe(1);
      expect(alerts[0]!.urgency).toBe('soon');
    });
  });

  it('returns [] when all items have plenty of time', () => {
    const today = new Date().toISOString();
    const box = makeBox(today, [
      makeItem('Carrots', 14), // 14-0=14 days remaining
      makeItem('Potatoes', 21), // 21-0=21 days remaining
    ]);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery: '2026-06-10' };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.checkAlerts().then((alerts) => {
      expect(alerts).toEqual([]);
    });
  });

  it('respects custom thresholdDays parameter', () => {
    // Box delivered 3 days ago, item with freshnessMin=7 => daysRemaining=4
    const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString();
    const box = makeBox(threeDaysAgo, [
      makeItem('Kale', 7), // 7-3=4 days remaining => alert at threshold=5, not at default 2
    ]);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery: '2026-06-10' };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.checkAlerts({ thresholdDays: 5 }).then((alerts) => {
      expect(alerts.length).toBe(1);
      expect(alerts[0]!.nameEnglish).toBe('Kale');
      expect(alerts[0]!.daysRemaining).toBe(4);
    });
  });

  it('marks urgency as critical when daysRemaining <= 0', () => {
    // Box delivered 7 days ago, item with freshnessMin=5 => daysRemaining=-2
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const box = makeBox(sevenDaysAgo, [
      makeItem('Herbs', 5), // 5-7=-2 => critical
    ]);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery: '2026-06-10' };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.checkAlerts().then((alerts) => {
      expect(alerts.length).toBe(1);
      expect(alerts[0]!.urgency).toBe('critical');
      expect(alerts[0]!.daysRemaining).toBe(-2);
    });
  });

  it('excludes items already used', () => {
    const fiveDaysAgo = new Date(Date.now() - 5 * 86400000).toISOString();
    const box = makeBox(fiveDaysAgo, [
      makeItem('Spinach', 6, '2026-06-05T12:00:00Z'), // used => excluded
    ]);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery: '2026-06-10' };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.checkAlerts().then((alerts) => {
      expect(alerts).toEqual([]);
    });
  });

  it('handles empty box gracefully', () => {
    const box = makeBox(new Date().toISOString(), []);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery: '2026-06-10' };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.checkAlerts().then((alerts) => {
      expect(alerts).toEqual([]);
    });
  });
});

describe('AlertService.getClearoutSummary', () => {
  it('sets relevant=true when daysUntilDelivery <= 1', () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const nextDelivery = tomorrow.toISOString().split('T')[0]!;

    const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString();
    const box = makeBox(threeDaysAgo, [
      makeItem('Lettuce', 4), // 4-3=1 day remaining
    ]);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.getClearoutSummary().then((summary) => {
      expect(summary.relevant).toBe(true);
      expect(summary.daysUntilDelivery).toBeLessThanOrEqual(1);
    });
  });

  it('sorts items by daysRemaining ascending (most urgent first)', () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const nextDelivery = tomorrow.toISOString().split('T')[0]!;

    const box = makeBox(twoDaysAgo, [
      makeItem('Carrots', 10), // 10-2=8
      makeItem('Spinach', 3), // 3-2=1
      makeItem('Kale', 5), // 5-2=3
    ]);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.getClearoutSummary().then((summary) => {
      expect(summary.items[0]!.nameEnglish).toBe('Spinach');
      expect(summary.items[1]!.nameEnglish).toBe('Kale');
      expect(summary.items[2]!.nameEnglish).toBe('Carrots');
    });
  });

  it('handles empty box gracefully', () => {
    const box = makeBox(new Date().toISOString(), []);
    const schedule: Schedule = { deliveryDay: 'tuesday', nextDelivery: '2026-06-10' };
    const service = new AlertService(createMockDeliveryService(box, schedule));

    return service.getClearoutSummary().then((summary) => {
      expect(summary.items).toEqual([]);
      expect(summary.relevant).toBe(false);
    });
  });
});
