/**
 * AlertService — pull-based freshness alerts and clearout summaries.
 *
 * Stateless computation: no scheduler, no LLM calls.
 * Called on-demand by Hermes via MCP tools (check_alerts, get_clearout_summary).
 */

import type { EnrichedBox, Schedule, BoxItem } from '../types.js';
import type { ProduceKnowledgeService } from './produce-knowledge.js';

// Minimal interface for DeliveryService dependency
export interface DeliveryServiceIface {
  getCurrentBox(opts?: { forceRefresh?: boolean }): Promise<EnrichedBox>;
  getDeliverySchedule(): Promise<Schedule>;
}

export interface AlertItem {
  nameEnglish: string;
  nameDanish: string;
  daysRemaining: number;
  urgency: 'critical' | 'soon';
  suggestedUse: string;
}

export interface ClearoutItem {
  nameEnglish: string;
  nameDanish: string;
  daysRemaining: number;
  priority: 'use-today' | 'use-soon' | 'stable';
  suggestedUse: string;
}

export interface ClearoutSummary {
  deliveryDate: string;
  daysUntilDelivery: number;
  relevant: boolean;
  items: ClearoutItem[];
}

export class AlertService {
  private delivery: DeliveryServiceIface;
  private knowledge: ProduceKnowledgeService | null;

  constructor(delivery: DeliveryServiceIface, knowledge?: ProduceKnowledgeService) {
    this.delivery = delivery;
    this.knowledge = knowledge ?? null;
  }

  /**
   * Check for box items approaching end-of-life.
   * Returns items within thresholdDays of expiry (default 2).
   */
  async checkAlerts(opts?: { thresholdDays?: number }): Promise<AlertItem[]> {
    const threshold = opts?.thresholdDays ?? 2;

    let box: EnrichedBox;
    try {
      box = await this.delivery.getCurrentBox();
    } catch {
      // No box configured or fetch failed — return empty gracefully
      return [];
    }

    const daysElapsed = this.computeDaysElapsed(box.shipmentDate);

    const alerts: AlertItem[] = [];
    for (const item of box.items) {
      // Skip already-consumed items
      if (item.usedAt) continue;

      const daysRemaining = item.freshness.refrigerateMin - daysElapsed;

      if (daysRemaining <= threshold) {
        alerts.push({
          nameEnglish: item.nameEnglish,
          nameDanish: item.nameDanish,
          daysRemaining,
          urgency: daysRemaining <= 0 ? 'critical' : 'soon',
          suggestedUse: this.getSuggestedUse(item),
        });
      }
    }

    return alerts;
  }

  /**
   * Get clearout summary of remaining items before next delivery.
   * Most useful when daysUntilDelivery <= 1.
   */
  async getClearoutSummary(): Promise<ClearoutSummary> {
    const schedule = await this.delivery.getDeliverySchedule();
    const daysUntilDelivery = this.computeDaysUntilDelivery(schedule.nextDelivery);

    let box: EnrichedBox;
    try {
      box = await this.delivery.getCurrentBox();
    } catch {
      return {
        deliveryDate: schedule.nextDelivery,
        daysUntilDelivery,
        relevant: daysUntilDelivery <= 1,
        items: [],
      };
    }

    const daysElapsed = this.computeDaysElapsed(box.shipmentDate);

    const items: ClearoutItem[] = box.items
      .filter((item) => !item.usedAt)
      .map((item) => {
        const daysRemaining = item.freshness.refrigerateMin - daysElapsed;
        return {
          nameEnglish: item.nameEnglish,
          nameDanish: item.nameDanish,
          daysRemaining,
          priority: this.computePriority(daysRemaining),
          suggestedUse: this.getSuggestedUse(item),
        };
      })
      .sort((a, b) => a.daysRemaining - b.daysRemaining);

    return {
      deliveryDate: schedule.nextDelivery,
      daysUntilDelivery,
      relevant: daysUntilDelivery <= 1,
      items,
    };
  }

  private computeDaysElapsed(shipmentDate: string): number {
    const shipped = new Date(shipmentDate).getTime();
    const now = Date.now();
    return Math.max(0, Math.floor((now - shipped) / 86400000));
  }

  private computeDaysUntilDelivery(nextDelivery: string): number {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0]!;
    const todayMs = new Date(todayStr).getTime();
    const deliveryMs = new Date(nextDelivery).getTime();
    return Math.max(0, Math.floor((deliveryMs - todayMs) / 86400000));
  }

  private computePriority(daysRemaining: number): 'use-today' | 'use-soon' | 'stable' {
    if (daysRemaining <= 0) return 'use-today';
    if (daysRemaining <= 2) return 'use-soon';
    return 'stable';
  }

  private getSuggestedUse(item: BoxItem): string {
    const wasteRescue = this.knowledge?.getWasteRescue(item.nameEnglish);
    if (wasteRescue) return wasteRescue;

    const tip = item.freshness.storageTip;
    if (tip && tip.length > 0 && !tip.toLowerCase().startsWith('store')) {
      return tip;
    }
    return 'Use today — try in a quick stir-fry, soup, or as a side dish.';
  }
}
