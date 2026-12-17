// Oracle Cloud (OCI) support for the built-in Oracle automation service.
//
// OCI does not use a bearer token. Every request is signed with an RSA private key,
// identified by tenancy OCID / user OCID / key fingerprint. The proxy stores these
// together as one saved "token": the config preview Oracle shows when an API key is
// added, followed by the private key (PEM). This module parses that text, provides the
// OCI CLI environment for command mode, and signs requests for API mode.
import { createHash, createPrivateKey, sign } from "node:crypto";

export class OracleCredentialError extends Error {}

const FIELD_NAMES = ["user", "fingerprint", "tenancy", "region", "key_file", "pass_phrase"];

// Works with the multi-line config + PEM, and with the same text pasted into a
// single-line field (newlines removed): the known "name=" keys act as separators.
export function parseOracleCredential(text) {
  const raw = String(text || "");
  const pem = raw.match(/-----BEGIN ((?:RSA |ENCRYPTED )?PRIVATE KEY)-----([\s\S]*?)-----END \1-----/);
  if (!pem) throw new OracleCredentialError("The saved token has no private key. Paste the config preview and then the private key (-----BEGIN PRIVATE KEY----- … -----END PRIVATE KEY-----).");
  const label = pem[1];
  const body = pem[2].replace(/\s+/g, "");
  if (!body || !/^[A-Za-z0-9+/=]+$/.test(body)) throw new OracleCredentialError("The private key is not valid PEM text.");
  const key = "-----BEGIN " + label + "-----\n" + body.match(/.{1,64}/g).join("\n") + "\n-----END " + label + "-----\n";

  const rest = raw.replace(pem[0], " ").replace(/\[[A-Za-z0-9_ .-]+\]/g, " ");
  const marker = new RegExp("(" + FIELD_NAMES.join("|") + ")\\s*=\\s*", "g");
  const found = [...rest.matchAll(marker)];
  const fields = {};
  found.forEach((match, index) => {
    const start = match.index + match[0].length;
    const end = index + 1 < found.length ? found[index + 1].index : rest.length;
    const value = rest.slice(start, end).trim().split(/\s+/)[0] || "";
    if (!(match[1] in fields)) fields[match[1]] = value;
  });

  const credential = {
    user: fields.user || "",
    tenancy: fields.tenancy || "",
    fingerprint: (fields.fingerprint || "").toLowerCase(),
    region: (fields.region || "").toLowerCase(),
    passphrase: fields.pass_phrase || "",
    key,
    keyBody: body,
  };
  if (!/^ocid1\.user\.[a-z0-9-]+\.[a-z0-9-]*\.[a-z0-9]+$/.test(credential.user)) throw new OracleCredentialError("The saved token needs a user OCID (user=ocid1.user.…).");
  if (!/^ocid1\.tenancy\.[a-z0-9-]+\.[a-z0-9-]*\.[a-z0-9]+$/.test(credential.tenancy)) throw new OracleCredentialError("The saved token needs a tenancy OCID (tenancy=ocid1.tenancy.…).");
  if (!/^([0-9a-f]{2}:){15}[0-9a-f]{2}$/.test(credential.fingerprint)) throw new OracleCredentialError("The saved token needs the API key fingerprint (fingerprint=aa:bb:…).");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(credential.region)) throw new OracleCredentialError("The saved token needs a region (region=us-ashburn-1, for example).");
  try {
    credential.privateKey = createPrivateKey(credential.passphrase ? { key, passphrase: credential.passphrase } : key);
  } catch {
    throw new OracleCredentialError("The private key could not be loaded. Check that it is the key for this fingerprint (and its pass phrase, if it has one).");
  }
  return credential;
}

// Every *.oraclecloud.com endpoint (iaas.<region>.oraclecloud.com,
// identity.<region>.oci.oraclecloud.com, objectstorage.<region>.oraclecloud.com, …).
export function isOracleHost(host) {
  return typeof host === "string" && host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+oraclecloud\.com$/.test(host);
}

// Environment for the OCI CLI. No config file is needed: the CLI reads these directly.
export function oracleCliEnv(credential) {
  const env = {
    OCI_CLI_USER: credential.user,
    OCI_CLI_TENANCY: credential.tenancy,
    OCI_CLI_FINGERPRINT: credential.fingerprint,
    OCI_CLI_REGION: credential.region,
    OCI_CLI_KEY_CONTENT: credential.key,
    OCI_CLI_SUPPRESS_FILE_PERMISSIONS_WARNING: "True",
  };
  if (credential.passphrase) env.OCI_CLI_PASSPHRASE = credential.passphrase;
  return env;
}

// Values that must never leave the proxy in command output or returned files.
export function oracleSecrets(credential) {
  return [credential.key, credential.key.trim(), credential.keyBody, credential.passphrase].filter((value) => value && value.length >= 8);
}

const BODY_SIGNED = new Set(["POST", "PUT", "PATCH"]);

// OCI request signing (draft-cavage HTTP signatures, rsa-sha256), as documented at
// https://docs.oracle.com/iaas/Content/API/Concepts/signingrequests.htm
export function signOracleRequest({ method, url, headers, body, credential, date = new Date() }) {
  const verb = method.toUpperCase();
  headers.set("date", date.toUTCString());
  headers.set("host", url.host);
  const names = ["date", "(request-target)", "host"];
  if (BODY_SIGNED.has(verb)) {
    const bytes = body ? Buffer.from(body) : Buffer.alloc(0);
    if (!headers.get("content-type")) headers.set("content-type", "application/json");
    headers.set("content-length", String(bytes.length));
    headers.set("x-content-sha256", createHash("sha256").update(bytes).digest("base64"));
    names.push("content-length", "content-type", "x-content-sha256");
  }
  const target = verb.toLowerCase() + " " + url.pathname + url.search;
  const signingString = names.map((name) => name === "(request-target)" ? "(request-target): " + target : name + ": " + headers.get(name)).join("\n");
  const signature = sign("sha256", Buffer.from(signingString), credential.privateKey).toString("base64");
  const keyId = credential.tenancy + "/" + credential.user + "/" + credential.fingerprint;
  headers.set("authorization", 'Signature version="1",keyId="' + keyId + '",algorithm="rsa-sha256",headers="' + names.join(" ") + '",signature="' + signature + '"');
  return { signingString, names };
}
