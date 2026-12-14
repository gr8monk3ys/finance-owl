import React from 'react';
import { View, Text, Pressable } from 'react-native';
import type { Budget } from '../types';
import { formatCurrency } from '../utils/format';
import { useColors, fontSize, font, borderRadius, spacing, makeStyles } from '../utils/theme';
import type { Palette } from '../utils/theme';

interface BudgetCardProps {
  budget: Budget;
  onPress?: (budget: Budget) => void;
}

function getProgressColor(percentUsed: number, colors: Palette): string {
  if (percentUsed >= 100) return colors.destructive;
  if (percentUsed >= 80) return colors.warning;
  return colors.primary;
}

function getStatusLabel(percentUsed: number, colors: Palette): { label: string; color: string } {
  if (percentUsed >= 100) return { label: 'Over Budget', color: colors.destructive };
  if (percentUsed >= 80) return { label: 'Near Limit', color: colors.warning };
  if (percentUsed >= 50) return { label: 'On Track', color: colors.primary };
  return { label: 'Under Budget', color: colors.primary };
}

function getCategoryInitial(name: string | null): string {
  if (!name) return '?';
  return name.charAt(0).toUpperCase();
}

export default function BudgetCard({ budget, onPress }: BudgetCardProps) {
  const styles = useStyles();
  const colors = useColors();
  const progressWidth = Math.min(budget.percentUsed, 100);
  const progressColor = getProgressColor(budget.percentUsed, colors);
  const status = getStatusLabel(budget.percentUsed, colors);

  return (
    <Pressable
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      onPress={() => onPress?.(budget)}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.icon,
              {
                backgroundColor: (budget.categoryColor ?? colors.subtleForeground) + '25',
              },
            ]}
          >
            <Text
              style={[styles.iconText, { color: budget.categoryColor ?? colors.subtleForeground }]}
            >
              {getCategoryInitial(budget.categoryName)}
            </Text>
          </View>
          <View>
            <View style={styles.nameRow}>
              <Text style={styles.name}>{budget.categoryName ?? 'Unknown Category'}</Text>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: status.color + '18', borderColor: status.color + '30' },
                ]}
              >
                <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
              </View>
            </View>
            <Text style={styles.period}>{budget.period}</Text>
          </View>
        </View>
      </View>

      {/* Amounts */}
      <View style={styles.amountRow}>
        <View style={styles.spentRow}>
          <Text style={styles.spentAmount}>{formatCurrency(budget.spent)}</Text>
          <Text style={styles.spentOf}> of {formatCurrency(budget.amount)}</Text>
        </View>
        <Text
          style={[
            styles.remaining,
            { color: budget.remaining >= 0 ? colors.primary : colors.destructive },
          ]}
        >
          {budget.remaining >= 0
            ? `${formatCurrency(budget.remaining)} left`
            : `${formatCurrency(Math.abs(budget.remaining))} over`}
        </Text>
      </View>

      {/* Progress bar */}
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${progressWidth}%`,
              backgroundColor: progressColor,
            },
          ]}
        />
      </View>

      {/* Footer */}
      <View style={styles.footer}>
        <Text style={[styles.percentText, { color: progressColor }]}>
          {budget.percentUsed.toFixed(0)}% used
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  container: {
    backgroundColor: colors.card,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  pressed: {
    backgroundColor: colors.muted,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: borderRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: fontSize.sm,
    ...font.bold,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  name: {
    fontSize: fontSize.base,
    ...font.semibold,
    color: colors.foreground,
  },
  statusBadge: {
    borderRadius: borderRadius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
  },
  statusText: {
    fontSize: fontSize.xs,
    ...font.label,
  },
  period: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.subtleForeground,
    marginTop: 2,
  },
  amountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  spentRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  spentAmount: {
    fontSize: fontSize.lg,
    ...font.bold,
    color: colors.foreground,
    fontVariant: ['tabular-nums'],
  },
  spentOf: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.subtleForeground,
    fontVariant: ['tabular-nums'],
  },
  remaining: {
    fontSize: fontSize.sm,
    ...font.semibold,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 10,
    backgroundColor: colors.border + '99',
    borderRadius: borderRadius.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: borderRadius.full,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  percentText: {
    fontSize: fontSize.xs,
    ...font.label,
  },
}));
