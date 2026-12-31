# Security Policy

## Supported Versions

Currently, only the latest on `main` is supported with security updates.

## Reporting a Vulnerability

Report it privately: on GitHub, open the **Security** tab of this repository and select **Report a vulnerability**. If that is unavailable, open a GitHub issue and do not include exploit details, because issues are public.

## Secure development process

Aligned with OWASP Top 10 (2021) as the secure-coding baseline. ASVS is not mandated for this repository.

### CI/CD controls

| Control | Workflow | Tool | Fails the job |
| --- | --- | --- | --- |
| Secret detection | `ci.yml` | gitleaks | Any finding |
| SCA / dependency scanning | `security.yml` | [OSV-Scanner](https://github.com/google/osv-scanner) via `scripts/security/sca-gate.ts` | High and Critical |
| SAST | `security.yml` | CodeQL (`security-extended`) | security-severity ≥ 7.0 (High/Critical) |
| DAST, passive baseline | `dast.yml`, each week and manual | [OWASP ZAP](https://www.zaproxy.org) against the production URLs | High. It has no PR trigger, so it cannot block a merge |
| Pentest / platform assessment | — | — | Out of scope (Security Governance item 10) |
| Container / IaC scanning | — | — | N/A (no production images / IaC in repo) |

The DAST job skips an app until its repository variable (`PROD_HONO_URL` or `PROD_EFFECT_URL`) is set. The active ZAP plans run only on local targets: see the [DAST how-to](../docs/security/dast-how-to.md).

Dependabot (`.github/dependabot.yml`) opens monthly update PRs; it does not replace the SCA gate.

The SCA gate also fails when a PR changes package versions only in `bun.lock`. Raise the package in `package.json`, or add it to `overrides`.

### Severity → CI gate

| Severity | Gate | Exception |
| --- | --- | --- |
| Critical | Fails the job | Not allowlistable. PR label `security-exception` only, Application lead approval |
| High | Fails the job | Timed entry in `.github/security/sca-allowlist.json` (SCA) and/or `security-exception` label |
| Medium / Low | Does not fail the job | Track and fix in normal backlog |

**Exception approval:** Application lead applies the `security-exception` label on the PR (or renews an SCA allowlist entry with a new `expires` date and reason). Infrastructure owns pipeline capability; Application lead owns risk acceptance.

### Finding review and fix targets

| Severity | Reviewer | Target fix time |
| --- | --- | --- |
| Critical | Application lead (+ Infrastructure if pipeline/infra) | 7 days |
| High | Owning developer; escalate to Application lead | 30 days |
| Medium | Owning developer | 90 days |
| Low | Owning developer | Best effort / next dependency bump |

### Local commands

```bash
bun run audit:sca      # same SCA gate as CI
bun run check:security # fallow security candidates (informational; not the CI SAST gate)
```
