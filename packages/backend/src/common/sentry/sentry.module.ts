import { Global, Module, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/node';
import { scrubBreadcrumb, scrubEvent, scrubSpan } from '@finance-owl/shared';

/**
 * Global Sentry module for error monitoring.
 * Sentry is completely optional - if SENTRY_DSN is not set, no-ops silently.
 */
@Global()
@Module({})
export class SentryModule implements OnModuleInit {
  private readonly logger = new Logger(SentryModule.name);

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const dsn = this.configService.get<string>('SENTRY_DSN');

    if (!dsn) {
      this.logger.log('SENTRY_DSN not configured - Sentry error monitoring disabled');
      return;
    }

    const environment = this.configService.get<string>('NODE_ENV') || 'development';
    const release = this.configService.get<string>('SENTRY_RELEASE');

    Sentry.init({
      dsn,
      environment,
      release: release || `finance-owl-backend@${process.env.npm_package_version || '0.0.0'}`,

      // Sampling rates - conservative defaults for production
      tracesSampleRate: environment === 'production' ? 0.2 : 1.0,

      dataCollection: { userInfo: false, cookies: false, httpBodies: [] },
      beforeSend: scrubEvent,
      beforeSendSpan: scrubSpan,
      beforeBreadcrumb: scrubBreadcrumb,

      // Filter known non-actionable errors
      ignoreErrors: [
        'ECONNREFUSED',
        'ECONNRESET',
        'EPIPE',
        'ENOTFOUND',
        // Health check timeouts
        'HealthCheckError',
      ],

      integrations: [Sentry.httpIntegration({ maxRequestBodySize: 'none' })],
    });

    this.logger.log(
      `Sentry initialized (env=${environment}, tracing=${environment === 'production' ? '20%' : '100%'})`,
    );
  }
}
