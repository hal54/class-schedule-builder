const fs=require("fs"),esbuild=require("esbuild");
const src=["00-core.js","10-io.js","20-ui-a.jsx","30-ui-b.jsx","35-tour.jsx","40-app.jsx"].map(f=>fs.readFileSync("src/"+f,"utf8")).join("\n");
const out=esbuild.transformSync(src,{loader:"jsx",jsxFactory:"React.createElement",jsxFragment:"React.Fragment",target:"es2019",minify:false});
const seeds=`const SEED_PROOF="${fs.readFileSync("sample/sample-proof.xlsx").toString("base64")}";\nconst SEED_TPL="${fs.readFileSync("sample/additions-template.xlsx").toString("base64")}";\n`;
const css=fs.readFileSync("src/style.css","utf8");
const html=`<title>Schedule Builder</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap">
<style>
${css}
</style>
<div id="root"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js"></script>
<script>
${seeds}${out.code.replace(/<\/script/g,"<\\/script")}
</script>
`;
fs.writeFileSync("index.html",html);console.log("built",html.length);
