import { Ether, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../pkg/accounts/model/account.ts';
import { prismaClient } from '../pkg/adaptors/prisma.ts';
import { closeValkeyClients, valkeyClient } from '../pkg/adaptors/valkey.ts';
import { accountModule } from '../pkg/intermodule/account.ts';
import {
  prismaListRepo,
  prismaTimelineRepo,
} from '../pkg/timeline/adaptor/repository/prisma.ts';
import { valkeyTimelineCacheRepo } from '../pkg/timeline/adaptor/repository/valkeyCache.ts';
import type { ListID } from '../pkg/timeline/model/list.ts';
import { RebuildTimelineService } from '../pkg/timeline/service/rebuild.ts';

const USAGE = 'Usage: pnpm run rebuild:timeline <home|list> <ID>...';

const [type, ...ids] = process.argv.slice(2);
const service = new RebuildTimelineService(
  accountModule,
  Ether.runEther(prismaListRepo(prismaClient)),
  Ether.runEther(prismaTimelineRepo(prismaClient)),
  Ether.runEther(valkeyTimelineCacheRepo(valkeyClient)),
);

try {
  if ((type !== 'home' && type !== 'list') || ids.length === 0) {
    console.error(USAGE);
    process.exitCode = 1;
  } else {
    // NOTE: Rebuilt one by one, so as not to flood the database.
    for (const id of ids) {
      const res =
        type === 'home'
          ? await service.rebuildHome(id as AccountID)
          : await service.rebuildList(id as ListID);
      if (Result.isErr(res)) {
        console.error(`Failed to rebuild ${id}:`, Result.unwrapErr(res));
        process.exitCode = 1;
      }
    }
  }
} finally {
  await prismaClient.$disconnect();
  await closeValkeyClients();
}
