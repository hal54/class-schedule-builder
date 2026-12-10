/* Resume workflow: edit in browser A, export both files, import them in a fresh browser B. */
const {chromium}=require("playwright");const fs=require("fs");const path=require("path");
const R=p=>fs.readFileSync(path.join(__dirname,"..",p));const OUT=path.join(__dirname,"out");fs.mkdirSync(OUT,{recursive:true});
const errs=[];
async function openPage(b){
  const ctx=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});const page=await ctx.newPage();
  page.on("pageerror",e=>errs.push("PAGEERR "+e.message));
  await page.route("**/*",route=>{const u=route.request().url();
   if(u.includes("react.production"))return route.fulfill({body:R("node_modules/react/umd/react.production.min.js"),contentType:"text/javascript"});
   if(u.includes("react-dom.production"))return route.fulfill({body:R("node_modules/react-dom/umd/react-dom.production.min.js"),contentType:"text/javascript"});
   if(u.includes("exceljs.min"))return route.fulfill({body:R("node_modules/exceljs/dist/exceljs.min.js"),contentType:"text/javascript"});
   if(u.endsWith("/index.html"))return route.fulfill({body:R("index.html"),contentType:"text/html"});
   route.abort();});
  await page.addInitScript(()=>{try{localStorage.setItem("sched-tour-seen-v1","1")}catch(e){}window.__saved=[];window.claude={use:async n=>n==="downloads"?{save:async r=>{window.__saved.push({f:r.filename,d:Array.from(new Uint8Array(r.data))});return{status:"saved"}}}:null};});
  await page.goto("https://test.local/index.html");await page.waitForSelector(".welcome, .blk");
  return page;
}
const stats=async p=>({added:await p.locator(".stat b").nth(1).innerText(),changed:await p.locator(".stat b").nth(2).innerText()});
async function exportBoth(p,prefix){
  await p.evaluate(()=>window.__saved=[]);
  await p.click(".exportbar .btn:has-text('Additions')");await p.waitForTimeout(600);
  await p.click(".exportbar .btn:has-text('Annotated')");await p.waitForTimeout(900);
  const sv=await p.evaluate(()=>window.__saved);const files={};
  sv.forEach(x=>{const f=path.join(OUT,prefix+(x.f.includes("Additions")?"additions.xlsx":"proof.xlsx"));fs.writeFileSync(f,Buffer.from(x.d));files[x.f.includes("Additions")?"add":"proof"]=f;});
  return files;
}
async function importFiles(p,proof,adds){
  await p.click(p.locator(".welcome").count?"text=Import files":"[data-tour=import]").catch(()=>p.click("[data-tour=import]"));
  await p.waitForSelector(".modal.import");
  await p.locator("[data-tour=import-proof] input[type=file]").setInputFiles(proof);
  await p.waitForFunction(()=>/Loaded:/.test(document.querySelector("[data-tour=import-proof] .istatus")?.textContent||"")||/Department settings/.test(document.body.innerText));
  if(await p.locator(".modal:has-text('Department settings')").count()){await p.click(".modal .btn.primary");return ["settings opened"];}
  if(adds){await p.locator("[data-tour=import-additions] input[type=file]").setInputFiles(adds);await p.waitForTimeout(800);}
  const st=await p.locator(".modal.import .istatus").allInnerTexts();
  await p.click(".modal.import .mactions .btn");
  return st;
}
(async()=>{
const b=await chromium.launch();const P=await openPage(b);
await P.click("text=Try the sample");await P.waitForSelector(".blk");
await P.click("[data-tour=import]");await P.waitForSelector(".modal.import");await P.screenshot({path:path.join(OUT,"import.png")});
await P.click(".modal.import .mactions .btn");
await P.click("text=How to use");for(let i=0;i<9;i++){await P.click(".tour-pop .btn.primary");await P.waitForTimeout(150);}
await P.waitForTimeout(300);await P.screenshot({path:path.join(OUT,"tour-save.png")});
await b.close();})();