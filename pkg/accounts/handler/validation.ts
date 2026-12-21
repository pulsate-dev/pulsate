import type { AuthMiddlewareVariable } from '../../adaptors/authenticateMiddleware.ts';
import {
  createValidationHook,
  type ValidationRule,
} from '../../internal/router/index.ts';
import { accountModuleLogger } from '../adaptor/logger.ts';

const passphraseRules = (
  method: string,
  path: string,
): readonly ValidationRule[] => [
  {
    method,
    path,
    target: 'json',
    field: 'passphrase',
    issue: 'too_small',
    status: 400,
    error: 'VULNERABLE_PASSPHRASE',
  },
  {
    method,
    path,
    target: 'json',
    field: 'passphrase',
    issue: 'too_big',
    status: 400,
    error: 'INVALID_SEQUENCE',
  },
];

const malformedEmailRule = (method: string, path: string): ValidationRule => ({
  method,
  path,
  target: 'json',
  field: 'email',
  issue: 'invalid_format',
  status: 400,
  error: 'INVALID_SEQUENCE',
});

// Login must not reveal which rule a credential broke, so every constraint on it is a failed login.
const loginRules = (['passphrase', 'email'] as const).flatMap((field) =>
  (['too_small', 'too_big', 'invalid_format'] as const).map(
    (issue): ValidationRule => ({
      method: 'POST',
      path: '/v0/login',
      target: 'json',
      field,
      issue,
      status: 400,
      error: 'FAILED_TO_LOGIN',
    }),
  ),
);

// A path name or ID outside the allowed length cannot belong to any account.
const pathNameRules = (['name', 'id'] as const).flatMap((field) =>
  (['too_small', 'too_big'] as const).map(
    (issue): ValidationRule => ({
      target: 'param',
      field,
      issue,
      status: 404,
      error: 'ACCOUNT_NOT_FOUND',
    }),
  ),
);

const accountValidationRules: readonly ValidationRule[] = [
  {
    method: 'POST',
    path: '/v0/accounts',
    target: 'json',
    field: 'name',
    issue: 'too_big',
    status: 400,
    error: 'TOO_LONG_ACCOUNT_NAME',
  },
  {
    method: 'POST',
    path: '/v0/accounts',
    target: 'json',
    field: 'name',
    issue: 'too_small',
    status: 400,
    error: 'INVALID_ACCOUNT_NAME',
  },
  malformedEmailRule('POST', '/v0/accounts'),
  ...passphraseRules('POST', '/v0/accounts'),
  malformedEmailRule('PATCH', '/v0/accounts/:name'),
  ...passphraseRules('PATCH', '/v0/accounts/:name'),
  ...loginRules,
  ...pathNameRules,
];

export const accountValidationHook = createValidationHook<{
  Variables: AuthMiddlewareVariable;
}>(accountValidationRules, accountModuleLogger);
