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
assert.ok(process.env.TEST_DATABASE_URL);
const psql=(query)=>execFileSync("psql",[process.env.TEST_DATABASE_URL,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",query],{encoding:"utf8"}).trim();

async function request(path,options={}) {
  return fetch(base+path,{...options,headers:{cookie,...(options.body?{"content-type":"application/json"}:{}),...(options.headers||{})}});
}

const created=await request("/api/services",{method:"POST",body:JSON.stringify({
  proxy_id:fixture.proxyId,type:"automation",template:"github",name:"ignored custom name",
  hosts:["evil.example"],user_instructions:"Only work in the repository I name.",extra_info:"CI fixture."
})});
assert.equal(created.status,201,await created.clone().text());
const service=(await created.json()).service;
assert.equal(service.type,"automation");
assert.equal(service.automation_template,"github");
assert.equal(service.name,"GitHub automation");
assert.deepEqual(service.hosts,["api.github.com"]);
assert.equal(psql("SELECT count(*) FROM service_hosts WHERE service_id='"+service.id+"' AND host='api.github.com'"),"1");
console.log("PASS: built-in GitHub automation has a fixed name and api.github.com-only host allowlist.");

const firstResponse=await request("/api/services/"+service.id+"/generate",{method:"POST"});
assert.equal(firstResponse.status,200);
assert.match(firstResponse.headers.get("content-disposition"),/github-automation-SKILL\.md/i);
const firstFile=await firstResponse.text();
const idMatch=firstFile.match(/Service ID: \x60([0-9a-f-]{36})\x60/);
const generatedServiceId=idMatch&&idMatch[1];
assert.equal(generatedServiceId,service.id);
const keyMatch=firstFile.match(/Service key: \x60(px_live_[A-Za-z0-9_-]+)\x60/);
const firstKey=keyMatch&&keyMatch[1];
assert.ok(firstKey);
for(const phrase of ["Test first","/user/repos","/repos/{owner}/{repo}/issues","Actions","Codespaces","GraphQL","X-Accepted-GitHub-Permissions","401","403","404","Fine-grained token permissions"]) {
  assert.ok(firstFile.includes(phrase),"GitHub SKILL.md is missing "+phrase);
}
assert.ok(firstFile.includes("Only work in the repository I name."));
assert.ok(firstFile.includes("CI fixture."));
console.log("PASS: GitHub SKILL.md includes API coverage, test-first steps, error diagnosis and saved user text.");

async function github(method,path,body,key=firstKey) {
  const options={method,headers:{authorization:"Bearer "+key,accept:"application/vnd.github+json","x-github-api-version":"2022-11-28"}};
  if(body) { options.headers["content-type"]="application/json"; options.body=JSON.stringify(body); }
  return fetch(base+"/s/"+generatedServiceId+"/api.github.com"+path,options);
}
const upstreamAuth=await github("GET","/user");assert.equal(upstreamAuth.status,401);assert.match((await upstreamAuth.json()).message,/Bad credentials/i);
const repos=await github("GET","/user/repos?per_page=1");
assert.equal(repos.status,200,await repos.clone().text());
assert.equal((await repos.json())[0].full_name,"example/fixture-repo");
const issue=await github("POST","/repos/example/fixture-repo/issues",{title:"Approved test issue",body:"CI-only write test"});
assert.equal(issue.status,201,await issue.clone().text());
assert.equal((await issue.json()).number,42);
const denied=await github("POST","/repos/example/restricted/issues",{title:"Must not be created",body:"Permission diagnostic test"});
assert.equal(denied.status,403);
assert.equal(denied.headers.get("x-accepted-github-permissions"),"issues=write");
assert.match((await denied.json()).message,/not accessible/i);
console.log("PASS: generated-file credentials list repos, perform a write, and expose GitHub's exact permission hint.");

const secondResponse=await request("/api/services/"+service.id+"/generate",{method:"POST"});
assert.equal(secondResponse.status,200);
const secondFile=await secondResponse.text();
const secondMatch=secondFile.match(/Service key: \x60(px_live_[A-Za-z0-9_-]+)\x60/);
const secondKey=secondMatch&&secondMatch[1];
assert.ok(secondKey&&secondKey!==firstKey);
const oldKey=await github("GET","/user/repos?per_page=1",undefined,firstKey);
assert.equal(oldKey.status,401);
assert.match((await oldKey.json()).error,/invalid or revoked/i);
const newKey=await github("GET","/user/repos?per_page=1",undefined,secondKey);
assert.equal(newKey.status,200);
console.log("PASS: a second Generate revokes the old GitHub service key; the new file still works.");

const fixedEdit=await request("/api/services/"+service.id,{method:"PATCH",body:JSON.stringify({name:"Changed",hosts:["evil.example"],user_instructions:"Updated."})});
assert.equal(fixedEdit.status,400);
const textEdit=await request("/api/services/"+service.id,{method:"PATCH",body:JSON.stringify({user_instructions:"Updated user instructions.",extra_info:"Updated details."})});
assert.equal(textEdit.status,200);

const custom=await request("/api/services",{method:"POST",body:JSON.stringify({
  name:"Custom automation",proxy_id:fixture.proxyId,type:"automation",hosts:["api.example.com"],
  user_instructions:"My own automation instructions."
})});
assert.equal(custom.status,201,await custom.clone().text());
const customService=(await custom.json()).service;
assert.equal(customService.type,"automation");
assert.equal(customService.automation_template,"custom");
const customFileResponse=await request("/api/services/"+customService.id+"/generate",{method:"POST"});
assert.equal(customFileResponse.status,200);
const customFile=await customFileResponse.text();
assert.ok(customFile.includes("My own automation instructions."));
assert.ok(!customFile.includes("GitHub API instructions (fixed by the product)"));
console.log("PASS: built-in GitHub settings stay locked; custom automation keeps its own instructions.");

for(const id of [service.id,customService.id]) {
  const removed=await request("/api/services/"+id,{method:"DELETE"});
  assert.equal(removed.status,200);
}
assert.equal(psql("SELECT count(*) FROM services WHERE id IN ('"+service.id+"','"+customService.id+"')"),"0");
assert.equal(psql("SELECT count(*) FROM proxies WHERE id='"+fixture.proxyId+"'"),"1");
assert.equal(psql("SELECT count(*) FROM secrets WHERE proxy_id='"+fixture.proxyId+"'"),"1");
console.log("PASS: deleting automation services preserves the connected proxy and encrypted token.");
