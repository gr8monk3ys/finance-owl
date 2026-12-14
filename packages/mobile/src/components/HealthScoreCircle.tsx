import React from 'react';
import { View, Text } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useColors, fontSize, font, makeStyles } from '../utils/theme';
import type { Palette } from '../utils/theme';

interface HealthScoreCircleProps {
  score: number; // 0-100
  size?: number;
  strokeWidth?: number;
}

function getScoreColor(score: number, colors: Palette): string {
  if (score >= 60) return colors.primary;
  if (score >= 40) return colors.warning;
  return colors.destructive;
}

function getScoreLabel(score: number): string {
  if (score >= 80) return 'Excellent';
  if (score >= 60) return 'Good';
  if (score >= 40) return 'Fair';
  return 'Needs Work';
}

export default function HealthScoreCircle({
  score,
  size = 140,
  strokeWidth = 10,
}: HealthScoreCircleProps) {
  const styles = useStyles();
  const colors = useColors();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(Math.max(score, 0), 100) / 100;
  const strokeDashoffset = circumference * (1 - progress);
  const scoreColor = getScoreColor(score, colors);
  const label = getScoreLabel(score);

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        {/* Background track */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={colors.border}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {/* Progress arc */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={scoreColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      {/* Center text */}
      <View style={styles.centerContent}>
        <Text style={[styles.score, { color: scoreColor }]}>{Math.round(score)}</Text>
        <Text style={styles.label}>{label}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerContent: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  score: {
    fontSize: fontSize['3xl'],
    ...font.display,
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontSize: fontSize.xs,
    ...font.label,
    color: colors.mutedForeground,
    marginTop: 2,
  },
}));
