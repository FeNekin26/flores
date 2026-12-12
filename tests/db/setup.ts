import { execFileSync } from 'node:child_process';
import path from 'node:path';

export default function setup() {
  execFileSync(path.resolve(__dirname, '../../scripts/db-test-up.sh'), {
    stdio: 'inherit',
  });
}
