import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  Pressable,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  TextInput,
} from 'react-native';
import { listBudgets, getBudgetSummary, createBudget } from '../../src/api/budgets';
import { listCategories } from '../../src/api/categories';
import { getApiErrorMessage } from '../../src/api/client';
import BudgetCard from '../../src/components/BudgetCard';
import { hapticFeedback } from '../../src/native';
import { useAuthStore } from '../../src/stores/auth';
import type { Budget, BudgetSummary, BudgetPeriod, Category } from '../../src/types';
import { formatCurrencyCompact } from '../../src/utils/format';
import {
  useColors,
  fontSize,
  font,
  borderRadius,
  spacing,
  makeStyles,
} from '../../src/utils/theme';

const CREATE_PERIOD_OPTIONS: Array<{
  value: BudgetPeriod;
  label: string;
  hint: string;
}> = [
  { value: 'weekly', label: 'Weekly', hint: 'Reset every 7 days' },
  { value: 'biweekly', label: 'Biweekly', hint: 'Reset every 2 weeks' },
  { value: 'monthly', label: 'Monthly', hint: 'Best for most spending plans' },
  { value: 'quarterly', label: 'Quarterly', hint: 'Useful for seasonal bills' },
  { value: 'annual', label: 'Annual', hint: 'For long-term spending targets' },
];

function sortCategories(categories: Category[]): Category[] {
  return [...categories].sort((left, right) => {
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder;
    }

    return left.name.localeCompare(right.name);
  });
}

function normalizeAmountInput(value: string): string {
  const sanitized = value.replace(/[^0-9.]/g, '');

  if (!sanitized) {
    return '';
  }

  const [whole, ...fractionParts] = sanitized.split('.');
  if (fractionParts.length === 0) {
    return whole;
  }

  return `${whole || '0'}.${fractionParts.join('').slice(0, 2)}`;
}

function getCategorySubtitle(category: Category, categories: Category[]): string {
  if (category.parentId) {
    const parent = categories.find((item) => item.id === category.parentId);
    return parent ? `Part of ${parent.name}` : 'Selected subcategory';
  }

  const childCount = categories.filter((item) => item.parentId === category.id).length;

  if (childCount === 0) {
    return 'Track this category total';
  }

  return `${childCount} subcategor${childCount === 1 ? 'y' : 'ies'} included`;
}

export default function BudgetsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { isAuthenticated } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const sortedCategories = sortCategories(categories);
  const selectedCategory = sortedCategories.find((category) => category.id === categoryId) ?? null;
  const topLevelCategories = sortedCategories.filter((category) => !category.parentId);
  const existingBudget =
    budgets.find((budget) => budget.categoryId === categoryId && budget.period === period) ?? null;

  const fetchBudgets = useCallback(async () => {
    if (!isAuthenticated) {
      setBudgets([]);
      setSummary(null);
      return;
    }

    try {
      const [budgetList, budgetSummary] = await Promise.all([
        listBudgets().catch(() => []),
        getBudgetSummary().catch(() => null),
      ]);

      setBudgets(budgetList);
      setSummary(budgetSummary);
    } catch {
      setBudgets([]);
      setSummary(null);
    }
  }, [isAuthenticated]);

  const fetchCategories = useCallback(async () => {
    if (!isAuthenticated) {
      setCategories([]);
      setCategoriesLoading(false);
      return;
    }

    setCategoriesLoading(true);

    try {
      const categoryList = await listCategories().catch(() => []);
      setCategories(categoryList);
    } catch {
      setCategories([]);
    } finally {
      setCategoriesLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    Promise.all([fetchBudgets(), fetchCategories()]).finally(() => setLoading(false));
  }, [fetchBudgets, fetchCategories, isAuthenticated]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchBudgets(), fetchCategories()]);
    setRefreshing(false);
  }, [fetchBudgets, fetchCategories]);

  function resetCreateForm() {
    setCategoryId('');
    setAmount('');
    setPeriod('monthly');
    setCreateError('');
    setShowCategoryPicker(false);
  }

  function closeCreateModal() {
    setShowCreateModal(false);
    resetCreateForm();
  }

  async function handleSelectCategory(category: Category) {
    setCategoryId(category.id);
    setCreateError('');
    setShowCategoryPicker(false);
    await hapticFeedback('light');
  }

  async function handleCreate() {
    setCreateError('');

    if (!categoryId.trim()) {
      setCreateError('Select a category to budget.');
      return;
    }

    if (existingBudget) {
      setCreateError(
        `A ${period} budget already exists for ${selectedCategory?.name ?? 'this category'}.`,
      );
      return;
    }

    const amountNum = Number.parseFloat(amount);
    if (Number.isNaN(amountNum) || amountNum <= 0) {
      setCreateError('Enter a valid amount greater than zero.');
      return;
    }

    setCreating(true);

    try {
      await createBudget({
        categoryId: categoryId.trim(),
        amount: amountNum,
        period,
      });
      await hapticFeedback('medium');
      closeCreateModal();
      await fetchBudgets();
    } catch (error) {
      setCreateError(getApiErrorMessage(error, 'Failed to create budget'));
    } finally {
      setCreating(false);
    }
  }

  const onTrackCount = budgets.filter((budget) => budget.percentUsed < 80).length;
  const nearLimitCount = budgets.filter(
    (budget) => budget.percentUsed >= 80 && budget.percentUsed < 100,
  ).length;
  const overBudgetCount = budgets.filter((budget) => budget.percentUsed >= 100).length;

  function getChildCategories(parentId: string): Category[] {
    return sortedCategories.filter((category) => category.parentId === parentId);
  }

  function getOverallProgressColor(): string {
    if (!summary) return colors.primary;
    if (summary.percentUsed >= 100) return colors.destructive;
    if (summary.percentUsed >= 80) return colors.warning;
    return colors.primary;
  }

  function renderCategoryOption(category: Category, indentLevel: 0 | 1 = 0) {
    const isSelected = category.id === selectedCategory?.id;

    return (
      <Pressable
        key={category.id}
        style={({ pressed }) => [
          styles.categoryOption,
          indentLevel === 1 && styles.categoryOptionChild,
          isSelected && styles.categoryOptionSelected,
          pressed && styles.categoryOptionPressed,
        ]}
        onPress={() => {
          void handleSelectCategory(category);
        }}
      >
        <View
          style={[
            styles.categorySwatch,
            { backgroundColor: category.color ?? colors.subtleForeground },
          ]}
        />
        <View style={styles.categoryOptionCopy}>
          <Text style={styles.categoryOptionTitle}>{category.name}</Text>
          <Text style={styles.categoryOptionSubtitle}>
            {getCategorySubtitle(category, sortedCategories)}
          </Text>
        </View>
        <View
          style={[
            styles.categorySelectionIndicator,
            isSelected && styles.categorySelectionIndicatorActive,
          ]}
        />
      </Pressable>
    );
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView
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
        {summary && (
          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Total Budget</Text>
              <Text style={styles.summaryValue}>
                {formatCurrencyCompact(summary.totalBudgeted)}
              </Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Total Spent</Text>
              <Text style={styles.summaryValue}>{formatCurrencyCompact(summary.totalSpent)}</Text>
            </View>
          </View>
        )}

        {summary && (
          <View style={styles.overallCard}>
            <View style={styles.overallHeader}>
              <Text style={styles.overallLabel}>Overall Progress</Text>
              <Text style={[styles.overallPercent, { color: getOverallProgressColor() }]}>
                {summary.percentUsed.toFixed(0)}% used
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(summary.percentUsed, 100)}%`,
                    backgroundColor: getOverallProgressColor(),
                  },
                ]}
              />
            </View>
            <View style={styles.overallStats}>
              {onTrackCount > 0 && <Text style={styles.statOnTrack}>{onTrackCount} on track</Text>}
              {nearLimitCount > 0 && (
                <Text style={styles.statNearLimit}>{nearLimitCount} near limit</Text>
              )}
              {overBudgetCount > 0 && (
                <Text style={styles.statOverBudget}>{overBudgetCount} over budget</Text>
              )}
            </View>
          </View>
        )}

        <Pressable
          style={({ pressed }) => [styles.createButton, pressed && styles.createButtonPressed]}
          onPress={() => setShowCreateModal(true)}
        >
          <Text style={styles.createButtonText}>Create Budget</Text>
        </Pressable>

        {budgets.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No budgets yet</Text>
            <Text style={styles.emptySubtitle}>
              Create your first budget by picking a category and setting a limit. Parent categories
              cover all subcategories automatically.
            </Text>
            <Pressable
              style={({ pressed }) => [
                styles.emptyActionButton,
                pressed && styles.emptyActionButtonPressed,
              ]}
              onPress={() => setShowCreateModal(true)}
            >
              <Text style={styles.emptyActionButtonText}>Create Your First Budget</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.budgetList}>
            {budgets.map((budget) => (
              <BudgetCard key={budget.id} budget={budget} />
            ))}
          </View>
        )}
      </ScrollView>

      <Modal
        visible={showCreateModal}
        animationType="slide"
        transparent
        onRequestClose={closeCreateModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={styles.modalBackdrop} onPress={closeCreateModal} />
          <View style={styles.modalContent}>
            <View style={styles.modalHandle} />
            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Create Budget</Text>
                <Text style={styles.modalSubtitle}>
                  Choose a category, set a limit, and pick how often it resets.
                </Text>
              </View>

              {createError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{createError}</Text>
                </View>
              ) : null}

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Category</Text>
                <Pressable
                  style={({ pressed }) => [
                    styles.categoryTrigger,
                    pressed && styles.categoryTriggerPressed,
                  ]}
                  onPress={() => setShowCategoryPicker(true)}
                >
                  <View style={styles.categoryTriggerContent}>
                    {selectedCategory ? (
                      <>
                        <View
                          style={[
                            styles.categorySwatch,
                            {
                              backgroundColor: selectedCategory.color ?? colors.subtleForeground,
                            },
                          ]}
                        />
                        <View style={styles.categoryTriggerCopy}>
                          <Text style={styles.categoryTriggerLabel}>{selectedCategory.name}</Text>
                          <Text style={styles.categoryTriggerHint}>
                            {getCategorySubtitle(selectedCategory, sortedCategories)}
                          </Text>
                        </View>
                      </>
                    ) : (
                      <View style={styles.categoryTriggerCopy}>
                        <Text style={styles.categoryTriggerPlaceholder}>
                          {categoriesLoading ? 'Loading categories...' : 'Choose a category'}
                        </Text>
                        <Text style={styles.categoryTriggerHint}>
                          Pick a broad category or a subcategory.
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.categoryTriggerAction}>Browse</Text>
                </Pressable>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Amount</Text>
                <View style={styles.amountField}>
                  <Text style={styles.amountPrefix}>$</Text>
                  <TextInput
                    style={styles.amountInput}
                    value={amount}
                    onChangeText={(nextValue) => {
                      setAmount(normalizeAmountInput(nextValue));
                      setCreateError('');
                    }}
                    placeholder="500.00"
                    placeholderTextColor={colors.subtleForeground}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                  />
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Period</Text>
                <View style={styles.periodGrid}>
                  {CREATE_PERIOD_OPTIONS.map((option) => {
                    const isSelected = option.value === period;

                    return (
                      <Pressable
                        key={option.value}
                        style={({ pressed }) => [
                          styles.periodChip,
                          isSelected && styles.periodChipSelected,
                          pressed && styles.periodChipPressed,
                        ]}
                        onPress={() => {
                          setPeriod(option.value);
                          setCreateError('');
                        }}
                      >
                        <Text
                          style={[
                            styles.periodChipLabel,
                            isSelected && styles.periodChipLabelSelected,
                          ]}
                        >
                          {option.label}
                        </Text>
                        <Text
                          style={[
                            styles.periodChipHint,
                            isSelected && styles.periodChipHintSelected,
                          ]}
                        >
                          {option.hint}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {existingBudget ? (
                <View style={styles.noticeBox}>
                  <Text style={styles.noticeText}>
                    You already have a {period} budget for{' '}
                    {selectedCategory?.name ?? 'this category'}. Update the existing budget instead
                    of creating a duplicate.
                  </Text>
                </View>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    pressed && styles.secondaryButtonPressed,
                  ]}
                  onPress={closeCreateModal}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    (creating || categoriesLoading || !!existingBudget) &&
                      styles.primaryButtonDisabled,
                    pressed &&
                      !(creating || categoriesLoading || !!existingBudget) &&
                      styles.primaryButtonPressed,
                  ]}
                  onPress={() => {
                    void handleCreate();
                  }}
                  disabled={creating || categoriesLoading || !!existingBudget}
                >
                  <Text style={styles.primaryButtonText}>
                    {creating ? 'Creating...' : 'Create Budget'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={showCategoryPicker}
        animationType="slide"
        transparent
        onRequestClose={() => setShowCategoryPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setShowCategoryPicker(false)} />
          <View style={styles.pickerContent}>
            <View style={styles.modalHandle} />
            <View style={styles.pickerHeader}>
              <View style={styles.pickerHeaderCopy}>
                <Text style={styles.modalTitle}>Choose Category</Text>
                <Text style={styles.modalSubtitle}>
                  Pick a parent category for broad coverage or a subcategory for tighter control.
                </Text>
              </View>
              <Pressable
                style={({ pressed }) => [
                  styles.pickerDoneButton,
                  pressed && styles.pickerDoneButtonPressed,
                ]}
                onPress={() => setShowCategoryPicker(false)}
              >
                <Text style={styles.pickerDoneButtonText}>Done</Text>
              </Pressable>
            </View>

            {categoriesLoading ? (
              <View style={styles.pickerLoadingState}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.pickerLoadingText}>Loading categories...</Text>
              </View>
            ) : topLevelCategories.length === 0 ? (
              <View style={styles.pickerEmptyState}>
                <Text style={styles.pickerEmptyTitle}>No categories available</Text>
                <Text style={styles.pickerEmptySubtitle}>
                  Pull to refresh the budgets screen and try again.
                </Text>
              </View>
            ) : (
              <ScrollView
                contentContainerStyle={styles.pickerList}
                showsVerticalScrollIndicator={false}
              >
                {topLevelCategories.map((category) => (
                  <View key={category.id} style={styles.pickerSection}>
                    {renderCategoryOption(category)}
                    {getChildCategories(category.id).map((childCategory) =>
                      renderCategoryOption(childCategory, 1),
                    )}
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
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
    gap: spacing.lg,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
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
  overallCard: {
    backgroundColor: colors.card,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  overallHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  overallLabel: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
  },
  overallPercent: {
    fontSize: fontSize.sm,
    ...font.label,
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
  overallStats: {
    flexDirection: 'row',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  statOnTrack: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.primary,
  },
  statNearLimit: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.warning,
  },
  statOverBudget: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.destructive,
  },
  createButton: {
    backgroundColor: colors.primary,
    borderRadius: borderRadius.xl,
    paddingVertical: spacing.md,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  createButtonPressed: {
    opacity: 0.85,
  },
  createButtonText: {
    fontSize: fontSize.base,
    ...font.semibold,
    color: colors.onPrimary,
  },
  budgetList: {
    gap: spacing.md,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing['5xl'],
    paddingHorizontal: spacing['2xl'],
    backgroundColor: colors.card,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: {
    fontSize: fontSize.lg,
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
  emptyActionButton: {
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  emptyActionButtonPressed: {
    opacity: 0.85,
  },
  emptyActionButtonText: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.onPrimary,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
  },
  modalContent: {
    maxHeight: '90%',
    backgroundColor: colors.card,
    borderTopLeftRadius: borderRadius['2xl'],
    borderTopRightRadius: borderRadius['2xl'],
    paddingHorizontal: spacing['2xl'],
    paddingTop: spacing.lg,
    paddingBottom: spacing['4xl'],
  },
  modalBody: {
    gap: spacing.lg,
    paddingBottom: spacing.lg,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center',
    marginBottom: spacing.lg,
  },
  modalHeader: {
    gap: spacing.xs,
  },
  modalTitle: {
    fontSize: fontSize.xl,
    ...font.display,
    color: colors.foreground,
  },
  modalSubtitle: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.mutedForeground,
    lineHeight: 20,
  },
  errorBox: {
    backgroundColor: colors.destructive + '15',
    borderWidth: 1,
    borderColor: colors.destructive + '30',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  errorText: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.destructive,
    lineHeight: 20,
  },
  noticeBox: {
    backgroundColor: colors.warning + '12',
    borderWidth: 1,
    borderColor: colors.warning + '30',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  noticeText: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.warning,
    lineHeight: 20,
  },
  formGroup: {
    gap: spacing.sm,
  },
  formLabel: {
    fontSize: fontSize.sm,
    ...font.medium,
    color: colors.foregroundSoft,
  },
  categoryTrigger: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  categoryTriggerPressed: {
    backgroundColor: colors.border,
  },
  categoryTriggerContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  categoryTriggerCopy: {
    flex: 1,
    gap: 2,
  },
  categoryTriggerLabel: {
    fontSize: fontSize.base,
    ...font.semibold,
    color: colors.foreground,
  },
  categoryTriggerHint: {
    fontSize: fontSize.xs,
    ...font.regular,
    color: colors.mutedForeground,
  },
  categoryTriggerPlaceholder: {
    fontSize: fontSize.base,
    ...font.regular,
    color: colors.subtleForeground,
  },
  categoryTriggerAction: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.primary,
  },
  categorySwatch: {
    width: 12,
    height: 12,
    borderRadius: borderRadius.full,
  },
  amountField: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.lg,
  },
  amountPrefix: {
    fontSize: fontSize.base,
    ...font.semibold,
    color: colors.foregroundSoft,
    marginRight: spacing.sm,
  },
  amountInput: {
    flex: 1,
    paddingVertical: spacing.md,
    fontSize: fontSize.base,
    ...font.regular,
    color: colors.foreground,
  },
  periodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  periodChip: {
    minWidth: '48%',
    flexGrow: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 4,
  },
  periodChipSelected: {
    borderColor: colors.primary + '99',
    backgroundColor: colors.primary + '14',
  },
  periodChipPressed: {
    backgroundColor: colors.border,
  },
  periodChipLabel: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.foreground,
  },
  periodChipLabelSelected: {
    color: colors.primary,
  },
  periodChipHint: {
    fontSize: fontSize.xs,
    ...font.regular,
    color: colors.mutedForeground,
    lineHeight: 16,
  },
  periodChipHintSelected: {
    color: colors.primary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  secondaryButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    backgroundColor: colors.card,
    minHeight: 44,
  },
  secondaryButtonPressed: {
    backgroundColor: colors.muted,
  },
  secondaryButtonText: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.foreground,
  },
  primaryButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.xl,
    paddingVertical: spacing.md,
    backgroundColor: colors.primary,
    minHeight: 44,
  },
  primaryButtonDisabled: {
    opacity: 0.5,
  },
  primaryButtonPressed: {
    opacity: 0.85,
  },
  primaryButtonText: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.onPrimary,
  },
  pickerContent: {
    maxHeight: '82%',
    backgroundColor: colors.card,
    borderTopLeftRadius: borderRadius['2xl'],
    borderTopRightRadius: borderRadius['2xl'],
    paddingHorizontal: spacing['2xl'],
    paddingTop: spacing.lg,
    paddingBottom: spacing['4xl'],
  },
  pickerHeader: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  pickerHeaderCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  pickerDoneButton: {
    alignSelf: 'flex-start',
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.muted,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 44,
    justifyContent: 'center',
  },
  pickerDoneButtonPressed: {
    backgroundColor: colors.border,
  },
  pickerDoneButtonText: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.primary,
  },
  pickerLoadingState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['4xl'],
    gap: spacing.md,
  },
  pickerLoadingText: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.mutedForeground,
  },
  pickerEmptyState: {
    alignItems: 'center',
    paddingVertical: spacing['4xl'],
    gap: spacing.sm,
  },
  pickerEmptyTitle: {
    fontSize: fontSize.base,
    ...font.display,
    color: colors.foreground,
  },
  pickerEmptySubtitle: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.mutedForeground,
    textAlign: 'center',
    lineHeight: 20,
  },
  pickerList: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  pickerSection: {
    gap: spacing.sm,
  },
  categoryOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  categoryOptionChild: {
    marginLeft: spacing.lg,
  },
  categoryOptionSelected: {
    borderColor: colors.primary + '90',
    backgroundColor: colors.primary + '16',
  },
  categoryOptionPressed: {
    backgroundColor: colors.border,
  },
  categoryOptionCopy: {
    flex: 1,
  },
  categoryOptionTitle: {
    fontSize: fontSize.sm,
    ...font.semibold,
    color: colors.foreground,
  },
  categoryOptionSubtitle: {
    fontSize: fontSize.xs,
    ...font.regular,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  categorySelectionIndicator: {
    width: 14,
    height: 14,
    borderRadius: borderRadius.full,
    borderWidth: 2,
    borderColor: colors.subtleForeground,
  },
  categorySelectionIndicatorActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
}));
