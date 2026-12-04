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
await page.addInitScript(()=>{window.__saved=[];window.claude={use:async n=>n==="downloads"?{save:async r=>{window.__saved.push({f:r.filename,d:Array.from(new Uint8Array(r.data))});return{status:"saved"}}}:null};});
fs.mkdirSync(path.join(__dirname,"out"),{recursive:true});await page.goto("https://test.local/index.html");

await page.waitForSelector(".tour");
const txt=async()=>(await page.locator(".tour-pop").innerText()).split("\n").slice(0,2).join(" | ");
console.log(await txt());
await page.screenshot({path:"test/out/tour1.png"});
const seen=[];
for(let i=0;i<11;i++){await page.click(".tour-pop .btn.primary");await page.waitForTimeout(250);if(!await page.locator(".tour").count())break;seen.push(await txt());
 if(i===1||i===4||i===8)await page.screenshot({path:`test/out/tour${i+2}.png`});}
console.log(seen.join("\n"));
console.log("tour closed",await page.locator(".tour").count()===0,"| welcome visible",await page.locator(".welcome").count());
await page.reload();await page.waitForTimeout(800);console.log("after reload tour:",await page.locator(".tour").count());
await page.click("text=How to use");console.log("reopened:",await page.locator(".tour").count());
await page.keyboard.press("Escape");console.log("esc closes:",await page.locator(".tour").count()===0);
console.log("errors",errs);await b.close();})();