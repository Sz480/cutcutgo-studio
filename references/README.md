# Local reference snapshots

This folder contains local upstream downloads used to compare the Studio implementation with the original projects. The source trees and ZIP archives are intentionally ignored by the Studio Git repository: together they are about 128 MB and include upstream binaries and large reference assets. They have been left in place and unmodified.

| Local path | Upstream | Snapshot |
| --- | --- | --- |
| `cutcutgo-main/` and `cutcutgo-main.zip` | <https://github.com/virtualabs/cutcutgo> | `main` source archive downloaded locally |
| `inkscape-cutcutgo-main/` and `inkscape-cutcutgo-main.zip` | <https://github.com/virtualabs/inkscape-cutcutgo> | `main` source archive downloaded locally |

The Maker is reported to run CutCutGo firmware release 1.0. The Studio README previously recorded build `972f570`; record the release's exact asset name or source revision here if it is verified against the device. The local `cutcutgo-main` snapshot is not evidence that it matches the installed release.

Keep upstream files in these directories unchanged. Make Studio changes in the tracked application folders, and record any upstream revision used to validate device behavior in [`../docs/PROJECT_CONTEXT.md`](../docs/PROJECT_CONTEXT.md).
