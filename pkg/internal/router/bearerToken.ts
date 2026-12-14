import { Option } from '@mikuroxina/mini-fn';

// The auth scheme is case-insensitive (RFC 9110 section 11.1).
const bearerCredentials = /^Bearer +(\S+)$/i;

export const parseBearerToken = (header: string): Option.Option<string> => {
  const token = bearerCredentials.exec(header)?.[1];
  return token ? Option.some(token) : Option.none();
};
