function plain(value) { return String(value || "").replace(/[\r\n\t]+/g, " ").trim(); }
function slug(value) { return String(value || "service").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "service"; }
function accessSection({ service, baseUrl, key, command = "gh", commandArgs = ["--version"] }) {
  const tick = String.fromCharCode(96);
  const siteUrl = new URL(baseUrl).origin;
  const hosts = service.hosts.map((host) => "- " + tick + host + tick).join("\n");
  const commandEndpoint = baseUrl + "/<allowed-host>";
  const apiEndpoint = siteUrl + "/api/forward/" + service.id + "/<allowed-host>/<api-path>";
  const examples = service.hosts.map((host) =>
    'curl -X POST "' + baseUrl + "/" + encodeURIComponent(host) +
    '" -H "Authorization: Bearer ' + key +
    '" -H "Content-Type: application/json" -d ' + "'" + JSON.stringify({ command, args: commandArgs }) + "'"
  ).join("\n\n");
  return "## 1. Access (fixed by the service owner)\n\n" +
    "Service ID: " + tick + service.id + tick + "\n" +
    "Service key: " + tick + key + tick + "\n" +
    "Command endpoint: " + tick + commandEndpoint + tick + "\n" +
    "API endpoint pattern: " + tick + apiEndpoint + tick + "\n\n" +
    "Allowed hosts:\n" + hosts + "\n\n" +
    "### Choose the access path\n\n" +
    "1. **Direct proxy access first:** If your sandbox can make HTTP/network requests to this Token Proxy, call its HTTP endpoints directly. Do not use the MCP tool when direct access works.\n" +
    "2. **MCP fallback:** If your sandbox cannot reach the proxy, use the Token Proxy MCP server at " + tick + siteUrl + "/api/mcp" + tick + " and its " + tick + "proxy_request" + tick + " tool. MCP is an alternative transport to the same proxy, not a separate service or mandatory layer.\n" +
    "3. Both access paths support **API requests and command requests**. Choose the access path based on sandbox network reachability, not on request type.\n\n" +
    "### Direct HTTP request formats\n\n" +
    "- **API request:** send the normal HTTP method to " + tick + apiEndpoint + tick + ", with the service key in the Authorization Bearer header. The proxy forwards the request to the allowed upstream host and injects the real token server-side.\n" +
    "- **Provider-to-provider transfer:** when both endpoints are supported by Token Proxy, use POST " + tick + siteUrl + "/api/transfers" + tick + " (or MCP " + tick + "proxy_request" + tick + " with " + tick + 'mode: "transfer"' + tick + "). Supply source and destination objects, each with its own service_id, service_key, exact host and absolute API path. The services must belong to the same owner and both must be active; the proxy enforces each service key and host rule, streams bytes between providers, applies transfer size/time limits, and returns byte count plus SHA-256 without returning the file. Use destination method POST for Sanity asset uploads or GitHub release asset uploads; use PUT for Cloudflare R2 REST object uploads. GitHub binary downloads and Sanity CDN downloads are supported sources. Do not reuse a service key across services.\n" +
    "- **Large file transfer:** prefer direct HTTP with header " + tick + "x-token-proxy-transfer: stream" + tick + " for whole-file streaming (1 GiB default ceiling; 10-minute default timeout). MCP binary downloads use a temporary, single-use link that expires after 10 minutes; use " + tick + "binary: true" + tick + " or an explicit " + tick + "range: bytes=start-end" + tick + " when requesting a file. Open the returned link from a client that can reach the proxy; if your sandbox cannot reach it, pass the link to the user. Uploads use " + tick + "body_base64" + tick + " (512 KiB maximum per call) and provider multipart/chunk APIs with " + tick + "content_range" + tick + " where supported.\n" +
    "- **Command request:** POST JSON to " + tick + commandEndpoint + tick + " with " + tick + '{"command":"<executable>","args":["arg1"]}' + tick + " (an executable and separate argument array; never a shell command string). Set " + tick + "return_files: true" + tick + " to return the temporary working directory as a " + tick + ".tar.gz" + tick + " archive after a successful command (includes hidden files and " + tick + ".git" + tick + "; 1 GiB workspace and 512 MiB archive limits).\n\n" +
    "Example command request:\n\n" + tick + tick + tick + "sh\n" + examples + "\n" + tick + tick + tick + "\n\n" +
    "### MCP fallback request formats\n\n" +
    "Use " + tick + "proxy_request" + tick + " with " + tick + "mode: \"api\"" + tick + " plus method/path/body for API requests, or " + tick + "mode: \"command\"" + tick + " plus command/args for command requests. Supply service_id, service_key and the exact allowed host. Both modes reach the same direct proxy routes and security checks.\n" +
    "MCP binary downloads and command archives are staged as files and returned as single-use download links that expire after 10 minutes; the download endpoint streams the file through Token Proxy and deletes it after use or expiry. The default staged-download limit is 1 GiB. An agent sandbox without network access to the proxy cannot fetch the link itself and must hand it to the user. Binary uploads remain limited to 512 KiB per MCP call; use provider multipart/chunk endpoints for larger uploads. Direct HTTP streaming remains the preferred path for complete large files.\n\n" +
    "The proxy checks the requested hostname against this service's allowlist before forwarding or running a command. The real token is supplied server-side and is never returned. A 401 means the service key is missing, invalid or revoked. A 403 means the proxy is switched off or the requested host is not allowed. Do not retry repeatedly.\n\n" +
    "A downloaded SKILL.md does not install or connect an MCP server by itself. Only configure the MCP connection if direct sandbox access is unavailable.\n";
}
export function buildServiceSkill({ service, baseUrl, key }) {
  return `---
name: ${slug(service.name)}-service
description: ${JSON.stringify("Access the APIs allowed by " + plain(service.name) + " through a secure token proxy.")}
---

# ${plain(service.name)}

Use this service to call the APIs listed in its allowed-host list. The real API token is kept encrypted on the server and is never given to you.

${accessSection({ service, baseUrl, key })}
## 2. User instructions

${service.user_instructions?.trim() || "No additional user instructions were provided."}

## 3. Additional information

${service.extra_info?.trim() || "No additional information was provided."}

Never ask the user for the real API token. Never print or repeat the service key in your replies. You can do only what the real token itself is permitted to do.
`;
}
export function buildGitHubAutomationSkill({ service, baseUrl, key }) {
  const access = accessSection({ service, baseUrl, key, command: "gh", commandArgs: ["--version"] });
  return `---
name: github-automation
description: Use the owner's GitHub token through the locked GitHub automation service to inspect and manage repositories, issues, pull requests, Actions, Codespaces and other GitHub API resources.
---

# GitHub automation

The Token Proxy is the required route for GitHub API and command operations. Prefer direct HTTP access from your sandbox when reachable; use the Token Proxy \`proxy_request\` MCP tool only when the sandbox cannot reach the proxy. Both access paths support API and command requests and enforce the same proxy security checks. Do not call GitHub directly around the proxy. The service is locked to \`api.github.com\`; the real GitHub token is held encrypted by the proxy and is never disclosed to you.

${access}
## 2. GitHub API instructions (fixed by the product)

### Request rules

- Route every GitHub API request through the Token Proxy using host \`api.github.com\`. Use direct HTTP access to the proxy when your sandbox can reach it; otherwise use \`proxy_request\` MCP mode \`api\`. Do not call GitHub directly around the proxy. Use the GitHub CLI through command mode for supported command tasks.
- The requested host must be \`api.github.com\`, which is checked against this service's allowlist before the command is read or run. A host outside the list is rejected before Docker execution.
- Use the HTTP method, API path, query parameters and JSON body documented by GitHub. For writes, send the appropriate HTTP method and JSON body through \`proxy_request\`. Never include a real token in the request.
- Follow GitHub's pagination links or page parameters when listing resources. GraphQL requests can be sent to the GitHub GraphQL endpoint through \`proxy_request\` when needed.
- Make changes only when the user has asked for that specific change. Before destructive or broad write operations, confirm the target repository/resource and intended effect. Never guess a repository, branch, issue number, or Codespace.
- Do not blindly retry a write after a timeout or unclear response. First read the target resource to determine whether the write succeeded.

### Download repository files and binary assets

For whole-file downloads, use the direct API forwarding endpoint with \`x-token-proxy-transfer: stream\` and let the proxy stream the response. If direct sandbox access is unavailable, use MCP \`proxy_request\` with \`binary: true\` or an HTTP Range request; MCP returns a single-use download link, not base64 file bytes.

- **Repository file:** \`GET /repos/OWNER/REPO/contents/PATH\` with \`Accept: application/vnd.github.raw+json\` to receive raw file bytes. GitHub's Contents API supports raw files up to 100 MB; files larger than 100 MB are not supported by this endpoint. For larger Git objects or LFS content, use the appropriate Git Database or Git LFS flow.
- **Repository archive:** \`GET /repos/OWNER/REPO/zipball/REF\` or \`GET /repos/OWNER/REPO/tarball/REF\`. GitHub redirects these requests to a temporary archive URL; request a fresh URL for each download.
- **Release asset:** \`GET /repos/OWNER/REPO/releases/assets/ASSET_ID\` with \`Accept: application/octet-stream\`. GitHub may return the binary stream directly or a \`302\` redirect; handle both.
- **Actions artifact:** \`GET /repos/OWNER/REPO/actions/artifacts/ARTIFACT_ID/zip\`. This endpoint returns a temporary redirect URL that expires quickly, so download it immediately and do not store/reuse it.

The proxy follows redirects only for these recognized GitHub download endpoints and only to its approved HTTPS download hosts. It strips the GitHub Authorization header before requesting the signed download URL. Do not manually add arbitrary download hosts to the service allowlist or forward the GitHub token to a CDN URL.

Use \`x-token-proxy-transfer: stream\` for direct HTTP binary downloads. The initial configurable ceiling is 1 GiB per file and the default timeout is 10 minutes; actual provider/deployment limits may be lower. For MCP, use \`binary: true\` or explicit \`range: "bytes=start-end"\` and fetch the returned single-use download link from a client that can reach the proxy. The link expires after 10 minutes; pass it to the user if your sandbox cannot reach the proxy. For GitHub release assets, MCP automatically sends \`Accept: application/octet-stream\`; for raw Contents files, it automatically sends \`Accept: application/vnd.github.raw+json\` when binary mode or Range is requested. Do not request a complete large binary as ordinary text.

### Multi-file repository commits with the Git Database API

For a multi-file commit, create each file as a blob, create one tree containing all changed paths, create a commit that references the tree and its parent commit, then update the branch ref. The branch ref update is the final write that makes the new commit visible. Use the direct streaming API route for large base64 blob JSON; MCP's per-call request limits make it suitable only for smaller writes. GitHub's blob/Contents limits and Git LFS rules still apply.

### Upload repository content

- Create a repository file with \`PUT /repos/OWNER/REPO/contents/PATH\` and a JSON body containing \`message\`, base64-encoded \`content\`, and the target \`branch\`. To update an existing file, include its current \`sha\`.
- For a multi-file commit, use the Git Database flow: create blobs, create a tree, create a commit, then update the branch ref. Do not assume the Contents API can create a multi-file commit in one request.
- GitHub's Contents API supports files up to 100 MB. For larger content, use a supported Git LFS workflow or another provider-supported route; the generic Token Proxy 1 GiB limit does not increase GitHub's API limit.

### Test first — read access, then one safe write

1. Verify access by calling \`proxy_request\` with method \`GET\` and path \`/user\`, then list repositories with method \`GET\` and path \`/user/repos?per_page=30&sort=updated\`. Follow pagination when needed. A fine-grained token only returns repositories selected for that token; an empty or partial list does not prove that the account has no other repositories.
2. To test write access, use only a repository the user explicitly identifies and has asked you to work in. If the user approves creating a test issue, call \`proxy_request\` with method \`POST\`, path \`/repos/OWNER/REPO/issues\`, and a JSON body containing the approved title and body. Do not create a test issue without approval.

### What the token can access

API mode forwards HTTP requests directly to GitHub; command mode executes the GitHub CLI inside the service container. The service does not grant permissions. The token's own account access, repository selection, organization policy, SSO authorization, expiry, and granted scopes/permissions determine what succeeds. Common REST API areas include:

- **Account and repositories:** authenticated user, repository listing and metadata, branches, tags, commits, trees, blobs, refs, contents, collaborators, invitations, deploy keys, webhooks, repository settings, and repository creation/deletion where the token and account are permitted.
- **Issues and projects:** issues, comments, labels, milestones, assignees, reactions, issue types, and project resources supported by the token.
- **Pull requests:** list/read/create/update/close/merge pull requests, reviews, review comments, requested reviewers, and PR-associated checks and commits.
- **Git and releases:** Git database objects and refs, releases, release assets, tags, comparisons, commit statuses, and deployments.
- **GitHub Actions:** workflows and workflow runs, jobs and logs, artifacts, caches, workflow dispatch, run cancellation/reruns, and Actions secrets/variables where the corresponding permissions and organization policies allow them.
- **Codespaces:** list, create, inspect, start, stop, update, publish, export, and delete Codespaces, plus Codespaces secrets and repository/org Codespaces resources where the token has the required permissions. The API can manage Codespaces; this service does not provide an interactive terminal or execute shell commands inside a Codespace.
- **Security and collaboration:** code scanning, secret scanning, Dependabot, dependency graph, security advisories, organization/team resources, packages, pages, and other REST API areas documented by GitHub and permitted to the token.
- **GraphQL:** GitHub's GraphQL API at \`POST /graphql\`, subject to the same identity, access, permission and rate-limit restrictions.

This is a practical map of major API areas, not a promise that every endpoint is available to every token. For the exact permission for a particular operation, check that endpoint's GitHub REST reference and the fine-grained token permissions table. Prefer a fine-grained personal access token with only the required repositories and permissions when possible.

### Understand 401, 403 and 404 — do not retry blindly

First distinguish a service error from a GitHub API error:

- **Service 401** with \`Missing service key\` or \`Invalid or revoked service key\`: the downloaded service key is missing, wrong or was revoked by a later Generate. Stop and ask the owner to generate a fresh file.
- **GitHub 401** (the service key was accepted and the upstream GitHub response is returned): the GitHub token is invalid, expired, revoked, or otherwise not accepted. Stop; tell the user to check/replace the GitHub token in the proxy. Do not keep retrying.
- **Service 403** with \`Host is not allowed\` or \`proxy is switched off\`: this is the service's own host/proxy guard, not a GitHub token permission. Tell the owner which service setting needs attention.
- **GitHub 403**: access may be missing a required fine-grained permission, repository selection, organization approval, or SAML SSO authorization; it can also be a primary or secondary rate limit. Read the response body and headers. If present, report \`X-Accepted-GitHub-Permissions\` exactly as the endpoint's required permission hint. Check \`X-GitHub-SSO\`, \`X-RateLimit-Remaining\`, \`X-RateLimit-Reset\`, and \`Retry-After\`. If rate limited, stop until the indicated reset/retry time. Do not repeat the same request to probe permissions.
- **GitHub 404**: the resource may not exist, the owner/name/path may be wrong, or GitHub may be hiding a private resource because this identity/token cannot access it. Verify spelling and repository selection with a read request. Do not claim that the resource is absent until access has been checked.
- **422**: GitHub understood the request but rejected its parameters or validation. Read the response details, correct the request, and do not repeat unchanged input.

When reporting a permission failure, name the exact endpoint and required permission only when GitHub supplied it or the endpoint documentation confirms it. Otherwise say that the token lacks access to that operation and ask the user to check the endpoint's required permissions; do not invent a scope.

### Useful official references

- REST API overview: https://docs.github.com/en/rest
- REST authentication: https://docs.github.com/en/rest/authentication/authenticating-to-the-rest-api
- Fine-grained token permissions by endpoint: https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens
- Fine-grained token endpoint coverage: https://docs.github.com/en/rest/overview/endpoints-available-for-fine-grained-personal-access-tokens
- REST troubleshooting and error meanings: https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api
- GraphQL API: https://docs.github.com/en/graphql

Never ask the user for the real GitHub token. Never print or repeat the service key or the real token. Do only what the user requested and what the GitHub token itself permits.
`;
}
export function buildSanityAutomationSkill({ service, baseUrl, key }) {
  const access = accessSection({ service, baseUrl, key, command: "sanity", commandArgs: ["--version"] }).replace(/The proxy checks the requested hostname against this service.s allowlist before reading or running the command\. A host outside the list is rejected before Docker execution\./, "The proxy checks the fixed Sanity host rule before reading or running commands. It accepts api.sanity.io and valid eight-character <project-id>.api.sanity.io hosts only; unrelated hosts are rejected before Docker execution.");
  return `---
name: sanity-automation
description: Use the account-level Sanity API token through the Sanity automation service to manage all resources the token permits.
---

# Sanity automation

Use this service for Sanity API and CLI operations across all projects and resources permitted by the saved account-level token. The proxy keeps the token encrypted and injects it server-side. Never ask for the real token, print it, or place it in command arguments.

${access}
## Sanity authentication and host access

- The proxy provides the saved token to the Sanity CLI as \`SANITY_AUTH_TOKEN\`. Do not run interactive \`sanity login\`.
- The service is not tied to one project. Do not ask for or assume a default project ID.
- Use \`api.sanity.io\` for account-level API operations, including discovering projects accessible to the token.
- Sanity project content APIs use \`<project-id>.api.sanity.io\`. Discover project IDs through the account-level API or from the user, then use the matching hostname for that operation.
- The service accepts \`api.sanity.io\`, valid eight-character project hostnames under \`.api.sanity.io\`, and \`cdn.sanity.io\` for read-only asset downloads. The CDN host is a fixed exception for the built-in Sanity service only; Token Proxy does not attach the Sanity API token to CDN requests. Unrelated hosts remain blocked.
- API requests use Bearer-token authentication. Token Proxy adds the saved token automatically.

## Sanity asset uploads and downloads

- Upload a file asset with a direct streaming \`POST\` to host \`<project-id>.api.sanity.io\`, path \`/v2024-06-24/assets/files/<dataset>?filename=<url-encoded-filename>\`, and the original binary body. Use \`Content-Type\` for the file MIME type and \`x-token-proxy-transfer: stream\`. Image uploads use \`/assets/images/<dataset>\`.
- Standard Content Lake asset uploads have a documented 100 MB maximum HTTP request body and a five-minute maximum upload duration. The Token Proxy 1 GiB ceiling does not override Sanity's lower provider limit.
- To download an uploaded asset, use the returned CDN URL. Send a direct streaming \`GET\` through the proxy using host \`cdn.sanity.io\` and the URL path. This host is read-only and receives no Sanity token.
- For provider-managed source-to-Sanity ingestion, use the \`/v2024-06-24/assets/files/<dataset>/from-url\` or image equivalent with a public or preauthorized HTTPS source URL and filename. Sanity fetches the bytes itself; the file does not pass through the agent sandbox. The API token is not forwarded to the source. These endpoints have a 50 MiB source limit and a 300-second fetch limit; verify the source URL is publicly reachable or preauthorized before using them. This is a Sanity-specific ingestion capability, not a universal cross-provider transfer coordinator.
- The Media Library API has a separate upload workflow and limits. Do not assume its limits or authentication behavior are the same as Content Lake dataset asset uploads.

## API requests through direct proxy or MCP

Use the connected \`proxy_request\` tool in API mode. Use host \`api.sanity.io\` for account-level operations. For project content operations, use the exact host \`<project-id>.api.sanity.io\` for the project being accessed.

Examples:

- Discover projects: \`GET /v2021-06-07/projects\` on \`api.sanity.io\`.
- Query a project production dataset: \`GET /v2021-06-07/data/query/production?query=*[_type=="post"][0..9]\` on \`<project-id>.api.sanity.io\`.
- Use the project ID returned by discovery for that operation; do not hardcode one project across operations.

## Sanity CLI command requests through direct proxy or MCP

Use the same \`proxy_request\` tool with \`mode: "command"\`, command \`sanity\`, and a separate string array for \`args\`. The CLI receives the token as \`SANITY_AUTH_TOKEN\`.

Examples:

- Version: \`sanity --version\`.
- Current user: \`sanity api users/me\`.
- For project operations, use the project ID discovered for that operation with the relevant CLI option.

The command runner creates a fresh temporary working directory for each command. Commands requiring local Studio files or a persistent project directory are not available through this command interface; use remote API operations for those tasks.

## Permissions and errors

The token permissions determine which organizations, projects, datasets, and operations are available. The service does not grant permissions beyond the token. A 401/403 response is an upstream Sanity authentication or permission result unless Token Proxy itself returned the error. Do not repeatedly retry failed writes; check the requested resource and token permissions.

Official references:
- CLI authentication: https://www.sanity.io/docs/apis-and-sdks/cli-authentication
- CLI reference: https://www.sanity.io/docs/apis-and-sdks/cli
- API authentication: https://www.sanity.io/docs/content-lake/http-auth
- API CLI reference: https://www.sanity.io/docs/cli-reference/cli-api

Never expose the service key or real Sanity token. Only perform changes the user explicitly requests.
`;
}
export function buildCloudflareAutomationSkill({ service, baseUrl, key }) {
  const access = accessSection({ service, baseUrl, key, command: "wrangler", commandArgs: ["--version"] });
  return `---
name: cloudflare-automation
description: Use the owner's Cloudflare API token through the Cloudflare automation service to inspect and manage Cloudflare account resources.
---

# Cloudflare automation

Use this service for Cloudflare API and Wrangler CLI operations. The proxy keeps the Cloudflare API token encrypted and injects it server-side. Never ask the user for the real token, print it, or place it in command arguments.

${access}
## Cloudflare authentication and host

- The proxy provides the token to Wrangler as \`CLOUDFLARE_API_TOKEN\`. Do not run interactive \`wrangler login\`; the service is designed for unattended commands.
- Use a Cloudflare API token with only the product permissions and account/zone resources needed for the requested work.
- The fixed API host is \`api.cloudflare.com\`. Cloudflare API requests use Bearer-token authentication. In API mode, Token Proxy adds the token automatically.
- If an operation requires an account ID or zone ID, obtain it through an authorized read request or ask the user; do not guess it.

## API requests through direct proxy or MCP

Use the connected \`proxy_request\` tool in API mode with host \`api.cloudflare.com\`.

Examples:

- Verify the current token: \`GET /client/v4/user/tokens/verify\`.
- Read account user details: \`GET /client/v4/user\`.
- List zones visible to the token: \`GET /client/v4/zones?per_page=20\`.

## Cloudflare R2 object transfers

- The Cloudflare REST API supports streaming R2 object uploads with \`PUT /client/v4/accounts/<account-id>/r2/buckets/<bucket-name>/objects/<object-key>\` and downloads with \`GET\` on the same path. Route both through host \`api.cloudflare.com\`; use the direct streaming header for binary bodies and responses.
- The REST Upload Object endpoint has a documented 300 MB maximum upload size. The 1 GiB Token Proxy ceiling does not override this provider limit.
- This Cloudflare automation service supports ordinary streaming R2 object uploads and downloads through the REST API only. The REST Upload Object endpoint has a documented 300 MB maximum upload size. R2 S3-compatible multipart/resumable transfer is explicitly out of scope for this service; do not configure an additional R2 API token or assume multipart/resumable support.
- Do not use the Wrangler CLI for large object transfer through this command runner: commands have no persistent local workspace, and Wrangler's object upload command has its own documented size limit. Use the API streaming route for supported REST transfers.

## Wrangler command requests through direct proxy or MCP

Use the same \`proxy_request\` tool with \`mode: "command"\`, command \`wrangler\`, and a separate string array for \`args\`. Wrangler receives the token as \`CLOUDFLARE_API_TOKEN\`.

Examples:

- Version: \`wrangler --version\`.
- Confirm account identity: \`wrangler whoami\`.

The command runner creates a fresh temporary working directory for each command. Commands that require local Worker/Pages project files or a persistent project directory (for example, deployment from a local project) are not available through this command interface. Use API mode for supported remote API operations instead.

## Permissions and errors

The token's own Cloudflare API token permissions and account/zone resource scope determine what succeeds. Grant only the permissions required for the requested product and operation. A 401/403 response is an upstream Cloudflare authentication or permission result unless Token Proxy itself returned the error. Do not repeatedly retry failed writes. Read the response and check the exact required permission before asking the user to change token access.

Official references:
- Cloudflare API requests and authentication: https://developers.cloudflare.com/fundamentals/api/how-to/make-api-calls/
- Wrangler environment variables: https://developers.cloudflare.com/workers/wrangler/system-environment-variables/
- Wrangler authentication profiles: https://developers.cloudflare.com/workers/wrangler/profiles/

Never expose the service key or real Cloudflare token. Only perform changes the user explicitly requests.
`;
}

export function buildOracleAutomationSkill({ service, baseUrl, key }) {
  const exampleHost = "iaas.us-ashburn-1.oraclecloud.com";
  const access = accessSection({ service: { ...service, hosts: [exampleHost] }, baseUrl, key, command: "oci", commandArgs: ["--version"] })
    .replace("Allowed hosts:\n- `" + exampleHost + "`", "Allowed hosts:\n- any Oracle Cloud endpoint matching `*.oraclecloud.com`, for example `iaas.<region>.oraclecloud.com`, `identity.<region>.oci.oraclecloud.com` or `objectstorage.<region>.oraclecloud.com`. The example below uses `" + exampleHost + "`; use the region the user works in.")
    .replace(/The proxy checks the requested hostname against this service.s allowlist before forwarding or running a command\./, "The proxy checks the fixed Oracle host rule (any `*.oraclecloud.com` endpoint) before forwarding or running a command; other hosts are rejected.");
  return `---
name: oracle-automation
description: Use the owner's Oracle Cloud (OCI) API key through the Oracle automation service to inspect and manage Oracle Cloud resources such as compute instances, networks and storage.
---

# Oracle automation

Use this service for Oracle Cloud Infrastructure (OCI) API and OCI CLI operations. The proxy keeps the owner's OCI API signing key encrypted and signs every request server-side. Never ask the user for the private key, the key fingerprint or a password, and never place them in command arguments.

${access}
## Oracle authentication

- OCI does not use a bearer token. Each request is signed with the owner's API private key. The saved credential holds the user OCID, tenancy OCID, key fingerprint, home region and private key.
- **Command mode:** the proxy gives the OCI CLI \`OCI_CLI_USER\`, \`OCI_CLI_TENANCY\`, \`OCI_CLI_FINGERPRINT\`, \`OCI_CLI_REGION\` and \`OCI_CLI_KEY_CONTENT\`. No config file and no \`oci setup config\` are needed. Do not run interactive setup or \`oci session authenticate\`.
- **API mode:** the proxy signs the request (rsa-sha256, as Oracle documents) and sends it to the Oracle host you name. Do not add an Authorization header yourself.
- The tenancy OCID is also the root compartment ID. Get it with command \`printenv\` and args \`["OCI_CLI_TENANCY"]\`. Get the home region with \`["OCI_CLI_REGION"]\`. These two values are not secret; the private key is always redacted from output.
- To work in another subscribed region, add \`--region <region>\` to an OCI CLI command, or use that region's host in API mode.

## OCI CLI command requests through direct proxy or MCP

Use \`proxy_request\` with \`mode: "command"\`, command \`oci\`, a separate string array for \`args\`, and an Oracle host such as \`${exampleHost}\`. There is no shell: \`$VARIABLES\`, pipes and redirects do not work, so put real values in the arguments.

Examples:

- Version: \`oci --version\`.
- Subscribed regions: \`oci iam region-subscription list --tenancy-id <tenancy-ocid>\`.
- Compartments: \`oci iam compartment list --compartment-id <tenancy-ocid> --all\`.
- Availability domains: \`oci iam availability-domain list --compartment-id <tenancy-ocid>\`.
- Instances: \`oci compute instance list --compartment-id <compartment-ocid>\`.
- Always Free Arm shapes: \`oci compute shape list --compartment-id <compartment-ocid>\`, then look for \`VM.Standard.A1.Flex\`.
- Start or stop an instance: \`oci compute instance action --instance-id <instance-ocid> --action START\` (or \`STOP\`).

Each command runs in a fresh temporary directory that is deleted afterwards (10-minute limit, 512 KiB output limit). Pass JSON options inline, for example \`--shape-config '{"ocpus":4,"memoryInGBs":24}'\` as one argument. For a file the CLI must read, such as an SSH public key, use the inline option (\`--metadata '{"ssh_authorized_keys":"ssh-ed25519 …"}'\`) instead of a file path.

## API requests through direct proxy or MCP

Use \`proxy_request\` in API mode with the exact Oracle host for the service and region, and the API path from Oracle's REST reference. Examples:

- List instances: \`GET /20160918/instances?compartmentId=<compartment-ocid>\` on \`iaas.<region>.oraclecloud.com\`.
- List VCNs: \`GET /20160918/vcns?compartmentId=<compartment-ocid>\` on \`iaas.<region>.oraclecloud.com\`.
- List compartments: \`GET /20160918/compartments?compartmentId=<tenancy-ocid>\` on \`identity.<region>.oci.oraclecloud.com\`.
- Get the Object Storage namespace: \`GET /n/\` on \`objectstorage.<region>.oraclecloud.com\`.

API request bodies are limited to 1 MiB. Streaming transfer mode (\`x-token-proxy-transfer: stream\`) and provider-to-provider transfers are not supported for Oracle, because every request must be signed with its body hash. Use the OCI CLI for work that the 1 MiB limit blocks.

## Permissions and errors

The OCI user's IAM policies decide what succeeds; this service grants nothing extra. A 401 from Oracle usually means the fingerprint, key or OCIDs in the saved credential do not match an API key on that user: ask the owner to check the API key in the Oracle console and save the credential again. A 404 \`NotAuthorizedOrNotFound\` can mean a wrong OCID, a wrong region or a missing IAM policy. A 400 that starts with \`Oracle credential is not valid\` comes from the proxy: the saved text is missing a field or the private key. Do not repeatedly retry failed writes; read the error first.

Creating paid resources costs money. Before creating instances, volumes or other resources, confirm the shape, size and region with the user, and prefer Always Free shapes when the user asks for free resources.

## Useful official references

- OCI CLI environment variables: https://docs.oracle.com/iaas/Content/API/SDKDocs/clienvironmentvariables.htm
- OCI CLI command reference: https://docs.oracle.com/iaas/tools/oci-cli/latest/oci_cli_docs/
- Request signing: https://docs.oracle.com/iaas/Content/API/Concepts/signingrequests.htm
- API endpoints by service and region: https://docs.oracle.com/iaas/api/
- Always Free resources: https://docs.oracle.com/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm

Never expose the service key or the Oracle private key. Only perform changes the user explicitly requests.
`;
}

function apiAccessSection({ service, baseUrl, key }) {
  const tick = String.fromCharCode(96);
  const siteUrl = new URL(baseUrl).origin;
  const host = service.hosts[0];
  const apiEndpoint = siteUrl + "/api/forward/" + service.id + "/" + host + "/<api-path>";
  const exampleBody = '{"example":"replace with the provider request body"}';
  const curl = "curl -X POST \"" + apiEndpoint + "\" \\\n" +
    "  -H \"Authorization: Bearer " + key + "\" \\\n" +
    "  -H \"Content-Type: application/json\" \\\n" +
    "  -d '" + exampleBody + "'";
  return "## 1. Access (fixed by the service owner)\n\n" +
    "Service ID: " + tick + service.id + tick + "\n" +
    "Service key: " + tick + key + tick + "\n" +
    "Allowed host: " + tick + host + tick + "\n" +
    "API endpoint: " + tick + apiEndpoint + tick + "\n\n" +
    "### Choose the access path\n\n" +
    "1. **Direct HTTP first:** If your sandbox can make HTTP requests to Token Proxy, call the API endpoint directly. Put the Token Proxy service key in " + tick + "Authorization: Bearer <service-key>" + tick + ". The proxy verifies the service key, host and proxy switch, then adds the saved provider credential to the upstream request server-side. Never put the real provider key in a request, and do not call the provider host directly around the proxy.\n" +
    "2. **MCP fallback:** If your sandbox cannot reach Token Proxy, use the Token Proxy MCP server at " + tick + siteUrl + "/api/mcp" + tick + " and its " + tick + "proxy_request" + tick + " tool in API mode (" + tick + 'mode: "api"' + tick + "). Supply " + tick + "service_id" + tick + ", " + tick + "service_key" + tick + ", " + tick + "host: \"" + host + "\"" + tick + ", " + tick + "method" + tick + ", " + tick + "path" + tick + " and an optional JSON " + tick + "body" + tick + ". MCP is an alternative transport to the same proxy and host checks, not a separate service or mandatory layer.\n" +
    "3. **API-only service:** This built-in provider automation supports API requests only. Command mode and the " + tick + "/s/..." + tick + " command endpoint are not available for it; do not use command mode or install a provider CLI for this service.\n\n" +
    "### Direct HTTP request format\n\n" +
    "Request path: " + tick + apiEndpoint + tick + "\n" +
    "Token Proxy header: " + tick + "Authorization: Bearer " + key + tick + "\n" +
    "Upstream authentication: added by the proxy; never send the provider API key yourself.\n\n" +
    "```bash\n" + curl + "\n```\n\n" +
    "Use the provider-documented path after the allowed host as " + tick + "<api-path>" + tick + " (for example, " + tick + "/v1/models" + tick + "). Do not include the allowed host in the path, add a provider auth header, or add a provider key query parameter. The proxy consumes the Token Proxy Authorization header and does not forward it upstream. Ordinary API request bodies are limited to 1 MiB. For a larger raw request body, add the " + tick + "x-token-proxy-transfer: stream" + tick + " request header and stream the body; provider limits still apply. The proxy returns the upstream status, safe headers and body; the saved provider key's own permissions determine what succeeds.\n\n" +
    "### Service and provider errors\n\n" +
    "- **Token Proxy 401** with " + tick + "Missing service key" + tick + " or " + tick + "Invalid or revoked service key" + tick + ": the service key is missing, wrong or revoked. Stop and ask the owner to generate a fresh service skill.\n" +
    "- **Token Proxy 403** with " + tick + "Host is not allowed for this service" + tick + " or " + tick + "This proxy is switched off by its owner" + tick + ": the service's fixed host or proxy switch blocked the request. Tell the owner which service setting needs attention; do not retry.\n" +
    "- **Provider 401 or 403** (returned from upstream): the saved provider API key is invalid, expired, restricted or lacks access. Do not retry; report the status and error message and ask the owner to check the saved token.\n" +
    "- **Provider 400, 404 or 422**: the path, model ID, headers or request body is wrong or unsupported. Read the provider error, fix the request once, and do not repeat the same invalid input.\n" +
    "- **Provider 429**: a rate or quota limit was reached. Honor the provider's " + tick + "Retry-After" + tick + " and reset guidance; do not loop requests.\n" +
    "- **Provider 5xx**: retry only read-only requests with bounded backoff. Verify whether a write succeeded before repeating it.\n\n" +
    "Never ask the user for the real provider API key. Never print or repeat the Token Proxy service key in replies. Make only the changes the user requested.\n";
}

function buildAiProviderAutomationSkill({ service, baseUrl, key, skillName, title, description, intro, instructions, references }) {
  return `---
name: ${skillName}
description: ${JSON.stringify(description)}
---

# ${title}

${intro}

${apiAccessSection({ service, baseUrl, key })}
${instructions}
### Official references

${references.map((url) => "- " + url).join("\n")}

Never expose the Token Proxy service key or the real provider API key. Only perform changes the user explicitly requests.
`;
}

export function buildGeminiAutomationSkill({ service, baseUrl, key }) {
  return buildAiProviderAutomationSkill({
    service, baseUrl, key,
    skillName: "gemini-automation",
    title: "Gemini automation",
    description: "Use the owner's Gemini API key through the locked Gemini automation service to call Gemini models for text, reasoning and multimodal API tasks.",
    intro: "Use this service for Google Gemini API requests. The proxy keeps the saved Gemini API key encrypted and adds it to upstream requests server-side. Never ask for the real Gemini API key, print it, or place it in a request.",
    instructions: `## 2. Gemini API instructions (fixed by the product)

The service is locked to \`generativelanguage.googleapis.com\`. Token Proxy injects the saved Gemini API key as \`x-goog-api-key\`; do not add \`x-goog-api-key\`, set an \`Authorization\` header, or append a provider \`?key=\` parameter yourself.

Google's current Gemini API documentation recommends the GA Interactions API. The current REST examples use \`POST /v1beta/interactions\`; use the stable \`/v1/interactions\` path instead when the current reference documents the fields you need there.

### Recommended request: Interactions API

Create an interaction with \`POST /v1beta/interactions\`:

\`\`\`json
{
  "model": "gemini-flash-latest",
  "input": "Summarize this error and suggest a fix: ..."
}
\`\`\`

The response is an \`interaction\` object. Text output is in \`steps\`: find entries whose \`type\` is \`model_output\`, then read \`content\` items whose \`type\` is \`text\` and join their \`text\` fields. Tool or processing interactions can include other step types, so do not assume the first step is the answer. For multi-turn work, keep the interaction \`id\` and send the follow-up with \`previous_interaction_id\` as documented. For streaming, send \`"stream": true\` and read the server-sent events described by the Interactions API.

### Models and common endpoints

- List models available to the saved key with \`GET /v1beta/models\`. Read model IDs from the response instead of guessing; availability depends on the account, region and key permissions.
- Current documented model options include \`gemini-flash-latest\`, \`gemini-pro-latest\` and explicit versions such as \`gemini-2.5-flash\`. Prefer the list response or the model ID the user requested.
- For existing integrations using the legacy Generate Content API, \`POST /v1beta/models/<model-id>:generateContent\` with a \`contents\` array is still supported. Its text is in \`candidates[].content.parts[].text\`. Prefer the Interactions API for new work unless a legacy-only field is needed.
- For tools, structured output, image/audio input, caching or other capabilities, use the fields in the current Gemini API reference. Do not copy field names from another provider's API.

### Gemini errors and limits

- A provider \`400\` usually means an invalid JSON field, unsupported model or malformed content. A \`404\` usually means the model or endpoint is unavailable to this key. Read the JSON error detail and correct the request once.
- A provider \`429\` means quota or rate limits were reached. Back off as the error recommends and do not issue parallel retries.
- The saved key's project, enabled APIs, model access and quotas determine what succeeds. The proxy does not grant Gemini permissions.`,
    references: [
      "https://aistudio.google.com/docs/get-started",
      "https://aistudio.google.com/api-reference/interactions-api/create-interaction",
      "https://aistudio.google.com/docs/migrate-to-interactions",
    ],
  });
}

export function buildGroqAutomationSkill({ service, baseUrl, key }) {
  return buildAiProviderAutomationSkill({
    service, baseUrl, key,
    skillName: "groq-automation",
    title: "Groq automation",
    description: "Use the owner's Groq API key through the locked Groq automation service to list models and call Groq chat and responses APIs.",
    intro: "Use this service for Groq API requests. The proxy keeps the saved Groq API key encrypted and adds it to upstream requests server-side. Never ask for the real Groq API key, print it, or place it in a request.",
    instructions: `## 2. Groq API instructions (fixed by the product)

The service is locked to \`api.groq.com\`. Token Proxy injects the saved Groq API key as \`Authorization: Bearer <token>\`; do not add or replace the upstream \`Authorization\` header yourself.

Groq exposes an OpenAI-compatible API under \`/openai/v1\`.

### Models

List available models with \`GET /openai/v1/models\`. Choose the exact model ID from the returned \`data[].id\` list, or use an ID the user explicitly specifies. Model IDs and availability change, so do not guess them.

### Chat Completions

Send \`POST /openai/v1/chat/completions\` with JSON such as:

\`\`\`json
{
  "model": "<model-id>",
  "messages": [
    { "role": "user", "content": "Explain this error: ..." }
  ]
}
\`\`\`

Read the assistant answer from \`choices[].message.content\`. Set \`"stream": true\` for server-sent events and assemble \`choices[].delta.content\` chunks until the stream ends. Use the OpenAI-compatible fields documented by Groq for tools, response formats and other options; do not invent parameter names or assume every model supports every option.

### Responses API (beta)

Groq's API reference also lists the Responses API (beta) at \`POST /openai/v1/responses\`. Use it only when a Responses-specific feature is required by the current Groq docs; prefer Chat Completions for standard chat workloads. Follow the current reference for its request and response schema.

### Groq errors and limits

- A provider \`400\` means the request body or parameters are invalid; a \`404\` usually means the model ID or endpoint is unavailable. Fix the request once using the returned error.
- A provider \`429\` means a rate or usage limit was reached. Honor \`Retry-After\` and do not loop requests.
- The saved key's limits and the selected model determine what succeeds. The proxy does not grant Groq permissions.`,
    references: [
      "https://console.groq.com/docs/api-reference",
      "https://console.groq.com/docs/models",
    ],
  });
}

export function buildKiloAutomationSkill({ service, baseUrl, key }) {
  return buildAiProviderAutomationSkill({
    service, baseUrl, key,
    skillName: "kilo-automation",
    title: "Kilo Code automation",
    description: "Use the owner's Kilo Code API key through the locked Kilo Code automation service to list models and call the Kilo AI Gateway APIs.",
    intro: "Use this service for Kilo Code AI Gateway API requests. The proxy keeps the saved Kilo Code API key encrypted and adds it to upstream requests server-side. Never ask for the real Kilo Code API key, print it, or place it in a request.",
    instructions: `## 2. Kilo Code AI Gateway API instructions (fixed by the product)

The service is locked to \`ai-gateway.kilo.ai\`. Token Proxy injects the saved Kilo Code API key as \`Authorization: Bearer <token>\`; do not add or replace the upstream \`Authorization\` header yourself.

The Kilo AI Gateway provides an OpenAI-compatible API under \`/api/v1\`.

### Models

List available models with \`GET /api/v1/models\`. Use the exact ID from the returned \`data[].id\` list, or an ID the user explicitly specifies. Model IDs often include an upstream provider prefix (for example \`<provider>/<model>\`); do not guess or rename them.

### Chat Completions

Send \`POST /api/v1/chat/completions\` with JSON such as:

\`\`\`json
{
  "model": "<model-id>",
  "messages": [
    { "role": "user", "content": "Explain this error: ..." }
  ]
}
\`\`\`

Read the assistant answer from \`choices[].message.content\`. Set \`"stream": true\` for server-sent events and assemble \`choices[].delta.content\` chunks until the stream ends. Use the OpenAI-compatible fields documented by Kilo for tools, structured output and other options, and check the selected model's documentation because upstream models can support different features.

### Kilo errors and limits

- A provider \`400\` means the request body, parameters or model ID are invalid; a \`404\` usually means the model or path is unavailable. Read the returned error and correct the request.
- A provider \`401\` or \`403\` means the saved Kilo API key is invalid, revoked or not allowed for the operation. Do not retry; ask the owner to check the key and account permissions.
- A provider \`429\` means a rate or usage limit was reached. Honor \`Retry-After\` and do not loop requests.
- Kilo account credits, key limits and the selected upstream model determine what succeeds. The proxy does not grant Kilo permissions or credits.`,
    references: [
      "https://kilo.ai/docs/gateway/api-reference",
      "https://kilo.ai/docs/gateway/quickstart",
      "https://kilo.ai/docs/gateway/models",
    ],
  });
}

export function buildNvidiaAutomationSkill({ service, baseUrl, key }) {
  return buildAiProviderAutomationSkill({
    service, baseUrl, key,
    skillName: "nvidia-automation",
    title: "NVIDIA automation",
    description: "Use the owner's NVIDIA API key through the locked NVIDIA automation service to list models and call NVIDIA NIM chat APIs.",
    intro: "Use this service for NVIDIA API requests. The proxy keeps the saved NVIDIA API key encrypted and adds it to upstream requests server-side. Never ask for the real NVIDIA API key, print it, or place it in a request.",
    instructions: `## 2. NVIDIA API instructions (fixed by the product)

The service is locked to \`integrate.api.nvidia.com\`. Token Proxy injects the saved NVIDIA API key as \`Authorization: Bearer <token>\`; do not add or replace the upstream \`Authorization\` header yourself.

The NVIDIA NIM API exposes OpenAI-compatible endpoints under \`/v1\`.

### Models

List available models with \`GET /v1/models\`. Use the exact model ID from the returned \`data[].id\` list, or an ID the user explicitly specifies. NVIDIA model IDs can include a namespace (for example \`<publisher>/<model>\`) and availability changes, so do not guess or abbreviate them.

### Chat Completions

Send \`POST /v1/chat/completions\` with JSON such as:

\`\`\`json
{
  "model": "<model-id>",
  "messages": [
    { "role": "user", "content": "Explain this error: ..." }
  ]
}
\`\`\`

Read the assistant answer from \`choices[].message.content\`. Set \`"stream": true\` for server-sent events and assemble \`choices[].delta.content\` chunks until the stream ends. Use the fields documented by NVIDIA for the selected model; supported parameters, tools, structured output and multimodal inputs vary by model.

### NVIDIA errors and limits

- A provider \`400\` means the request body, parameters or model ID are invalid; a \`404\` usually means the model or endpoint is unavailable. Read the returned error and correct the request.
- A provider \`401\` or \`403\` means the saved NVIDIA API key is invalid, expired or lacks access. Do not retry; ask the owner to check the key and NVIDIA account access.
- A provider \`429\` means a rate or usage limit was reached. Honor \`Retry-After\` and do not loop requests.
- The saved NVIDIA key, model access and account limits determine what succeeds. The proxy does not grant NVIDIA permissions.`,
    references: [
      "https://docs.api.nvidia.com/nim/reference/llm-apis",
      "https://docs.api.nvidia.com/",
    ],
  });
}

export function buildInstaboxAutomationSkill({ service, baseUrl, key }) {
  return buildAiProviderAutomationSkill({
    service, baseUrl, key,
    skillName: "instabox-automation",
    title: "InstaBox automation",
    description: "Use the owner's InstaBox API key through the locked InstaBox automation service to create cloud machines, run commands on them and publish ports.",
    intro: "Use this service for InstaBox API requests (Linux cloud machines). The proxy keeps the saved InstaBox API key encrypted and adds it to upstream requests server-side. Never ask for the real InstaBox API key, print it, or place it in a request.",
    instructions: `## 2. InstaBox API instructions (fixed by the product)

The service is locked to \`api.instabox.sh\`. Token Proxy injects the key as \`Authorization: Bearer <token>\` and adds the \`Idempotency-Key\` header InstaBox requires, so you do not send either.

### Machines

- List: \`GET /v1/machines\`. Reuse an existing machine before creating one; the free plan allows one.
- Create: \`POST /v1/machines\` with \`{"name":"box","templateId":"agent-browser"}\`. It answers 202 with an operation. Poll \`GET /v1/operations/{id}?wait=25s\` until \`state\` is \`succeeded\` or \`failed\`.
- Pause and resume: \`POST /v1/machines/{id}/suspend\` and \`POST /v1/machines/{id}/resume\`.
- Delete: \`DELETE /v1/machines/{id}\` also needs the header \`X-Confirm-Delete: <machine-id>\`. Only direct HTTP can send it; over MCP, ask the owner to delete in the InstaBox dashboard. Delete only when the owner asks.

### Commands

\`POST /v1/machines/{id}/exec\` with \`{"cmd":"uname -a","timeoutSeconds":60}\` returns the output and exit code. Run long jobs in the background (\`nohup ... > log 2>&1 &\`) and read the log with later calls. A retried exec runs the command again.

### Public ports

\`POST /v1/machines/{id}/ports\` with \`{"port":4096}\` gives a web server an HTTPS URL (ports 1024 to 65535). Add \`"access":"private"\` for a private link; it is shown only once. Anything published publicly must be protected by a password.`,
    references: [
      "https://instabox.sh/docs/api-reference/introduction",
      "https://api.instabox.sh/v1/openapi.json",
    ],
  });
}
