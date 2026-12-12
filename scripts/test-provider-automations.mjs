import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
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
async function createService(template,extra={}) {
  const response=await request("/api/services",{method:"POST",body:JSON.stringify({proxy_id:fixture.proxyId,type:"automation",template,...extra})});
  assert.equal(response.status,201,await response.clone().text());
  const service=(await response.json()).service;
  assert.equal(service.type,"automation");
  assert.equal(service.automation_template,template);
  return service;
}
async function generate(service) {
  const response=await request("/api/services/"+service.id+"/generate",{method:"POST"});
  assert.equal(response.status,200,await response.clone().text());
  const skill=await response.text();
  const key=skill.match(/Service key: \x60(px_live_[A-Za-z0-9_-]+)\x60/)?.[1];
  assert.ok(key,"generated skill must include its service key");
  return {skill,key};
}
async function api(service,host,path,key) {
  return fetch(base+"/api/forward/"+service.id+"/"+host+path,{headers:{authorization:"Bearer "+key}});
}
async function command(service,host,executable,args,key,returnFiles=false) {
  return fetch(base+"/s/"+service.id+"/"+host,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({command:executable,args,...(returnFiles?{return_files:true}:{})})});
}
async function mcpCommand(service,host,executable,args,key,returnFiles=false) {
  return fetch(base+"/api/mcp",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"proxy_request",arguments:{mode:"command",service_id:service.id,service_key:key,host,command:executable,args,...(returnFiles?{return_files:true}:{})}}})});
}
async function mcpApi(service,host,path,key,binary=false) {
  return fetch(base+"/api/mcp",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"proxy_request",arguments:{mode:"api",service_id:service.id,service_key:key,host,method:"GET",path,...(binary?{binary:true}:{})}}})});
}

const sanity=await createService("sanity");
assert.deepEqual(sanity.hosts,["api.sanity.io"],"Sanity service creation must not require or store a project ID");
const sanityAccess=await generate(sanity);
assert.match(sanityAccess.skill,/SANITY_AUTH_TOKEN/);
assert.match(sanityAccess.skill,/api\.sanity\.io/);
assert.match(sanityAccess.skill,/<project-id>\.api\.sanity\.io/);
assert.match(sanityAccess.skill,/mode: "command"/);
assert.match(sanityAccess.skill,/sanity api/);
assert.match(sanityAccess.skill,/proxy_request/);

const sanityGlobal=await api(sanity,"api.sanity.io","/v2021-06-07/projects",sanityAccess.key);
assert.equal(sanityGlobal.status,200,await sanityGlobal.clone().text());
assert.equal((await sanityGlobal.json()).path,"/v2021-06-07/projects");
const sanityProjectA=await api(sanity,"abcdefgh.api.sanity.io","/v2021-06-07/data/query/production?query=%2A",sanityAccess.key);
assert.equal(sanityProjectA.status,200,await sanityProjectA.clone().text());
const sanityProjectB=await api(sanity,"ijklmnop.api.sanity.io","/v2021-06-07/data/query/production?query=%2A",sanityAccess.key);
assert.equal(sanityProjectB.status,200,await sanityProjectB.clone().text());
const sanityInvalidProject=await api(sanity,"not-valid.api.sanity.io","/v2021-06-07/data/query/production?query=%2A",sanityAccess.key);
assert.equal(sanityInvalidProject.status,403,"Sanity host exception must only accept valid project hostnames");
const sanityExternalHost=await api(sanity,"example.com","/v2021-06-07/data/query/production?query=%2A",sanityAccess.key);
assert.equal(sanityExternalHost.status,403,"Sanity template must not allow unrelated hosts");

const sanityFromUrl=await fetch(base+"/api/forward/"+sanity.id+"/abcdefgh.api.sanity.io/v2024-06-24/assets/files/testdataset/from-url",{method:"POST",headers:{authorization:"Bearer "+sanityAccess.key,"content-type":"application/json"},body:JSON.stringify({url:"https://example.com/source.bin",filename:"source.bin"})});
assert.equal(sanityFromUrl.status,200,await sanityFromUrl.clone().text());
assert.equal((await sanityFromUrl.json()).document.originalFilename,"source.bin");

const sanityAssetBytes=Buffer.alloc(2*1024*1024,0x4a);
const sanityAssetUpload=await fetch(base+"/api/forward/"+sanity.id+"/abcdefgh.api.sanity.io/v2024-06-24/assets/files/testdataset?filename=large.bin",{method:"POST",headers:{authorization:"Bearer "+sanityAccess.key,"content-type":"application/octet-stream","x-token-proxy-transfer":"stream"},body:sanityAssetBytes});
assert.equal(sanityAssetUpload.status,200,await sanityAssetUpload.clone().text());
const sanityAssetResult=await sanityAssetUpload.json();
assert.equal(sanityAssetResult.document.size,sanityAssetBytes.byteLength);
const sanityCdnDownload=await fetch(base+"/api/forward/"+sanity.id+"/cdn.sanity.io/files/abcdefgh/testdataset/file-fixture.bin",{headers:{authorization:"Bearer "+sanityAccess.key,"x-token-proxy-transfer":"stream"}});
assert.equal(sanityCdnDownload.status,200,await sanityCdnDownload.clone().text());
const sanityCdnBytes=Buffer.from(await sanityCdnDownload.arrayBuffer());
assert.equal(sanityCdnBytes.byteLength,512*1024);
assert.equal(sanityCdnBytes[0],0x71);
const sanityCdnWrite=await fetch(base+"/api/forward/"+sanity.id+"/cdn.sanity.io/files/abcdefgh/testdataset/file-fixture.bin",{method:"POST",headers:{authorization:"Bearer "+sanityAccess.key,"content-type":"application/octet-stream"},body:"blocked"});
assert.equal(sanityCdnWrite.status,405,"Sanity CDN host must remain read-only");
const sanityCdnText=await fetch(base+"/api/forward/"+sanity.id+"/cdn.sanity.io/files/abcdefgh/testdataset/readme.txt",{headers:{authorization:"Bearer "+sanityAccess.key}});
assert.equal(sanityCdnText.status,200,await sanityCdnText.clone().text());
assert.equal(await sanityCdnText.text(),"asset text untouched","tokenless text CDN responses must not be altered by credential redaction");

const mcpSanityApi=await mcpApi(sanity,"api.sanity.io","/v2021-06-07/projects",sanityAccess.key);
assert.equal(mcpSanityApi.status,200);
const mcpSanityApiResult=await mcpSanityApi.json();
assert.equal(mcpSanityApiResult.result.isError,false,JSON.stringify(mcpSanityApiResult));
assert.match(mcpSanityApiResult.result.content[0].text,/HTTP 200/);
assert.match(mcpSanityApiResult.result.content[0].text,/v2021-06-07\/projects/);

const sanityVersion=await command(sanity,"api.sanity.io","sanity",["--version"],sanityAccess.key);
assert.equal(sanityVersion.status,200,await sanityVersion.clone().text());
const sanityVersionResult=await sanityVersion.json();
assert.equal(sanityVersionResult.exit_code,0);
assert.match(sanityVersionResult.stdout,/\d+\.\d+/);
const sanityEnv=await command(sanity,"api.sanity.io","node",["-e","process.stdout.write(process.env.SANITY_AUTH_TOKEN===process.env.TOKEN?'sanity-env-ok':'missing')"],sanityAccess.key);
assert.equal(sanityEnv.status,200);
const sanityEnvText=await sanityEnv.text();
assert.equal(JSON.parse(sanityEnvText).stdout,"sanity-env-ok");
assert.ok(!sanityEnvText.includes(fixture.token));

const cloudflare=await createService("cloudflare");
assert.deepEqual(cloudflare.hosts,["api.cloudflare.com"]);
const cloudflareAccess=await generate(cloudflare);
assert.match(cloudflareAccess.skill,/CLOUDFLARE_API_TOKEN/);
assert.match(cloudflareAccess.skill,/api\.cloudflare\.com/);
assert.match(cloudflareAccess.skill,/wrangler whoami/);
assert.match(cloudflareAccess.skill,/mode: "command"/);

const cloudflareApi=await api(cloudflare,"api.cloudflare.com","/client/v4/user/tokens/verify",cloudflareAccess.key);
assert.equal(cloudflareApi.status,200,await cloudflareApi.clone().text());
assert.equal((await cloudflareApi.json()).path,"/client/v4/user/tokens/verify");

const cloudflareR2Path="/client/v4/accounts/0123456789abcdef0123456789abcdef/r2/buckets/fixture-bucket/objects/large.bin";
const cloudflareR2Bytes=Buffer.alloc(2*1024*1024,0x4b);
const cloudflareR2Upload=await fetch(base+"/api/forward/"+cloudflare.id+"/api.cloudflare.com"+cloudflareR2Path,{method:"PUT",headers:{authorization:"Bearer "+cloudflareAccess.key,"content-type":"application/octet-stream","x-token-proxy-transfer":"stream"},body:cloudflareR2Bytes});
assert.equal(cloudflareR2Upload.status,200,await cloudflareR2Upload.clone().text());
assert.equal((await cloudflareR2Upload.json()).result.size,cloudflareR2Bytes.byteLength);
const cloudflareR2Download=await fetch(base+"/api/forward/"+cloudflare.id+"/api.cloudflare.com"+cloudflareR2Path,{headers:{authorization:"Bearer "+cloudflareAccess.key,"x-token-proxy-transfer":"stream"}});
assert.equal(cloudflareR2Download.status,200,await cloudflareR2Download.clone().text());
const cloudflareR2Downloaded=Buffer.from(await cloudflareR2Download.arrayBuffer());
assert.equal(cloudflareR2Downloaded.byteLength,512*1024);
assert.equal(cloudflareR2Downloaded[0],0x72);

const transferBody = {
  source: { service_id: sanity.id, service_key: sanityAccess.key, host: "cdn.sanity.io", path: "/files/abcdefgh/testdataset/file-fixture.bin" },
  destination: { service_id: cloudflare.id, service_key: cloudflareAccess.key, host: "api.cloudflare.com", path: cloudflareR2Path, method: "PUT" },
};
const providerTransfer = await fetch(base + "/api/transfers", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(transferBody),
});
assert.equal(providerTransfer.status, 200, await providerTransfer.clone().text());
const providerTransferResult = await providerTransfer.json();
assert.equal(providerTransferResult.ok, true);
assert.equal(providerTransferResult.bytes_transferred, 512 * 1024);
assert.match(providerTransferResult.sha256, /^[a-f0-9]{64}$/);
assert.equal(typeof providerTransferResult.byte_count_verified, "boolean");
assert.equal(providerTransferResult.checksum_verified, false);
const mcpProviderTransfer = await fetch(base + "/api/mcp", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 41, method: "tools/call", params: {
    name: "proxy_request", arguments: { mode: "transfer", ...transferBody },
  } }),
});
assert.equal(mcpProviderTransfer.status, 200, await mcpProviderTransfer.clone().text());
const mcpProviderTransferResult = await mcpProviderTransfer.json();
assert.equal(mcpProviderTransferResult.result.isError, false, JSON.stringify(mcpProviderTransferResult));
assert.match(mcpProviderTransferResult.result.content[0].text, /bytes_transferred/);
assert.doesNotMatch(JSON.stringify(mcpProviderTransferResult), /file-fixture|base64/i);
const transferBadHost = await fetch(base + "/api/transfers", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ ...transferBody, source: { ...transferBody.source, host: "example.com" } }),
});
assert.equal(transferBadHost.status, 403);

const transferBadKey = await fetch(base + "/api/transfers", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ ...transferBody, source: { ...transferBody.source, service_key: "px_live_invalid_key_1234567890123456" } }),
});
assert.equal(transferBadKey.status, 401);

// Reverse direction uses POST for a Sanity Content Lake asset destination.
const reverseTransfer = await fetch(base + "/api/transfers", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({
    source: { service_id: cloudflare.id, service_key: cloudflareAccess.key, host: "api.cloudflare.com", path: cloudflareR2Path },
    destination: { service_id: sanity.id, service_key: sanityAccess.key, host: "abcdefgh.api.sanity.io", path: "/v2024-06-24/assets/files/testdataset?filename=provider-copy.bin", method: "POST" },
  }),
});
assert.equal(reverseTransfer.status, 200, await reverseTransfer.clone().text());
const reverseTransferResult = await reverseTransfer.json();
assert.equal(reverseTransferResult.ok, true);
assert.equal(reverseTransferResult.bytes_transferred, 512 * 1024);


// GitHub as source and destination on /api/transfers.
const github=await createService("github");
const githubAccess=await generate(github);
// Large binary API downloads through MCP return a short-lived, single-use proxy link.
const mcpLargeBinary=await mcpApi(github,"api.github.com","/repos/example/fixture-repo/releases/assets/7",githubAccess.key,true);
assert.equal(mcpLargeBinary.status,200);
const mcpLargeBinaryJson=await mcpLargeBinary.json();
assert.equal(mcpLargeBinaryJson.result.isError,false,JSON.stringify(mcpLargeBinaryJson));
const mcpLargeBinaryText=mcpLargeBinaryJson.result.content[0].text;
const mcpLargeBinaryUrl=mcpLargeBinaryText.match(/https?:\/\/[^\s]+/)?.[0];
assert.ok(mcpLargeBinaryUrl,"large MCP binary response must include a download link");
assert.match(mcpLargeBinaryText,/bytes/);
const mcpLargeBinaryDownload=await fetch(mcpLargeBinaryUrl);
assert.equal(mcpLargeBinaryDownload.status,200);
const mcpLargeBinaryBytes=Buffer.from(await mcpLargeBinaryDownload.arrayBuffer());
assert.equal(mcpLargeBinaryBytes.byteLength,2*1024*1024);
assert.equal((await fetch(mcpLargeBinaryUrl)).status,404,"binary download link must be single-use");

const gh=(path,host="api.github.com")=>({service_id:github.id,service_key:githubAccess.key,host,path});
const transfer=(source,destination)=>fetch(base+"/api/transfers",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({source,destination})});

const sanityEndpoint={service_id:sanity.id,service_key:sanityAccess.key,host:"abcdefgh.api.sanity.io",path:"/v2024-06-24/assets/files/testdataset?filename=transfer-matrix.bin",method:"POST"};
const cloudflareEndpoint={service_id:cloudflare.id,service_key:cloudflareAccess.key,host:"api.cloudflare.com",path:cloudflareR2Path,method:"PUT"};
const githubEndpoint={service_id:github.id,service_key:githubAccess.key,host:"uploads.github.com",path:"/repos/example/fixture-repo/releases/7/assets?name=fixture.bin",method:"POST"};
const githubSource=gh("/repos/example/fixture-repo/releases/assets/7");
const sanitySource={service_id:sanity.id,service_key:sanityAccess.key,host:"cdn.sanity.io",path:"/files/abcdefgh/testdataset/file-fixture.bin"};
const cloudflareSource={service_id:cloudflare.id,service_key:cloudflareAccess.key,host:"api.cloudflare.com",path:cloudflareR2Path};
const transferMatrix=[
  ["GitHub -> Sanity",githubSource,sanityEndpoint,2*1024*1024],
  ["Sanity -> GitHub",sanitySource,githubEndpoint,512*1024],
  ["GitHub -> Cloudflare R2",githubSource,cloudflareEndpoint,2*1024*1024],
  ["Cloudflare R2 -> GitHub",cloudflareSource,githubEndpoint,512*1024],
  ["Sanity -> Cloudflare R2",sanitySource,cloudflareEndpoint,512*1024],
  ["Cloudflare R2 -> Sanity",cloudflareSource,sanityEndpoint,512*1024],
];
async function mcpTransfer(source,destination,id){
  return fetch(base+"/api/mcp",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
    jsonrpc:"2.0",id,method:"tools/call",params:{name:"proxy_request",arguments:{mode:"transfer",source,destination}},
  })});
}
for(const [index,[label,source,destination,expectedBytes]] of transferMatrix.entries()){
  const direct=await transfer(source,destination);
  assert.equal(direct.status,200,label+" direct HTTP: "+await direct.clone().text());
  const directResult=await direct.json();
  assert.equal(directResult.ok,true,label+" direct HTTP completion");
  assert.equal(directResult.bytes_transferred,expectedBytes,label+" direct HTTP byte count");
  assert.match(directResult.sha256,/^[a-f0-9]{64}$/,label+" direct HTTP SHA-256");
  const viaMcp=await mcpTransfer(source,destination,60+index);
  assert.equal(viaMcp.status,200,label+" MCP: "+await viaMcp.clone().text());
  const mcpResult=await viaMcp.json();
  assert.equal(mcpResult.result.isError,false,label+" MCP completion: "+JSON.stringify(mcpResult));
  assert.match(mcpResult.result.content[0].text,/Transfer completed/);
  assert.match(mcpResult.result.content[0].text,/bytes_transferred/);
  assert.doesNotMatch(JSON.stringify(mcpResult),/base64|file-fixture/,"MCP must return metadata, not file bytes");
}
console.log("PASS: all six provider-to-provider directions work through direct HTTP and MCP proxy_request transfer mode.");
for(const [path,size] of [["/repos/example/fixture-repo/releases/assets/7",2*1024*1024],["/repos/example/fixture-repo/contents/large.bin",128*1024],["/repos/example/fixture-repo/zipball/main",256*1024]]){
  const response=await transfer(gh(path),transferBody.destination);
  assert.equal(response.status,200,path+" "+await response.clone().text());
  assert.equal((await response.json()).bytes_transferred,size,path);
}
const assetUpload=await transfer(transferBody.source,{...gh("/repos/example/fixture-repo/releases/7/assets?name=fixture.bin","uploads.github.com"),method:"POST"});
assert.equal(assetUpload.status,200,await assetUpload.clone().text());
assert.equal((await assetUpload.json()).destination_status,201);
for(const path of ["/repos/example/fixture-repo/actions/artifacts/99/zip","/repos/example/fixture-repo/releases/assets/8"]){
  const response=await transfer(gh(path),transferBody.destination);
  assert.equal(response.status,502,"untrusted or looping redirects must not be followed: "+path);
  assert.match(await response.text(),/HTTP 302/);
}
assert.equal((await transfer(gh("/repos/example/fixture-repo/zipball/main","uploads.github.com"),transferBody.destination)).status,403);
assert.equal((await transfer(gh("/repos/example/fixture-repo/too-large"),transferBody.destination)).status,413);
for(const path of ["/\t/evil.example/x","/\n/evil.example/x","/\r/evil.example/x"]){
  assert.equal((await transfer(gh(path),transferBody.destination)).status,400,"source path must not change host");
  assert.equal((await transfer(transferBody.source,{...transferBody.destination,path})).status,400,"destination path must not change host");
}
assert.equal((await request("/api/services/"+github.id,{method:"DELETE"})).status,200);

const mcpCloudflareApi=await mcpApi(cloudflare,"api.cloudflare.com","/client/v4/user/tokens/verify",cloudflareAccess.key);
assert.equal(mcpCloudflareApi.status,200);
const mcpCloudflareApiResult=await mcpCloudflareApi.json();
assert.equal(mcpCloudflareApiResult.result.isError,false,JSON.stringify(mcpCloudflareApiResult));
assert.match(mcpCloudflareApiResult.result.content[0].text,/HTTP 200/);
assert.match(mcpCloudflareApiResult.result.content[0].text,/client\/v4\/user\/tokens\/verify/);

const cloudflareVersion=await command(cloudflare,"api.cloudflare.com","wrangler",["--version"],cloudflareAccess.key);
assert.equal(cloudflareVersion.status,200,await cloudflareVersion.clone().text());
const cloudflareVersionResult=await cloudflareVersion.json();
assert.equal(cloudflareVersionResult.exit_code,0);
assert.match(cloudflareVersionResult.stdout,/\d+\.\d+/);
const cloudflareEnv=await command(cloudflare,"api.cloudflare.com","node",["-e","process.stdout.write(process.env.CLOUDFLARE_API_TOKEN===process.env.TOKEN?'cloudflare-env-ok':'missing')"],cloudflareAccess.key);
assert.equal(cloudflareEnv.status,200);
assert.equal((await cloudflareEnv.json()).stdout,"cloudflare-env-ok");

const mcpSanity=await mcpCommand(sanity,"api.sanity.io","sanity",["--version"],sanityAccess.key);
assert.equal(mcpSanity.status,200);
const mcpSanityResult=await mcpSanity.json();
assert.equal(mcpSanityResult.result.isError,false,JSON.stringify(mcpSanityResult));
assert.equal(JSON.parse(mcpSanityResult.result.content[0].text).exit_code,0);

// Command file returns include the complete workspace and scrub the provider token.
const directCommandFiles=await command(sanity,"api.sanity.io","node",["-e","require('fs').mkdirSync('.git',{recursive:true});require('fs').writeFileSync('.git/config','url=https://'+process.env.TOKEN+'@github.com/example/repo.git\\n');require('fs').writeFileSync('artifact.txt','returned-file-ok')"],sanityAccess.key,true);
assert.equal(directCommandFiles.status,200,await directCommandFiles.clone().text());
assert.match(directCommandFiles.headers.get("content-type")||"",/application\/gzip/);
const directArchive=Buffer.from(await directCommandFiles.arrayBuffer());
assert.ok(directArchive.byteLength>0);
const archivePath="/tmp/token-proxy-command-files.tar.gz";
writeFileSync(archivePath,directArchive);
const archiveList=execFileSync("tar",["-tzf",archivePath],{encoding:"utf8"});
assert.match(archiveList,/artifact\.txt/);
const archivedGitConfig=execFileSync("tar",["-xOzf",archivePath,"./.git/config"],{encoding:"utf8"});
assert.equal(archivedGitConfig.includes(fixture.token),false,"returned .git/config must not contain the provider token");
assert.match(archivedGitConfig,/\[REDACTED\]/);

const mcpCommandFiles=await mcpCommand(sanity,"api.sanity.io","node",["-e","require('fs').writeFileSync('mcp-artifact.txt','mcp-file-ok')"],sanityAccess.key,true);
assert.equal(mcpCommandFiles.status,200);
const mcpCommandFilesJson=await mcpCommandFiles.json();
assert.equal(mcpCommandFilesJson.result.isError,false,JSON.stringify(mcpCommandFilesJson));
const mcpCommandFilesText=mcpCommandFilesJson.result.content[0].text;
const mcpDownloadUrl=mcpCommandFilesText.match(/https?:\/\/[^\s]+/)?.[0];
assert.ok(mcpDownloadUrl,"MCP command response must return a download link");
const mcpArchiveResponse=await fetch(mcpDownloadUrl);
assert.equal(mcpArchiveResponse.status,200);
const mcpArchiveBytes=Buffer.from(await mcpArchiveResponse.arrayBuffer());
assert.ok(mcpArchiveBytes.byteLength>0);
const mcpDownloadAgain=await fetch(mcpDownloadUrl);
assert.equal(mcpDownloadAgain.status,404,"MCP download links must be single-use");

const mcpCloudflare=await mcpCommand(cloudflare,"api.cloudflare.com","wrangler",["--version"],cloudflareAccess.key);
assert.equal(mcpCloudflare.status,200);
const mcpCloudflareResult=await mcpCloudflare.json();
assert.equal(mcpCloudflareResult.result.isError,false,JSON.stringify(mcpCloudflareResult));
assert.equal(JSON.parse(mcpCloudflareResult.result.content[0].text).exit_code,0);

const denied=await command(sanity,"example.com","sanity",["--version"],sanityAccess.key);
assert.equal(denied.status,403);
for(const service of [sanity,cloudflare]){
  const edit=await request("/api/services/"+service.id,{method:"PATCH",body:JSON.stringify({name:"Changed provider template",hosts:["example.com"]})});
  assert.equal(edit.status,400,"built-in provider templates must remain fixed");
}
for(const service of [sanity,cloudflare]){
  const deleted=await request("/api/services/"+service.id,{method:"DELETE"});
  assert.equal(deleted.status,200);
}
assert.equal(psql("SELECT count(*) FROM services WHERE automation_template IN ('sanity','cloudflare')"),"0");
assert.equal(psql("SELECT count(*) FROM proxies WHERE id='"+fixture.proxyId+"'"),"1");
assert.equal(psql("SELECT count(*) FROM secrets WHERE proxy_id='"+fixture.proxyId+"'"),"1");
console.log("PASS: Sanity and Cloudflare automation templates support API and CLI command requests through proxy_request, provider token environment variables, exact configured hosts, and fixed built-in settings.");
