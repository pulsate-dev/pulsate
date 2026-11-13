import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';

import type { Medium, MediumID } from '../../drive/model/medium.ts';
import {
  type MediaModuleFacade,
  mediaModuleFacadeSymbol,
} from '../../intermodule/media.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import {
  type AccountAvatarRepository,
  type AccountRepository,
  accountAvatarRepoSymbol,
  accountRepoSymbol,
} from '../model/repository.ts';
import { actorContextOf } from '../policy/actorState.ts';
import { AvatarAction, AvatarPolicy } from '../policy/avatarPolicy.ts';
import { findActor } from './actorLookup.ts';

export class AccountAvatarService {
  readonly #avatarRepository: AccountAvatarRepository;
  readonly #accountRepository: AccountRepository;
  readonly #mediaModule: MediaModuleFacade;
  constructor(
    avatarRepository: AccountAvatarRepository,
    accountRepository: AccountRepository,
    mediaModule: MediaModuleFacade,
  ) {
    this.#avatarRepository = avatarRepository;
    this.#accountRepository = accountRepository;
    this.#mediaModule = mediaModule;
  }

  /**
   * @description Set account avatar image.
   *
   * avatar specification:
   * - NSFW Media can't be used as avatar image.
   * - Media must be image type(ToDo).
   * - Media author must be actor.
   *
   * @param principal
   * @param accountID
   * @param mediumID
   */
  async create(
    principal: Principal<AccountID>,
    accountID: AccountID,
    mediumID: MediumID,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    // ToDo: Check media type
    return Cat.doT(monad)
      .addM('medium', this.#mediaModule.fetchMedia(mediumID))
      .when(
        ({ medium }) => medium.isNsfw(),
        () =>
          Promise.resolve(
            Result.err(
              new AccountInsufficientPermissionError(
                "NSFW media can't be used as avatar image",
                { cause: null },
              ),
            ),
          ),
      )
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ medium, actor }) =>
        monad.map(() => [])(
          Promise.resolve(
            AvatarPolicy.authorize(principal, AvatarAction.set, accountID, {
              ...actorContextOf(actor),
              mediumAuthorID: Option.some(medium.getAuthorId()),
            }),
          ),
        ),
      )
      .runWith(() =>
        monad.map(() => [])(this.#avatarRepository.create(accountID, mediumID)),
      )
      .finish(() => undefined);
  }

  /**
   * @description Unset account avatar image.
   * @param principal
   * @param accountID
   */
  async delete(
    principal: Principal<AccountID>,
    accountID: AccountID,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ actor }) =>
        monad.map(() => [])(
          Promise.resolve(
            AvatarPolicy.authorize(principal, AvatarAction.unset, accountID, {
              ...actorContextOf(actor),
              mediumAuthorID: Option.none(),
            }),
          ),
        ),
      )
      .runWith(() =>
        monad.map(() => [])(this.#avatarRepository.delete(accountID)),
      )
      .finish(() => undefined);
  }

  /**
   * @description Fetch account avatar image metadata.
   * @param accountID
   */
  async fetchByAccountID(
    accountID: AccountID,
  ): Promise<Result.Result<Error, Medium>> {
    return await this.#avatarRepository.findByID(accountID);
  }

  /**
   * @description Fetch account avatar image metadata.
   * @param accountIDs
   */
  async fetchByAccountIDs(
    accountIDs: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, Medium>>> {
    return await this.#avatarRepository.findByIDs(accountIDs);
  }
}
export const accountAvatarSymbol = Ether.newEtherSymbol<AccountAvatarService>();
export const accountAvatar = Ether.newEther(
  accountAvatarSymbol,
  ({ avatarRepository, accountRepository, mediaModule }) =>
    new AccountAvatarService(avatarRepository, accountRepository, mediaModule),
  {
    avatarRepository: accountAvatarRepoSymbol,
    accountRepository: accountRepoSymbol,
    mediaModule: mediaModuleFacadeSymbol,
  },
);
