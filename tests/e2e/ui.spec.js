const {test,expect}=require("@playwright/test");
const fs=require("node:fs");
const path=require("node:path");
const shots=path.join(process.cwd(),"test-results","screenshots");
test.beforeAll(()=>fs.mkdirSync(shots,{recursive:true}));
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
 if(testInfo.project.name==="chromium-mobile")await expect(page.locator(".auth-visual")).toBeHidden();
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
  await expect(page.locator(".mobile-menu")).toBeVisible();
  await page.locator(".mobile-menu").click();
  await expect(page.getByRole("navigation",{name:"Main navigation"})).toBeVisible();
  await page.locator(".sidebar-close").click();
  await expect(page.locator(".sidebar")).not.toHaveClass(/open/);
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
