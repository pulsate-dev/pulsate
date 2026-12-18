import { Cat, Ether } from '@mikuroxina/mini-fn';

import { prismaClient } from '../adaptors/prisma.ts';
import { DriveController } from './adaptor/controller/drive.ts';
import { prismaMediaRepo } from './adaptor/repository/prisma.ts';
import { fetchMediaService } from './service/fetch.ts';

export const mediaRepository = prismaMediaRepo(prismaClient);

export const fetchMediaServiceInstance = Ether.runEther(
  Cat.cat(fetchMediaService).feed(Ether.compose(mediaRepository)).value,
);

export const driveController = new DriveController(fetchMediaServiceInstance);
