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
assert.match(file,/GraphQL/);
assert.match(file,/### Choose the access path/);
assert.match(file,/Direct proxy access first/);
assert.match(file,/MCP fallback/);
assert.match(file,/Both access paths support \*\*API requests and command requests\*\*/);
assert.match(file,/### Direct HTTP request formats/);
assert.match(file,/Large file transfer:/);
assert.match(file,/### Download repository files and binary assets/);
assert.ok(file.includes("application/vnd.github.raw+json"));
assert.ok(file.includes("/releases/assets/ASSET_ID"));
assert.ok(file.includes("/actions/artifacts/ARTIFACT_ID/zip"));
assert.match(file,/strips the GitHub Authorization header/);

assert.match(file,/x-token-proxy-transfer: stream/);
assert.match(file,/MCP binary downloads use a temporary, single-use link that expires after 10 minutes/);
assert.match(file,/body_base64/);
assert.match(file,/range: bytes=start-end/);
assert.match(file,/API request:[\s\S]*Authorization Bearer header/);
assert.match(file,/Command request:[\s\S]*separate argument array/);
assert.match(file,/### MCP fallback request formats/);
assert.match(file,/proxy_request/);
assert.match(file,/mode: "api"/);
assert.match(file,/mode: "command"/);
assert.match(file,/http:\/\/127\.0\.0\.1:3000\/api\/mcp/);
assert.doesNotMatch(file,/## MCP connection and setup/);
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
const mcpCommand=await fetch(base+"/api/mcp",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"proxy_request",arguments:{mode:"command",service_id:service.id,service_key:key,host:"api.github.com",command:"gh",args:["--version"]}}})});
assert.equal(mcpCommand.status,200,await mcpCommand.clone().text());
const mcpPayload=await mcpCommand.json();
assert.equal(mcpPayload.result.isError,false);
const mcpCommandResult=JSON.parse(mcpPayload.result.content[0].text);
assert.equal(mcpCommandResult.exit_code,0);
assert.match(mcpCommandResult.stdout,/gh version/i);

const releaseAssetBytes = Buffer.alloc(2 * 1024 * 1024, 0x52);
const directReleaseUpload = await fetch(base + "/api/forward/" + service.id + "/uploads.github.com/repos/example/fixture-repo/releases/7/assets?name=fixture.bin", {
  method: "POST",
  headers: { authorization: "Bearer " + key, "content-type": "application/octet-stream", "x-token-proxy-transfer": "stream" },
  body: releaseAssetBytes,
});
assert.equal(directReleaseUpload.status, 201, await directReleaseUpload.clone().text());
const directReleaseResult = await directReleaseUpload.json();
assert.equal(directReleaseResult.size, releaseAssetBytes.byteLength);

const repositoryContentWrite = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/contents/agent-note.txt", {
  method: "PUT", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
  body: JSON.stringify({ message: "Create agent note", content: Buffer.from("proxy upload fixture").toString("base64"), branch: "main" }),
});
assert.equal(repositoryContentWrite.status, 201, await repositoryContentWrite.clone().text());
assert.equal((await repositoryContentWrite.json()).content.path, "agent-note.txt");

const mcpRepositoryContentWrite = await fetch(base + "/api/mcp", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "proxy_request", arguments: {
    mode: "api", service_id: service.id, service_key: key, host: "api.github.com", method: "PUT",
    path: "/repos/example/fixture-repo/contents/agent-note.txt",
    body: { message: "Create agent note", content: Buffer.from("proxy upload fixture").toString("base64"), branch: "main" },
  } } }),
});
assert.equal(mcpRepositoryContentWrite.status, 200, await mcpRepositoryContentWrite.clone().text());
const mcpRepositoryContentPayload = await mcpRepositoryContentWrite.json();
assert.equal(mcpRepositoryContentPayload.result.isError, false, JSON.stringify(mcpRepositoryContentPayload));
assert.match(mcpRepositoryContentPayload.result.content[0].text, /agent-note\.txt/);

const largeGitBlob = Buffer.alloc(1024 * 1024 + 1, 0x54);
const createLargeBlob = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/git/blobs", {
  method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json", "x-token-proxy-transfer": "stream" },
  body: JSON.stringify({ content: largeGitBlob.toString("base64"), encoding: "base64" }),
});
assert.equal(createLargeBlob.status, 201, await createLargeBlob.clone().text());
assert.equal((await createLargeBlob.json()).sha, "fixture-large-blob");
const smallGitBlob = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/git/blobs", {
  method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
  body: JSON.stringify({ content: Buffer.from("small note").toString("base64"), encoding: "base64" }),
});
assert.equal(smallGitBlob.status, 201, await smallGitBlob.clone().text());
assert.equal((await smallGitBlob.json()).sha, "fixture-small-blob");
const createGitTree = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/git/trees", {
  method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
  body: JSON.stringify({ tree: [{ path: "large.bin", mode: "100644", type: "blob", sha: "fixture-large-blob" }, { path: "note.txt", mode: "100644", type: "blob", sha: "fixture-small-blob" }] }),
});
assert.equal(createGitTree.status, 201, await createGitTree.clone().text());
assert.equal((await createGitTree.json()).sha, "fixture-tree-sha");
const createGitCommit = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/git/commits", {
  method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
  body: JSON.stringify({ message: "Add transfer fixtures", tree: "fixture-tree-sha", parents: ["fixture-parent-sha"] }),
});
assert.equal(createGitCommit.status, 201, await createGitCommit.clone().text());
assert.equal((await createGitCommit.json()).sha, "fixture-commit-sha");
const updateGitRef = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/git/refs/heads/main", {
  method: "PATCH", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
  body: JSON.stringify({ sha: "fixture-commit-sha", force: false }),
});
assert.equal(updateGitRef.status, 200, await updateGitRef.clone().text());
assert.equal((await updateGitRef.json()).object.sha, "fixture-commit-sha");

const releaseDownload = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/releases/assets/7", {
  headers: { authorization: "Bearer " + key, accept: "application/octet-stream", "x-token-proxy-transfer": "stream" },
});
assert.equal(releaseDownload.status, 200, await releaseDownload.clone().text());
const releaseDownloadBytes = Buffer.from(await releaseDownload.arrayBuffer());
assert.equal(releaseDownloadBytes.byteLength, 2 * 1024 * 1024);
assert.equal(createHmac("sha256", "fixture").update(releaseDownloadBytes).digest("hex"),
  createHmac("sha256", "fixture").update(Buffer.alloc(2 * 1024 * 1024, 0x6b)).digest("hex"));

const actionsArtifactDownload = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/actions/artifacts/100/zip", {
  headers: { authorization: "Bearer " + key, "x-token-proxy-transfer": "stream" },
});
assert.equal(actionsArtifactDownload.status, 200, await actionsArtifactDownload.clone().text());
const actionsArtifactBytes = Buffer.from(await actionsArtifactDownload.arrayBuffer());
assert.equal(actionsArtifactBytes.byteLength, 2 * 1024 * 1024);
assert.equal(actionsArtifactBytes[0], 0x73);
assert.equal(createHmac("sha256", "fixture").update(actionsArtifactBytes).digest("hex"),
  createHmac("sha256", "fixture").update(Buffer.alloc(2 * 1024 * 1024, 0x73)).digest("hex"));

const mcpReleaseDownload = await fetch(base + "/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "proxy_request", arguments: {
    mode: "api", service_id: service.id, service_key: key, host: "api.github.com",
    method: "GET", path: "/repos/example/fixture-repo/releases/assets/7", range: "bytes=0-524287",
  } } }),
});
assert.equal(mcpReleaseDownload.status, 200, await mcpReleaseDownload.clone().text());
const mcpReleaseDownloadPayload = await mcpReleaseDownload.json();
assert.equal(mcpReleaseDownloadPayload.result.isError, false, JSON.stringify(mcpReleaseDownloadPayload));
const mcpReleaseDownloadUrl = mcpReleaseDownloadPayload.result.content[0].text.match(/https?:\/\/[^\s]+/)?.[0];
assert.ok(mcpReleaseDownloadUrl, JSON.stringify(mcpReleaseDownloadPayload));
assert.match(mcpReleaseDownloadPayload.result.content[0].text,/bytes 0-524287\//);
const mcpReleaseFile = await fetch(mcpReleaseDownloadUrl);
assert.equal(mcpReleaseFile.status, 200);
const mcpReleaseBytes = Buffer.from(await mcpReleaseFile.arrayBuffer());
assert.equal(mcpReleaseBytes.byteLength, 512 * 1024);
assert.equal(mcpReleaseBytes[0], 0x6b);
assert.equal((await fetch(mcpReleaseDownloadUrl)).status, 404, "MCP release download link must be single-use");

const repositoryArchive = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/zipball/main", {
  headers: { authorization: "Bearer " + key, "x-token-proxy-transfer": "stream" },
});
assert.equal(repositoryArchive.status, 200, await repositoryArchive.clone().text());
const archiveBytes = Buffer.from(await repositoryArchive.arrayBuffer());
assert.equal(archiveBytes.byteLength, 256 * 1024);
assert.equal(archiveBytes[0], 0x61);

const rawRepositoryFile = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/contents/large.bin", {
  headers: { authorization: "Bearer " + key, accept: "application/vnd.github.raw+json", "x-token-proxy-transfer": "stream" },
});
assert.equal(rawRepositoryFile.status, 200, await rawRepositoryFile.clone().text());
const rawFileBytes = Buffer.from(await rawRepositoryFile.arrayBuffer());
assert.equal(rawFileBytes.byteLength, 128 * 1024);
assert.equal(rawFileBytes[0], 0x62);

const untrustedArtifactRedirect = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/actions/artifacts/99/zip", {
  headers: { authorization: "Bearer " + key, "x-token-proxy-transfer": "stream" },
  redirect: "manual",
});
assert.equal(untrustedArtifactRedirect.status, 302);
assert.equal(untrustedArtifactRedirect.headers.get("location"), "https://example.com/untrusted-artifact.zip");

const redirectLoop = await fetch(base + "/api/forward/" + service.id + "/api.github.com/repos/example/fixture-repo/releases/assets/8", {
  headers: { authorization: "Bearer " + key, accept: "application/octet-stream", "x-token-proxy-transfer": "stream" },
  redirect: "manual",
});
assert.equal(redirectLoop.status, 302);
assert.equal(redirectLoop.headers.get("location"), "http://127.0.0.1:4010/stream/redirect-hop-4");

const mcpReleaseUpload = await fetch(base + "/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "proxy_request", arguments: {
    mode: "api", service_id: service.id, service_key: key, host: "uploads.github.com",
    method: "POST", path: "/repos/example/fixture-repo/releases/7/assets?name=fixture.bin",
    body_base64: Buffer.alloc(64 * 1024, 0x53).toString("base64"), content_type: "application/octet-stream",
  } } }),
});
assert.equal(mcpReleaseUpload.status, 200, await mcpReleaseUpload.clone().text());
const mcpReleasePayload = await mcpReleaseUpload.json();
assert.equal(mcpReleasePayload.result.isError, false, JSON.stringify(mcpReleasePayload));
assert.match(mcpReleasePayload.result.content[0].text, /size.*65536/);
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
const customKey = customSkill.match(/Service key: .(px_live_[A-Za-z0-9_-]+)./)?.[1];
assert.ok(customKey);
assert.ok(customSkill.includes("My own automation instructions."));
assert.match(customSkill,/### Choose the access path/);
assert.match(customSkill,/Direct proxy access first/);
assert.match(customSkill,/MCP fallback/);
assert.match(customSkill,/Both access paths support \*\*API requests and command requests\*\*/);
assert.match(customSkill,/### Direct HTTP request formats/);
assert.match(customSkill,/Large file transfer:/);
assert.match(customSkill,/x-token-proxy-transfer: stream/);
assert.match(customSkill,/MCP binary downloads use a temporary, single-use link that expires after 10 minutes/);
assert.match(customSkill,/body_base64/);
assert.match(customSkill,/range: bytes=start-end/);

const customGithubUploadHost = await fetch(base + "/api/forward/" + customService.id + "/uploads.github.com/repos/example/fixture-repo/releases/7/assets?name=fixture.bin", {
  method: "POST",
  headers: { authorization: "Bearer " + customKey, "content-type": "application/octet-stream", "x-token-proxy-transfer": "stream" },
  body: Buffer.from("not-allowed"),
});
assert.equal(customGithubUploadHost.status, 403);

assert.match(customSkill,/API request:[\s\S]*Authorization Bearer header/);
assert.match(customSkill,/Command request:[\s\S]*separate argument array/);
assert.match(customSkill,/### MCP fallback request formats/);
assert.match(customSkill,/proxy_request/);
assert.doesNotMatch(customSkill,/## MCP connection and setup/);
for(const id of [service.id,customService.id]) assert.equal((await request("/api/services/"+id,{method:"DELETE"})).status,200);
assert.equal(psql("SELECT count(*) FROM services WHERE id IN ('"+service.id+"','"+customService.id+"')"),"0");
assert.equal(psql("SELECT count(*) FROM proxies WHERE id='"+fixture.proxyId+"'"),"1");
assert.equal(psql("SELECT count(*) FROM secrets WHERE proxy_id='"+fixture.proxyId+"'"),"1");
console.log("PASS: GitHub automation runs the installed gh CLI in Docker; host gate, service-key rotation and proxy preservation work.");
