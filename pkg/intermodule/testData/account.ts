import { Cat, Ether } from '@mikuroxina/mini-fn';

import { InMemoryAccountRepository } from '../../accounts/adaptor/repository/dummy/account.ts';
import { inMemoryAccountAvatarRepo } from '../../accounts/adaptor/repository/dummy/avatar.ts';
import { newFollowRepo } from '../../accounts/adaptor/repository/dummy/follow.ts';
import { inMemoryAccountHeaderRepo } from '../../accounts/adaptor/repository/dummy/header.ts';
import { accountRepoSymbol } from '../../accounts/model/repository.ts';
import { accountAvatar } from '../../accounts/service/avatar.ts';
import { fetch } from '../../accounts/service/fetch.ts';
import { fetchFollow } from '../../accounts/service/fetchFollow.ts';
import { accountHeader } from '../../accounts/service/header.ts';
import {
  dummyAccounts,
  dummyfollows,
} from '../../accounts/testData/testData.ts';
import { InMemoryMediaRepository } from '../../drive/adaptor/repository/dummy.ts';
import { AccountModuleFacade } from '../account.ts';
import { dummyMediaModuleFacade, mediaModuleFacadeSymbol } from '../media.ts';

const accountRepository = Ether.newEther(
  accountRepoSymbol,
  () => new InMemoryAccountRepository(dummyAccounts),
);
const mediaModule = Ether.newEther(mediaModuleFacadeSymbol, () =>
  dummyMediaModuleFacade(new InMemoryMediaRepository([])),
);

export const dummyAccountModuleFacade = new AccountModuleFacade(
  Ether.runEther(Cat.cat(fetch).feed(Ether.compose(accountRepository)).value),
  Ether.runEther(
    Cat.cat(fetchFollow)
      .feed(Ether.compose(newFollowRepo(dummyfollows)))
      .feed(Ether.compose(accountRepository)).value,
  ),
  Ether.runEther(
    Cat.cat(accountAvatar)
      .feed(Ether.compose(inMemoryAccountAvatarRepo([], [])))
      .feed(Ether.compose(accountRepository))
      .feed(Ether.compose(mediaModule)).value,
  ),
  Ether.runEther(
    Cat.cat(accountHeader)
      .feed(Ether.compose(inMemoryAccountHeaderRepo([], [])))
      .feed(Ether.compose(accountRepository))
      .feed(Ether.compose(mediaModule)).value,
  ),
);
