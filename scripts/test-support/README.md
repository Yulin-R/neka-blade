# Historical browser verification helpers

These focused helpers reproduce the PR 6 browser timing and reward-branch checks. They are tracked test tooling; generated logs, screenshots, and JSON reports remain under the ignored `evidence/pr6-fix-20261212/` tree.

Run commands from the repository root after `npm ci`. Playwright Chromium must be installed, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to a local Chrome executable. Baseline modes use `git show` to load historical test sources, so use a clone that contains the recorded commits (a full clone does). Baseline commands are expected to exit nonzero because they reproduce the old failure.

## Guardian timing

PowerShell:

```powershell
$env:GUARDIAN_STRESS_MODE = 'baseline'
node scripts/test-support/guardian-stress-runner.mjs
$env:GUARDIAN_STRESS_MODE = 'stress'
node scripts/test-support/guardian-stress-runner.mjs
Remove-Item Env:GUARDIAN_STRESS_MODE
```

Bash:

```bash
GUARDIAN_STRESS_MODE=baseline node scripts/test-support/guardian-stress-runner.mjs
GUARDIAN_STRESS_MODE=stress node scripts/test-support/guardian-stress-runner.mjs
```

## Workshop and character-skill timing

PowerShell:

```powershell
$env:WORKSHOP_STRESS_MODE = 'stress'
node scripts/test-support/workshop-stress-runner.mjs
$env:STRESS_TEST = 'character-skills'
node scripts/test-support/workshop-stress-runner.mjs
Remove-Item Env:WORKSHOP_STRESS_MODE, Env:STRESS_TEST
```

Bash:

```bash
WORKSHOP_STRESS_MODE=stress node scripts/test-support/workshop-stress-runner.mjs
WORKSHOP_STRESS_MODE=stress STRESS_TEST=character-skills node scripts/test-support/workshop-stress-runner.mjs
```

The first command stresses the full camp-workshop browser route. The second runs the two character-skill reaction scenarios used in the historical regression check.

## Reward branches

PowerShell:

```powershell
$env:REWARD_TEST_MODE = 'baseline'
$env:REWARD_TEST_ROLL = '0.99'
node scripts/test-support/verify-reward-branches.mjs
$env:REWARD_TEST_MODE = 'fixed'
$env:REWARD_TEST_ROLL = '0'
node scripts/test-support/verify-reward-branches.mjs
$env:REWARD_TEST_ROLL = '0.99'
node scripts/test-support/verify-reward-branches.mjs
Remove-Item Env:REWARD_TEST_MODE, Env:REWARD_TEST_ROLL
```

Bash:

```bash
REWARD_TEST_MODE=baseline REWARD_TEST_ROLL=0.99 node scripts/test-support/verify-reward-branches.mjs
REWARD_TEST_MODE=fixed REWARD_TEST_ROLL=0 node scripts/test-support/verify-reward-branches.mjs
REWARD_TEST_MODE=fixed REWARD_TEST_ROLL=0.99 node scripts/test-support/verify-reward-branches.mjs
```

The fixed runs exercise both legal reward outcomes.
