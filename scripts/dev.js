import { spawn } from 'child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const backend = spawn(npmCmd, ['run', 'dev', '--prefix', 'backend'], {
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env, USE_EMBEDDED_PG: process.env.USE_EMBEDDED_PG || 'true' },
});

const frontend = spawn(npmCmd, ['run', 'dev', '--prefix', 'frontend'], {
  stdio: 'inherit',
  shell: isWin,
});

function shutdown() {
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
