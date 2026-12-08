import { Ether, Option, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { MediaNotFoundError } from '../model/errors.ts';
import type { Medium, MediumID } from '../model/medium.ts';
import { type MediaRepository, mediaRepoSymbol } from '../model/repository.ts';
import { MediumAction, MediumPolicy } from '../policy/mediumPolicy.ts';

export class FetchMediaService {
  readonly #mediaRepository: MediaRepository;
  constructor(mediaRepository: MediaRepository) {
    this.#mediaRepository = mediaRepository;
  }

  async fetchMediaByAuthorID(
    principal: Principal<AccountID>,
    authorID: AccountID,
  ): Promise<Result.Result<Error, Medium[]>> {
    const authorized = MediumPolicy.authorize(
      principal,
      MediumAction.read,
      authorID,
      {},
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    const res = await this.#mediaRepository.findByAuthor(authorID);
    return Option.okOrElse(
      () => new MediaNotFoundError('Failed to fetch media', { cause: null }),
    )(res);
  }

  async fetchMediaByID(
    mediumID: MediumID,
  ): Promise<Result.Result<Error, Medium>> {
    const res = await this.#mediaRepository.findById(mediumID);
    return Option.okOrElse(
      () => new MediaNotFoundError('Failed to fetch media', { cause: null }),
    )(res);
  }
}
export const fetchMediaServiceSymbol =
  Ether.newEtherSymbol<FetchMediaService>();
export const fetchMediaService = Ether.newEther(
  fetchMediaServiceSymbol,
  ({ mediaRepository }) => new FetchMediaService(mediaRepository),
  {
    mediaRepository: mediaRepoSymbol,
  },
);
