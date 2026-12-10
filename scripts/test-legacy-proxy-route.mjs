import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const fixture=JSON.parse(readFileSync("/tmp/token-proxy-route-fixture.json","utf8"));
const response=await fetch("http://127.0.0.1:3000/p/"+fixture.proxyId,{
 method:"POST",headers:{Authorization:"Bearer "+fixture.proxyKey,"content-type":"application/json"},
 body:JSON.stringify({command:"node",args:["-e","process.stdout.write(process.env.TOKEN)"]})
});
const body=await response.text();
assert.equal(response.status,200,body);
const result=JSON.parse(body);
assert.equal(result.exit_code,0);
assert.equal(result.stdout,"[REDACTED]");
assert.ok(!body.includes(fixture.token),"proxy leaked the decrypted upstream token");
const db=process.env.TEST_DATABASE_URL;
const query="SELECT count(*)::int FROM request_logs WHERE proxy_id='"+fixture.proxyId+"'";
const count=Number(execFileSync("psql",[db,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",query],{encoding:"utf8"}).trim());
assert.equal(count,fixture.logCount+1,"legacy route did not write its request log");
console.log("PASS: legacy proxy key executes a command against its stored host; token is redacted and request is logged.");
