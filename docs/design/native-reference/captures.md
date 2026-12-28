# Capture index and comparison map

All captures in [`captures/`](captures/) are **1440×900 PNGs**, live Podman Desktop v1.31.0, existing zoom 0.5. Each stem below has both `-light-` and `-dark-` variants. `app` means the ToolHive extension **inside** the host, not a standalone mock. Compare the same theme; no screenshots were rescaled.

## Native pages

- `containers-{theme}-native.png`: primary resource list, status filters, toolbar, actions, populated rows.
- `pods-{theme}-native.png`: centered native empty state, icon, title and primary action.
- `images-{theme}-native.png`: populated resource table without status-filter tabs; primary/secondary action hierarchy.
- `volumes-{theme}-native.png`: populated simple resource collection and compact actions.
- `container-detail-{theme}-native.png`: supplemental **Summary** view of the same running atlassian container; native detail header/tabs, section titles, label/value density and full-height surface. No workload action was invoked.
- `preferences-appearance-{theme}-native.png`: supplemental preference fields, labels, native control affordances and theme source. No preference except the explicitly authorized appearance mode was changed.

## Servers — native analogue: Containers

- `servers-all-{theme}-app.png`
- `servers-running-{theme}-app.png`
- `servers-transitioning-{theme}-app.png` — empty filtered result; additionally compare Pods empty state.
- `servers-stopped-{theme}-app.png`
- `servers-attention-{theme}-app.png`
- `servers-type-local-{theme}-app.png`
- `servers-type-remote-{theme}-app.png`
- `servers-group-default-{theme}-app.png` — default is the only live group; no group was created for this review.

## Registry — native analogues: Images / Volumes

- `registry-cards-{theme}-app.png` — compare surface/token hierarchy, gutter and control geometry to Images; native resource pages do not contain a three-column catalog, so card-grid specifics are explicitly adaptations in S6.
- `registry-list-{theme}-app.png` — compare list density and row surfaces to Volumes.
- `registry-type-local-{theme}-app.png`
- `registry-type-remote-{theme}-app.png`

Live catalog count was 109. Catalog ordering changes after reload, so theme pairs preserve layout structure, not identical item names. This is an evidence limitation, not proof of a theme-induced ordering defect.

## Settings — native analogues: Preferences / Volumes

- `settings-connection-{theme}-app.png` — Preferences control and label hierarchy.
- `settings-registry-{theme}-app.png` — Preferences input affordances; visible public OAuth fields only, no values submitted.
- `settings-secrets-{theme}-app.png` — Volumes resource-list surfaces/density; **names only**, no stored secret values requested or revealed.
- `settings-diagnostics-{theme}-app.png` — section/label typography; whitespace is expected for genuinely short content.

## Detail — native analogue: Container Detail Summary

- `detail-overview-{theme}-app.png`
- `detail-tools-{theme}-app.png`
- `detail-configuration-{theme}-app.png` — environment keys and secret references, not stored credential values.
- `detail-logs-{theme}-app.png` — live logs, so compare layout/toolbar only, not content. Native Summary supplies the shell/tab/surface reference; these are not a like-for-like terminal-widget comparison.

## Restoration and measurement artifacts

- `appearance-restored-system-native.png`: original **system** appearance mode restored after supplementary capture. It is an audit receipt, not a light/dark comparison image.
- `metrics/{capture-stem}.json`: computed CSS geometry/type/surface observations for every primary/supplemental comparison capture; use CSS coordinates rather than measuring screenshot pixels against CSS constants.
- `capture-log.json`: completed main-matrix names (**48**); four supplemental comparisons and restoration produce **53 PNGs total**.
- `capture_run.py`, `supplemental_captures.py`, `cdp_raw.py`: reproducible navigation/capture helpers, including restoration `finally` blocks. The native initial outer window, zoom and stale live bundle caveat are recorded in [spec.md](spec.md#0-authority-evidence-and-limitations).
