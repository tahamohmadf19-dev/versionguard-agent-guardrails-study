# Privacy Policy — VersionGuard

- **Zero Telemetry:** VersionGuard collects no analytics, crash reports, usage counters, or machine identifiers.
- **Offline Execution:** Core analysis (`check`, `inspect`, `explain`, `baseline`, `hook`) requires no internet connection and initiates zero outbound TCP/HTTP connections.
- **Secret Exclusion:** `.env` and `.env.*` files are blocked at the sandboxed filesystem boundary and never read or included in diagnostic output.
- **Third-Party Coding Agents:** When integrated with external AI coding agents (such as Claude Code), those agents operate under their respective providers' privacy terms and transmit prompt context (including structured `[VersionGuard Advisory]` diagnostics returned via `additionalContext`) to their configured model endpoints.
