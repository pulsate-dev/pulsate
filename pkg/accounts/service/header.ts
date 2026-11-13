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
  type AccountHeaderRepository,
  type AccountRepository,
  accountHeaderRepoSymbol,
  accountRepoSymbol,
} from '../model/repository.ts';
import { actorContextOf } from '../policy/actorState.ts';
import { HeaderAction, HeaderPolicy } from '../policy/headerPolicy.ts';
import { findActor } from './actorLookup.ts';

export class AccountHeaderService {
  readonly #headerRepository: AccountHeaderRepository;
  readonly #accountRepository: AccountRepository;
  readonly #mediaModule: MediaModuleFacade;
  constructor(
    headerRepository: AccountHeaderRepository,
    accountRepository: AccountRepository,
    mediaModule: MediaModuleFacade,
  ) {
    this.#headerRepository = headerRepository;
    this.#accountRepository = accountRepository;
    this.#mediaModule = mediaModule;
  }

  /**
   * @description Set account header image.
   *
   * header specification:
   * - NSFW Media can't be used as header image.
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
                "NSFW media can't be used as header image",
                { cause: null },
              ),
            ),
          ),
      )
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ medium, actor }) =>
        monad.map(() => [])(
          Promise.resolve(
            HeaderPolicy.authorize(principal, HeaderAction.set, accountID, {
              ...actorContextOf(actor),
              mediumAuthorID: Option.some(medium.getAuthorId()),
            }),
          ),
        ),
      )
      .runWith(() =>
        monad.map(() => [])(this.#headerRepository.create(accountID, mediumID)),
      )
      .finish(() => undefined);
  }

  /**
   * @description Unset account header image.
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
            HeaderPolicy.authorize(principal, HeaderAction.unset, accountID, {
              ...actorContextOf(actor),
              mediumAuthorID: Option.none(),
            }),
          ),
        ),
      )
      .runWith(() =>
        monad.map(() => [])(this.#headerRepository.delete(accountID)),
      )
      .finish(() => undefined);
  }

  /**
   * @description Fetch account header image metadata.
   * @param accountID
   */
  async fetchByAccountID(
    accountID: AccountID,
  ): Promise<Result.Result<Error, Medium>> {
    return await this.#headerRepository.findByID(accountID);
  }

  /**
   * @description Fetch account header image metadata.
   * @param accountIDs
   */
  async fetchByAccountIDs(
    accountIDs: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, Medium>>> {
    return await this.#headerRepository.findByIDs(accountIDs);
  }
}
export const accountHeaderSymbol = Ether.newEtherSymbol<AccountHeaderService>();
export const accountHeader = Ether.newEther(
  accountHeaderSymbol,
  ({ headerRepository, accountRepository, mediaModule }) =>
    new AccountHeaderService(headerRepository, accountRepository, mediaModule),
  {
    headerRepository: accountHeaderRepoSymbol,
    accountRepository: accountRepoSymbol,
    mediaModule: mediaModuleFacadeSymbol,
  },
);
