import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {chromium} from "playwright-core";
import {valid} from "../learning/model.js";
const plan = () => ({kind:"reading-plan",id:crypto.randomUUID(),time:Date.now(),goal:"テスト目標",targets:[{title:"テスト本",deadline:"2027-01-31",reason:"基礎を理解する",outcome:"説明できる",scope:"通読",track:"technical"}]});
test("読書計画の検証と不正リンクの拒否",()=>{
 const p=plan(); assert.ok(valid(p));
 assert.equal(valid({...p,targets:[{...p.targets[0],deadline:"2027-02-31"}]}),false);
 assert.equal(valid({...p,targets:[{...p.targets[0],url:"javascript:alert(1)"}]}),false);
});
test("読書計画を保存し本棚と区別してiPhone幅で表示",async t=>{
 const s=spawn(process.execPath,["dist/server.js"],{env:{PATH:process.env.PATH,PORT:"0",TEST_DB:":memory:"}});t.after(()=>s.kill());
 const [line]=await once(s.stdout,"data"),url=line.toString().trim().split(" ").at(-1);
 const b=await chromium.launch({channel:"chrome"});t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},serviceWorkers:"block"});
 assert.equal((await p.request.post(url+"/save",{data:plan()})).status(),200);
 await p.goto(url); await p.locator("[data-action=roadmap]").click();
 await p.getByText("テスト本",{exact:true}).waitFor();
 await p.getByText("2027/01/31 まで ・ 通読").waitFor();
 await p.getByText("本棚未登録・推薦候補").waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.reload(); await p.getByText("テスト目標").waitFor();
});
