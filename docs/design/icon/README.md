# MCP Servers icon

The icon keeps the approved three-server-to-endpoint motif, but follows
Podman Desktop's low-emphasis sidebar treatment: centered 24×24 vector, thin
`currentColor` outline, transparent background, no colored tile. Small status
lights remain solid so the three server rows stay legible at sidebar size.

- [`mcp-servers-icon.svg`](mcp-servers-icon.svg) is the themeable vector source.
- [`mcp-servers-icon.png`](mcp-servers-icon.png) is a 1024×1024 transparent
  raster preview in neutral gray for the dark sidebar.
- [`mcp-servers-icon-preview.png`](mcp-servers-icon-preview.png) shows the icon
  at sidebar scale.

The style reference is Podman Desktop's own icon work: its [icon cleanup PR
#644](https://github.com/containers/podman-desktop/pull/644) documents the
centered 24×24 base; [PR #1253](https://github.com/containers/podman-desktop/pull/1253)
removes padding from sidebar icons; and [PR #1276](https://github.com/containers/podman-desktop/pull/1276)
discusses subdued gray outlines for dark-mode navigation. The glyph itself is
original; it does not use the ToolHive or Model Context Protocol logo.

This is a design asset only. The packaged extension icon at
`packages/backend/icon.png` has not been replaced yet.
