# Security Policy

MaintainerOS is local-first: it requests no tokens, makes no network calls
with your data, and stores everything in your browser's localStorage.

## Reporting a vulnerability
Please do **not** open a public issue for security problems. Contact the
maintainer privately through GitHub (profile: mohanrathodmr) with steps to
reproduce. You can expect an acknowledgement within a few days.

## Scope notes
- Imported JSON is parsed defensively and rendered with HTML escaping;
  report any path where imported text can inject markup or script.
- Exported workspace files may contain private issue text — treat them like
  any backup and store them accordingly.
