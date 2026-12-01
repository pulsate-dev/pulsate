import { Result } from '@mikuroxina/mini-fn';
import { Redis } from 'ioredis';

const redisHost = process.env.VALKEY_REDIS_HOST || 'localhost';

// NOTE: Single shared instance to avoid creating multiple valkey connections across modules
export const valkeyClient = new Redis(`${redisHost}:6379`);
export const createSessionValkeyClient = () =>
  new Redis(`redis://${redisHost}:6379`, {
    lazyConnect: true,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    retryStrategy: () => null,
    connectTimeout: 5000,
    commandTimeout: 5000,
  });

export const closeValkeyClients = async (): Promise<
  Result.Result<Error, void>
> => {
  const result = await Result.wrapAsyncThrowable((cause) =>
    cause instanceof Error ? cause : new Error(String(cause)),
  )(() => valkeyClient.quit())();
  return Result.map(() => undefined)(result);
};
