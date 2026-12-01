const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args:['--no-sandbox'] });
  const ctx = await b.newContext({ locale:'he-IL', viewport:{width:1280,height:900},
    userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' });
  const p = await ctx.newPage();
  await p.goto('https://quizlet.com/505425269/', { waitUntil:'domcontentloaded', timeout:90000 });
  await p.waitForTimeout(8000);
  const title = await p.title();
  console.log('TITLE:', title);
  const data = await p.evaluate(async () => {
    const url = '/webapi/3.4/studiable-item-documents?filters%5BstudiableContainerId%5D=505425269&filters%5BstudiableContainerType%5D=1&perPage=2000&page=1';
    const r = await fetch(url, { headers: { 'x-requested-with':'XMLHttpRequest' } });
    const t = await r.text();
    return { status: r.status, body: t };
  });
  console.log('STATUS', data.status, 'LEN', data.body.length);
  require('fs').writeFileSync('raw/c.json', data.body);
  await b.close();
})();
