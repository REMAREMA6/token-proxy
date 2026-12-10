import {neon} from "@neondatabase/serverless";
import {execFileSync} from "node:child_process";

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
const fixtureCreatedProxies=[];
const fixtureLogs=[
 {method:"GET",path:"/user",status:200,created_at:new Date("2026-12-04T09:30:00.000Z")},
 {method:"GET",path:"/user/repos",status:200,created_at:new Date("2026-12-04T09:25:00.000Z")}
];

async function e2eSql(strings,...values){
 const query=strings.join(" ").replaceAll("\n"," ").replaceAll("\r"," ").trim().toLowerCase();
 if(query.includes("as age, count"))return [0,1,2,4,5].map(age=>({proxy_id:fixtureProxy.id,age,n:12-age*2}));
 if(query.includes("as last_request"))return [{proxy_id:fixtureProxy.id,last_request:fixtureLogs[0].created_at}];
 if(query.includes("from request_logs l join"))return fixtureLogs.map(l=>({...l,proxy_id:fixtureProxy.id,name:fixtureProxy.name}));
 if(query.startsWith("select id from users"))return [{id:values[0]}];
 if(query.startsWith("insert into proxies")&&query.includes("returning id")){
  const id=`00000000-0000-4000-8000-${String(fixtureCreatedProxies.length+2).padStart(12,"0")}`;
  const row={id,user_id:values[0],name:values[1],host:null,is_active:true,created_at:new Date()};
  fixtureCreatedProxies.push(row);
  return [{id}];
 }
 if(query.includes("from proxies where user_id"))return [fixtureProxy,...fixtureCreatedProxies];
 if(query.includes("from proxies where id"))return [fixtureProxy];
 if(query.includes("from proxy_keys"))return fixtureKeys;
 if(query.includes("from request_logs"))return fixtureLogs;
 return [];
}

function sqlLiteral(value){
 if(Array.isArray(value))return "ARRAY["+value.map(item=>sqlLiteral(item)).join(",")+"]";
 if(value===null||value===undefined)return "NULL";
 if(typeof value==="boolean")return value?"TRUE":"FALSE";
 if(typeof value==="number")return String(value);
 if(value instanceof Date)return "'" + value.toISOString().replace(/'/g,"''") + "'::timestamptz";
 if(Buffer.isBuffer(value))return "decode('" + value.toString("hex") + "','hex')";
 return "'" + String(value).replace(/'/g,"''") + "'";
}

// row_to_json renders bytea as "\x<hex>" text; application code expects Buffers.
const BYTEA_COLUMNS=new Set(["ciphertext","nonce","auth_tag","encrypted_dek","key_hash","authTag","encryptedDek"]);
function reviveByteaRows(rows){
 for(const row of rows){
  if(!row||typeof row!=="object")continue;
  for(const column of Object.keys(row)){
   const value=row[column];
   if(BYTEA_COLUMNS.has(column)&&typeof value==="string"&&/^\\x[0-9a-f]*$/i.test(value)){
    row[column]=Buffer.from(value.slice(2),"hex");
   }
  }
 }
 return rows;
}

// Test-only database adapter. It is disabled outside CI and must never run
// against real data; production deployments must use the Neon adapter below.
function postgresTestSql(strings,...values){
 if(process.env.CI!=="true")throw new Error("TEST_DATABASE_URL is test-only and requires CI=true");
 if(process.env.NODE_ENV==="production")throw new Error("TEST_DATABASE_URL is forbidden when NODE_ENV=production");
 const testDatabaseUrl=process.env.TEST_DATABASE_URL;
 if(!testDatabaseUrl)throw new Error("TEST_DATABASE_URL is required for the test database adapter");
 let parsed;
 try { parsed=new URL(testDatabaseUrl); } catch { throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL URL"); }
 if(!["localhost","127.0.0.1"].includes(parsed.hostname))throw new Error("TEST_DATABASE_URL must target localhost or 127.0.0.1");
 const databaseName=decodeURIComponent(parsed.pathname.replace(/^\//,""));
 if(!/(^|[-_])(test|testing|ci)([-_]|$)/i.test(databaseName))throw new Error("TEST_DATABASE_URL database name must clearly identify a test/CI database");
 let statement=strings[0];
 for(let i=0;i<values.length;i++)statement+=sqlLiteral(values[i])+strings[i+1];
 const startsSelect=/^select\b/i.test(statement.trimStart());
 const hasReturning=/\breturning\b/i.test(statement);
 const hasRows=startsSelect||hasReturning;
 const command=startsSelect
  ? "SELECT COALESCE(json_agg(row_to_json(_test_rows)), '[]'::json)::text FROM ("+statement+") AS _test_rows"
  : hasReturning
   ? "WITH _test_rows AS ("+statement+") SELECT COALESCE(json_agg(row_to_json(_test_rows)), '[]'::json)::text FROM _test_rows"
   : statement;
 const output=execFileSync("psql",[
  testDatabaseUrl,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",command
 ],{encoding:"utf8",timeout:15000,env:{...process.env,PGAPPNAME:"token-proxy-test"}});
 return hasRows?reviveByteaRows(JSON.parse(output.trim()||"[]")):[];
}

const neonSql=neon(process.env.DATABASE_URL);
export const sql=(strings,...values)=>{
 if(process.env["E2E_UI"]==="1")return e2eSql(strings,...values);
 if(process.env.TEST_DATABASE_URL){
  if(process.env.CI!=="true")throw new Error("TEST_DATABASE_URL is test-only and requires CI=true");
  if(process.env.NODE_ENV==="production")throw new Error("TEST_DATABASE_URL is forbidden when NODE_ENV=production");
  return postgresTestSql(strings,...values);
 }
 return neonSql(strings,...values);
};
