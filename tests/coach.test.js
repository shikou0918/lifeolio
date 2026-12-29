import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {chromium} from "playwright-core";
import {valid,summary} from "../learning/model.js";
const advice=()=>({id:crypto.randomUUID(),time:Date.now(),kind:"coach-advice",targetDate:"2027-01-01",bookId:null,minutes:30,sessions:3,progressTarget:24,feedback:"小さく試そう",task:"説明する",basis:"試用の根拠",basedOn:[]});
test("提案は学習実績に数えない・異常値を拒否",()=>{
 const row=advice();assert.ok(valid(row));
 assert.equal(summary([row]).count,0);
 assert.equal(valid({...row,minutes:-1}),false);
 assert.equal(valid({...row,progressTarget:101}),false);
 assert.equal(valid({...row,targetDate:"2027-02-31"}),false);
});
test("保存した次の一歩を振り返りで表示",async t=>{
 const s=spawn(process.execPath,["dist/server.js"],{env:{PATH:process.env.PATH,PORT:"0",TEST_DB:":memory:"}});t.after(()=>s.kill());
 const [line]=await once(s.stdout,"data"),url=line.toString().trim().split(" ").at(-1);
 const b=await chromium.launch({channel:"chrome"});t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
 assert.equal((await p.request.post(url+"/save",{data:advice()})).status(),200);
 await p.goto(url+"/#review");
 await p.locator(".coach-card").getByText("30 分",{exact:true}).waitFor();
 assert.equal(await p.locator(".stats b").first().textContent(),"0 回");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});
