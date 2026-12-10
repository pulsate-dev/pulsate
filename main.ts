import { serve } from '@hono/node-server';
import { Result } from '@mikuroxina/mini-fn';
import { Logger } from 'tslog';

import { app } from './pkg/app.ts';
import {
  closeNatsClient,
  connectNats,
  ensureNatsStream,
  natsStreamName,
} from './pkg/adaptors/nats.ts';
import { isProduction } from './pkg/adaptors/env.ts';
import { prismaClient } from './pkg/adaptors/prisma.ts';
import { closeValkeyClients } from './pkg/adaptors/valkey.ts';
import { configureEventPublisher, eventSubscriber } from './pkg/internal/event/mod.ts';
import { NatsEventPublisher } from './pkg/internal/event/adaptor/nats/publisher.ts';
import { NatsEventSubscriber } from './pkg/internal/event/adaptor/nats/subscriber.ts';
import type { EventSubscriber, EventSubscription } from './pkg/internal/event/mod.ts';
import { startTimelineEventSubscriptions } from './pkg/timeline/mod.ts';

// scripts/apidoc.ts imports app from here so that the server is running when /doc fetches each module's doc.json.
export { app };

const coreLogger = new Logger({
  name: "Pulsate",
  type: "pretty",
})

async function connectProductionEventSubscriber(): Promise<EventSubscriber> {
  const clientResult = await connectNats();
  if (Result.isErr(clientResult)) {
    coreLogger.error('Failed to connect to NATS', Result.unwrapErr(clientResult));
    process.exit(1);
  }
  const client = Result.unwrap(clientResult);

  const streamResult = await ensureNatsStream(client);
  if (Result.isErr(streamResult)) {
    coreLogger.error(
      'Failed to ensure the NATS event stream',
      Result.unwrapErr(streamResult),
    );
    await closeNatsClient();
    process.exit(1);
  }

  configureEventPublisher(new NatsEventPublisher(client));
  return new NatsEventSubscriber(client, natsStreamName);
}

async function startEventSubscriptions(): Promise<EventSubscription> {
  const subscriber = isProduction
    ? await connectProductionEventSubscriber()
    : eventSubscriber;

  const subscriptionResult = await startTimelineEventSubscriptions(subscriber);
  if (Result.isErr(subscriptionResult)) {
    coreLogger.error(
      'Failed to start timeline event subscriptions',
      Result.unwrapErr(subscriptionResult),
    );
    await closeNatsClient();
    process.exit(1);
  }
  return Result.unwrap(subscriptionResult);
}

async function main() {
  const subscription = await startEventSubscriptions();
  const server = serve({ fetch: app.fetch, port: 3000 }, (addr) => {
    coreLogger.info('Pulsate v0.1');
    coreLogger.info(isProduction ? 'Production mode' : 'Development mode');
    coreLogger.info(
      `Server started at ${addr.address}:${addr.port} ${addr.family}`,
    );
  });

  const shutdown = () => {
    coreLogger.info('Shutting down gracefully...');
    server.close(async () => {
      const subscriptionResult = await subscription.stop();
      if (Result.isErr(subscriptionResult)) {
        coreLogger.error(
          'Failed to stop timeline event subscriptions',
          Result.unwrapErr(subscriptionResult),
        );
      }
      const [, valkeyResult, natsResult] = await Promise.all([
        prismaClient.$disconnect(),
        closeValkeyClients(),
        closeNatsClient(),
      ]);
      if (Result.isErr(valkeyResult)) {
        coreLogger.error('Failed to close Valkey connections', Result.unwrapErr(valkeyResult));
      }
      if (Result.isErr(natsResult)) {
        coreLogger.error('Failed to close NATS connection', Result.unwrapErr(natsResult));
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

await main();
