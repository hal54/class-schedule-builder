const {chromium}=require("playwright");const fs=require("fs");const path=require("path");
const R=p=>fs.readFileSync(path.join(__dirname,"..",p));
(async()=>{
const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
const page=await ctx.newPage();const errs=[];
page.on("pageerror",e=>errs.push("PAGEERR "+e.message));page.on("console",m=>{if(m.type()==="error")errs.push("CONSOLE "+m.text())});
await page.route("**/*",route=>{const u=route.request().url();
 if(u.includes("react.production"))return route.fulfill({body:R("node_modules/react/umd/react.production.min.js"),contentType:"text/javascript"});
 if(u.includes("react-dom.production"))return route.fulfill({body:R("node_modules/react-dom/umd/react-dom.production.min.js"),contentType:"text/javascript"});
 if(u.includes("exceljs.min"))return route.fulfill({body:R("node_modules/exceljs/dist/exceljs.min.js"),contentType:"text/javascript"});
 if(u.includes("fonts.g"))return route.abort();
 if(u.endsWith("/index.html")||u.endsWith("test.local/"))return route.fulfill({body:R("index.html"),contentType:"text/html"});
 if(u.includes("/seed/"))return route.fulfill({body:R("sample/"+u.split("/seed/")[1]),contentType:"application/octet-stream"});
 route.abort();});
await page.addInitScript(()=>{try{localStorage.setItem("sched-tour-seen-v1","1")}catch(e){}window.__saved=[];window.claude={use:async n=>null};});
fs.mkdirSync(path.join(__dirname,"out"),{recursive:true});await page.goto("https://test.local/index.html");
await page.waitForSelector(".welcome");await page.click("text=Try the sample");await page.waitForSelector(".blk");

const [dl1]=await Promise.all([page.waitForEvent("download"),page.click(".exportbar .btn:has-text('Annotated')")]);
console.log("no-capability standalone download:",dl1.suggestedFilename());
await page.click(".tabs button:has-text('Changes')");
console.log("proof btn disabled:",await page.locator("text=Export annotated proof").isDisabled(),"| additions disabled:",await page.locator("text=Export Additions").isDisabled());
console.log((await page.locator(".why").allInnerTexts()).join(" / "));
console.log("last export:",await page.locator(".hint.ok").innerText());
await page.screenshot({path:"test/out/export.png"});
await b.close();})();