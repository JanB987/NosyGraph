# NosyGraph 0.4.1 prerelease checklist

Review [0.4.1](0.4.1.md) against [0.4.0](0.4.0.md), the previous prerelease. [0.3.1](0.3.1.md) is the stable baseline. Leave existing releases and tags intact. Stop before tagging, pushing or publishing until the maintainer explicitly authorizes those steps.

## Prepare a complete candidate

1. Back up the working tree, including untracked source and tests. Compare the reviewed file list and SHA-256 hashes against the candidate. A checkout of the previous release omits new files under `src/`. Never clean or reset the working tree to prepare a release. If a text hash changes on checkout, verify whether only CRLF became LF under `.gitattributes`. Record each such difference. Compare packaged files byte for byte.
2. Include reviewed source, tests, build configuration, lockfile, license, documentation and tracked assets. Exclude local proposals, recovery copies, workspace files, settings, vault data, dependencies, logs and credentials. Inspect the source archive, documentation, screenshot pixels and metadata for personal information. Review any history that would become public. Editing current files leaves earlier commits intact.
3. Check that `manifest.json`, `package.json`, both root version fields in `package-lock.json` and the new `versions.json` key use `0.4.1`. Retain ID `nosygraph`. Require `minAppVersion: "1.5.3"` and `isDesktopOnly: true` in the manifest and `"0.4.1": "1.5.3"` in `versions.json`. Review the [README](../../README.md), [changelog](../../CHANGELOG.md), [upgrade instructions](../upgrade.md) and [candidate notes](0.4.1.md) together.

## Verify the release commit

Use an isolated clean checkout of the reviewed commit outside all vaults. Record the commit, Node and npm versions, test inventory and results privately. Run each command separately in PowerShell and investigate every failure.

```powershell
git status --porcelain --untracked-files=all
node --version
npm.cmd --version
npm.cmd ci
npm.cmd test -- --pool=threads --maxWorkers=1
npm.cmd run typecheck
npm.cmd run typecheck:architecture
npm.cmd run lint
npm.cmd run build
node --check main.js
git diff --check
git status --porcelain --untracked-files=all
Get-FileHash -Algorithm SHA256 -LiteralPath main.js,manifest.json,styles.css
```

- Require zero diagnostics from both TypeScript checks. The default check includes the entire source tree and tests. The architecture check independently verifies the domain and application boundary.
- Require complete test discovery, passing tests and lint, valid JavaScript and a clean checkout before and after the build. Check the release diff with `git diff --check 0.4.0 HEAD`.
- Run `node docs/date-handles.cjs` separately from the checkout root with Edge installed and Playwright available to Node. If Playwright is installed outside the project, set `PW` to its module path. This offline script checks keyboard access to warnings, date previews, modifier keys and cancellation with synthetic notes. Record live Obsidian checks separately.
- Scan production source and bundle for regex lookbehind on older WebKit. The current YAML dependency uses guarded regular expressions. Simulate rejection of lookbehind and verify both startup and a YAML read/write round trip. Verify that the bundle includes YAML support and requires only Obsidian externally.
- Rebuild independently from the same commit with the same tool versions. Compare all three hashes with the reviewed artifacts, account for approved metadata edits and retest any changed runtime. Copy only `main.js`, `manifest.json` and `styles.css` to an empty staging directory outside the repository and vaults. Verify names, sizes and hashes again. Keep checksums in the release description and evidence outside the package.

## Check installation and rollback

For 0.4.0, automated checks passed on Windows with Obsidian 1.5.3. Fresh installation, upgrade from 0.3.1 and backup recovery passed in automated Windows tests on Obsidian 1.16.2. Graph dragging failed in touch emulation. Mobile is excluded from this prerelease.

The maintainer tests in Obsidian using disposable vaults and their own fixtures. Check a fresh installation and an upgrade from 0.3.1. Back up notes, settings and all three previous assets first. Disable NosyGraph, install the matched set under `.obsidian/plugins/nosygraph/`, preserve `data.json` and reload. Leave standalone NosyGantt untouched.

Verify startup, mode switching, settings and shortcuts, Lens selection and dragging, date handles and modifiers, grouping warnings, saved order and reopening. Check Graph badges on selected nodes and while holding the reveal key. In Gantt, check compact rows at narrow and wide widths and inspect details using both hover and keyboard focus. For upgrades, verify the [manual styling migration](../upgrade.md#from-published-031) and [project LinkType selections](../upgrade.md#check-inherited-selections).

Check for unexpected note changes. Check root defaults, Freeze and styling opt-outs after reload. Record desktop OS and Obsidian versions, including minimum-version coverage. Require explicit acceptance of the candidate.

For rollback, disable the plugin and check for intervening edits. Restore the previous three assets together, verify their hashes and reload. Reverting the plugin leaves note and settings changes in place. Review differences against backups before restoring any data. See the [upgrade guide](../upgrade.md).

## Publish only with approval

Verify the remote repository, branch and unused tag `0.4.1`. Create the annotated tag on the approved commit and push both with authorization. Confirm the remote tag resolves to the verified commit. Draft a GitHub release for that tag, select **Set as a pre-release**, leave **Latest** off and attach only the three staged files. Include compatibility limits, known issues, checksums and installation and rollback links.

After publication, verify the prerelease flag, tag target and source archive. Download all three assets into a fresh directory and compare sizes and SHA-256 hashes against staging. Review external checker results. Stop distribution on any mismatch and report the discrepancy before making further changes.
