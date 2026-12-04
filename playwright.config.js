const {defineConfig}=require("@playwright/test");
module.exports=defineConfig({
 testDir:"./tests/e2e",
 fullyParallel:true,
 forbidOnly:!!process.env.CI,
 retries:process.env.CI?1:0,
 reporter:[["list"],["html",{outputFolder:"playwright-report",open:"never"}]],
 use:{baseURL:"http://127.0.0.1:3000",trace:"retain-on-failure",screenshot:"only-on-failure"},
 projects:[
  {name:"chromium-desktop",use:{browserName:"chromium",viewport:{width:1440,height:1000}}},
  {name:"chromium-mobile",use:{browserName:"chromium",viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}}
 ],
 webServer:{command:"E2E_UI=1 npm run start",url:"http://127.0.0.1:3000/login",reuseExistingServer:!process.env.CI,timeout:30000}
});