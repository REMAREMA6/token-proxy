import {createServer} from "node:http";
const server=createServer(async(req,res)=>{
 const chunks=[];
 try {
  for await(const chunk of req)chunks.push(chunk);
 } catch(error) {
  // A correctly rejected oversized streaming upload may disconnect mid-request.
  // Treat that as a closed test connection, not a mock-server process failure.
  if(req.aborted || req.destroyed || error.code==="ECONNRESET" || error.code==="ERR_STREAM_PREMATURE_CLOSE") return;
  throw error;
 }
 const body=Buffer.concat(chunks).toString("utf8");
 res.setHeader("content-type","application/json; charset=utf-8");
 const pathname=req.url.split("?")[0];
 const providerPaths=new Set([
  "/v1beta/interactions","/v1beta/models","/v1beta/openai/chat/completions",
  "/openai/v1/chat/completions","/openai/v1/models","/openai/v1/responses",
  "/api/v1/chat/completions","/api/v1/models",
  "/v1/chat/completions","/v1/models","/v1/machines","/v1/machines/m_fixture/exec",
 ]);
 if(providerPaths.has(pathname)||pathname.startsWith("/v1beta/models/")){
  res.statusCode=200;
  res.end(JSON.stringify({
   ok:true,path:req.url,method:req.method,body,
   headers:{
    authorization:req.headers.authorization||null,
    "x-goog-api-key":req.headers["x-goog-api-key"]||null,
    "content-type":req.headers["content-type"]||null,
   },
  }));
  return;
 }
 if(pathname==="/provider-auth-error"){
  res.statusCode=401;
  res.end(JSON.stringify({
   error:"fixture provider authentication failed",
   headers:{
    authorization:req.headers.authorization||null,
    "x-goog-api-key":req.headers["x-goog-api-key"]||null,
   },
  }));
  return;
 }
 if(pathname==="/provider-transfer/gemini-source"&&req.method==="GET"){
  if(!req.headers["x-goog-api-key"]||req.headers.authorization){res.statusCode=401;res.end(JSON.stringify({error:"expected only x-goog-api-key"}));return;}
  res.statusCode=200;res.setHeader("content-type","application/octet-stream");res.setHeader("content-length",64*1024);res.end(Buffer.alloc(64*1024,0x5c));return;
 }
 if(pathname==="/provider-transfer/bearer-source"&&req.method==="GET"){
  if(!/^Bearer\s+\S+/.test(req.headers.authorization||"")||req.headers["x-goog-api-key"]){res.statusCode=401;res.end(JSON.stringify({error:"expected only Bearer authorization"}));return;}
  res.statusCode=200;res.setHeader("content-type","application/octet-stream");res.setHeader("content-length",64*1024);res.end(Buffer.alloc(64*1024,0x5d));return;
 }
 if(pathname==="/provider-transfer/bearer-destination"&&req.method==="PUT"){
  if(!/^Bearer\s+\S+/.test(req.headers.authorization||"")||req.headers["x-goog-api-key"]){res.statusCode=401;res.end(JSON.stringify({error:"expected only Bearer authorization"}));return;}
  res.statusCode=201;res.end(JSON.stringify({ok:true,received_bytes:Buffer.byteLength(body)}));return;
 }
 if(pathname==="/provider-transfer/gemini-destination"&&req.method==="PUT"){
  if(!req.headers["x-goog-api-key"]||req.headers.authorization){res.statusCode=401;res.end(JSON.stringify({error:"expected only x-goog-api-key"}));return;}
  res.statusCode=201;res.end(JSON.stringify({ok:true,received_bytes:Buffer.byteLength(body)}));return;
 }
 if(req.url.startsWith("/20160918/")){res.statusCode=200;res.end(JSON.stringify({method:req.method,url:req.url,body,headers:{authorization:req.headers.authorization||null,date:req.headers.date||null,host:req.headers.host||null,"content-length":req.headers["content-length"]||null,"content-type":req.headers["content-type"]||null,"x-content-sha256":req.headers["x-content-sha256"]||null}}));return;}
 if(req.url==="/user"){res.statusCode=401;res.end(JSON.stringify({message:"Bad credentials"}));return;}
 if(req.url==="/stream/upload"&&req.method==="PUT"){res.statusCode=200;res.end(JSON.stringify({received_bytes:Buffer.byteLength(body),content_type:req.headers["content-type"]||null,content_length:req.headers["content-length"]||null}));return;}
 if(req.url==="/stream/chunk-upload"&&req.method==="PUT"){res.statusCode=200;res.end(JSON.stringify({received_bytes:Buffer.byteLength(body),content_range:req.headers["content-range"]||null,content_type:req.headers["content-type"]||null}));return;}
 if(req.url==="/repos/example/fixture-repo/releases/7/assets?name=fixture.bin"&&req.method==="POST"){res.statusCode=201;res.end(JSON.stringify({id:7,name:"fixture.bin",size:Buffer.byteLength(body),content_length:req.headers["content-length"]||null}));return;}
 if(req.url==="/stream/download"){const data=Buffer.alloc(1536*1024,0x5a);res.setHeader("content-type","application/octet-stream");res.setHeader("content-disposition",'attachment; filename="fixture.bin"');res.setHeader("accept-ranges","bytes");const range=req.headers.range;if(range){const match=/^bytes=(\d+)-(\d+)$/.exec(range);if(!match){res.statusCode=416;res.end();return;}const start=Number(match[1]),end=Number(match[2]);if(end<start||start>=data.length){res.statusCode=416;res.end();return;}const slice=data.subarray(start,Math.min(end+1,data.length));res.statusCode=206;res.setHeader("content-range","bytes "+start+"-"+(start+slice.length-1)+"/"+data.length);res.setHeader("content-length",slice.length);res.end(slice);return;}res.statusCode=200;for(let i=0;i<6;i++)res.write(data.subarray(i*256*1024,(i+1)*256*1024));res.end();return;}
if(req.url==="/stream/redact"){res.statusCode=200;res.setHeader("content-type","text/plain; charset=utf-8");const secret=(req.headers.authorization||"").replace(/^Bearer\s+/i,"");res.write("prefix:"+secret.slice(0,5));res.end(secret.slice(5)+":suffix");return;}
 if(req.url==="/v2024-06-24/assets/files/testdataset/from-url"&&req.method==="POST"){let parsed={};try{parsed=JSON.parse(body);}catch{}if(parsed.url!=="https://example.com/source.bin"||parsed.filename!=="source.bin"){res.statusCode=422;res.end(JSON.stringify({message:"Invalid Sanity from-url fixture"}));return;}res.statusCode=200;res.end(JSON.stringify({document:{_id:"from-url-fixture",_type:"sanity.fileAsset",url:"https://cdn.sanity.io/files/abcdefgh/testdataset/from-url-fixture.bin",originalFilename:parsed.filename}}));return;}
 if(req.url==="/v2024-06-24/assets/files/testdataset?filename=large.bin"&&req.method==="POST"){res.statusCode=200;res.end(JSON.stringify({document:{_id:"file-fixture",_type:"sanity.fileAsset",url:"https://cdn.sanity.io/files/abcdefgh/testdataset/file-fixture.bin",size:Buffer.byteLength(body)}}));return;}
 if(req.url==="/files/abcdefgh/testdataset/file-fixture.bin"&&req.method==="GET"){if(req.headers.authorization){res.statusCode=400;res.end(JSON.stringify({error:"Sanity token must not reach the asset CDN"}));return;}res.statusCode=200;res.setHeader("content-type","application/octet-stream");res.setHeader("content-length",512*1024);res.end(Buffer.alloc(512*1024,0x71));return;}
 if(req.url==="/files/abcdefgh/testdataset/readme.txt"&&req.method==="GET"){if(req.headers.authorization){res.statusCode=400;res.end(JSON.stringify({error:"Sanity token must not reach the asset CDN"}));return;}res.statusCode=200;res.setHeader("content-type","text/plain; charset=utf-8");res.end("asset text untouched");return;}
 if(req.url==="/client/v4/accounts/0123456789abcdef0123456789abcdef/r2/buckets/fixture-bucket/objects/large.bin"&&req.method==="PUT"){res.statusCode=200;res.end(JSON.stringify({success:true,result:{key:"large.bin",size:Buffer.byteLength(body)}}));return;}
 if(req.url==="/client/v4/accounts/0123456789abcdef0123456789abcdef/r2/buckets/fixture-bucket/objects/large.bin"&&req.method==="GET"){res.statusCode=200;res.setHeader("content-type","application/octet-stream");res.setHeader("content-length",512*1024);res.end(Buffer.alloc(512*1024,0x72));return;}
 if(req.url.startsWith("/user/repos")){res.statusCode=200;res.end(JSON.stringify([{id:1,name:"fixture-repo",full_name:"example/fixture-repo",private:false}]));return;}
 if(req.url==="/repos/example/fixture-repo/git/blobs"&&req.method==="POST"){let parsed={};try{parsed=JSON.parse(body);}catch{}if(parsed.encoding!=="base64"||!parsed.content){res.statusCode=422;res.end(JSON.stringify({message:"Invalid blob fixture"}));return;}const size=Buffer.byteLength(parsed.content,"base64");res.statusCode=201;res.end(JSON.stringify({sha:size>1024*1024?"fixture-large-blob":"fixture-small-blob",size}));return;}
 if(req.url==="/repos/example/fixture-repo/git/trees"&&req.method==="POST"){let parsed={};try{parsed=JSON.parse(body);}catch{}if(!Array.isArray(parsed.tree)||parsed.tree.length!==2||!parsed.tree.some(item=>item.path==="large.bin"&&item.sha==="fixture-large-blob")||!parsed.tree.some(item=>item.path==="note.txt"&&item.sha==="fixture-small-blob")){res.statusCode=422;res.end(JSON.stringify({message:"Invalid tree fixture"}));return;}res.statusCode=201;res.end(JSON.stringify({sha:"fixture-tree-sha"}));return;}
 if(req.url==="/repos/example/fixture-repo/git/commits"&&req.method==="POST"){let parsed={};try{parsed=JSON.parse(body);}catch{}if(parsed.tree!=="fixture-tree-sha"||!Array.isArray(parsed.parents)||parsed.parents[0]!=="fixture-parent-sha"){res.statusCode=422;res.end(JSON.stringify({message:"Invalid commit fixture"}));return;}res.statusCode=201;res.end(JSON.stringify({sha:"fixture-commit-sha"}));return;}
 if(req.url==="/repos/example/fixture-repo/git/refs/heads/main"&&req.method==="PATCH"){let parsed={};try{parsed=JSON.parse(body);}catch{}if(parsed.sha!=="fixture-commit-sha"){res.statusCode=422;res.end(JSON.stringify({message:"Invalid ref fixture"}));return;}res.statusCode=200;res.end(JSON.stringify({ref:"refs/heads/main",object:{sha:parsed.sha}}));return;}
 if(req.url==="/repos/example/fixture-repo/contents/agent-note.txt"&&req.method==="PUT"){let parsed={};try{parsed=JSON.parse(body);}catch{}if(parsed.message!=="Create agent note"||parsed.content!==Buffer.from("proxy upload fixture").toString("base64")||parsed.branch!=="main"){res.statusCode=422;res.end(JSON.stringify({message:"Invalid Contents API fixture"}));return;}res.statusCode=201;res.end(JSON.stringify({content:{path:"agent-note.txt",sha:"fixture-content-sha"},commit:{message:parsed.message}}));return;}
 if(req.url==="/repos/example/fixture-repo/issues"&&req.method==="POST"){
  let parsed={};try{parsed=JSON.parse(body);}catch{}
  if(parsed.title!=="Approved test issue"){res.statusCode=422;res.end(JSON.stringify({message:"Validation Failed"}));return;}
  res.statusCode=201;res.end(JSON.stringify({number:42,title:parsed.title,body:parsed.body,html_url:"https://github.com/example/fixture-repo/issues/42"}));return;
 }
 if(req.url==="/repos/example/restricted/issues"&&req.method==="POST"){
  res.statusCode=403;res.setHeader("x-accepted-github-permissions","issues=write");res.end(JSON.stringify({message:"Resource not accessible by personal access token"}));return;
 }
 if(req.url==="/repos/example/fixture-repo/releases/assets/7"&&req.method==="GET"&&/application\/octet-stream/i.test(req.headers.accept||"")){res.statusCode=302;res.setHeader("location","http://127.0.0.1:4010/stream/download-final");res.end("");return;}
 if(req.url==="/repos/example/fixture-repo/actions/artifacts/100/zip"){res.statusCode=302;res.setHeader("location","http://127.0.0.1:4010/stream/artifact-final");res.end("");return;}
 if(req.url==="/stream/artifact-final"){if(req.headers.authorization){res.statusCode=400;res.end(JSON.stringify({error:"authorization header must not reach signed download host"}));return;}res.statusCode=200;res.setHeader("content-type","application/octet-stream");res.setHeader("content-length",2*1024*1024);res.end(Buffer.alloc(2*1024*1024,0x73));return;}
 if(req.url==="/repos/example/fixture-repo/actions/artifacts/99/zip"){res.statusCode=302;res.setHeader("location","https://example.com/untrusted-artifact.zip");res.end("");return;}
 if(req.url==="/repos/example/fixture-repo/zipball/main"){res.statusCode=302;res.setHeader("location","http://127.0.0.1:4010/stream/archive-final");res.end("");return;}
 if(req.url==="/repos/example/fixture-repo/contents/large.bin"&&/application\/vnd\.github\.raw\+json/i.test(req.headers.accept||"")){res.statusCode=302;res.setHeader("location","http://127.0.0.1:4010/stream/raw-final");res.end("");return;}
 if(req.url==="/stream/archive-final"||req.url==="/stream/raw-final"){if(req.headers.authorization){res.statusCode=400;res.end(JSON.stringify({error:"authorization header must not reach signed download host"}));return;}res.statusCode=200;res.setHeader("content-type","application/octet-stream");res.end(Buffer.alloc(req.url.includes("archive")?256*1024:128*1024,req.url.includes("archive")?0x61:0x62));return;}

 if(req.url==="/repos/example/fixture-repo/releases/assets/8"&&req.method==="GET"&&/application\/octet-stream/i.test(req.headers.accept||"")){res.statusCode=302;res.setHeader("location","http://127.0.0.1:4010/stream/redirect-hop-1");res.end("");return;}
 if(/^\/stream\/redirect-hop-\d+$/.test(req.url)){const hop=Number(req.url.split("-").at(-1));res.statusCode=302;res.setHeader("location","http://127.0.0.1:4010/stream/redirect-hop-"+(hop+1));res.end("");return;}

 if(req.url==="/stream/download-final"){if(req.headers.authorization){res.statusCode=400;res.end(JSON.stringify({error:"authorization header must not reach signed download host"}));return;}const data=Buffer.alloc(2*1024*1024,0x6b);res.setHeader("content-type","application/octet-stream");res.setHeader("content-disposition",'attachment; filename="release.bin"');const range=req.headers.range;if(range){const match=/^bytes=(\d+)-(\d+)$/.exec(range);if(!match){res.statusCode=416;res.end();return;}const start=Number(match[1]),end=Number(match[2]);const slice=data.subarray(start,Math.min(end+1,data.length));res.statusCode=206;res.setHeader("content-range","bytes "+start+"-"+(start+slice.length-1)+"/"+data.length);res.setHeader("content-length",slice.length);res.end(slice);return;}res.statusCode=200;res.setHeader("content-length",data.length);res.end(data);return;}
 if(req.url==="/repos/example/fixture-repo/too-large"){res.statusCode=200;res.setHeader("content-type","application/octet-stream");res.write(Buffer.alloc(1536*1024,1));res.end(Buffer.alloc(1536*1024,1));return;}
 if(req.url.startsWith("/redirect-to")){res.statusCode=302;res.setHeader("location","https://example.com/");res.end("");return;}
 res.statusCode=200;res.end(JSON.stringify({ok:true,path:req.url,method:req.method}));
});
server.listen(4010,"127.0.0.1",()=>process.stdout.write("mock GitHub API listening on 127.0.0.1:4010\\n"));
