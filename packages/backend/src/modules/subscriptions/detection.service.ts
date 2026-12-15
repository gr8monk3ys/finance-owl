import { Injectable, Inject, Logger } from '@nestjs/common';
import { eq, and, desc } from 'drizzle-orm';
import { DATABASE_TOKEN, type DrizzleDB } from '../../database/database.module';
import * as schema from '../../database/schema';
import type { CategoryPath } from '../categories/default-categories';
import {
  assignSubscriptionCategory,
  isKnownServiceAlias,
  lookupMerchant,
  normalizeMerchantName,
  normalizeServiceName,
  type SubscriptionCategory,
} from '../categories/merchant-registry';
import { addOneCycle, annualMultiplier, frequencyDays, frequencyForInterval } from './frequency';

// ─── Public types ─────────────────────────────────────────────────────────────

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type { SubscriptionCategory };

export interface DetectedSubscription {
  merchantName: string;
  normalizedMerchantName: string;
  name: string;
  estimatedAmount: number;
  frequency: string;
  nextExpectedDate: string;
  accountId: string | null;
  categoryId: string | null;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  category: SubscriptionCategory;
  /** Where this subscription files in the user's own category tree, when known. */
  userCategory: CategoryPath | null;
  isTrial: boolean;
  isCancelled: boolean;
  priceChange: PriceChangeInfo | null;
  annualCostProjection: number;
  occurrenceCount: number;
  firstSeenDate: string;
  lastSeenDate: string;
  amountHistory: number[];
}

export interface PriceChangeInfo {
  previousAmount: number;
  currentAmount: number;
  changePercent: number;
  direction: 'increase' | 'decrease';
}

export interface CancelledSubscription {
  merchantName: string;
  normalizedMerchantName: string;
  lastAmount: number;
  lastChargeDate: string;
  frequency: string;
  daysSinceLastCharge: number;
  missedCycles: number;
  totalSpent: number;
}

export interface DuplicateGroup {
  normalizedName: string;
  subscriptions: {
    merchantName: string;
    accountId: string | null;
    estimatedAmount: number;
    frequency: string;
  }[];
}

export interface DetectionResult {
  active: DetectedSubscription[];
  cancelled: CancelledSubscription[];
  totalMonthlyEstimate: number;
  totalAnnualEstimate: number;
}

// ─── Internal types ───────────────────────────────────────────────────────────

export interface TransactionRecord {
  name: string;
  merchantName: string | null;
  amount: number;
  date: string;
  accountId: string;
  categoryId: string | null;
}

interface MerchantGroup {
  merchantName: string;
  normalizedName: string;
  name: string;
  accountId: string | null;
  categoryId: string | null;
  transactions: { date: string; amount: number }[];
}

interface AmountCluster {
  centroid: number;
  amounts: number[];
  transactions: { date: string; amount: number }[];
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// ─── Constants ────────────────────────────────────────────────────────────────

/** Amount tolerance for clustering similar charges (5%) */
const AMOUNT_CLUSTER_TOLERANCE = 0.05;

/** Coefficient of variation ceiling: reject groups above this (30% for variable bills) */
const MAX_CV_FOR_VARIABLE_BILLS = 0.3;

/** CV threshold for fixed-price subscriptions */
const FIXED_PRICE_CV_THRESHOLD = 0.05;

/** How many expected cycles past the last charge before we declare cancelled */
const CANCELLATION_MISSED_CYCLES = 1.5;

/** Maximum days to consider a trial */
const TRIAL_MAX_DAYS = 45;
const TRIAL_MAX_TRANSACTIONS = 2;

/** Price change detection threshold (%) */
const PRICE_CHANGE_THRESHOLD_PERCENT = 5;

// ─── Service ──────────────────────────────────────────────────────────────────

@Injectable()
export class DetectionService {
  private readonly logger = new Logger(DetectionService.name);

  constructor(@Inject(DATABASE_TOKEN) private db: DrizzleDB) {}

  /**
   * Main entry point: scan a user's transaction history, detect recurring
   * patterns, identify cancellations, and persist results.
   */
  async detectForUser(userId: string): Promise<DetectedSubscription[]> {
    const userTransactions = await this.db
      .select({
        name: schema.transactions.name,
        merchantName: schema.transactions.merchantName,
        amount: schema.transactions.amount,
        date: schema.transactions.date,
        accountId: schema.transactions.accountId,
        categoryId: schema.transactions.categoryId,
      })
      .from(schema.transactions)
      .where(and(eq(schema.transactions.userId, userId), eq(schema.transactions.pending, false)))
      .orderBy(desc(schema.transactions.date));

    if (userTransactions.length === 0) {
      return [];
    }

    const result = this.analyzeTransactions(userTransactions);

    await this.upsertDetected(userId, result.active);

    this.logger.log(
      `Detected ${result.active.length} active and ${result.cancelled.length} cancelled recurring transactions for user ${userId}`,
    );

    return result.active;
  }

  /**
   * Full detection including cancelled subscriptions.
   */
  async detectFullForUser(userId: string): Promise<DetectionResult> {
    const userTransactions = await this.db
      .select({
        name: schema.transactions.name,
        merchantName: schema.transactions.merchantName,
        amount: schema.transactions.amount,
        date: schema.transactions.date,
        accountId: schema.transactions.accountId,
        categoryId: schema.transactions.categoryId,
      })
      .from(schema.transactions)
      .where(and(eq(schema.transactions.userId, userId), eq(schema.transactions.pending, false)))
      .orderBy(desc(schema.transactions.date));

    if (userTransactions.length === 0) {
      return { active: [], cancelled: [], totalMonthlyEstimate: 0, totalAnnualEstimate: 0 };
    }

    const result = this.analyzeTransactions(userTransactions);

    await this.upsertDetected(userId, result.active);

    this.logger.log(
      `Detected ${result.active.length} active and ${result.cancelled.length} cancelled recurring transactions for user ${userId}`,
    );

    return result;
  }

  /**
   * Pure analysis function -- no database access.
   * This is the core algorithm, fully testable without mocks.
   */
  analyzeTransactions(transactions: TransactionRecord[], referenceDate?: Date): DetectionResult {
    const now = referenceDate ?? new Date();
    const groups = this.groupByNormalizedMerchant(transactions);
    const active: DetectedSubscription[] = [];
    const cancelled: CancelledSubscription[] = [];

    for (const group of groups) {
      if (group.transactions.length < 2) {
        continue;
      }

      // Filter out refunds (positive amounts in bank-negative-is-charge convention,
      // or negative amounts if charges are positive). We take the majority sign direction.
      const charges = this.filterRefunds(group.transactions);
      if (charges.length < 2) {
        continue;
      }

      // Cluster amounts to handle variable bills and distinguish
      // multiple subscription tiers from the same merchant.
      const clusters = this.clusterAmounts(charges);

      for (const cluster of clusters) {
        if (cluster.transactions.length < 2) {
          continue;
        }

        const result = this.analyzeCluster(group, cluster, now);
        if (!result) {
          continue;
        }

        if (result.type === 'active') {
          active.push(result.subscription);
        } else {
          cancelled.push(result.cancellation);
        }
      }
    }

    // Sort active by confidence descending
    active.sort((a, b) => b.confidenceScore - a.confidenceScore);

    // Calculate totals
    const totalAnnualEstimate = active.reduce((sum, s) => sum + s.annualCostProjection, 0);
    const totalMonthlyEstimate = Math.round((totalAnnualEstimate / 12) * 100) / 100;

    return {
      active,
      cancelled,
      totalMonthlyEstimate,
      totalAnnualEstimate: Math.round(totalAnnualEstimate * 100) / 100,
    };
  }

  /**
   * Detect potential duplicate subscriptions across different accounts.
   */
  async detectDuplicates(userId: string): Promise<DuplicateGroup[]> {
    const subscriptions = await this.db
      .select({
        id: schema.recurringTransactions.id,
        name: schema.recurringTransactions.name,
        merchantName: schema.recurringTransactions.merchantName,
        accountId: schema.recurringTransactions.accountId,
        estimatedAmount: schema.recurringTransactions.estimatedAmount,
        frequency: schema.recurringTransactions.frequency,
      })
      .from(schema.recurringTransactions)
      .where(
        and(
          eq(schema.recurringTransactions.userId, userId),
          eq(schema.recurringTransactions.isActive, true),
        ),
      );

    const serviceMap = new Map<string, DuplicateGroup['subscriptions']>();

    for (const sub of subscriptions) {
      const normalizedName = this.normalizeServiceName(sub.merchantName ?? sub.name);

      if (!serviceMap.has(normalizedName)) {
        serviceMap.set(normalizedName, []);
      }
      serviceMap.get(normalizedName)!.push({
        merchantName: sub.merchantName ?? sub.name,
        accountId: sub.accountId,
        estimatedAmount: sub.estimatedAmount,
        frequency: sub.frequency,
      });
    }

    const duplicates: DuplicateGroup[] = [];
    for (const [normalizedName, subs] of serviceMap.entries()) {
      if (subs.length > 1) {
        duplicates.push({ normalizedName, subscriptions: subs });
      }
    }

    return duplicates;
  }

  // ─── Merchant Name Normalization ──────────────────────────────────────────

  /** Normalize a raw merchant name for grouping purposes. */
  normalizeMerchantName(raw: string): string {
    return normalizeMerchantName(raw);
  }

  /** Normalize a merchant name to a known service identifier, for duplicate detection. */
  normalizeServiceName(merchantName: string): string {
    return normalizeServiceName(merchantName);
  }

  assignCategory(merchantName: string): SubscriptionCategory {
    return assignSubscriptionCategory(merchantName);
  }

  // ─── Trial Detection ──────────────────────────────────────────────────────

  /**
   * Detect if a subscription might be a trial.
   * A trial is indicated by:
   * - Very few charges (1-2)
   * - First charge is recent (within TRIAL_MAX_DAYS)
   * - OR first charge was $0 / very low and subsequent charges are higher
   */
  detectTrial(
    sortedTransactions: { date: string; amount: number }[],
    referenceDate?: Date,
  ): boolean {
    const [firstTransaction, secondTransaction] = sortedTransactions;
    if (!firstTransaction) {
      return false;
    }

    const now = referenceDate ?? new Date();

    // Check for $0 or very cheap introductory charge followed by normal charges
    const firstAmount = Math.abs(firstTransaction.amount);
    if (secondTransaction) {
      const secondAmount = Math.abs(secondTransaction.amount);
      if (firstAmount < 1.0 && secondAmount >= 1.0) {
        return true;
      }
      // Significant discount on first charge (e.g., first month $1.99, then $14.99)
      if (secondAmount > 0 && firstAmount < secondAmount * 0.3) {
        return true;
      }
    }

    // Few charges and recent start
    if (sortedTransactions.length > TRIAL_MAX_TRANSACTIONS) {
      return false;
    }

    const firstChargeDate = this.parseTransactionDate(firstTransaction.date);
    const daysSinceFirst = Math.round(
      (now.getTime() - firstChargeDate.getTime()) / (1000 * 60 * 60 * 24),
    );

    return daysSinceFirst <= TRIAL_MAX_DAYS;
  }

  // ─── Price Change Detection ───────────────────────────────────────────────

  /**
   * Detect price changes by comparing the most recent charge(s)
   * to the historical baseline (excluding recent charges).
   * Uses a windowed approach to avoid false positives from outliers.
   */
  detectPriceChange(
    sortedTransactions: { date: string; amount: number }[],
  ): PriceChangeInfo | null {
    if (sortedTransactions.length < 3) {
      return null;
    }

    const amounts = sortedTransactions.map((t) => Math.abs(t.amount));

    // Use the last 1-2 charges as "current" and everything before as "previous"
    const recentWindow = amounts.length >= 6 ? 2 : 1;
    const recentAmounts = amounts.slice(-recentWindow);
    const previousAmounts = amounts.slice(0, -recentWindow);

    if (previousAmounts.length === 0) {
      return null;
    }

    const recentMean = recentAmounts.reduce((s, a) => s + a, 0) / recentAmounts.length;
    const previousMedian = this.median(previousAmounts);

    if (previousMedian === 0) {
      return null;
    }

    const changePercent = ((recentMean - previousMedian) / previousMedian) * 100;

    if (Math.abs(changePercent) > PRICE_CHANGE_THRESHOLD_PERCENT) {
      return {
        previousAmount: Math.round(previousMedian * 100) / 100,
        currentAmount: Math.round(recentMean * 100) / 100,
        changePercent: Math.round(changePercent * 100) / 100,
        direction: changePercent > 0 ? 'increase' : 'decrease',
      };
    }

    return null;
  }

  // ─── Cancellation Detection ───────────────────────────────────────────────

  /**
   * Determine if a recurring charge has stopped (been cancelled).
   * Returns true if more than CANCELLATION_MISSED_CYCLES expected intervals
   * have passed since the last charge.
   */
  detectCancellation(lastChargeDate: Date, frequencyDays: number, referenceDate?: Date): boolean {
    const now = referenceDate ?? new Date();
    const daysSinceLastCharge = Math.round(
      (now.getTime() - lastChargeDate.getTime()) / (1000 * 60 * 60 * 24),
    );

    return daysSinceLastCharge > frequencyDays * CANCELLATION_MISSED_CYCLES;
  }

  // ─── Statistical Helpers (public for testing) ─────────────────────────────

  median(values: number[]): number {
    if (values.length === 0) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);

    if (sorted.length % 2 === 0) {
      return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
    }
    return sorted[mid] ?? 0;
  }

  standardDeviation(values: number[]): number {
    if (values.length === 0) return 0;
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    const squaredDiffs = values.map((v) => (v - mean) ** 2);
    const avgSquaredDiff = squaredDiffs.reduce((sum, v) => sum + v, 0) / values.length;
    return Math.sqrt(avgSquaredDiff);
  }

  /**
   * Interquartile range -- used for robust outlier detection.
   */
  iqr(values: number[]): { q1: number; q3: number; iqr: number } {
    const sorted = values.slice().sort((a, b) => a - b);
    const n = sorted.length;
    const q1 = sorted[Math.floor(n * 0.25)] ?? 0;
    const q3 = sorted[Math.floor(n * 0.75)] ?? 0;
    return { q1, q3, iqr: q3 - q1 };
  }

  /**
   * Confidence scoring based on multiple factors:
   * - Amount consistency (0-35 points)
   * - Interval regularity (0-35 points)
   * - Number of occurrences (0-20 points)
   * - Merchant name recognition (0-10 points)
   */
  calculateConfidence(
    sorted: { date: string; amount: number }[],
    intervals: number[],
    frequency: string,
    meanAmount: number,
    stdDev: number,
    merchantName: string,
  ): { confidence: ConfidenceLevel; score: number } {
    let score = 0;

    // ── Amount consistency: 0-35 points ─────────────────────────────────
    const cv = meanAmount > 0 ? stdDev / meanAmount : 1;
    if (cv === 0) {
      score += 35;
    } else if (cv < 0.02) {
      score += 32;
    } else if (cv < FIXED_PRICE_CV_THRESHOLD) {
      score += 28;
    } else if (cv < 0.1) {
      score += 22;
    } else if (cv < 0.2) {
      score += 15;
    } else {
      score += 8;
    }

    // ── Interval regularity: 0-35 points ────────────────────────────────
    const expectedInterval = frequencyDays(frequency);
    if (intervals.length > 0) {
      const intervalDeviations = intervals.map((i) => Math.abs(i - expectedInterval));
      const medianDeviation = this.median(intervalDeviations);

      if (medianDeviation <= 1) {
        score += 35;
      } else if (medianDeviation <= 3) {
        score += 30;
      } else if (medianDeviation <= 5) {
        score += 22;
      } else if (medianDeviation <= 8) {
        score += 15;
      } else {
        score += 8;
      }
    }

    // ── Number of occurrences: 0-20 points ──────────────────────────────
    const txCount = sorted.length;
    if (txCount >= 12) {
      score += 20;
    } else if (txCount >= 6) {
      score += 17;
    } else if (txCount >= 4) {
      score += 13;
    } else if (txCount >= 3) {
      score += 9;
    } else {
      score += 4;
    }

    // ── Merchant name recognition: 0-10 points ─────────────────────────
    const category = this.assignCategory(merchantName);
    if (category !== 'other') {
      score += 10;
    } else {
      // Check if it's a known service
      const normalized = this.normalizeMerchantName(merchantName);
      if (isKnownServiceAlias(normalized)) {
        score += 7;
      } else {
        score += 0;
      }
    }

    let confidence: ConfidenceLevel;
    if (score >= 75) {
      confidence = 'high';
    } else if (score >= 50) {
      confidence = 'medium';
    } else {
      confidence = 'low';
    }

    return { confidence, score };
  }

  // ─── Private: Grouping ────────────────────────────────────────────────────

  private groupByNormalizedMerchant(transactions: TransactionRecord[]): MerchantGroup[] {
    const map = new Map<string, MerchantGroup>();

    for (const tx of transactions) {
      const rawName = tx.merchantName ?? tx.name;
      const normalizedKey = this.normalizeMerchantName(rawName);

      if (!map.has(normalizedKey)) {
        map.set(normalizedKey, {
          merchantName: rawName,
          normalizedName: normalizedKey,
          name: tx.name,
          accountId: tx.accountId,
          categoryId: tx.categoryId,
          transactions: [],
        });
      }

      map.get(normalizedKey)!.transactions.push({
        date: tx.date,
        amount: tx.amount,
      });
    }

    return Array.from(map.values());
  }

  // ─── Private: Refund filtering ────────────────────────────────────────────

  /**
   * Filter out refunds from a set of transactions.
   * Determines the dominant sign direction and removes transactions
   * in the opposite direction (those are likely refunds).
   */
  private filterRefunds(
    transactions: { date: string; amount: number }[],
  ): { date: string; amount: number }[] {
    if (transactions.length === 0) return [];

    // Determine dominant sign
    const positiveCount = transactions.filter((t) => t.amount > 0).length;
    const negativeCount = transactions.filter((t) => t.amount < 0).length;

    if (positiveCount === 0 && negativeCount === 0) return [];

    // If all same sign, return all
    if (positiveCount === 0 || negativeCount === 0) {
      return transactions;
    }

    // The dominant sign is the direction of charges
    const dominantIsPositive = positiveCount >= negativeCount;

    return transactions.filter((t) => (dominantIsPositive ? t.amount > 0 : t.amount < 0));
  }

  // ─── Private: Amount Clustering ───────────────────────────────────────────

  /**
   * Group transactions by similar amounts using single-linkage clustering.
   * This handles:
   * - Variable bills (utility, phone) where amounts fluctuate within ~5%
   * - Multiple subscription tiers from same merchant (individual vs family plan)
   * - Price changes over time
   */
  clusterAmounts(transactions: { date: string; amount: number }[]): AmountCluster[] {
    const [first, ...rest] = transactions
      .slice()
      .sort((a, b) => Math.abs(a.amount) - Math.abs(b.amount));
    if (!first) return [];

    const clusters: AmountCluster[] = [];
    let currentCluster: AmountCluster = {
      centroid: Math.abs(first.amount),
      amounts: [Math.abs(first.amount)],
      transactions: [first],
    };

    for (const transaction of rest) {
      const amount = Math.abs(transaction.amount);
      const tolerance = currentCluster.centroid * AMOUNT_CLUSTER_TOLERANCE;
      const maxTolerance = Math.max(tolerance, 0.5); // Minimum $0.50 tolerance

      if (Math.abs(amount - currentCluster.centroid) <= maxTolerance) {
        currentCluster.amounts.push(amount);
        currentCluster.transactions.push(transaction);
        // Update centroid
        currentCluster.centroid =
          currentCluster.amounts.reduce((s, a) => s + a, 0) / currentCluster.amounts.length;
      } else {
        clusters.push(currentCluster);
        currentCluster = {
          centroid: amount,
          amounts: [amount],
          transactions: [transaction],
        };
      }
    }
    clusters.push(currentCluster);

    return clusters;
  }

  // ─── Private: Core Analysis ───────────────────────────────────────────────

  private analyzeCluster(
    group: MerchantGroup,
    cluster: AmountCluster,
    referenceDate: Date,
  ):
    | { type: 'active'; subscription: DetectedSubscription }
    | { type: 'cancelled'; cancellation: CancelledSubscription }
    | null {
    const sorted = cluster.transactions
      .slice()
      .sort(
        (a, b) =>
          this.parseTransactionDate(a.date).getTime() - this.parseTransactionDate(b.date).getTime(),
      );
    const firstTransaction = sorted[0];
    const lastTransaction = sorted.at(-1);
    if (!firstTransaction || !lastTransaction) {
      return null;
    }

    // Calculate intervals between consecutive transactions (in days)
    const intervals: number[] = [];
    for (const [i, transaction] of sorted.entries()) {
      const previous = sorted[i - 1];
      if (!previous) continue;
      const prev = this.parseTransactionDate(previous.date).getTime();
      const curr = this.parseTransactionDate(transaction.date).getTime();
      const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
      if (diffDays > 0) {
        intervals.push(diffDays);
      }
    }

    if (intervals.length === 0) {
      return null;
    }

    // Remove outlier intervals using IQR method (if enough data points)
    const cleanedIntervals = this.removeIntervalOutliers(intervals);
    if (cleanedIntervals.length === 0) {
      return null;
    }

    const medianInterval = this.median(cleanedIntervals);
    const frequency = frequencyForInterval(medianInterval);

    if (!frequency) {
      return null;
    }

    const cycleDays = frequencyDays(frequency);

    // Check amount consistency
    const amounts = sorted.map((t) => Math.abs(t.amount));
    const meanAmount = amounts.reduce((sum, a) => sum + a, 0) / amounts.length;
    const stdDev = this.standardDeviation(amounts);
    const cv = meanAmount > 0 ? stdDev / meanAmount : 1;

    if (cv >= MAX_CV_FOR_VARIABLE_BILLS) {
      return null;
    }

    // Check for cancellation
    const lastChargeDate = this.parseTransactionDate(lastTransaction.date);
    const isCancelled = this.detectCancellation(lastChargeDate, cycleDays, referenceDate);

    if (isCancelled) {
      const daysSinceLastCharge = Math.round(
        (referenceDate.getTime() - lastChargeDate.getTime()) / (1000 * 60 * 60 * 24),
      );
      const totalSpent = amounts.reduce((s, a) => s + a, 0);

      return {
        type: 'cancelled',
        cancellation: {
          merchantName: group.merchantName,
          normalizedMerchantName: group.normalizedName,
          lastAmount: Math.round(Math.abs(lastTransaction.amount) * 100) / 100,
          lastChargeDate: lastTransaction.date,
          frequency,
          daysSinceLastCharge,
          missedCycles: Math.floor(daysSinceLastCharge / cycleDays),
          totalSpent: Math.round(totalSpent * 100) / 100,
        },
      };
    }

    // Calculate confidence
    const { confidence, score } = this.calculateConfidence(
      sorted,
      cleanedIntervals,
      frequency,
      meanAmount,
      stdDev,
      group.merchantName,
    );

    // Determine category
    const { subscriptionCategory: category, userCategory } = lookupMerchant(group.merchantName);

    // Detect trial
    const isTrial = this.detectTrial(sorted, referenceDate);

    // Detect price change
    const priceChange = this.detectPriceChange(sorted);

    // Use the most recent amount as the estimated amount (not mean)
    // to account for price changes
    const currentAmount = priceChange
      ? priceChange.currentAmount
      : Math.round(meanAmount * 100) / 100;

    // Calculate next expected date
    const nextDate = addOneCycle(lastChargeDate, frequency);

    // Annual cost projection
    const annualCostProjection =
      Math.round(currentAmount * annualMultiplier(frequency) * 100) / 100;

    return {
      type: 'active',
      subscription: {
        merchantName: group.merchantName,
        normalizedMerchantName: group.normalizedName,
        name: group.name,
        estimatedAmount: currentAmount,
        frequency,
        nextExpectedDate: this.formatDateOnly(nextDate),
        accountId: group.accountId,
        categoryId: group.categoryId,
        confidence,
        confidenceScore: score,
        category,
        userCategory,
        isTrial,
        isCancelled: false,
        priceChange,
        annualCostProjection,
        occurrenceCount: sorted.length,
        firstSeenDate: firstTransaction.date,
        lastSeenDate: lastTransaction.date,
        amountHistory: amounts,
      },
    };
  }

  // ─── Private: Interval Analysis ───────────────────────────────────────────

  /**
   * Remove outlier intervals using IQR method.
   * This handles skipped months, vacations, etc.
   */
  private removeIntervalOutliers(intervals: number[]): number[] {
    if (intervals.length <= 2) {
      return intervals;
    }

    const { q1, q3, iqr: iqrValue } = this.iqr(intervals);
    const lowerBound = q1 - 1.5 * iqrValue;
    const upperBound = q3 + 1.5 * iqrValue;

    const cleaned = intervals.filter((i) => i >= lowerBound && i <= upperBound);

    // If we removed everything, fall back to original
    return cleaned.length > 0 ? cleaned : intervals;
  }

  private parseTransactionDate(value: string): Date {
    if (DATE_ONLY_PATTERN.test(value)) {
      const [year = NaN, month = NaN, day = NaN] = value.split('-').map(Number);
      return new Date(Date.UTC(year, month - 1, day));
    }

    return new Date(value);
  }

  private formatDateOnly(value: Date): string {
    return value.toISOString().slice(0, 10);
  }

  // ─── Private: Persistence ─────────────────────────────────────────────────

  private async upsertDetected(userId: string, detected: DetectedSubscription[]): Promise<void> {
    for (const sub of detected) {
      const merchantKey = sub.normalizedMerchantName;

      const existing = await this.db
        .select({ id: schema.recurringTransactions.id })
        .from(schema.recurringTransactions)
        .where(
          and(
            eq(schema.recurringTransactions.userId, userId),
            eq(schema.recurringTransactions.merchantName, merchantKey),
          ),
        )
        .limit(1);

      const [existingRow] = existing;
      if (existingRow) {
        await this.db
          .update(schema.recurringTransactions)
          .set({
            estimatedAmount: sub.estimatedAmount,
            frequency: sub.frequency,
            nextExpectedDate: sub.nextExpectedDate,
            updatedAt: new Date(),
          })
          .where(eq(schema.recurringTransactions.id, existingRow.id));
      } else {
        await this.db.insert(schema.recurringTransactions).values({
          userId,
          accountId: sub.accountId,
          categoryId: sub.categoryId,
          name: sub.name,
          merchantName: merchantKey,
          estimatedAmount: sub.estimatedAmount,
          frequency: sub.frequency,
          nextExpectedDate: sub.nextExpectedDate,
          isActive: true,
          isConfirmed: false,
        });
      }
    }
  }
}
