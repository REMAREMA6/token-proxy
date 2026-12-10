import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const f=JSON.parse(readFileSync("/tmp/token-proxy-service-route-fixture.json","utf8"));
const base="http://127.0.0.1:3000";
async function call(serviceId,key,host,command="node",args=["-e","process.stdout.write((process.env.TOKEN||'')+'|'+(process.env.PROXY_ALLOWED_HOST||''))"]) {
  return fetch(base+"/s/"+serviceId+"/"+host,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({command,args})});
}
// The allowlist check must run before body parsing or command execution.
const denied=await fetch(base+"/s/"+f.serviceA+"/example.com",{method:"POST",headers:{authorization:"Bearer "+f.serviceKeyA,"content-type":"application/json"},body:"not-json"});
assert.equal(denied.status,403,"disallowed host was not rejected before command/body processing");
assert.match((await denied.text()),/Host is not allowed/i);
const allowed=await call(f.serviceA,f.serviceKeyA,"api.github.com");
assert.equal(allowed.status,200,await allowed.clone().text());
const output=await allowed.json();
assert.equal(output.exit_code,0);
assert.equal(output.stdout,"[REDACTED]|api.github.com");
const second=await call(f.serviceB,f.serviceKeyB,"example.com","node",["-e","process.stdout.write(process.env.PROXY_ALLOWED_HOST)"]);
assert.equal(second.status,200);
assert.equal((await second.json()).stdout,"example.com");
const db=process.env.TEST_DATABASE_URL;
assert.ok(db,"TEST_DATABASE_URL is required");
execFileSync("psql",[db,"-X","-v","ON_ERROR_STOP=1","-c","UPDATE service_keys SET revoked_at=now() WHERE service_id='"+f.serviceA+"'"],{stdio:"ignore"});
const revoked=await call(f.serviceA,f.serviceKeyA,"api.github.com");
assert.equal(revoked.status,401,"revoked service A key still executed a command");
const stillWorks=await call(f.serviceB,f.serviceKeyB,"example.com","node",["-e","process.stdout.write('ok')"]);
assert.equal(stillWorks.status,200);
assert.equal((await stillWorks.json()).stdout,"ok");
// A switched-off proxy must reject a valid service key before command execution.
execFileSync("psql",[db,"-X","-v","ON_ERROR_STOP=1","-c","UPDATE proxies SET is_active=false WHERE id='"+f.proxyId+"'"],{stdio:"ignore"});
const switchedOff=await call(f.serviceB,f.serviceKeyB,"example.com","node",["-e","process.stdout.write('must-not-run')"]);
assert.equal(switchedOff.status,403);
execFileSync("psql",[db,"-X","-v","ON_ERROR_STOP=1","-c","UPDATE proxies SET is_active=true WHERE id='"+f.proxyId+"'"],{stdio:"ignore"});
// Both proxy routes must execute commands, not forward HTTP requests.
assert.doesNotMatch(readFileSync("app/s/[serviceId]/[host]/[[...rest]]/route.js","utf8"),/fetch\s*\(/);
assert.doesNotMatch(readFileSync("app/p/[id]/[[...rest]]/route.js","utf8"),/fetch\s*\(/);
console.log("PASS: host is rejected before Docker/body processing; allowed commands run; token output is redacted; service keys remain isolated.");
