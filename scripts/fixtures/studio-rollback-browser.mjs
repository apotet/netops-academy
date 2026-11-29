/** Standalone optional Chromium proof; never part of the site build or a published route. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer as http } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as startVite } from 'vite';

const args=process.argv.slice(2);
if(args.length!==2) throw Error('Usage: node scripts/fixtures/studio-rollback-browser.mjs <R1 dist> <R2 dist>');
const [r1,r2]=args.map(path=>resolve(path));
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const project=fileURLToPath(new URL('../../',import.meta.url));
const base='/netops-academy/';
const review=base+'scripts/fixtures/studio-recovery-review.html';
const bindingScript=base+'src/engine/studio-recovery-operator.ts';
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
const sourceKey='netops-academy-demo-session-v2';
const journalScope='netops-academy-journal-v1:module:demo-course-net05:demo-module-net05-core:';
const legacy=' {"readLessonIds":["demo-net05-l2"],"completedObjectiveIds":["obj-subnet-split"],"assessmentAnswers":{"demo-q1":0},"assessmentSubmitted":false,"isSimulatedPreset":false} \r\n ';
let build=r1;
const vite=await startVite({root:project,appType:'custom',server:{middlewareMode:true,hmr:false,watch:null}});
const server=http(async (req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname.startsWith(base+'src/') || pathname.startsWith(base+'@') || pathname.startsWith(base+'node_modules/')) {
    vite.middlewares(req,res,()=>res.writeHead(404).end());
    return;
  }
  try {
    assert.ok(pathname.startsWith(base) && !pathname.includes('..'));
    const file=pathname===review ? join(project,'scripts/fixtures/studio-recovery-review.html') : join(build,pathname.slice(base.length)||'index.html');
    const body=await readFile(file);
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store',
      'X-Rollback-Test-Build': build===r1?'R1':'R2'}).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
const url=origin+base;
const lesson=revision=>url+'?academy-target=v1.lesson.demo-course-net05.'+revision+'.demo-module-net05-core.'+revision+'.demo-net05-l2.1#textbook';
const rawKeys=page=>page.evaluate(([old,scope])=>Object.keys(localStorage).filter(key=>key===old||key.startsWith(scope)).sort().map(key=>[key,localStorage.getItem(key)]),[sourceKey,journalScope]);
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const draftCount=page=>page.locator('.question-card input:checked').count();
async function downloadArchive(page) {
  const download=page.waitForEvent('download');
  await button(page,'Скачать архив журнала').click();
  return JSON.parse(await readFile(await (await download).path(),'utf8'));
}
async function operator(page,action,plan,copy) {
  return page.evaluate(async ({script,action,plan,copy})=>{
    const {createStudioRecoveryOperator}=await import(script);
    const operator=createStudioRecoveryOperator(localStorage);
    if(action==='prepare') return operator.prepare(plan);
    const opened=operator.open(plan);
    if(!opened.ok || action==='open') return {ok:opened.ok,...(!opened.ok && {reason:opened.reason})};
    return action==='checkCopy'?opened.checkCopy(copy):opened.inspect();
  },{script:bindingScript,action,plan,copy});
}
const browser=await chromium.launch({executablePath:process.env.ACADEMY_CHROMIUM,args:['--no-sandbox']});
try {
 for(const width of [390,1440]) {
  build=r1;
  const contexts=[];
  async function isolated() {
    const c=await browser.newContext({viewport:{width,height:900},acceptDownloads:true,hasTouch:width===390});
    contexts.push(c);
    await c.route('**/*',route=>route.request().url().startsWith(origin+'/')||route.request().url().startsWith('blob:')?route.continue():route.abort());
    return c.newPage();
  }
  try {
    const source=await isolated();
    await source.goto(origin+review);
    await source.evaluate(([key,raw])=>localStorage.setItem(key,raw),[sourceKey,legacy]);
    const r1Response=await source.goto(lesson(1));
    assert.equal(r1Response.headers()['x-rollback-test-build'],'R1');
    await button(source,'Отметить изученным').click();
    await button(source,'Параграф изучен').waitFor();
    await source.goto(url+'#progress');
    assert.equal(await draftCount(source),1);
    const copy=await downloadArchive(source);
    assert.ok(copy.ok);
    // Trusted here because it comes directly from our own synthetic source, independently of the transferred package.
    const expectedSha256=createHash('sha256').update(JSON.stringify(copy.archive)).digest('hex');
    assert.equal(expectedSha256,copy.sha256);
    const plan={scope:copy.archive.scope,versionKey:copy.archive.versionKey,quarantineId:'rollback-proof',
        profileToken: await source.evaluate(()=>crypto.randomUUID()),expectedSha256};

    build=r2;
    const r2Response=await source.goto(lesson(2));
    assert.equal(r2Response.headers()['x-rollback-test-build'],'R2');
    await button(source,'Параграф изучен').waitFor(); // Carries the R1 action forward.
    await source.goto(lesson(1));
    await source.getByRole('heading',{name:'Учебный ресурс недоступен по этому адресу'}).waitFor();
    await source.goto(url+'#progress');
    await button(source,'Чистый старт').click(); // A genuinely new reset written by distinct R2 bundle.
    assert.equal(await draftCount(source),0);
    const copyR2=await downloadArchive(source);
    assert.ok(copyR2.ok);
    assert.equal(copyR2.archive.scope,copy.archive.scope);
    assert.notEqual(copyR2.archive.versionKey,copy.archive.versionKey);
    const afterReset=await rawKeys(source);
    assert.ok(afterReset.some(([key,value])=>key.startsWith(journalScope+'e:')&&JSON.parse(value).action.kind==='clear-module'));
    assert.equal(new Map(afterReset).get(sourceKey),legacy);

    build=r1;
    assert.equal((await source.reload()).headers()['x-rollback-test-build'],'R1');
    assert.equal(await draftCount(source),0);
    assert.deepEqual(await rawKeys(source),afterReset);
    await source.goto(lesson(2));
    await source.getByRole('heading',{name:'Учебный ресурс недоступен по этому адресу'}).waitFor();
    await source.goto(lesson(1));
    await button(source,'Отметить изученным').waitFor();
    await source.reload();
    await button(source,'Отметить изученным').waitFor();
    assert.deepEqual(await rawKeys(source),afterReset);
    assert.deepEqual(await operator(source,'prepare',plan),{ok:false,reason:'wrong-profile'});
    assert.deepEqual(await operator(source,'open',plan),{ok:false,reason:'wrong-profile'});

    const target=await isolated(), wrong=await isolated(), r2Destination=await isolated();
    await target.goto(origin+review); await wrong.goto(origin+review); await r2Destination.goto(origin+review);
    assert.equal(await target.evaluate(()=>localStorage.length),0);
    assert.deepEqual(await operator(wrong,'open',plan),{ok:false,reason:'wrong-profile'});
    assert.equal(await wrong.evaluate(()=>localStorage.length),0);
    assert.deepEqual(await operator(target,'prepare',plan),{ok:true});
    assert.deepEqual(await operator(target,'open',{...plan,profileToken:await wrong.evaluate(()=>crypto.randomUUID())}),
       {ok:false,reason:'wrong-profile'});
    const r2Plan={...plan,expectedSha256:copyR2.sha256,versionKey:copyR2.archive.versionKey};
    assert.deepEqual(await operator(r2Destination,'prepare',r2Plan),{ok:false,reason:'invalid-plan'});
    assert.equal(await r2Destination.evaluate(()=>localStorage.length),0);
    const wrongBinding={...r2Plan,versionKey:plan.versionKey};
    assert.deepEqual(await operator(r2Destination,'prepare',wrongBinding),{ok:true});
    assert.deepEqual(await operator(r2Destination,'checkCopy',wrongBinding,copyR2),{ok:false,reason:'invalid-copy'});
    assert.deepEqual(await operator(r2Destination,'inspect',wrongBinding),{ok:false,reason:'empty'});
    const tampered=structuredClone(copy); tampered.archive.rows[0][1]+=' ';
    assert.deepEqual(await operator(target,'checkCopy',plan,tampered),{ok:false,reason:'digest-mismatch'});
    assert.deepEqual(await operator(target,'inspect',plan),{ok:false,reason:'empty'});
    assert.deepEqual(await operator(target,'checkCopy',plan,copy),{ok:true,effect:'stored',sha256:expectedSha256});
    assert.deepEqual(await operator(target,'checkCopy',plan,copy),{ok:true,effect:'no-op',sha256:expectedSha256});
    await target.reload();
    assert.deepEqual(await operator(target,'inspect',plan),copy);
    assert.deepEqual(await rawKeys(target),[]);
    assert.deepEqual(await rawKeys(source),afterReset);
    await target.goto(url+'#progress'); // Separate throwaway profile: opening Studio must not activate quarantine.
    await target.locator('h2').filter({hasText:'Статус образца NET-05: Не начато'}).waitFor();
    assert.equal(await draftCount(target),0);
    assert.deepEqual(await rawKeys(target),[]);
    console.log(`PASS ${width}: R1→R2 native reset→R1 F5/URLs and byte parity; operator only in marked profile, tamper rejected, checked archive survives reload without activating/admitting credit`);
  } finally {for(const context of contexts) await context.close();}
 }
} finally {
 await browser.close();
 server.closeAllConnections();
 await new Promise(done=>server.close(done));
 await vite.close();
}
