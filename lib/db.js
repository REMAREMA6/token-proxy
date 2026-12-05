import {neon} from "@neondatabase/serverless";

const fixtureProxy={
 id:"00000000-0000-4000-8000-000000000001",
 name:"GitHub production",
 host:"api.github.com",
 is_active:true,
 created_at:new Date("2026-12-01T10:00:00.000Z")
};
const fixtureKeys=[{
 key_prefix:"tp_ci_demo",
 revoked_at:null,
 last_used_at:new Date("2026-12-04T09:30:00.000Z"),
 created_at:new Date("2026-12-01T10:05:00.000Z")
}];
const fixtureLogs=[
 {method:"GET",path:"/user",status:200,created_at:new Date("2026-12-04T09:30:00.000Z")},
 {method:"GET",path:"/user/repos",status:200,created_at:new Date("2026-12-04T09:25:00.000Z")}
];

async function e2eSql(strings,...values){
 const query=strings.join(" ").replace(/\s+/g," ").trim().toLowerCase();
 if(query.includes("as age, count"))return [0,1,2,4,5].map(age=>({proxy_id:fixtureProxy.id,age,n:12-age*2}));
 if(query.includes("as last_request"))return [{proxy_id:fixtureProxy.id,last_request:fixtureLogs[0].created_at}];
 if(query.includes("from request_logs l join"))return fixtureLogs.map(l=>({...l,proxy_id:fixtureProxy.id,name:fixtureProxy.name}));
 if(query.startsWith("select id from users"))return [{id:values[0]}];
 if(query.includes("from proxies where user_id"))return [fixtureProxy];
 if(query.includes("from proxies where id"))return [fixtureProxy];
 if(query.includes("from proxy_keys"))return fixtureKeys;
 if(query.includes("from request_logs"))return fixtureLogs;
 return [];
}

const neonSql=neon(process.env.DATABASE_URL);
export const sql=(strings,...values)=>{
 // This fixture adapter is enabled only by the Playwright webServer command.
 // Use bracket notation so the test-only switch is read at runtime, not build time.
 if(process.env["E2E_UI"]==="1")return e2eSql(strings,...values);
 return neonSql(strings,...values);
};
