import { open, server } from './lib.mjs'; const { b, p } = await open('/index.html', { w: 1366, h: 768 }); await p.waitForFunction('window.ui?.shell', null, { timeout: 120000 });
await p.evaluate('game.gfx.setPreset("low");game.settings.gfx.adaptive=false;game.settings.gfx.scale=.5;game.gfx.apply()'); let i = 0; const shot = async () => p.screenshot({ path: `/tmp/d${i++}.png`, timeout: 90000 });
for (const n of ['Garage', 'Style', 'Tuning', 'Tracks', 'Endless', 'World', 'Music', 'Settings']) { await p.click(`.nv button:text-is("${n}")`); await p.waitForTimeout(700); await shot(); }
console.log(p.errs.length, 'errors'); await b.close(); server.close();
