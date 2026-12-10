import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const base="http://127.0.0.1:3000";
const userId="00000000-0000-4000-8000-000000000001";
const expires=Date.now()+60*60*1000;
const payload=userId+"."+expires;
const signature=createHmac("sha256",process.env.SESSION_SECRET).update(payload).digest("base64url");
const cookie="tp_session="+payload+"."+signature;
const fixture=JSON.parse(readFileSync("/tmp/token-proxy-service-route-fixture.json","utf8"));
assert.equal(process.env.CI,"true");
const psql=(query)=>execFileSync("psql",[process.env.TEST_DATABASE_URL,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",query],{encoding:"utf8"}).trim();
async function request(path,options={}) {
  return fetch(base+path,{...options,headers:{cookie,...(options.body?{"content-type":"application/json"}:{}),...(options.headers||{})}});
}
const created=await request("/api/services",{method:"POST",body:JSON.stringify({proxy_id:fixture.proxyId,type:"automation",template:"github"})});
assert.equal(created.status,201,await created.clone().text());
const service=(await created.json()).service;
assert.equal(service.type,"automation");
assert.equal(service.automation_template,"github");
assert.equal(service.name,"GitHub automation");
assert.deepEqual(service.hosts,["api.github.com"]);
assert.equal(psql("SELECT count(*) FROM service_hosts WHERE service_id='"+service.id+"' AND host='api.github.com'"),"1");
console.log("PASS: built-in GitHub automation keeps its fixed api.github.com allowlist.");
const generated=await request("/api/services/"+service.id+"/generate",{method:"POST"});
assert.equal(generated.status,200);
const file=await generated.text();
assert.match(file,/gh api/);
assert.match(file,/proxy checks the requested hostname/i);
assert.match(file,/GraphQL/);
assert.match(file,/## MCP connection and setup/);
assert.match(file,/http:\/\/127\.0\.0\.1:3000\/api\/mcp/);
assert.match(file,/Streamable HTTP/);
assert.match(file,/proxy_request/);
assert.match(file,/The token-proxy MCP server described in the connection details above is the required route for every GitHub API request/);
assert.match(file,/Other GitHub MCP servers, built-in GitHub connectors, and direct GitHub API or sandbox requests are not substitutes/);
assert.match(file,/If this token-proxy MCP server or its `proxy_request` tool is unavailable, stop and tell the user to connect this token-proxy MCP server/);
assert.match(file,/Codespaces/);
const key=file.match(/Service key: \x60(px_live_[A-Za-z0-9_-]+)\x60/)?.[1];
assert.ok(key);
async function command(host,cmd,args,serviceKey=key) {
 return fetch(base+"/s/"+service.id+"/"+host,{method:"POST",headers:{authorization:"Bearer "+serviceKey,"content-type":"application/json"},body:JSON.stringify({command:cmd,args})});
}
const version=await command("api.github.com","gh",["--version"]);
assert.equal(version.status,200,await version.clone().text());
const result=await version.json();
assert.equal(result.exit_code,0);
assert.match(result.stdout,/gh version/i);
assert.ok(!JSON.stringify(result).includes(fixture.token));
const denied=await command("example.com","gh",["--version"]);
assert.equal(denied.status,403);
const second=await request("/api/services/"+service.id+"/generate",{method:"POST"});
assert.equal(second.status,200);
const secondKey=(await second.text()).match(/Service key: \x60(px_live_[A-Za-z0-9_-]+)\x60/)?.[1];
assert.ok(secondKey&&secondKey!==key);
assert.equal((await command("api.github.com","gh",["--version"],key)).status,401);
assert.equal((await command("api.github.com","gh",["--version"],secondKey)).status,200);
const fixedEdit=await request("/api/services/"+service.id,{method:"PATCH",body:JSON.stringify({user_instructions:"Attempted edit."})});
assert.equal(fixedEdit.status,400);
const custom=await request("/api/services",{method:"POST",body:JSON.stringify({
 name:"Custom automation",proxy_id:fixture.proxyId,type:"automation",hosts:["api.example.com"],
 user_instructions:"My own automation instructions."
})});
assert.equal(custom.status,201,await custom.clone().text());
const customService=(await custom.json()).service;
const customFile=await request("/api/services/"+customService.id+"/generate",{method:"POST"});
assert.equal(customFile.status,200);
const customSkill=await customFile.text();
assert.ok(customSkill.includes("My own automation instructions."));
assert.match(customSkill,/## MCP connection and setup/);
assert.match(customSkill,/Streamable HTTP/);
assert.match(customSkill,/proxy_request/);
for(const id of [service.id,customService.id]) assert.equal((await request("/api/services/"+id,{method:"DELETE"})).status,200);
assert.equal(psql("SELECT count(*) FROM services WHERE id IN ('"+service.id+"','"+customService.id+"')"),"0");
assert.equal(psql("SELECT count(*) FROM proxies WHERE id='"+fixture.proxyId+"'"),"1");
assert.equal(psql("SELECT count(*) FROM secrets WHERE proxy_id='"+fixture.proxyId+"'"),"1");
console.log("PASS: GitHub automation runs the installed gh CLI in Docker; host gate, service-key rotation and proxy preservation work.");
