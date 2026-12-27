import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {writeFileSync} from "node:fs";
import {sealToken,sealUserSecret,openUserSecret} from "../lib/crypto.js";
import {generateProxyKey,hashProxyKey} from "../lib/proxykey.js";

// This script destroys and recreates the public schema. Refuse every target
// except a clearly named local CI/test database.
function assertSafeTestDatabase(connectionString) {
  assert.equal(process.env.CI, "true", "Refusing destructive migration test unless CI=true");
  assert.ok(connectionString, "TEST_DATABASE_URL is required");
  let parsed;
  try {
    parsed = new URL(connectionString);
  } catch {
    assert.fail("TEST_DATABASE_URL must be a valid PostgreSQL URL");
  }
  assert.ok(["localhost", "127.0.0.1"].includes(parsed.hostname),
    "Refusing destructive migration test: database host must be localhost or 127.0.0.1");
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  assert.match(databaseName, /(^|[-_])(test|testing|ci)([-_]|$)/i,
    "Refusing destructive migration test: database name must clearly identify a test/CI database");
}
const db=process.env.TEST_DATABASE_URL;
assertSafeTestDatabase(db);
assert.ok(process.env.MASTER_KEY,"MASTER_KEY is required for the legacy route fixture");
const psql=(args)=>execFileSync("psql",[db,"-X","-v","ON_ERROR_STOP=1",...args],{encoding:"utf8",stdio:["ignore","pipe","pipe"]});
const run=(sql)=>psql(["-q","-c",sql]);
const rows=(query)=>JSON.parse(psql(["-qAt","-c",`SELECT COALESCE(json_agg(row_to_json(q)), '[]'::json)::text FROM (${query}) q`]).trim()||"[]");
const counts=(tables)=>Object.fromEntries(rows(tables.map(t=>`SELECT '${t}' AS table_name,count(*)::int AS row_count FROM ${t}`).join(" UNION ALL ")).map(r=>[r.table_name,r.row_count]));
const snapshot=()=>rows(`SELECT json_build_object(
 'users',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY id),'[]'::json) FROM users t),
 'proxies',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY id),'[]'::json) FROM proxies t),
 'secrets',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY proxy_id),'[]'::json) FROM secrets t),
 'proxy_keys',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY id),'[]'::json) FROM proxy_keys t),
 'request_logs',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY id),'[]'::json) FROM request_logs t),
 'services',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY id),'[]'::json) FROM services t),
 'service_hosts',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY service_id,host),'[]'::json) FROM service_hosts t),
 'service_keys',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY id),'[]'::json) FROM service_keys t),
 'schema_migrations',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY version),'[]'::json) FROM schema_migrations t),
 'user_ai_providers',(SELECT COALESCE(json_agg(to_jsonb(t) ORDER BY user_id),'[]'::json) FROM user_ai_providers t)
) AS state`);
const legacySnapshot=()=>rows(`SELECT json_build_object(
 'users',(SELECT COALESCE(json_agg(json_build_object('id',t.id,'email',t.email,'password_hash',t.password_hash,'created_at',t.created_at) ORDER BY t.id),'[]'::json) FROM users t),
 'proxies',(SELECT COALESCE(json_agg(json_build_object('id',t.id,'user_id',t.user_id,'name',t.name,'host',t.host,'is_active',t.is_active,'created_at',t.created_at) ORDER BY t.id),'[]'::json) FROM proxies t),
 'secrets',(SELECT COALESCE(json_agg(json_build_object('proxy_id',t.proxy_id,'ciphertext',t.ciphertext,'nonce',t.nonce,'auth_tag',t.auth_tag,'encrypted_dek',t.encrypted_dek,'key_version',t.key_version) ORDER BY t.proxy_id),'[]'::json) FROM secrets t),
 'proxy_keys',(SELECT COALESCE(json_agg(json_build_object('id',t.id,'proxy_id',t.proxy_id,'key_hash',t.key_hash,'key_prefix',t.key_prefix,'revoked_at',t.revoked_at,'last_used_at',t.last_used_at,'created_at',t.created_at) ORDER BY t.id),'[]'::json) FROM proxy_keys t),
 'request_logs',(SELECT COALESCE(json_agg(json_build_object('id',t.id,'proxy_id',t.proxy_id,'method',t.method,'path',t.path,'status',t.status,'created_at',t.created_at) ORDER BY t.id),'[]'::json) FROM request_logs t)
) AS legacy_state`);
const existingPublicTables=rows("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")[0].n;
assert.equal(existingPublicTables,0,"Refusing to drop public schema: it already contains tables; use a fresh isolated test database.");
console.log("PASS: destructive schema reset target is empty (no existing public tables or user data).");
const fixtureSql=`
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE users(id UUID PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE proxies(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,host TEXT NOT NULL,is_active BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE secrets(proxy_id UUID PRIMARY KEY REFERENCES proxies(id) ON DELETE CASCADE,ciphertext BYTEA NOT NULL,nonce BYTEA NOT NULL,auth_tag BYTEA NOT NULL,encrypted_dek BYTEA NOT NULL,key_version INT NOT NULL);
CREATE TABLE proxy_keys(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),proxy_id UUID NOT NULL REFERENCES proxies(id) ON DELETE CASCADE,key_hash BYTEA NOT NULL UNIQUE,key_prefix TEXT NOT NULL,revoked_at TIMESTAMPTZ,last_used_at TIMESTAMPTZ,created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE request_logs(id BIGSERIAL PRIMARY KEY,proxy_id UUID NOT NULL REFERENCES proxies(id) ON DELETE CASCADE,method TEXT,path TEXT,status INT,created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX request_logs_proxy_created_idx ON request_logs(proxy_id,created_at DESC);
CREATE INDEX proxy_keys_proxy_idx ON proxy_keys(proxy_id);
CREATE INDEX proxies_user_idx ON proxies(user_id);
INSERT INTO users(id,email,password_hash) VALUES
 ('00000000-0000-4000-8000-000000000001','alice@example.test','fixture-hash-a'),
 ('00000000-0000-4000-8000-000000000002','bob@example.test','fixture-hash-b');
INSERT INTO proxies(id,user_id,name,host,is_active) VALUES
 ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000001','Alice GitHub','api.github.com',true),
 ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000001','Alice Linear','api.linear.app',false),
 ('00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000002','Bob GitLab','gitlab.com',true);
INSERT INTO secrets(proxy_id,ciphertext,nonce,auth_tag,encrypted_dek,key_version) VALUES
 ('00000000-0000-4000-8000-000000000101',decode('01020304','hex'),decode('0102030405060708090a0b0c','hex'),decode('aabbccdd','hex'),decode('01020304','hex'),1),
 ('00000000-0000-4000-8000-000000000102',decode('11121314','hex'),decode('1112131415161718191a1b1c','hex'),decode('bbccddee','hex'),decode('11121314','hex'),1),
 ('00000000-0000-4000-8000-000000000103',decode('21222324','hex'),decode('2122232425262728292a2b2c','hex'),decode('ccddeeaa','hex'),decode('21222324','hex'),1);
INSERT INTO proxy_keys(proxy_id,key_hash,key_prefix,revoked_at) VALUES
 ('00000000-0000-4000-8000-000000000101',decode(repeat('01',32),'hex'),'px_fixture_a',NULL),
 ('00000000-0000-4000-8000-000000000101',decode(repeat('02',32),'hex'),'px_fixture_old',now()),
 ('00000000-0000-4000-8000-000000000102',decode(repeat('03',32),'hex'),'px_fixture_b',NULL),
 ('00000000-0000-4000-8000-000000000103',decode(repeat('04',32),'hex'),'px_fixture_c',NULL);
INSERT INTO request_logs(proxy_id,method,path,status) VALUES
 ('00000000-0000-4000-8000-000000000101','GET','/user',200),
 ('00000000-0000-4000-8000-000000000101','GET','/user/repos',200),
 ('00000000-0000-4000-8000-000000000102','POST','/issues',403);
`;
run(fixtureSql);
const fixtureProxyId="00000000-0000-4000-8000-000000000101";
const routeToken="ci-only-invalid-token";
const encrypted=sealToken(routeToken,fixtureProxyId);
const routeKey=generateProxyKey();
const keyHash=hashProxyKey(routeKey).toString("hex");
const hex=(b)=>Buffer.from(b).toString("hex");
run(`UPDATE secrets SET ciphertext=decode('${hex(encrypted.ciphertext)}','hex'),nonce=decode('${hex(encrypted.nonce)}','hex'),auth_tag=decode('${hex(encrypted.authTag)}','hex'),encrypted_dek=decode('${hex(encrypted.encryptedDek)}','hex'),key_version=${encrypted.keyVersion} WHERE proxy_id='${fixtureProxyId}'`);
run(`INSERT INTO proxy_keys(proxy_id,key_hash,key_prefix) VALUES ('${fixtureProxyId}',decode('${keyHash}','hex'),'${routeKey.slice(0,12)}')`);

const legacyTables=["users","proxies","secrets","proxy_keys","request_logs"];
const before=counts(legacyTables);
const beforeLegacySnapshot=legacySnapshot();
assert.deepEqual(before,{users:2,proxies:3,secrets:3,proxy_keys:5,request_logs:3});
console.log("PRE-MIGRATION ROW COUNTS:",JSON.stringify(before));

psql(["-q","-f","scripts/migrations/001_services.sql"]);
psql(["-q","-f","scripts/migrations/002_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/003_user_ai_providers.sql"]);
psql(["-q","-f","scripts/migrations/005_provider_automation_templates.sql"]);
psql(["-q","-f","scripts/migrations/006_oracle_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/007_ssh_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/008_ai_provider_automation_templates.sql"]);
const after=counts(legacyTables);
assert.deepEqual(after,before,"legacy table row counts changed during migration");
assert.deepEqual(legacySnapshot(),beforeLegacySnapshot,"legacy row contents changed during migration");
const afterAll=counts([...legacyTables,"services","service_hosts","service_keys","schema_migrations","user_ai_providers"]);
assert.deepEqual(afterAll,{users:2,proxies:3,secrets:3,proxy_keys:5,request_logs:3,services:3,service_hosts:3,service_keys:0,schema_migrations:7,user_ai_providers:0});
console.log("POST-MIGRATION ROW COUNTS:",JSON.stringify(afterAll));
console.log("PASS: every legacy row is unchanged, and all post-migration table counts match expected values.");
const mapping=rows(`SELECT count(*)::int AS n FROM proxies p WHERE p.host IS NOT NULL AND (SELECT count(*) FROM services s JOIN service_hosts h ON h.service_id=s.id WHERE s.proxy_id=p.id AND s.type='direct' AND h.host=p.host)=1`)[0].n;
assert.equal(mapping,3,"every legacy proxy with a host must have exactly one direct service with that host");
assert.equal(rows("SELECT count(*)::int AS n FROM services")[0].n,3);
assert.equal(rows("SELECT count(*)::int AS n FROM service_hosts")[0].n,3);
assert.equal(rows("SELECT count(*)::int AS n FROM service_keys")[0].n,0);
const constraintServiceId=rows("SELECT id FROM services ORDER BY id LIMIT 1")[0]?.id;
assert.ok(constraintServiceId,"a migrated service is required to test the template constraint");
let invalidTemplateRejected=false;
try{psql(["-q","-c",`UPDATE services SET automation_template='not-a-template' WHERE id='${constraintServiceId}'`]);}
catch{invalidTemplateRejected=true;}
assert.equal(invalidTemplateRejected,true,"services_automation_template_check must reject unknown templates after all migrations");
assert.equal(rows("SELECT count(*)::int AS n FROM services WHERE automation_template='not-a-template'")[0].n,0);
console.log("PASS: first migration preserved every legacy table row, created 3 direct services with matching hosts, and the template constraint rejects unknown values.");

const firstSnapshot=snapshot();
psql(["-q","-f","scripts/migrations/001_services.sql"]);
psql(["-q","-f","scripts/migrations/002_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/003_user_ai_providers.sql"]);
psql(["-q","-f","scripts/migrations/005_provider_automation_templates.sql"]);
psql(["-q","-f","scripts/migrations/006_oracle_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/007_ssh_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/008_ai_provider_automation_templates.sql"]);
assert.deepEqual(snapshot(),firstSnapshot,"second migration changed database state");
console.log("PASS: second migration changed nothing (full table snapshots identical).");

run(`UPDATE services SET name='Renamed after migration' WHERE proxy_id='${fixtureProxyId}'`);
run("DELETE FROM services WHERE proxy_id='00000000-0000-4000-8000-000000000102'");
psql(["-q","-f","scripts/migrations/001_services.sql"]);
psql(["-q","-f","scripts/migrations/002_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/003_user_ai_providers.sql"]);
psql(["-q","-f","scripts/migrations/005_provider_automation_templates.sql"]);
psql(["-q","-f","scripts/migrations/006_oracle_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/007_ssh_automation_template.sql"]);
psql(["-q","-f","scripts/migrations/008_ai_provider_automation_templates.sql"]);
assert.equal(rows("SELECT count(*)::int AS n FROM services")[0].n,2,"rerun recreated a renamed/deleted service");
assert.equal(rows("SELECT count(*)::int AS n FROM services WHERE name='Renamed after migration'")[0].n,1);
assert.equal(rows("SELECT count(*)::int AS n FROM services WHERE proxy_id='00000000-0000-4000-8000-000000000102'")[0].n,0);
console.log("PASS: rerun after rename/delete did not recreate or reattach migrated services.");

run(`INSERT INTO proxies(id,user_id,name,host,is_active) VALUES ('00000000-0000-4000-8000-000000000104','00000000-0000-4000-8000-000000000001','Hostless proxy',NULL,true)`);
assert.equal(rows("SELECT count(*)::int AS n FROM proxies WHERE id='00000000-0000-4000-8000-000000000104' AND host IS NULL")[0].n,1);
assert.equal(rows("SELECT count(*)::int AS n FROM services WHERE proxy_id='00000000-0000-4000-8000-000000000104'")[0].n,0);
console.log("PASS: database accepted a new proxy with no host and did not create a service for it.");

const logCount=rows(`SELECT count(*)::int AS n FROM request_logs WHERE proxy_id='${fixtureProxyId}'`)[0].n;
writeFileSync("/tmp/token-proxy-route-fixture.json",JSON.stringify({proxyId:fixtureProxyId,proxyKey:routeKey,token:routeToken,logCount}),{mode:0o600});
console.log("ROUTE_FIXTURE_READY: legacy proxy route can now be exercised against the migrated test database.");


// Job C fixtures: two independently keyed services share one proxy but have
// different hosts. All values are CI-only and the DB is the isolated local CI DB.
const serviceA = rows(`SELECT id FROM services WHERE proxy_id='${fixtureProxyId}' ORDER BY created_at LIMIT 1`)[0]?.id;
assert.ok(serviceA, "migrated service fixture is required");
run(`INSERT INTO service_hosts(service_id,host) VALUES ('${serviceA}','httpbin.org') ON CONFLICT DO NOTHING`);
const serviceB = "00000000-0000-4000-8000-000000000201";
run(`INSERT INTO services(id,user_id,name,type,proxy_id) VALUES ('${serviceB}','00000000-0000-4000-8000-000000000001','Second host service','direct','${fixtureProxyId}')`);
run(`INSERT INTO service_hosts(service_id,host) VALUES ('${serviceB}','example.com')`);
const serviceKeyA = generateProxyKey();
const serviceKeyB = generateProxyKey();
run(`INSERT INTO service_keys(service_id,key_hash,key_prefix) VALUES
 ('${serviceA}',decode('${hashProxyKey(serviceKeyA).toString("hex")}','hex'),'${serviceKeyA.slice(0,12)}'),
 ('${serviceB}',decode('${hashProxyKey(serviceKeyB).toString("hex")}','hex'),'${serviceKeyB.slice(0,12)}')`);
writeFileSync("/tmp/token-proxy-service-route-fixture.json",JSON.stringify({
 serviceA,serviceB,serviceKeyA,serviceKeyB,proxyId:fixtureProxyId,proxyKey:routeKey,token:routeToken
}),{mode:0o600});
console.log("SERVICE_ROUTE_FIXTURE_READY: two services share one proxy and have distinct host allowlists and keys.");

// Every start re-runs all migrations. With every built-in template present, that must still
// succeed (migration 005 once narrowed the template list and stopped the server from starting).
const templateBefore=psql(["-qAt","-c",`SELECT automation_template FROM services WHERE id='${serviceB}'`]).trim();
const startupMigrations=["001_services","002_automation_template","003_user_ai_providers","005_provider_automation_templates","006_oracle_automation_template","007_ssh_automation_template","008_ai_provider_automation_templates","009_google_automation_template","010_instabox_automation_template","011_convenience"];
for (const template of ["oracle","gemini","groq","kilo","nvidia","google","instabox"]) {
  run(`UPDATE services SET automation_template='${template}' WHERE id='${serviceB}'`);
  for (const file of startupMigrations) psql(["-q","-f",`scripts/migrations/${file}.sql`]);
  assert.equal(psql(["-qAt","-c",`SELECT automation_template FROM services WHERE id='${serviceB}'`]).trim(),template,`re-running migrations must preserve template ${template}`);
}
run(`UPDATE services SET automation_template='${templateBefore}' WHERE id='${serviceB}'`);
console.log("PASS: re-running every migration on start works while Oracle and every API provider automation template exists.");

// Verify user credentials are separately encrypted and cannot be moved between accounts.
const aliceKey=sealUserSecret("synthetic-alice-key","00000000-0000-4000-8000-000000000001");
const bobKey=sealUserSecret("synthetic-bob-key","00000000-0000-4000-8000-000000000002");
assert.equal(openUserSecret({ciphertext:aliceKey.ciphertext,nonce:aliceKey.nonce,authTag:aliceKey.authTag,encryptedDek:aliceKey.encryptedDek},"00000000-0000-4000-8000-000000000001"),"synthetic-alice-key");
assert.equal(openUserSecret({ciphertext:bobKey.ciphertext,nonce:bobKey.nonce,authTag:bobKey.authTag,encryptedDek:bobKey.encryptedDek},"00000000-0000-4000-8000-000000000002"),"synthetic-bob-key");
assert.throws(()=>openUserSecret({ciphertext:aliceKey.ciphertext,nonce:aliceKey.nonce,authTag:aliceKey.authTag,encryptedDek:aliceKey.encryptedDek},"00000000-0000-4000-8000-000000000002"));
console.log("PASS: user AI credentials decrypt only for their owning account; cross-account ciphertext swapping fails.");
