import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  Pressable,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import { getNetWorth, listAccounts } from '../../src/api/accounts';
import { listTransactions } from '../../src/api/transactions';
import { listBudgets, getBudgetSummary } from '../../src/api/budgets';
import client from '../../src/api/client';
import { useAuthStore } from '../../src/stores/auth';
import type {
  NetWorth,
  Account,
  Transaction,
  Budget,
  BudgetSummary,
  HealthScore,
  CategorySpending,
} from '../../src/types';
import AccountCard from '../../src/components/AccountCard';
import TransactionItem from '../../src/components/TransactionItem';
import HealthScoreCircle from '../../src/components/HealthScoreCircle';
import SpendingChart from '../../src/components/SpendingChart';
import { formatCurrency, formatCurrencyCompact } from '../../src/utils/format';
import {
  useColors,
  fontSize,
  font,
  borderRadius,
  spacing,
  makeStyles,
} from '../../src/utils/theme';

export default function DashboardScreen() {
  const styles = useStyles();
  const colors = useColors();
  const router = useRouter();
  const { isAuthenticated } = useAuthStore();
  const webUrl = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, '') ?? null;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Data
  const [netWorth, setNetWorth] = useState<NetWorth | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [budgetSummary, setBudgetSummary] = useState<BudgetSummary | null>(null);
  const [healthScore, setHealthScore] = useState<HealthScore | null>(null);
  const [monthlySpending, setMonthlySpending] = useState(0);
  const [categorySpending, setCategorySpending] = useState<CategorySpending[]>([]);

  async function openUrl(url: string, title: string) {
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert(title, 'Unable to open that link on this device.');
        return;
      }

      await Linking.openURL(url);
    } catch {
      Alert.alert(title, 'Unable to open that link right now.');
    }
  }

  function handleOpenAccounts() {
    if (!webUrl) {
      Alert.alert('Link Accounts', 'Set EXPO_PUBLIC_WEB_URL to open account linking from mobile.');
      return;
    }

    void openUrl(`${webUrl}/accounts`, 'Link Accounts');
  }

  const fetchData = useCallback(async () => {
    if (!isAuthenticated) {
      setNetWorth(null);
      setAccounts([]);
      setRecentTransactions([]);
      setBudgets([]);
      setBudgetSummary(null);
      setHealthScore(null);
      setMonthlySpending(0);
      setCategorySpending([]);
      return;
    }

    try {
      const [nw, accts, txResult, budgetList, summary] = await Promise.all([
        getNetWorth().catch(() => null),
        listAccounts().catch(() => []),
        listTransactions({ limit: 5 }).catch(() => ({
          data: [],
          meta: { page: 1, limit: 5, total: 0, totalPages: 0 },
        })),
        listBudgets().catch(() => []),
        getBudgetSummary().catch(() => null),
      ]);

      setNetWorth(nw);
      setAccounts(accts);
      setRecentTransactions(txResult.data);
      setBudgets(budgetList);
      setBudgetSummary(summary);

      // Fetch health score separately (optional endpoint)
      try {
        const { data: score } = await client.get<HealthScore>('/financial-health/score');
        setHealthScore(score);
      } catch {
        // Health score not available
      }

      // Calculate monthly spending from budget summary or default
      if (summary) {
        setMonthlySpending(summary.totalSpent);
      }

      // Build category spending from budgets for the spending chart
      if (budgetList.length > 0) {
        const spending: CategorySpending[] = budgetList
          .filter((b) => b.spent > 0)
          .sort((a, b) => b.spent - a.spent)
          .slice(0, 8)
          .map((b) => {
            const totalSpent = budgetList.reduce((sum, bgt) => sum + bgt.spent, 0);
            return {
              categoryId: b.categoryId,
              categoryName: b.categoryName ?? 'Other',
              categoryColor: b.categoryColor ?? '',
              amount: b.spent,
              percentage: totalSpent > 0 ? (b.spent / totalSpent) * 100 : 0,
            };
          });
        setCategorySpending(spending);
      } else {
        setCategorySpending([]);
      }
    } catch {
      // Silently handle errors on dashboard
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    fetchData().finally(() => setLoading(false));
  }, [fetchData, isAuthenticated]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const hasData =
    (netWorth?.accountCount ?? 0) > 0 || recentTransactions.length > 0 || budgets.length > 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      {/* ── Summary Cards ──────────────────────────────────────────────── */}

      {/* Net Worth Hero */}
      <View style={styles.netWorthCard}>
        <Text style={styles.netWorthLabel}>Net Worth</Text>
        <Text
          style={[styles.netWorthValue, (netWorth?.netWorth ?? 0) < 0 && styles.netWorthNegative]}
        >
          {formatCurrency(netWorth?.netWorth ?? 0)}
        </Text>
        <View style={styles.netWorthMeta}>
          <Text style={styles.netWorthMetaText}>
            {netWorth?.accountCount ?? 0} account
            {(netWorth?.accountCount ?? 0) !== 1 ? 's' : ''}
          </Text>
          {(netWorth?.assets ?? 0) > 0 && (
            <Text style={styles.netWorthAssetsText}>
              {formatCurrency(netWorth?.assets ?? 0)} assets
            </Text>
          )}
        </View>
      </View>

      {/* Spending + Budget Row */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Monthly Spending</Text>
          <Text style={styles.summaryValue}>{formatCurrencyCompact(monthlySpending)}</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Budget Remaining</Text>
          {budgetSummary ? (
            <>
              <Text
                style={[
                  styles.summaryValue,
                  {
                    color: budgetSummary.totalRemaining >= 0 ? colors.primary : colors.destructive,
                  },
                ]}
              >
                {formatCurrencyCompact(budgetSummary.totalRemaining)}
              </Text>
              <View style={styles.miniProgressTrack}>
                <View
                  style={[
                    styles.miniProgressFill,
                    {
                      width: `${Math.min(budgetSummary.percentUsed, 100)}%`,
                      backgroundColor:
                        budgetSummary.percentUsed >= 100
                          ? colors.destructive
                          : budgetSummary.percentUsed >= 80
                            ? colors.warning
                            : colors.primary,
                    },
                  ]}
                />
              </View>
              <Text style={styles.miniProgressLabel}>
                {budgetSummary.percentUsed.toFixed(0)}% of{' '}
                {formatCurrencyCompact(budgetSummary.totalBudgeted)}
              </Text>
            </>
          ) : (
            <Text style={styles.summaryValueMuted}>--</Text>
          )}
        </View>
      </View>

      {/* ── Spending by Category ──────────────────────────────────────── */}
      {categorySpending.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Spending by Category</Text>
          <View style={styles.chartCard}>
            <SpendingChart data={categorySpending} height={200} />
          </View>
        </View>
      )}

      {/* ── Health Score ────────────────────────────────────────────────── */}
      {healthScore && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Financial Health</Text>
          <View style={styles.healthCard}>
            <HealthScoreCircle score={healthScore.overallScore} size={120} />
          </View>
        </View>
      )}

      {/* ── Budget Progress ────────────────────────────────────────────── */}
      {budgets.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Budget Progress</Text>
            <Pressable onPress={() => router.push('/(tabs)/budgets')}>
              <Text style={styles.sectionLink}>See All</Text>
            </Pressable>
          </View>
          <View style={styles.budgetProgressList}>
            {budgets.slice(0, 3).map((budget) => {
              const pct = Math.min(budget.percentUsed, 100);
              const barColor =
                budget.percentUsed >= 100
                  ? colors.destructive
                  : budget.percentUsed >= 80
                    ? colors.warning
                    : colors.primary;
              return (
                <View key={budget.id} style={styles.budgetProgressItem}>
                  <View style={styles.budgetProgressHeader}>
                    <Text style={styles.budgetProgressName}>
                      {budget.categoryName ?? 'Unknown'}
                    </Text>
                    <Text style={styles.budgetProgressAmount}>
                      {formatCurrencyCompact(budget.spent)} / {formatCurrencyCompact(budget.amount)}
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${pct}%`,
                          backgroundColor: barColor,
                        },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* ── Account Balances ───────────────────────────────────────────── */}
      {accounts.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Accounts</Text>
          <View style={styles.accountList}>
            {accounts
              .filter((a) => !a.isHidden)
              .slice(0, 4)
              .map((account, i) => (
                <View key={account.id} style={i > 0 && styles.rowDivider}>
                  <AccountCard account={account} />
                </View>
              ))}
          </View>
        </View>
      )}

      {/* ── Recent Transactions ────────────────────────────────────────── */}
      {recentTransactions.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Transactions</Text>
            <Pressable onPress={() => router.push('/(tabs)/transactions')}>
              <Text style={styles.sectionLink}>See All</Text>
            </Pressable>
          </View>
          <View style={styles.transactionList}>
            {recentTransactions.map((tx, i) => (
              <View key={tx.id} style={i > 0 && styles.rowDivider}>
                <TransactionItem transaction={tx} />
              </View>
            ))}
          </View>
        </View>
      )}

      {/* ── Empty State ────────────────────────────────────────────────── */}
      {!hasData && (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>Welcome to Finance Owl</Text>
          <Text style={styles.emptySubtitle}>
            Get started by linking your bank accounts. We will automatically track your spending,
            net worth, and budget progress.
          </Text>
          <View style={styles.emptyActionRow}>
            <Pressable
              style={({ pressed }) => [
                styles.emptyPrimaryButton,
                pressed && styles.emptyPrimaryButtonPressed,
              ]}
              onPress={handleOpenAccounts}
            >
              <Text style={styles.emptyPrimaryButtonText}>Link Accounts on Web</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.emptySecondaryButton,
                pressed && styles.emptySecondaryButtonPressed,
              ]}
              onPress={() => router.push('/(tabs)/budgets')}
            >
              <Text style={styles.emptySecondaryButtonText}>Create a Budget</Text>
            </Pressable>
          </View>
          <Text style={styles.emptyFootnote}>
            Account linking is handled in the web app for now.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing['4xl'],
    gap: spacing['3xl'],
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },

  // Net Worth
  netWorthCard: {
    backgroundColor: colors.card,
    borderRadius: borderRadius['2xl'],
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing['2xl'],
  },
  netWorthLabel: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
  },
  netWorthValue: {
    fontSize: fontSize['4xl'],
    ...font.display,
    color: colors.foreground,
    marginTop: spacing.sm,
    fontVariant: ['tabular-nums'],
  },
  netWorthNegative: {
    color: colors.destructive,
  },
  netWorthMeta: {
    flexDirection: 'row',
    gap: spacing.lg,
    marginTop: spacing.sm,
  },
  netWorthMetaText: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
  },
  netWorthAssetsText: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
  },

  // Summary row
  summaryRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  summaryLabel: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
  },
  summaryValue: {
    fontSize: fontSize.xl,
    ...font.display,
    color: colors.foreground,
    marginTop: spacing.xs,
    fontVariant: ['tabular-nums'],
  },
  summaryValueMuted: {
    fontSize: fontSize.xl,
    ...font.display,
    color: colors.subtleForeground,
    marginTop: spacing.xs,
  },
  miniProgressTrack: {
    height: 5,
    backgroundColor: colors.border,
    borderRadius: borderRadius.full,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  miniProgressFill: {
    height: '100%',
    borderRadius: borderRadius.full,
  },
  miniProgressLabel: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.subtleForeground,
    marginTop: 3,
  },

  // Sections
  section: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: fontSize.xl,
    ...font.display,
    color: colors.foreground,
  },
  sectionLink: {
    fontSize: fontSize.sm,
    ...font.medium,
    color: colors.primary,
  },

  // Chart
  chartCard: {
    backgroundColor: colors.card,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
  },

  // Health
  healthCard: {
    backgroundColor: colors.card,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing['2xl'],
    alignItems: 'center',
  },

  // Budget progress
  budgetProgressList: {
    backgroundColor: colors.card,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  budgetProgressItem: {
    gap: spacing.sm,
  },
  budgetProgressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  budgetProgressName: {
    fontSize: fontSize.sm,
    ...font.medium,
    color: colors.foreground,
  },
  budgetProgressAmount: {
    fontSize: fontSize.xs,
    ...font.mono,
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    backgroundColor: colors.border + '99',
    borderRadius: borderRadius.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: borderRadius.full,
  },

  // Account list
  accountList: {
    backgroundColor: colors.card,
    borderRadius: borderRadius['2xl'],
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },

  // Transaction list
  transactionList: {
    backgroundColor: colors.card,
    borderRadius: borderRadius['2xl'],
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
  },

  // Empty state
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing['5xl'],
    paddingHorizontal: spacing['2xl'],
  },
  emptyTitle: {
    fontSize: fontSize.xl,
    ...font.display,
    color: colors.foreground,
  },
  emptySubtitle: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.mutedForeground,
    textAlign: 'center',
    marginTop: spacing.sm,
    lineHeight: 20,
    maxWidth: 320,
  },
  emptyActionRow: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  emptyPrimaryButton: {
    backgroundColor: colors.primary,
    borderRadius: borderRadius.xl,
    paddingVertical: spacing.md,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  emptyPrimaryButtonPressed: {
    opacity: 0.85,
  },
  emptyPrimaryButtonText: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.onPrimary,
  },
  emptySecondaryButton: {
    backgroundColor: colors.card,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  emptySecondaryButtonPressed: {
    backgroundColor: colors.muted,
  },
  emptySecondaryButtonText: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.foreground,
  },
  emptyFootnote: {
    fontSize: fontSize.xs,
    ...font.regular,
    color: colors.subtleForeground,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: spacing.md,
    maxWidth: 280,
  },
}));
