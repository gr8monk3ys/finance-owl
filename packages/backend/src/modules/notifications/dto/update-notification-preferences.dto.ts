import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { MAX_BILL_REMINDER_DAYS_BEFORE } from '../../jobs/bill-reminder-window';

export class UpdateNotificationPreferencesDto {
  @ApiPropertyOptional({ description: 'Email a reminder before each upcoming bill' })
  @IsOptional()
  @IsBoolean()
  emailBillReminders?: boolean;

  @ApiPropertyOptional({ description: 'Email when a budget crosses an alert threshold' })
  @IsOptional()
  @IsBoolean()
  emailBudgetAlerts?: boolean;

  @ApiPropertyOptional({ description: 'Email when an unusual transaction is detected' })
  @IsOptional()
  @IsBoolean()
  emailAnomalies?: boolean;

  @ApiPropertyOptional({ description: 'Email a weekly spending digest' })
  @IsOptional()
  @IsBoolean()
  emailWeeklyDigest?: boolean;

  @ApiPropertyOptional({
    description: 'How many days before a bill is due to start reminding',
    minimum: 1,
    maximum: MAX_BILL_REMINDER_DAYS_BEFORE,
    example: 3,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_BILL_REMINDER_DAYS_BEFORE)
  billReminderDaysBefore?: number;
}
