import { prismaClient } from '../pkg/adaptors/prisma.ts';

// argon2id hash of "じゃすた・いぐざんぽぅ"
const passphraseHash =
  '$argon2id$v=19$m=65536,t=3,p=4$nbT6iNnvk6tC9o4sH15dHw$1UkaTHDAA4EHe9EAyCh22+hUGj2s1obVhDAqwFYMFfo';

// IDs are fixed so that running the seed again updates the same accounts instead of adding new ones.
const accounts = [
  {
    id: '223593313075200000',
    name: '@john@example.com',
    nickname: 'test user 223593313075200000',
    mail: 'john@example.com',
    passphraseHash,
    bio: 'this is test user',
    createdAt: new Date('2023-09-10T00:00:00Z'),
  },
  {
    id: '223955700940800001',
    name: '@johndoe@example.com',
    nickname: 'test user 223955700940800001',
    mail: 'johndoe@example.com',
    passphraseHash,
    bio: 'this is test user',
    createdAt: new Date('2023-09-11T00:00:00Z'),
  },
];

try {
  await prismaClient.$transaction(
    accounts.map((account) =>
      prismaClient.account.upsert({
        where: { id: account.id },
        create: account,
        update: account,
      }),
    ),
  );
  console.log(
    `Seeded accounts: ${accounts.map(({ name }) => name).join(', ')}`,
  );
} finally {
  await prismaClient.$disconnect();
}
