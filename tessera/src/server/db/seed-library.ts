import { log } from '../log';
import { pool } from './client';
import { seedLibrary } from './library';

// Command line: `npm run db:library`. Loads the public sample sets.
seedLibrary()
  .then((added) => log.info({ added }, 'sample library ready'))
  .catch((err) => {
    log.error({ err }, 'sample library failed');
    process.exitCode = 1;
  })
  .finally(() => pool.end());
