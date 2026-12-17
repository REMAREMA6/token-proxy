# Oracle automation service

Status: built on `work/oracle-automation` (2026-12-16). Requested by the owner: "I want to create an Oracle automation service".

## Why Oracle is different

GitHub, Sanity and Cloudflare each use one bearer token, which the proxy puts in a header.
Oracle Cloud (OCI) has no bearer token. Every request is **signed** with an RSA private key,
and the request names the key by tenancy OCID, user OCID and key fingerprint. So the proxy
must hold several values for one service and sign each request itself.

## What the owner saves as the token

One text value, made of two parts:

1. The **config preview** Oracle shows after adding an API key (Profile → API keys → Add API key):

   ```
   [DEFAULT]
   user=ocid1.user.oc1..…
   fingerprint=aa:bb:…
   tenancy=ocid1.tenancy.oc1..…
   region=af-johannesburg-1
   key_file=<path to your private keyfile> # TODO
   ```

2. The **private key** file (`-----BEGIN PRIVATE KEY----- … -----END PRIVATE KEY-----`), pasted below it.

**How the owner adds it (2026-12-17, owner's choice: "upload and then paste"):** Add token →
**Oracle Cloud key** → upload the private key file (`.pem`) and paste the configuration file
preview into the text box. The page joins the two (config, blank line, key) and sends them as the
token value. The page refuses the public key file and reports missing `user/fingerprint/tenancy/region`
lines before sending; the server (`/api/proxies`) parses any value that contains a private key and
returns `400 Oracle key: …` if it is incomplete, so mistakes show up when saving, not on first use.

If the text is pasted into the ordinary single-line token field instead, newlines are removed. The parser still works, because
the known `name=` keys separate the values and the PEM markers find the key. `key_file` is ignored.
An encrypted key works if `pass_phrase=` is added.

## How it works

| part | file | what it does |
|---|---|---|
| credential parser, host rule, CLI env, signer | `lib/oracle.js` | parses the saved text; accepts any `*.oraclecloud.com` host; builds the OCI CLI variables; signs requests (rsa-sha256, Oracle's documented scheme) |
| command mode | `lib/command-runner.js` | for the Oracle template, the CLI gets only `OCI_CLI_USER/TENANCY/FINGERPRINT/REGION/KEY_CONTENT`, no generic `TOKEN`/`GH_TOKEN` variables. The saved text, the key and the pass phrase are scrubbed from output and returned files |
| API mode | `app/api/forward/.../route.js` | signs each request after the body is read. No bearer header. Streaming transfer mode is refused (the body hash must be signed) |
| host rule | both routes | the Oracle template accepts any `*.oraclecloud.com` endpoint (regional hosts). The stored service host is `oraclecloud.com` |
| template | migration `006_oracle_automation_template.sql`, services API, generate route, UI | new built-in template `oracle`, label "Oracle automation" |
| SKILL.md | `lib/service-skill.js` → `buildOracleAutomationSkill` | tells the agent how to use `oci` in command mode and signed API mode |
| CLI | `Dockerfile` | installs `oci-cli` in a Python venv at `/opt/oci-cli`, linked to `/usr/local/bin/oci` |

## Checks done

- The OCI CLI was run with only the environment variables (no config file) against a local mock:
  it signed the request and wrote nothing to HOME.
- Our signatures were compared with Oracle's own Python SDK (`oci.signer.Signer`) for the same
  GET and POST: same signed header list and **byte-identical signatures**.
- `scripts/test-oracle-automation.mjs` (unit): parsing (multi-line and single-line), errors,
  host rule, signature verifies with the public key, CLI environment, key redaction in output
  and in returned files, other templates unchanged.
- `scripts/test-oracle-route.mjs` (end to end, in CI): creates a proxy with an Oracle credential
  and an Oracle service, generates the SKILL.md, sends signed GET and POST requests to the mock
  upstream and verifies the signatures, checks the host rule, refuses stream mode, runs
  `printenv` in command mode, and checks the error for a proxy that does not hold an Oracle credential.

## Not included (later, if needed)

- Streaming transfer and provider-to-provider transfer for Oracle (needs unsigned-body support,
  which OCI allows only for some Object Storage calls).
- Instance-principal or session-token auth.
