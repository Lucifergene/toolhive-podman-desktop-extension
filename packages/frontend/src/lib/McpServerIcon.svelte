<script lang="ts">
/**
 * The approved three-server MCP glyph (docs/design/icon/mcp-servers-icon.svg)
 * with the path data inlined — the webview never loads the source file at
 * runtime. Purely decorative (`aria-hidden`): the strokes and tray dots are
 * `currentColor`, so the consuming surface owns the color through `color`
 * (green while the workload is exactly `running`, muted otherwise).
 */
let { size = 16 }: { size?: number } = $props();
</script>

<svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <g stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3.3" y="1.5" width="17.4" height="4.2" rx="0.85"></rect>
    <rect x="3.3" y="7.1" width="17.4" height="4.2" rx="0.85"></rect>
    <rect x="3.3" y="12.7" width="17.4" height="4.2" rx="0.85"></rect>
    <path d="M12 16.9v2.4m-3.5 1h2.5m2 0h2.5"></path>
    <circle cx="12" cy="20.3" r="1"></circle>
  </g>
  <g fill="currentColor">
    <circle cx="6.1" cy="3.6" r="0.55"></circle>
    <circle cx="6.1" cy="9.2" r="0.55"></circle>
    <circle cx="6.1" cy="14.8" r="0.55"></circle>
  </g>
</svg>
