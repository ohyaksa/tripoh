import {chromium} from 'playwright';
import binary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});
try{const page=await browser.newPage();page.on('pageerror',e=>console.log('PAGE ERROR',e.message));page.on('console',m=>console.log('CONSOLE',m.text()));await page.goto('http://127.0.0.1:8765/tests/plan-vnext-editor-browser.html');await page.waitForFunction(()=>document.querySelector('#result')?.textContent!=='RUNNING',{},{timeout:15000});const result=await page.locator('#result').textContent();console.log(result);if(!result.startsWith('PASS'))process.exitCode=1;}finally{await browser.close();}
