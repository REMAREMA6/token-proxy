import {createServer} from "node:http";
const server=createServer(async(req,res)=>{
 const chunks=[];for await(const chunk of req)chunks.push(chunk);
 const body=Buffer.concat(chunks).toString("utf8");
 res.setHeader("content-type","application/json; charset=utf-8");
 if(req.url==="/user"){res.statusCode=401;res.end(JSON.stringify({message:"Bad credentials"}));return;}
 if(req.url.startsWith("/user/repos")){res.statusCode=200;res.end(JSON.stringify([{id:1,name:"fixture-repo",full_name:"example/fixture-repo",private:false}]));return;}
 if(req.url==="/repos/example/fixture-repo/issues"&&req.method==="POST"){
  let parsed={};try{parsed=JSON.parse(body);}catch{}
  if(parsed.title!=="Approved test issue"){res.statusCode=422;res.end(JSON.stringify({message:"Validation Failed"}));return;}
  res.statusCode=201;res.end(JSON.stringify({number:42,title:parsed.title,body:parsed.body,html_url:"https://github.com/example/fixture-repo/issues/42"}));return;
 }
 if(req.url==="/repos/example/restricted/issues"&&req.method==="POST"){
  res.statusCode=403;res.setHeader("x-accepted-github-permissions","issues=write");res.end(JSON.stringify({message:"Resource not accessible by personal access token"}));return;
 }
 if(req.url.startsWith("/redirect-to")){res.statusCode=302;res.setHeader("location","https://example.com/");res.end("");return;}
 res.statusCode=200;res.end(JSON.stringify({ok:true,path:req.url,method:req.method}));
});
server.listen(4010,"127.0.0.1",()=>process.stdout.write("mock GitHub API listening on 127.0.0.1:4010\\n"));
