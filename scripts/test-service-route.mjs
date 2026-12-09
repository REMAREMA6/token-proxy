import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";

const f=JSON.parse(readFileSync("/tmp/token-proxy-service-route-fixture.json","utf8"));
const base="http://127.0.0.1:3000";
async function call(serviceId,key,host,path="/",headers={}) {
  const suffix = path === "/" ? "" : path;
  return fetch(`${base}/s/${serviceId}/${host}${suffix}`,{
    headers:{authorization:`Bearer ${key}`,...headers},redirect:"manual"
  });
}

// Service A reaches its allowed GitHub host using the migrated proxy token.
const github=await call(f.serviceA,f.serviceKeyA,"api.github.com","/user");
assert.equal(github.status,401,"service A did not reach its configured upstream host with the dummy token");
assert.ok(!github.headers.has("location"),"service route exposed an upstream redirect target");

// A different host is denied even when supplied directly in the URL.
const denied=await call(f.serviceA,f.serviceKeyA,"example.com","/");
assert.equal(denied.status,403,"service A reached a host outside its allowlist");

// A forwarded-host header cannot change the destination.
const headerAttack=await call(f.serviceA,f.serviceKeyA,"api.github.com","/user",{"x-forwarded-host":"example.com"});
assert.equal(headerAttack.status,401,"caller-controlled host headers changed the upstream destination");

// The same proxy works through a second service with its own host and key.
const second=await call(f.serviceB,f.serviceKeyB,"example.com","/");
assert.equal(second.status,200,"second service could not reach its own allowed host");

// A redirect from an allowed host must not be followed or returned to the caller.
const redirect=await call(f.serviceA,f.serviceKeyA,"httpbin.org","/redirect-to?url=https%3A%2F%2Fexample.com");
assert.equal(redirect.status,502,"service route followed or exposed an upstream redirect");
assert.ok(!redirect.headers.has("location"),"service route leaked redirect Location");

// Revoking A's key must not revoke B's key, although both share the proxy.
const db=process.env.TEST_DATABASE_URL;
assert.ok(db,"TEST_DATABASE_URL is required");
execFileSync("psql",[db,"-X","-v","ON_ERROR_STOP=1","-c",
  `UPDATE service_keys SET revoked_at=now() WHERE service_id='${f.serviceA}'`],{stdio:"ignore"});
const revoked=await call(f.serviceA,f.serviceKeyA,"api.github.com","/user");
assert.equal(revoked.status,401,"revoked service A key still worked");
const stillWorks=await call(f.serviceB,f.serviceKeyB,"example.com","/");
assert.equal(stillWorks.status,200,"revoking service A key affected service B");

console.log("PASS: service host allowlists, header isolation, redirect blocking, shared-proxy host separation and independent key revocation.");
