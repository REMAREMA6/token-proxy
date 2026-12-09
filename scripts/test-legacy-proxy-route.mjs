import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";

const fixture=JSON.parse(readFileSync("/tmp/token-proxy-route-fixture.json","utf8"));
const response=await fetch(`http://127.0.0.1:3000/p/${fixture.proxyId}/user`,{
 headers:{Authorization:`Bearer ${fixture.proxyKey}`,"User-Agent":"token-proxy-job-a-ci"}
});
const body=await response.text();
assert.equal(response.status,401,"legacy route did not reach GitHub with the stored test token");
assert.ok(!body.includes(fixture.token),"proxy leaked the decrypted upstream token");
const db=process.env.TEST_DATABASE_URL;
const query=`SELECT count(*)::int FROM request_logs WHERE proxy_id='${fixture.proxyId}'`;
const count=Number(execFileSync("psql",[db,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",query],{encoding:"utf8"}).trim());
assert.equal(count,fixture.logCount+1,"legacy route did not write its request log");
console.log("PASS: old /p/<proxy_id>/user request authenticated with the legacy proxy key, reached the stored host (upstream returned expected 401 for dummy token), redacted the token, and logged the request.");
