import React from 'react';
import { View, Text, Pressable } from 'react-native';
import type { Transaction, AccountType } from '../types';
import { formatCurrency, formatDate, getMerchantInitials } from '../utils/format';
import { fontSize, font, borderRadius, spacing, makeStyles } from '../utils/theme';

interface TransactionItemProps {
  transaction: Transaction;
  onPress?: (transaction: Transaction) => void;
}

function isIncome(tx: Transaction): boolean {
  const debtTypes: AccountType[] = ['credit_card', 'loan', 'mortgage'];
  const amount = debtTypes.includes(tx.accountType ?? 'checking') ? -tx.amount : tx.amount;
  return amount < 0;
}

function getDisplayAmount(tx: Transaction): string {
  const debtTypes: AccountType[] = ['credit_card', 'loan', 'mortgage'];
  const amount = debtTypes.includes(tx.accountType ?? 'checking') ? -tx.amount : tx.amount;
  return formatCurrency(amount);
}

export default function TransactionItem({ transaction, onPress }: TransactionItemProps) {
  const styles = useStyles();
  const displayName = transaction.merchantName || transaction.name;
  const initials = getMerchantInitials(displayName);
  const income = isIncome(transaction);

  return (
    <Pressable
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      onPress={() => onPress?.(transaction)}
    >
      {/* Avatar */}
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initials}</Text>
      </View>

      {/* Info */}
      <View style={styles.info}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {displayName}
          </Text>
          {transaction.pending && (
            <View style={styles.pendingBadge}>
              <Text style={styles.pendingText}>Pending</Text>
            </View>
          )}
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.meta}>{formatDate(transaction.date)}</Text>
          {transaction.categoryName && (
            <>
              <Text style={styles.metaDivider}>·</Text>
              {transaction.categoryColor && (
                <View
                  style={[styles.categoryDot, { backgroundColor: transaction.categoryColor }]}
                />
              )}
              <Text style={styles.meta}>{transaction.categoryName}</Text>
            </>
          )}
          {!transaction.categoryName && (
            <>
              <Text style={styles.metaDivider}>·</Text>
              <Text style={styles.metaItalic}>Uncategorized</Text>
            </>
          )}
        </View>
      </View>

      {/* Amount */}
      <View style={styles.amountContainer}>
        <Text style={[styles.amount, income ? styles.amountIncome : styles.amountExpense]}>
          {income ? '+' : ''}
          {getDisplayAmount(transaction)}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    minHeight: 64,
    gap: spacing.md,
  },
  pressed: {
    backgroundColor: colors.muted,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: fontSize.sm,
    ...font.bold,
    color: colors.foregroundSoft,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  name: {
    fontSize: fontSize.base,
    ...font.medium,
    color: colors.foreground,
    flexShrink: 1,
  },
  pendingBadge: {
    backgroundColor: colors.warning + '18',
    borderRadius: borderRadius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: colors.warning + '30',
  },
  pendingText: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.warning,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  meta: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
  },
  metaDivider: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.borderStrong,
  },
  metaItalic: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
  },
  categoryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  amountContainer: {
    alignItems: 'flex-end',
  },
  amount: {
    fontSize: fontSize.sm,
    ...font.semibold,
    fontVariant: ['tabular-nums'],
  },
  amountIncome: {
    color: colors.primary,
  },
  amountExpense: {
    color: colors.foregroundSoft,
  },
}));
