# F18 independent review

Reviewer: f18_map_archive_audit, one follow-up; read-only, no file changes, servers or browsers.
Reviewed codex/demo-sync working tree at HEAD 9df90f1. No blocking defects found.

- Checked S01/S11 explicit receipts, optional old-v1 compatibility, S11 completion precondition and S12.
- Checked saved-settlement-only feedback, S09 incomplete withdrawal, S10 failure, actual credited XP and material loss.
- Checked revive metadata without settlement, final death wiring, free archive, SUMMARY Enter guard, markup/styles/routes and test sources.
- Ran node --test tests/camp-story.test.mjs tests/game-session.test.mjs tests/save-store.test.mjs: 30/30.
- Ran progression tests selected by two revives, hard death, saving a settlement failure and out-of-order commands: 4/4.
- JS syntax and scoped diff checks passed.
- Read the eight-group browser report; did not independently rerun browsers or inspect screenshots. Main thread owns current full gate and visual acceptance.

Legal checkpoint/boss-loot fixtures isolate UI and do not prove full combat input. Entity NPC interaction, continuous camp layout, controller and human narrative experience remain outside this subset.
Reviewer checkpoint saved and verified: mem_5eb0a3694d7e4ed2.
