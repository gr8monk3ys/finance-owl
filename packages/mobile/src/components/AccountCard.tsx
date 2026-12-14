import React from 'react';
import { View, Text, Pressable } from 'react-native';
import type { Account } from '../types';
import { formatCurrency } from '../utils/format';
import { useColors, fontSize, font, borderRadius, spacing, makeStyles } from '../utils/theme';

interface AccountCardProps {
  account: Account;
  onPress?: (account: Account) => void;
}

const typeLabels: Record<string, string> = {
  checking: 'Checking',
  savings: 'Savings',
  credit_card: 'Credit Card',
  investment: 'Investment',
  loan: 'Loan',
  mortgage: 'Mortgage',
  other: 'Other',
};

function getTypeIcon(type: string): string {
  switch (type) {
    case 'checking':
      return 'C';
    case 'savings':
      return 'S';
    case 'credit_card':
      return 'CC';
    case 'investment':
      return 'I';
    case 'loan':
      return 'L';
    case 'mortgage':
      return 'M';
    default:
      return 'O';
  }
}

export default function AccountCard({ account, onPress }: AccountCardProps) {
  const styles = useStyles();
  const colors = useColors();
  const isLiability = ['credit_card', 'loan', 'mortgage'].includes(account.type);

  return (
    <Pressable
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      onPress={() => onPress?.(account)}
    >
      <View style={styles.row}>
        <View style={styles.icon}>
          <Text style={styles.iconText}>{getTypeIcon(account.type)}</Text>
        </View>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {account.name}
          </Text>
          <Text style={styles.meta}>
            {typeLabels[account.type] ?? 'Account'}
            {account.institutionName ? ` - ${account.institutionName}` : ''}
          </Text>
        </View>
        <Text
          style={[styles.balance, { color: isLiability ? colors.destructive : colors.foreground }]}
        >
          {formatCurrency(account.currentBalance)}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  container: {
    paddingVertical: spacing.md,
    minHeight: 64,
    justifyContent: 'center',
  },
  pressed: {
    backgroundColor: colors.muted,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: fontSize.xs,
    ...font.bold,
    color: colors.foregroundSoft,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: fontSize.base,
    ...font.medium,
    color: colors.foreground,
  },
  meta: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.subtleForeground,
    marginTop: 2,
  },
  balance: {
    fontSize: fontSize.base,
    ...font.bold,
    fontVariant: ['tabular-nums'],
  },
}));
