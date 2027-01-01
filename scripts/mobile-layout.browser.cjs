'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const config=JSON.parse(fs.readFileSync('app.config.json','utf8')),slug=config.slug;
const evidence=path.resolve('test-results/mobile-layout');
async function settle(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}

async function checkOpenedFiles(browser) {
  const page = await browser.newPage({
    viewport: {width: 1360, height: 900}, locale: 'ja', hasTouch: true, reducedMotion: 'reduce'
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  const press = key => page.keyboard.press(key);
  const focused = async selector => assert.ok(await page.locator(selector).first().evaluate(
    el => el === document.activeElement && el.matches(':focus-visible')
  ), 'Expected keyboard focus on ' + selector);
  async function checkScroll(selector, horizontal = false) {
    await focused(selector);
    const el = page.locator(selector).first();
    assert.ok(await el.evaluate(node => node.getAttribute('role') === 'region' && node.tabIndex === 0 &&
      node.getAttribute('aria-labelledby')?.split(/\s+/).every(id => document.getElementById(id)?.textContent) &&
      getComputedStyle(node).outlineStyle !== 'none'), selector + ' needs a name and visible focus');
    const position = () => el.evaluate((node, x) => x ? node.scrollLeft : node.scrollTop, horizontal);
    await press(horizontal ? 'ArrowRight' : 'ArrowDown');
    assert.ok(await position() > 0, selector + ' arrow');
    await press('Home');
    assert.equal(await position(), 0);
    await press('PageDown');
    assert.ok(await position() > 0, selector + ' page');
    await press('End');
    assert.equal(await position(), await el.evaluate((node, x) => x ?
      node.scrollWidth - node.clientWidth : node.scrollHeight - node.clientHeight, horizontal));
    await press('Home');
  }
  try {
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    await page.focus('#helpButton');
    await press('Enter');
    await page.focus('[data-bk-about] > summary');
    await press('Enter');
    assert.ok(await page.locator('#helpDialog[open] [data-bk-about][open]').isVisible());
    await press('Escape');
    await focused('#helpButton');
    const decimal = fs.readFileSync('tests/fixtures/generated_decimal.arrow');
    await page.setInputFiles('#fileInput', [
      {name: 'decimal.arrow', mimeType: 'application/octet-stream', buffer: decimal},
      {name: 'bad.arrow', mimeType: 'application/octet-stream', buffer: Buffer.from('not arrow')}
    ]);
    await page.locator('#dataTableWrap .null-badge').first().waitFor();
    assert.equal(await page.locator('#closeFileButton').isVisible(), false);
    await page.locator('.file-tab-name').first().focus();
    await press('Tab');
    await focused('.file-tab-close');
    await press('Tab');
    await press('Enter');
    await focused('.file-tab-name[aria-pressed=true]');
    await page.waitForSelector('#statusBanner.error');
    assert.match(await page.innerText('#statusBanner'), /メタデータ/);
    await press('Tab');
    await press('Enter');
    await focused('.file-tab-name');
    await page.locator('#dataTableWrap .null-badge').first().waitFor();

    // The decimal fixture has no long metadata. Exercise horizontal-only overflow.
    await page.locator('#metadataWrap').evaluate(el => { el.textContent = 'a'.repeat(400); });
    await page.focus('#addFilesButton');
    await press('Tab');
    await checkScroll('#metadataWrap', true);
    await press('Tab');
    await checkScroll('#blocksWrap');
    await page.focus('#schemaRawButton');
    await press('Enter');
    await press('Tab');
    await focused('#copySchemaButton');
    await press('Tab');
    await checkScroll('#schemaRaw');
    const badge = page.locator('#dataTableWrap .null-badge').first();
    assert.ok(await badge.evaluate(el => getComputedStyle(el).fontStyle === 'italic' &&
      getComputedStyle(el).color !== getComputedStyle(el.parentElement).color));
    const entry = page.locator('.data-cell[tabindex="0"]');
    assert.equal(await entry.count(), 1);
    await entry.focus();
    await press('ArrowRight');
    assert.equal(await entry.evaluate(el => el.cellIndex), 2);
    await press('End');
    assert.equal(await entry.evaluate(el => el.cellIndex), 36);
    await press('Home');
    assert.equal(await entry.evaluate(el => el.cellIndex), 1);
    await press('Enter');
    await press('Tab');
    await focused('#cellValue');
    await press('Escape');
    await focused('.data-cell');
    await press('Tab');
    await focused('#pageJump');
    await page.focus('#columnsButton');
    await press('Enter');
    await page.locator('#columnsList input').first().focus();
    await press('Space');
    assert.ok(await page.locator('#columnsDialog').isVisible());
    assert.equal(await page.locator('#columnsList input').first().isChecked(), false);
    await press('Escape');
    await focused('#columnsButton');
    await page.click('#recordModeButton');
    await page.locator('.record-card summary').first().focus();
    await press('Enter');
    await press('Tab');
    await checkScroll('.record-pre');
    await page.click('#languageButton');

    for (const width of [821, 820, 700, 621, 620]) {
      await page.setViewportSize({width, height: 844});
      assert.equal(await page.locator('.local-badge').isVisible(), width > 820, 'privacy badge at ' + width);
      assert.equal(await page.locator('#fileTabs').isVisible(), width > 620, 'file tabs at ' + width);
      assert.equal(await page.locator('#closeFileButton').isVisible(), width <= 620, 'phone close at ' + width);
    }
    await page.setViewportSize({width: 390, height: 844});
    await page.tap('[data-mobile-target="data"]');
    for (const height of [844, 252]) {
      await page.setViewportSize({width: 390, height});
      await settle(page);
      await page.locator('.record-card summary').first().focus();
      await press('Enter');
      // Let the newly opened details lay out at the new viewport height before pressing Tab.
      await settle(page);
      await press('Tab');
      await focused('.record-pre');
      await settle(page);
      const visible = await page.locator('.record-pre').first().evaluate(el => {
        const rect = el.getBoundingClientRect();
        return rect.top >= document.querySelector('.app-header').getBoundingClientRect().bottom &&
          rect.bottom <= document.querySelector('#mobileBottomBar').getBoundingClientRect().top;
      });
      assert.ok(visible, 'focused record fits between header and navigation at height ' + height);
      await press('Shift+Tab');
      await press('Enter');
    }
    await page.setViewportSize({width: 390, height: 844});
    await page.setInputFiles('#fileInput', {name: 'other.arrow', mimeType: 'application/octet-stream', buffer: Buffer.from('bad')});
    await page.waitForSelector('#statusBanner.error');
    const close = page.getByRole('button', {name: 'Close other.arrow', exact: true});
    assert.ok((await close.boundingBox()).height >= 44);
    await close.tap();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'fileSelect');
    assert.equal(await page.locator('#fileSelect option:checked').innerText(), 'decimal.arrow');
    await press('Tab');
    await focused('#closeFileButton');
    await press('Enter');
    await focused('#chooseButton');
    assert.deepEqual(errors, []);
    console.log('PASS keyboard scrolling, file controls and phone close');
  } catch (error) {
    await page.screenshot({path: path.join(evidence, 'file-controls-failure.png')});
    throw error;
  } finally {
    await page.close();
  }
}

(async()=>{fs.mkdirSync(evidence,{recursive:true});const browser=await chromium.launch();try{
  await checkOpenedFiles(browser);
  const cases=[];for(const language of ['ja','en'])for(const [width,height]of [[1360,900],[621,568],[620,568],[320,568],[393,252]])cases.push({file:'dist/index.html',language,width,height});cases.push({file:'dist/index.self-extract.html',language:'en',width:360,height:640},{file:slug+'.html',language:'ja',width:1360,height:900});for(const {file,language,width,height}of cases){const context=await browser.newContext({viewport:{width,height},locale:language,reducedMotion:'reduce'}),page=await context.newPage(),errors=[],requests=[],label=`${file} ${language} ${width}x${height}`;page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});try{await page.goto(pathToFileURL(path.resolve(file)).href);await page.locator('#helpButton').waitFor();if(await page.locator('html').getAttribute('lang')!==language)await page.locator('#languageButton').click();await page.locator('#languageButton').click();await page.locator('#languageButton').click();assert.equal(await page.locator('html').getAttribute('lang'),language);const expectedVersion = require('../app.config.json').version;
  assert.equal(await page.locator('header #versionBadge, header .version-badge, .app-header .version').count(), 0);
  const appFooter = page.locator('[data-bk-footer]');
  assert.ok((await appFooter.textContent()).includes('v' + expectedVersion));
  assert.equal(await page.locator('[data-bk-about] [data-bk-info]').getAttribute('data-version'), expectedVersion);
  assert.ok((await appFooter.textContent()).includes('MIT License'));
  for(const w of [821,820,621,620,width]){await page.setViewportSize({width:w,height});await settle(page);assert.equal(await page.locator('[data-bk-footer]').isVisible(),page.viewportSize().width > 820,label+': footer');}assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+': width');const nav=page.locator('.mobile-bottom-bar');assert.equal(await nav.isVisible(),false,label+': original empty-state nav hidden');await nav.evaluate(el=>el.classList.add('show'));assert.equal(await nav.isVisible(),width<=620,label+': CSS-only loaded nav visibility');if(width<=620){const r=await nav.boundingBox();assert.ok(r&&r.x>=-1&&r.x+r.width<=width+1&&r.y>=-1&&r.y+r.height<=height+1,label+': functional nav bounds');}await nav.evaluate(el=>el.classList.remove('show'));const badge=page.locator('.local-badge');assert.equal((await badge.textContent()).trim(),language==='ja'?'完全ローカル処理':'Fully local processing');if(await badge.isVisible())assert.ok(await badge.evaluate(el=>{const b=el.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(el.querySelector('span'));return b.left>=0&&b.right<=innerWidth&&el.scrollWidth<=el.clientWidth+1&&[...r.getClientRects()].every(t=>t.left>=b.left-1&&t.right<=b.right+1&&t.top>=b.top-1&&t.bottom<=b.bottom+1);}),label+': canonical badge fits');await page.locator('#helpButton').focus();await page.keyboard.press('Enter');const body=page.locator('#helpDialog > .dialog-body');assert.ok(await body.evaluate(el=>el.lastElementChild.matches('[data-bk-about]')));
  const last=page.locator('[data-bk-about] > summary [data-bk-'+language+']');
  await last.scrollIntoViewIfNeeded(); await settle(page);
  const fits=await last.evaluate(el=>{const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n,last;while(n=w.nextNode())if(n.textContent.trim())last=n;const range=document.createRange();range.setStart(last,last.textContent.trimEnd().length-1);range.setEnd(last,last.textContent.trimEnd().length);const r=range.getBoundingClientRect();let top=0,bottom=innerHeight;for(let p=el.parentElement;p;p=p.parentElement)if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowY)){const b=p.getBoundingClientRect();top=Math.max(top,b.top);bottom=Math.min(bottom,b.bottom);}return r.top>=top-1&&r.bottom<=bottom+1;});assert.ok(fits,label+': final visible Help text');for(const selector of ['#helpDialog .dialog-header','#helpTitle','#closeHelpButton']){const r=await page.locator(selector).boundingBox();assert.ok(r&&r.x>=-1&&r.x+r.width<=width+1&&r.y>=-1&&r.y+r.height<=height+1,label+': chrome '+selector);}if(file==='dist/index.html'&&[1360,320].includes(width)){await settle(page);await page.screenshot({path:path.join(evidence,`${language}-${width}.png`)});}const box=await page.locator('#helpDialog').boundingBox(),point=[[1,1],[width-1,1],[1,height-1],[width-1,height-1]].find(([x,y])=>x<box.x||x>box.x+box.width||y<box.y||y>box.y+box.height);assert.ok(point);const before=await page.evaluate(()=>scrollY);await page.mouse.move(...point);await page.mouse.wheel(0,400);await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>scrollY),before,label+': background lock');await page.keyboard.press('Escape');assert.equal(await page.locator('#helpDialog').isVisible(),false);await page.locator('#helpButton').click();await page.locator('#closeHelpButton').click();assert.equal(await page.locator('#helpDialog').isVisible(),false);await page.locator('#helpButton').click();await page.mouse.click(...point);assert.equal(await page.locator('#helpDialog').isVisible(),false,label+': backdrop dismissal');assert.deepEqual(errors,[],label+': errors');assert.deepEqual(requests,[],label+': network');console.log('PASS '+label);}catch(e){await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});throw Error(label+': '+e.message,{cause:e});}finally{await context.close();}}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
