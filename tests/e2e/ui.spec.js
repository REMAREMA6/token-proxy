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
 await expect(page.getByRole("heading",{name:"Add an upstream token"})).toBeVisible();
 await expect(page.getByLabel("Connection name")).toBeVisible();
 await expect(page.getByLabel("Upstream API host")).toBeVisible();
 await expect(page.getByLabel("API token")).toHaveAttribute("type","password");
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
 const response=await request.post("/api/proxies",{data:{name:"CI dummy",value:"never-a-real-token",host:"example.com"}});
 expect(response.status()).toBe(401);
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
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(overflow).toBe(false);
 await captureAndValidate(page,"dashboard-"+testInfo.project.name);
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

for(const [url,heading] of [["/activity","Activity"],["/how",/how it works/i],["/automations",/automation services/i]]){
 test(`${url} renders without horizontal overflow`,async({page},testInfo)=>{
  await addFixtureSession(page);
  await page.goto(url);
  await expect(page.getByRole("heading",{level:1,name:heading})).toBeVisible();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  await captureAndValidate(page,url.slice(1)+"-"+testInfo.project.name);
 });
}

test("automations hub lists the GitHub service and opens it",async({page})=>{
 await addFixtureSession(page);
 await page.goto("/");
 await page.getByRole("link",{name:"Automations"}).click();
 await expect(page).toHaveURL(/\/automations$/);
 await expect(page.getByRole("heading",{name:/automation services/i})).toBeVisible();
 await expect(page.getByRole("heading",{name:"GitHub automation"})).toBeVisible();
 await page.getByRole("heading",{name:"GitHub automation"}).click();
 await expect(page).toHaveURL(/\/github$/);
 await expect(page.getByRole("link",{name:/all automations/i})).toBeVisible();
});

test("GitHub automation generates and downloads a proxy-bound skill",async({page},testInfo)=>{
 await addFixtureSession(page);
 await page.goto("/github");
 await expect(page.getByRole("heading",{name:/github automation/i})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Select a GitHub proxy"})).toBeVisible();
 await expect(page.getByLabel("GitHub connection")).toBeVisible();
 await expect(page.getByRole("option",{name:/GitHub production.*On/})).toBeAttached();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
 expect(overflow).toBe(false);
 await captureAndValidate(page,"github-automation-"+testInfo.project.name);
 page.on("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Generate SKILL.md"}).click();
 await expect(page.getByRole("heading",{name:"Skill ready for GitHub production"})).toBeVisible();
 const downloadPromise=page.waitForEvent("download");
 await page.getByRole("button",{name:"Download SKILL.md"}).click();
 const download=await downloadPromise;
 expect(download.suggestedFilename()).toBe("github-automation-SKILL.md");
 const downloaded=fs.readFileSync(await download.path(),"utf8");
 expect(downloaded).toContain("http://127.0.0.1:3000/api/mcp");
 expect(downloaded).toContain("00000000-0000-4000-8000-000000000001");
 expect(downloaded).toContain("Repository operations");
 expect(downloaded).toContain("Pull request operations");
 expect(downloaded).toContain("GitHub Actions operations");
 expect(downloaded).toContain("Codespaces operations");
 expect(downloaded).toContain("body is an array of literal gh arguments");
 expect(downloaded).toMatch(/px_live_[A-Za-z0-9_-]+/);
});
