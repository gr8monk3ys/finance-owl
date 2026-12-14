import React from 'react';
import { View, Text, Dimensions } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import type { CategorySpending } from '../types';
import { formatCurrencyCompact } from '../utils/format';
import { useColors, fontSize, font, spacing, makeStyles } from '../utils/theme';

interface SpendingChartProps {
  data: CategorySpending[];
  height?: number;
}

export default function SpendingChart({ data, height = 200 }: SpendingChartProps) {
  const styles = useStyles();
  const colors = useColors();
  if (!data.length) {
    return (
      <View style={[styles.container, { height }]}>
        <Text style={styles.emptyText}>No spending data</Text>
      </View>
    );
  }

  const screenWidth = Dimensions.get('window').width - spacing.lg * 2 - spacing.xl * 2;
  const chartWidth = Math.max(screenWidth, 200);
  const chartHeight = height - 40;
  const maxAmount = Math.max(...data.map((d) => d.amount));
  const barCount = Math.min(data.length, 8);
  const barWidth = Math.max((chartWidth - (barCount - 1) * 6) / barCount - 4, 12);
  const barSpacing = (chartWidth - barCount * barWidth) / (barCount + 1);

  return (
    <View style={styles.container}>
      <Svg width={chartWidth} height={chartHeight}>
        {data.slice(0, barCount).map((item, i) => {
          const barHeight = maxAmount > 0 ? (item.amount / maxAmount) * (chartHeight - 20) : 0;
          const x = barSpacing + i * (barWidth + barSpacing);
          const y = chartHeight - barHeight;
          const barColor = item.categoryColor || colors.data[i % colors.data.length];

          return (
            <Rect
              key={item.categoryId}
              x={x}
              y={y}
              width={barWidth}
              height={barHeight}
              rx={4}
              fill={barColor}
              opacity={0.85}
            />
          );
        })}
      </Svg>

      {/* Legend */}
      <View style={styles.legend}>
        {data.slice(0, barCount).map((item, i) => (
          <View key={item.categoryId} style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                {
                  backgroundColor: item.categoryColor || colors.data[i % colors.data.length],
                },
              ]}
            />
            <Text style={styles.legendLabel} numberOfLines={1}>
              {item.categoryName}
            </Text>
            <Text style={styles.legendValue}>{formatCurrencyCompact(item.amount)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: {
    alignItems: 'center',
  },
  emptyText: {
    fontSize: fontSize.sm,
    ...font.regular,
    color: colors.subtleForeground,
    textAlign: 'center',
    marginTop: 40,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
  },
  legendValue: {
    fontSize: fontSize.xs,
    ...font.mono,
    color: colors.foregroundSoft,
    fontVariant: ['tabular-nums'],
  },
}));
