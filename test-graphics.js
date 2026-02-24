const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    page.on('console', msg => console.log('BROWSER CONSOLE:', msg.text()));
    page.on('pageerror', error => console.error('BROWSER ERROR:', error));
    
    await page.goto('http://127.0.0.1:2300/index.html', { waitUntil: 'networkidle' });
    console.log("Page loaded. Checking for errors in 2 seconds...");
    await page.waitForTimeout(2000);
    await browser.close();
    console.log("Done.");
})();
