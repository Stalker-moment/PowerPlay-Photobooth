const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const code = ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../lib/photobooth/designs.ts'), 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const exportsObject = {};
new Function('exports', code)(exportsObject);
const {BOOTH_LAYOUTS, BOOTH_STYLES, getPhotoWindows} = exportsObject;

test('every format has the intended number of independent, fully contained photo windows', () => {
  for (const layout of BOOTH_LAYOUTS) {
    const windows = getPhotoWindows(layout.id);
    assert.equal(windows.length, layout.shots);
    for(const box of windows) {
      assert.ok(box.width > 0 && box.height > 0);
      assert.ok(box.x >= 0 && box.y >= 0);
      assert.ok(box.x + box.width <= layout.width);
      const captionY = layout.height - (layout.id === 'wide-3' ? layout.height * .16 : layout.width * .22);
      assert.ok(box.y + box.height < captionY - layout.width * .02, 'caption area stays clear');
    }
    for(let a=0;a<windows.length;a++) for(let b=a+1;b<windows.length;b++) {
      const x=windows[a], y=windows[b];
      assert.ok(x.x+x.width<=y.x||y.x+y.width<=x.x||x.y+x.height<=y.y||y.y+y.height<=x.y, `${layout.id} photo windows must not overlap`);
    }
  }
});
test('strip, postcard, square-grid and cinematic layouts have genuinely different print geometry',()=>{
  const strip=BOOTH_LAYOUTS.find(x=>x.id==='4-cut');
  assert.equal(strip.height/strip.width,3);
  const grid=getPhotoWindows('grid-4');
  assert.equal(grid[0].y,grid[1].y);
  assert.ok(grid[1].x>grid[0].x);
  assert.equal(new Set(getPhotoWindows('wide-3').map(x=>x.y)).size,1);
  assert.ok(new Set(BOOTH_LAYOUTS.map(x=>`${x.width}x${x.height}`)).size===5);
});
test('each original frame has a stable unique identity and complete palette',()=>{
  assert.equal(BOOTH_STYLES.length,8);
  assert.equal(new Set(BOOTH_STYLES.map(s=>s.id)).size,8);
  for(const style of BOOTH_STYLES) for(const color of ['bg','text','border']) assert.match(style.palette[color],/^#[0-9a-f]{6}$/i);
});
