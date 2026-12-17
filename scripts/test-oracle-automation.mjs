// Unit tests for the Oracle (OCI) automation service: credential parsing, request
// signing, host rule and the OCI CLI command environment. Needs no database or server.
import assert from "node:assert/strict";
import { createHash, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isOracleHost, parseOracleCredential, signOracleRequest, OracleCredentialError } from "../lib/oracle.js";
import { runCommand } from "../lib/command-runner.js";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
const der = createPublicKey(privateKey).export({ type: "spki", format: "der" });
const fingerprint = createHash("md5").update(der).digest("hex").match(/../g).join(":");
const user = "ocid1.user.oc1..aaaaaaaatestuser0123456789";
const tenancy = "ocid1.tenancy.oc1..aaaaaaaatesttenancy0123456789";
const saved = `[DEFAULT]
user=${user}
fingerprint=${fingerprint}
tenancy=${tenancy}
region=af-johannesburg-1
key_file=<path to your private keyfile> # TODO

${pem}OCI_API_KEY
`;

// 1. Parsing: multi-line, and the same text with every newline removed (single-line field).
for (const text of [saved, saved.replace(/\r?\n/g, "")]) {
  const credential = parseOracleCredential(text);
  assert.equal(credential.user, user);
  assert.equal(credential.tenancy, tenancy);
  assert.equal(credential.fingerprint, fingerprint);
  assert.equal(credential.region, "af-johannesburg-1");
  assert.equal(credential.key.replace(/\s+/g, ""), pem.replace(/\s+/g, ""));
}
assert.throws(() => parseOracleCredential("user=" + user), OracleCredentialError);
assert.throws(() => parseOracleCredential(saved.replace(/tenancy=.*\n/, "")), /tenancy OCID/);
assert.throws(() => parseOracleCredential(saved.replace(/fingerprint=.*\n/, "fingerprint=zz\n")), /fingerprint/);
const otherKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
assert.throws(() => parseOracleCredential(saved.replace(pem, otherKey.replace(/[A-Za-z]/, "!"))), OracleCredentialError);

// 2. Host rule.
for (const host of ["iaas.af-johannesburg-1.oraclecloud.com", "identity.us-ashburn-1.oci.oraclecloud.com", "objectstorage.eu-frankfurt-1.oraclecloud.com"]) assert.ok(isOracleHost(host), host);
for (const host of ["oraclecloud.com.evil.com", "evil-oraclecloud.com", "api.github.com", "oraclecloud.com"]) assert.ok(!isOracleHost(host), host);

// 3. Signing: GET signs date, (request-target), host; POST also signs the body headers.
const credential = parseOracleCredential(saved);
const date = new Date("2026-12-16T22:00:00Z");
for (const [method, body] of [["GET", undefined], ["POST", Buffer.from('{"displayName":"vm"}')]]) {
  const url = new URL("https://iaas.af-johannesburg-1.oraclecloud.com/20160918/instances?compartmentId=" + tenancy);
  const headers = new Headers();
  const { signingString, names } = signOracleRequest({ method, url, headers, body, credential, date });
  assert.equal(headers.get("date"), "Wed, 16 Dec 2026 22:00:00 GMT");
  assert.equal(headers.get("host"), url.host);
  const auth = headers.get("authorization");
  assert.match(auth, new RegExp('^Signature version="1",keyId="' + tenancy.replace(/\./g, "\\.") + "/" + user.replace(/\./g, "\\.") + "/" + fingerprint + '",algorithm="rsa-sha256",headers="'));
  assert.ok(signingString.includes("(request-target): " + method.toLowerCase() + " /20160918/instances?compartmentId="));
  if (method === "POST") {
    assert.deepEqual(names, ["date", "(request-target)", "host", "content-length", "content-type", "x-content-sha256"]);
    assert.equal(headers.get("x-content-sha256"), createHash("sha256").update(body).digest("base64"));
    assert.equal(headers.get("content-length"), String(body.length));
  } else {
    assert.deepEqual(names, ["date", "(request-target)", "host"]);
  }
  const signature = Buffer.from(auth.match(/signature="([^"]+)"/)[1], "base64");
  assert.ok(verify("sha256", Buffer.from(signingString), createPublicKey(privateKey), signature), "signature must verify with the public key");
}

// 4. Command mode: the OCI CLI gets its own variables; secrets never come back.
const keyBody = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
const env = await runCommand({ command: "env", args: [], token: saved, host: "iaas.af-johannesburg-1.oraclecloud.com", template: "oracle" });
assert.equal(env.exit_code, 0, env.stderr);
assert.match(env.stdout, new RegExp("OCI_CLI_USER=" + user.replace(/\./g, "\\.")));
assert.match(env.stdout, new RegExp("OCI_CLI_TENANCY=" + tenancy.replace(/\./g, "\\.")));
assert.match(env.stdout, /OCI_CLI_REGION=af-johannesburg-1/);
assert.match(env.stdout, /OCI_CLI_KEY_CONTENT=\[REDACTED\]/);
assert.ok(!/^(TOKEN|GH_TOKEN|GITHUB_TOKEN|SANITY_AUTH_TOKEN|CLOUDFLARE_API_TOKEN)=/m.test(env.stdout), "Oracle commands must not receive the generic token variables");
assert.ok(!env.stdout.includes("PRIVATE KEY") && !env.stdout.includes(keyBody.slice(0, 64)), "the private key must be redacted");

const bad = await runCommand({ command: "env", args: [], token: "not an oracle credential", host: "iaas.af-johannesburg-1.oraclecloud.com", template: "oracle" });
assert.equal(bad.exit_code, 2);
assert.match(bad.stderr, /^Oracle credential is not valid: /);

// Returned files are scrubbed too.
const files = await runCommand({ command: "sh", args: ["-c", 'printf "%s" "$OCI_CLI_KEY_CONTENT" > key.txt; echo "$OCI_CLI_TENANCY" > tenancy.txt'], token: saved, host: "iaas.af-johannesburg-1.oraclecloud.com", template: "oracle", return_files: true });
assert.equal(files.exit_code, 0, files.stderr);
const out = mkdtempSync(path.join(tmpdir(), "oracle-test-"));
try {
  execFileSync("tar", ["-xzf", files.archive_path, "-C", out]);
  assert.equal(readFileSync(path.join(out, "key.txt"), "utf8"), "[REDACTED]");
  assert.equal(readFileSync(path.join(out, "tenancy.txt"), "utf8").trim(), tenancy);
} finally {
  rmSync(out, { recursive: true, force: true });
  rmSync(files.archive_path, { force: true });
}

// Other templates keep the existing behaviour.
const github = await runCommand({ command: "env", args: [], token: "ghp_exampletoken123456", host: "api.github.com", template: "github" });
assert.match(github.stdout, /^GH_TOKEN=\[REDACTED\]$/m);

console.log("Oracle automation unit tests passed");
