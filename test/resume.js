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
const b=await chromium.launch();
/* ---------- Browser A: make changes ---------- */
const A=await openPage(b);
await A.click("text=Try the sample");await A.waitForSelector(".blk");
await A.click("button:has-text('Settings')");await A.locator(".tag-in").first().fill("MES");await A.keyboard.press("Enter");await A.click(".modal .btn.primary");
await A.click("text=Sections");await A.waitForSelector(".sg");
const row=i=>A.locator(".sg tbody tr:not(.msgrow)").nth(i);const td=(i,k)=>row(i).locator(":scope > td").nth(k);
await td(0,8).locator("select").selectOption("8W");
await td(0,6).locator("input").fill("FH-1010");await td(0,6).locator("input").press("Enter");
await td(0,14).locator("input").fill("Move to the larger lab");await td(0,14).locator("input").press("Enter");
await td(2,0).locator("select").selectOption("S");
await td(2,12).locator("input").fill("Wave 2");await td(2,12).locator("input").press("Enter");
await td(1,15).locator(".icon.x").click();
// new section 1: hybrid, 7-week, standby, Wave 2
const drawerNew=async(course,f)=>{await A.click("text=+ Add section");await A.waitForSelector(".drawer");const cb=A.locator(".drawer input[role=combobox]");await cb.first().fill(course);await cb.first().blur();await f(cb);await A.locator(".drawer .btn.primary").click();await A.waitForTimeout(250);};
await drawerNew("ANI 311",async cb=>{
  await A.locator(".drawer .seg").first().locator("button",{hasText:/^S$/}).click();
  await A.locator(".drawer .seg button",{hasText:/^HY$/}).click();
  await A.locator(".drawer .seg button",{hasText:"7-week express"}).click();
  await A.locator(".drawer .chip",{hasText:"Tue"}).click();await A.locator(".drawer .chip",{hasText:"Thu"}).click();
  await A.locator(".drawer input[type=time]").first().fill("10:00");
  await A.locator(".drawer .field:has-text('Release plan') input").fill("Wave 2");
  await cb.nth(2).fill("MC-S531A");await cb.nth(2).blur();
  await cb.nth(3).fill("Diaz, Ana");await cb.nth(3).blur();
  await A.locator(".drawer .field:has-text('CR') input").first().fill("3");await A.locator(".drawer .field:has-text('HR') input").first().fill("4");
  await A.locator(".drawer textarea").fill("Pending approval");
});
await drawerNew("ANI 312",async cb=>{
  await A.locator(".drawer .seg button",{hasText:/^OS$/}).click();
  await A.locator(".drawer .chip",{hasText:"Wed"}).click();
  await A.locator(".drawer input[type=time]").first().fill("18:00");
  await cb.nth(1).fill("OL-03");await cb.nth(1).blur();
  await A.locator(".drawer .field:has-text('CR') input").first().fill("3");await A.locator(".drawer .field:has-text('HR') input").first().fill("3");
});
const sA=await stats(A);console.log("A stats",sA);
const fa=await exportBoth(A,"A_");
/* ---------- Browser B: fresh, import both ---------- */
const B=await openPage(b);
console.log("B welcome:",await B.locator(".welcome-resume").innerText());
const st=await importFiles(B,fa.proof,fa.add);console.log("B dialog status:",st.join(" | "));
const sB=await stats(B);console.log("B stats",sB, JSON.stringify(sA)===JSON.stringify(sB)?"MATCH":"DIFF");
console.log("B program chips:",(await B.locator(".filters .chip").allInnerTexts()).slice(0,3).join(","));
console.log("B term/dept:",await B.locator(".meta input").first().inputValue(),"/",await B.locator(".meta input").nth(1).inputValue());
await B.click(".tabs button:has-text('Standby')");
console.log("B standby:",(await B.locator(".sb-group").first().innerText()).replace(/\n+/g," | ").slice(0,200));
const fb=await exportBoth(B,"B_");
/* clean restore: clear all proof changes, export again */
await B.click(".tabs button:has-text('Changes')");await B.locator(".card").nth(1).locator("text=Clear all").click();await B.locator(".modal .btn.primary").click();
await B.evaluate(()=>window.__saved=[]);await B.click(".exportbar .btn:has-text('Annotated')");await B.waitForTimeout(900);
const sv=await B.evaluate(()=>window.__saved);fs.writeFileSync(path.join(OUT,"B_clean.xlsx"),Buffer.from(sv[0].d));
/* ---------- Browser C: an older export without the hidden sheet ---------- */
require("child_process").execFileSync("python3",["-I","-c",`import openpyxl,sys;w=openpyxl.load_workbook(sys.argv[1]);del w["Schedule Builder data"];w.save(sys.argv[2])`,fa.proof,path.join(OUT,"A_nodata.xlsx")]);
const C=await openPage(b);await importFiles(C,path.join(OUT,"A_nodata.xlsx"),null);
console.log("C (no hidden sheet) stats",await stats(C));
await C.click("text=Sections");const crow=C.locator(".sg tbody tr:not(.msgrow)").first();
console.log("C row0 note:",await crow.locator(":scope > td").nth(14).locator("input").inputValue(),"| session:",await crow.locator(":scope > td").nth(8).locator("select").inputValue());
/* wrong slot: additions file into the proof slot */
const D=await openPage(b);await D.click("text=Import files");await D.locator("[data-tour=import-proof] input[type=file]").setInputFiles(fa.add);await D.waitForTimeout(800);
console.log("D additions-in-proof-slot status:",(await D.locator(".modal.import .istatus").allInnerTexts()).join(" | "));
console.log("errors",errs);await b.close();
})();
