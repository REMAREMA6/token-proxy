const {test,expect}=require("@playwright/test");
const fs=require("node:fs");
const path=require("node:path");
const {createHmac}=require("node:crypto");
const shots=path.join(process.cwd(),"test-results","screenshots");
test.beforeAll(()=>fs.mkdirSync(shots,{recursive:true}));
async function addFixtureSession(page){
 const userId="00000000-0000-4000-8000-000000000099";
 const expires=Date.now()+30*24*60*60*1000;
 const payload=`${userId}.${expires}`;
 const signature=createHmac("sha256",process.env.SESSION_SECRET).update(payload).digest("base64url");
 await page.context().addCookies([{name:"tp_session",value:`${payload}.${signature}`,url:"http://127.0.0.1:3000",httpOnly:true,sameSite:"Lax"}]);
}

async function captureAndValidate(page,name){
 const file=path.join(shots,name+".png");
 await page.screenshot({path:file,fullPage:true,animations:"disabled"});
 const brokenImages=await page.locator("img").evaluateAll(images=>images.filter(image=>!image.complete||image.naturalWidth===0).length);
 expect(brokenImages).toBe(0);
 const bytes=fs.readFileSync(file);
 expect(bytes.subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 expect(width).toBeGreaterThan(300);expect(height).toBeGreaterThan(300);
 return {width,height};
}
test("login and signup interface renders and validates",async({page},testInfo)=>{
 await page.goto("/login");
 await expect(page.getByRole("heading",{name:/welcome back/i})).toBeVisible();
 await expect(page.getByLabel("Email address")).toBeVisible();
 await expect(page.getByLabel("Password")).toBeVisible();
 await expect(page.getByRole("button",{name:"Create account"})).toBeVisible();
 await page.getByRole("button",{name:"Create account"}).click();
 await expect(page.getByRole("heading",{name:"Create your account"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Create secure account"})).toBeVisible();
 await page.getByRole("button",{name:"Log in"}).click();
 await expect(page.getByRole("heading",{name:/welcome back/i})).toBeVisible();
 if(testInfo.project.name.startsWith("chromium-compact")||testInfo.project.name==="chromium-mobile"||testInfo.project.name==="chromium-mobile-wide")await expect(page.locator(".auth-visual")).toBeHidden();
 await captureAndValidate(page,"login-"+testInfo.project.name);
});
test("token setup renders inside the responsive workspace shell",async({page},testInfo)=>{
 await page.goto("/new");
 await expect(page.getByRole("heading",{name:"Add an API token"})).toBeVisible();
 await expect(page.getByLabel("Token name")).toBeVisible();
 await expect(page.getByLabel("API token")).toHaveAttribute("type","password");
 await expect(page.getByLabel("Upstream API host")).toHaveCount(0);
 await expect(page.getByText(/encrypted on the server/i)).toBeVisible();
 const formValid=await page.locator("form").evaluate(form=>form.checkValidity());
 expect(formValid).toBe(false);
 if(testInfo.project.name==="chromium-mobile"){
  await page.getByRole("button",{name:"Menu"}).click();
  await expect(page.getByRole("navigation",{name:"Main navigation"})).toBeVisible();
  await page.getByRole("button",{name:"Close"}).click();
  await expect(page.getByRole("navigation",{name:"Main navigation"})).toBeHidden();
 }
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(overflow).toBe(false);
 await captureAndValidate(page,"new-proxy-"+testInfo.project.name);
});
test("proxy creation API does not accept an unauthenticated request",async({request})=>{
 const response=await request.post("/api/proxies",{data:{name:"CI dummy",value:"never-a-real-token"}});
 expect(response.status()).toBe(401);
});

test("five tokens can be added with only a name and value",async({page},testInfo)=>{
 await addFixtureSession(page);
 const names=[];
 await page.goto("/new");
 for(let i=1;i<=5;i++){
  const name=`Token ${testInfo.project.name} ${i}`;
  names.push(name);
  await page.getByLabel("Token name").fill(name);
  await page.getByLabel("API token").fill(`synthetic-token-${testInfo.project.name}-${i}`);
  const [response]=await Promise.all([
   page.waitForResponse(r=>r.url().endsWith("/api/proxies")&&r.request().method()==="POST"),
   page.getByRole("button",{name:"Add token"}).click()
  ]);
  expect(response.status()).toBe(200);
  const body=await response.json();
  expect(body.id).toBeTruthy();
  expect(body.name).toBe(name);
  expect(body).not.toHaveProperty("host");
  expect(body).not.toHaveProperty("key");
  expect(body).not.toHaveProperty("skill");
  await expect(page.getByRole("heading",{name:"Your token is secure."})).toBeVisible();
  await expect(page.getByText(/no agent key or skill\.md was created/i)).toBeVisible();
  if(i<5)await page.getByRole("button",{name:"Add another token"}).click();
 }
 const withHost=await page.request.post("/api/proxies",{data:{name:"Host must not be accepted",value:"synthetic-token",host:"example.com"}});
 expect(withHost.status()).toBe(400);
 await page.goto("/");
 expect(await page.getByText("No service host assigned yet",{exact:true}).count()).toBeGreaterThanOrEqual(5);
 for(const name of names){
  await expect(page.getByText(name,{exact:true})).toBeVisible();
  await expect(page.getByRole("switch",{name:`${name} access`})).toHaveAttribute("aria-checked","true");
 }
});
test("an Oracle Cloud key is added by uploading the private key and pasting the config",async({page},testInfo)=>{
 const {generateKeyPairSync,createPublicKey,createHash}=require("node:crypto");
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const pem=privateKey.export({type:"pkcs8",format:"pem"});
 const publicPem=createPublicKey(privateKey).export({type:"spki",format:"pem"});
 const fingerprint=createHash("md5").update(createPublicKey(privateKey).export({type:"spki",format:"der"})).digest("hex").match(/../g).join(":");
 const config="[DEFAULT]\nuser=ocid1.user.oc1..aaaaaaaauitest\nfingerprint="+fingerprint+"\ntenancy=ocid1.tenancy.oc1..aaaaaaaauitest\nregion=us-ashburn-1\nkey_file=<path to your private keyfile> # TODO";
 await addFixtureSession(page);
 await page.goto("/new");
 await page.getByLabel("Token name").fill("Oracle "+testInfo.project.name);
 await page.getByRole("button",{name:"Oracle Cloud key"}).click();
 // The public key is refused with a clear message.
 await page.getByLabel(/Private key file/).setInputFiles({name:"oci_api_key_public.pem",mimeType:"application/x-pem-file",buffer:Buffer.from(publicPem)});
 await expect(page.locator(".error-text")).toContainText("This is the public key");
 await page.getByLabel(/Private key file/).setInputFiles({name:"oci_api_key.pem",mimeType:"application/x-pem-file",buffer:Buffer.from(pem)});
 await expect(page.getByText("Ready: oci_api_key.pem")).toBeVisible();
 // Missing config fields are reported before anything is sent.
 await page.getByLabel("Configuration file preview").fill("user=ocid1.user.oc1..aaaaaaaauitest");
 await page.getByRole("button",{name:"Add token"}).click();
 await expect(page.locator(".error-text")).toContainText("missing fingerprint=");
 await page.getByLabel("Configuration file preview").fill(config);
 const [response]=await Promise.all([
  page.waitForResponse(r=>r.url().endsWith("/api/proxies")&&r.request().method()==="POST"),
  page.getByRole("button",{name:"Add token"}).click()
 ]);
 expect(response.status()).toBe(200);
 const sent=response.request().postDataJSON();
 expect(sent.value).toContain("tenancy=ocid1.tenancy.oc1..aaaaaaaauitest");
 expect(sent.value).toContain("-----BEGIN PRIVATE KEY-----");
 await expect(page.getByRole("heading",{name:"Your token is secure."})).toBeVisible();
 await captureAndValidate(page,"oracle-key-added-"+testInfo.project.name);
 // The server checks the key too.
 const broken=await page.request.post("/api/proxies",{data:{name:"Broken Oracle key",value:config.replace(/tenancy=.*\n/,"")+"\n"+pem}});
 expect(broken.status()).toBe(400);
 expect((await broken.json()).error).toMatch(/^Oracle key: /);
});

test("direct service list and create form render",async({page},testInfo)=>{
 await addFixtureSession(page);
 await page.goto("/services");
 await expect(page.getByRole("heading",{name:/your services/i})).toBeVisible();
 await expect(page.getByText("No services yet")).toBeVisible();
 await page.getByText("+ New service").click();
 await page.getByRole("link",{name:"Direct service",exact:true}).click();
 await expect(page).toHaveURL(/\/services\/new/);
 await expect(page.getByRole("heading",{name:/create a direct service/i})).toBeVisible();
 await expect(page.getByLabel("Service name")).toBeVisible();
 await expect(page.getByLabel("Token / proxy")).toBeVisible();
 await expect(page.getByLabel("Allowed hosts")).toBeVisible();
 await expect(page.getByLabel("User instructions")).toBeVisible();
 await expect(page.getByLabel("Additional information")).toBeVisible();
 await page.getByLabel("Service name").fill("CI direct service");
 await page.getByLabel("Allowed hosts").fill("api.github.com");
 expect(await page.locator("form").evaluate(form=>form.checkValidity())).toBe(true);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(overflow).toBe(false);
 await captureAndValidate(page,"new-service-"+testInfo.project.name);
});
test("unauthenticated visitors are sent to authentication",async({page})=>{
 await page.goto("/");
 await expect(page).toHaveURL(/\/login/);
 await expect(page.getByRole("heading",{name:/welcome back/i})).toBeVisible();
});

test("authenticated dashboard renders with isolated fixture data",async({page},testInfo)=>{
 await addFixtureSession(page);
 await page.goto("/");
 await expect(page.getByRole("heading",{name:/your agents get access/i})).toBeVisible();
 await expect(page.getByText("GitHub production")).toBeVisible();
 await expect(page.getByText("api.github.com",{exact:true})).toBeVisible();
 await expect(page.getByRole("switch",{name:"GitHub production access"})).toHaveAttribute("aria-checked","true");
 await expect(page.getByRole("heading",{name:"Services",exact:true})).toBeVisible();
 await expect(page.getByRole("link",{name:"All services"})).toHaveAttribute("href","/services");
 await expect(page.getByText("No services yet")).toBeVisible();
 await expect(page.getByRole("link",{name:"Create a service"})).toHaveAttribute("href","/services/new");
 await expect(page.getByRole("button",{name:"Open AI helper"})).toBeVisible();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(overflow).toBe(false);
 await captureAndValidate(page,"dashboard-"+testInfo.project.name);
});
test("read-only AI helper opens, suggests, and sends chat without workspace data from browser",async({page},testInfo)=>{
 await addFixtureSession(page);
 await page.route("**/api/helper",async route=>{
  const request=route.request();
  expect(request.method()).toBe("POST");
  const body=request.postDataJSON();
  expect(Object.keys(body)).toEqual(["messages"]);
  await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({reply:"Next, open Services and choose Create direct service."})});
 });
 await page.goto("/");
 const launcher=page.getByRole("button",{name:"Open AI helper"});
 await expect(launcher).toBeVisible();
 await launcher.click();
 await expect(page.getByRole("dialog",{name:"AI helper"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Open AI helper"})).toBeHidden();
 await expect(page.getByLabel("Message the workspace helper")).toBeFocused();
 await expect(page.getByText(/I can look at your proxy and service names/i)).toBeVisible();
 await page.getByRole("button",{name:"What should I do next?"}).click();
 await expect(page.getByText("Next, open Services and choose Create direct service.")).toBeVisible();
 await expect(page.getByText(/Suggestions only · read-only/i)).toBeVisible();
 const helperOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(helperOverflow).toBe(false);
 await captureAndValidate(page,"ai-helper-open-"+testInfo.project.name);
 await page.getByRole("button",{name:"Close helper"}).click();
 await expect(page.getByRole("dialog",{name:"AI helper"})).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Open AI helper"})).toBeVisible();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(overflow).toBe(false);
 await captureAndValidate(page,"ai-helper-"+testInfo.project.name);
});
test("AI helper API rejects unauthenticated access and reports missing per-user provider configuration",async({page,request})=>{
 const unauth=await request.post("/api/helper",{data:{messages:[{role:"user",content:"What next?"}]}});
 expect(unauth.status()).toBe(401);
 await addFixtureSession(page);
 const extraContext=await page.request.post("/api/helper",{data:{messages:[{role:"user",content:"What next?"}],context:{token:"synthetic-secret"}}});
 expect(extraContext.status()).toBe(400);
 const oversized=await page.request.post("/api/helper",{data:{messages:[{role:"user",content:"x".repeat(16001)}]}});
 expect(oversized.status()).toBe(413);
 const signedIn=await page.request.post("/api/helper",{data:{messages:[{role:"user",content:"What next?"}]}});
 expect(signedIn.status()).toBe(503);
 expect((await signedIn.json()).error).toMatch(/Connect your AI provider/);
});
test("workspace navigation reaches services, activity and how it works",async({page},testInfo)=>{
 await addFixtureSession(page);
 await page.goto("/");
 if(["chromium-compact","chromium-mobile","chromium-mobile-wide"].includes(testInfo.project.name)){
  await page.getByRole("button",{name:"Menu"}).click();
 }
 const nav=page.getByRole("navigation",{name:"Main navigation"});
 await expect(nav).toBeVisible();
 await nav.getByRole("link",{name:"Services"}).click();
 await expect(page).toHaveURL(/\/services$/);
 if(["chromium-compact","chromium-mobile","chromium-mobile-wide"].includes(testInfo.project.name))await page.getByRole("button",{name:"Menu"}).click();
 await expect(page.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:"Services"})).toHaveAttribute("aria-current","page");
 await page.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:"Activity"}).click();
 await expect(page).toHaveURL(/\/activity$/);
 if(["chromium-compact","chromium-mobile","chromium-mobile-wide"].includes(testInfo.project.name))await page.getByRole("button",{name:"Menu"}).click();
 await expect(page.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:"Activity"})).toHaveAttribute("aria-current","page");
 await page.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:"How it works"}).click();
 await expect(page).toHaveURL(/\/how$/);
 if(["chromium-compact","chromium-mobile","chromium-mobile-wide"].includes(testInfo.project.name))await page.getByRole("button",{name:"Menu"}).click();
 await expect(page.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:"How it works"})).toHaveAttribute("aria-current","page");
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(overflow).toBe(false);
 await captureAndValidate(page,"navigation-"+testInfo.project.name);
});

test("proxy detail renders endpoint, key history and request activity",async({page},testInfo)=>{
 await addFixtureSession(page);
 await page.goto("/proxies/00000000-0000-4000-8000-000000000001");
 await expect(page.getByRole("heading",{name:"GitHub production"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Proxy endpoint"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Request activity"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Key history"})).toBeVisible();
 await expect(page.getByText("/user",{exact:true})).toBeVisible();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(overflow).toBe(false);
 await captureAndValidate(page,"proxy-detail-"+testInfo.project.name);
});

for(const [url,heading] of [["/activity","Activity"],["/how",/how it works/i]]){
 test(`${url} renders without horizontal overflow`,async({page},testInfo)=>{
  await addFixtureSession(page);
  await page.goto(url);
  await expect(page.getByRole("heading",{level:1,name:heading})).toBeVisible();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  await captureAndValidate(page,url.slice(1)+"-"+testInfo.project.name);
 });
}

test("automation creation options render and GitHub host is fixed",async({page},testInfo)=>{
 await addFixtureSession(page);await page.goto("/services/new?type=github");
 await expect(page.getByRole("heading",{name:/create a github automation/i})).toBeVisible();
 await expect(page.getByText("Built-in service",{exact:true})).toBeVisible();
 await expect(page.getByText("api.github.com",{exact:true})).toBeVisible();
 await expect(page.getByLabel("Token / proxy")).toBeVisible();
 await expect(page.getByLabel("Allowed hosts")).toHaveCount(0);
 await expect(page.getByLabel("Service name")).toHaveCount(0);
 await expect(page.getByLabel("User instructions")).toHaveCount(0);
 await expect(page.getByLabel("Additional information")).toHaveCount(0);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);expect(overflow).toBe(false);
 await captureAndValidate(page,"github-automation-"+testInfo.project.name);
 await page.goto("/services/new?type=automation");
 await expect(page.getByRole("heading",{name:/create a custom automation/i})).toBeVisible();
 await expect(page.getByLabel("Service name")).toBeVisible();await expect(page.getByLabel("Allowed hosts")).toBeVisible();
 await captureAndValidate(page,"custom-automation-"+testInfo.project.name);

 await page.goto("/services/new?type=sanity");
 await expect(page.getByRole("heading",{name:/create a sanity automation/i})).toBeVisible();
 await expect(page.getByText("Built-in service",{exact:true})).toBeVisible();
 await expect(page.getByText("api.sanity.io",{exact:true})).toBeVisible();
 await expect(page.getByLabel("Sanity project ID")).toHaveCount(0);
 await expect(page.getByLabel("Allowed hosts")).toHaveCount(0);
 await expect(page.getByLabel("Service name")).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Create service"})).toBeEnabled();
 await captureAndValidate(page,"sanity-automation-"+testInfo.project.name);

 await page.goto("/services/new?type=cloudflare");
 await expect(page.getByRole("heading",{name:/create a cloudflare automation/i})).toBeVisible();
 await expect(page.getByText("Built-in service",{exact:true})).toBeVisible();
 await expect(page.getByText("api.cloudflare.com",{exact:true})).toBeVisible();
 await expect(page.getByLabel("Allowed hosts")).toHaveCount(0);
 await expect(page.getByLabel("Service name")).toHaveCount(0);
 await captureAndValidate(page,"cloudflare-automation-"+testInfo.project.name);

 await page.goto("/services");
 await page.locator("summary",{hasText:"New service"}).click();
 await expect(page.getByRole("link",{name:/sanity automation/i}).first()).toBeVisible();
 await expect(page.getByRole("link",{name:/cloudflare automation/i}).first()).toBeVisible();

 for(const [template,heading,host,authHeader] of [
  ["gemini",/create a gemini automation/i,"generativelanguage.googleapis.com","x-goog-api-key"],
  ["groq",/create a groq automation/i,"api.groq.com","Authorization: Bearer"],
  ["kilo",/create a kilo code automation/i,"ai-gateway.kilo.ai","Authorization: Bearer"],
  ["nvidia",/create a nvidia automation/i,"integrate.api.nvidia.com","Authorization: Bearer"],
  ["instabox",/create a instabox automation/i,"api.instabox.sh","Authorization: Bearer"],
 ]){
  await page.goto(`/services/new?type=${template}`);
  await expect(page.getByRole("heading",{name:heading})).toBeVisible();
  await expect(page.getByText("Built-in service",{exact:true})).toBeVisible();
  await expect(page.getByText(host,{exact:true})).toBeVisible();
  await expect(page.getByText(authHeader,{exact:true})).toBeVisible();
  await expect(page.getByLabel("Token / proxy")).toBeVisible();
  await expect(page.getByLabel("Allowed hosts")).toHaveCount(0);
  await expect(page.getByLabel("Service name")).toHaveCount(0);
  await expect(page.getByLabel("User instructions")).toHaveCount(0);
  await expect(page.getByLabel("Additional information")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Create service"})).toBeEnabled();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  await captureAndValidate(page,`${template}-automation-${testInfo.project.name}`);
 }
 await page.goto("/services");
 await page.locator("summary",{hasText:"New service"}).click();
 for(const name of ["Gemini automation","Groq automation","Kilo Code automation","NVIDIA automation","InstaBox automation"]){
  await expect(page.getByRole("link",{name:new RegExp(name,"i")}).first()).toBeVisible();
 }
});
