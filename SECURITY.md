# Security Policy

## Supported versions

Only the latest published release tag is supported:

| Version | Supported |
| ------- | --------- |
| latest `vX.Y.Z` tag | ✅ |
| earlier versions | ❌ |

## Reporting a vulnerability

Please report vulnerabilities through **GitHub's private vulnerability
reporting**: open the repository's **Security** tab and use
**Report a vulnerability**. Do not open a public issue for security problems.

Include what you found, how to reproduce it, and its impact. You will get an
acknowledgement within a few days. Please avoid public disclosure until a fix
is released.

## Scope notes

- The packaged extension ships **no separately installed npm dependency
  tree** — the image has no `node_modules`. It does contain *bundled*
  third-party frontend code (Svelte, tinro, Font Awesome assets) compiled
  into `media/`, so advisories should be assessed against shipped usage,
  not by dependency classification alone.
- The OCI image is a `scratch` final stage: no shell, no package manager, no
  runtime — only the extension payload (`dist/`, `media/`, manifest, license).
- ToolHive itself and Podman Desktop are out of scope; report issues with
  those projects to their own trackers.
