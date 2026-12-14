import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const environment = {
  ...process.env,
  NEKA_TEST_HEADED: '1',
  NEKA_TEST_SLOW_MO_MS: process.env.NEKA_TEST_SLOW_MO_MS ?? '180',
};

if (!environment.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH && process.platform === 'win32') {
  const chromeCandidates = [
    process.env.ProgramFiles && `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
    process.env['ProgramFiles(x86)'] && `${process.env['ProgramFiles(x86)']}\\Google\\Chrome\\Application\\chrome.exe`,
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
  ].filter(Boolean);
  const installedChrome = chromeCandidates.find(candidate => existsSync(candidate));
  if (installedChrome) environment.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = installedChrome;
}

if (!process.env.npm_execpath) {
  console.error('Run this command through npm: npm run test:formal-app:visible');
  process.exit(1);
}

const child = spawn(process.execPath, [process.env.npm_execpath, 'run', 'test:formal-app'], {
  env: environment,
  stdio: 'inherit',
});

child.on('error', error => {
  console.error('Unable to start the visible browser test suite:', error.message);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`Visible browser test suite stopped by ${signal}.`);
    process.exitCode = 1;
    return;
  }
  process.exitCode = code ?? 1;
});
