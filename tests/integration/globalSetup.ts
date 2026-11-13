import { execFileSync } from 'node:child_process';

import type { TestProject } from 'vitest/node';

export default function setup(project: TestProject): void {
  // Containers are left running so that re-runs and watch mode do not wait for them to start again.
  execFileSync(
    'docker',
    [
      'compose',
      '-f',
      'compose.yaml',
      '-f',
      'compose.test.yaml',
      'up',
      '--detach',
      '--wait',
      'db',
      'kv',
    ],
    { stdio: 'inherit' },
  );
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, ...project.config.env },
  });
}
