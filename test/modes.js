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
await page.addInitScript(()=>{try{localStorage.setItem("sched-tour-seen-v1","1")}catch(e){}window.__saved=[];window.claude={use:async n=>n==="downloads"?{save:async r=>{window.__saved.push({f:r.filename,d:Array.from(new Uint8Array(r.data))});return{status:"saved"}}}:null};});
fs.mkdirSync(path.join(__dirname,"out"),{recursive:true});await page.goto("https://test.local/index.html");
await page.waitForSelector(".welcome");await page.click("text=Try the sample");await page.waitForSelector(".blk");

await page.click("text=Settings");
console.log("modes list:",await page.locator(".codelist").first().locator(".code").allInnerTexts());
console.log("sessions:",await page.locator(".codelist").nth(1).locator(".code").allInnerTexts());
await page.locator(".codelist").first().locator("input[placeholder=Code]").fill("hx");
await page.locator(".codelist").first().locator("input[placeholder=Label]").fill("Hybrid test");
await page.locator(".codelist").first().locator(".btn").click();
console.log("after add:",await page.locator(".codelist").first().locator(".code").allInnerTexts());
await page.click(".modal .btn.primary");
// new section: hybrid + 7W
await page.click("text=+ Add section");await page.waitForSelector(".drawer");
const cb=page.locator(".drawer input[role=combobox]");
await cb.first().fill("ANI 311");await cb.first().blur();
await page.locator(".drawer .seg button",{hasText:"HY"}).click();
await page.locator(".drawer .seg button",{hasText:"7-week express"}).click();
await page.locator(".drawer .chip",{hasText:"Tue"}).click();await page.locator(".drawer .chip",{hasText:"Thu"}).click();
await page.locator(".drawer input[type=time]").first().fill("10:00");
console.log("hybrid warning:",await page.locator(".drawer .msg").allInnerTexts());
await cb.nth(1).fill("MC-S531A");await cb.nth(1).blur();
await page.locator(".drawer .field:has-text('CR') input").first().fill("3");await page.locator(".drawer .field:has-text('HR') input").first().fill("4");
await page.locator(".drawer .btn.primary").click();await page.waitForTimeout(300);
console.log("block tags:",await page.locator(".blk .mt").allInnerTexts());
// proof row: change session via grid
await page.click("text=Sections");await page.waitForSelector(".sg");
await page.locator(".sg tbody tr:not(.msgrow)").first().locator("select[aria-label=Session]").selectOption("8W");
await page.click(".tabs button:has-text('Changes')");
console.log("export comment:",await page.locator(".exp").first().innerText());
await page.click("text=Export Additions");await page.waitForTimeout(500);
await page.click("text=Export annotated proof");await page.waitForTimeout(800);
const sv=await page.evaluate(()=>window.__saved);
sv.forEach(x=>require("fs").writeFileSync("test/out/"+x.f,Buffer.from(x.d)));
console.log("errors",errs);await b.close();})();