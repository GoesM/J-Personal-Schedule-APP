const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

// Run against the local demo. The public screenshots and assertions must never use
// the installed application's saved items or preferences.
async function checkPlannerLayout(win, out) {
  const page = source => win.webContents.executeJavaScript(source);
  const settle = () => page("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
  const click = async id => { await page(`document.getElementById('${id}').click()`); await settle(); };
  const capture = async name => fs.writeFile(path.join(out, name + ".png"), (await win.webContents.capturePage()).toPNG());
  for (const width of [1920, 1320, 390, 360]) {
    win.setContentSize(width, width > 1000 ? 960 : 780);
    await win.loadURL("http://127.0.0.1:4173");
    await page(`new Promise((resolve, reject) => {
      const end = performance.now() + 4000;
      function ready() {
        if (document.body.dataset.demo === 'true' && document.querySelector('.long-card')) resolve(true);
        else if (performance.now() > end) reject(Error('Demo did not initialize'));
        else setTimeout(ready, 30);
      }
      ready();
    })`);
    await settle();
    if (width >= 1320) {
      const centers = await page(`['#period-title','#today','#view-agenda','#add'].map(s => {
        const r=document.querySelector(s).getBoundingClientRect();return r.top + r.height / 2;
      })`);
      assert.ok(Math.max(...centers)-Math.min(...centers)<12, "month, date, view and actions should share a desktop toolbar: "+centers);
      const statusFits=await page(`(() => {
        const status=document.getElementById('status'), text=status.textContent;
        status.textContent='同步未完成，本地数据保留。'.repeat(18);
        const rect=s=>document.querySelector(s).getBoundingClientRect();
        const dates=rect('#next'), actions=rect('#add');
        const fits=dates.right<=actions.left && actions.right<=innerWidth && document.body.scrollWidth<=innerWidth;
        status.textContent=text;return fits;
      })()`);
      assert.ok(statusFits, "long sync messages must not push the toolbar actions off screen");
      if (width === 1920) await capture("wide-week");
      await click("view-agenda");
    }
    const daily = await page(`(() => {
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      const timed=rect('.agenda-timeline'), cal=rect('#calendar'), pane=document.querySelector('.daily-pane');
      return {width:innerWidth, calendarWidth:Math.round(cal.width), timelineWidth:Math.round(timed.width),
        leftInset:Math.round(timed.left-cal.left), outerOverflow:pane.scrollHeight-pane.clientHeight,
        events:document.querySelectorAll('.agenda .event').length, todos:document.querySelectorAll('.agenda .todo').length,
        addSchedule:document.querySelectorAll('.agenda .add-schedule').length, addTodo:document.querySelectorAll('.agenda .add-todo').length,
        todoHeadingTop:Math.round(rect('.agenda-section:last-child .section-heading').top), height:innerHeight};
    })()`);
    assert.deepEqual([daily.events,daily.todos,daily.addSchedule,daily.addTodo],[2,2,1,1]);
    assert.ok(daily.leftInset<=12 && daily.timelineWidth>=daily.calendarWidth-24, JSON.stringify(daily));
    if (width >= 1320) {
      assert.ok(daily.outerOverflow<=2, "unexpected desktop outer calendar scrollbar "+JSON.stringify(daily));
      assert.ok(daily.todoHeadingTop < daily.height-30, "TODO header outside viewport "+JSON.stringify(daily));
      const scrollProbe = await page(`(() => {
        const timeline=document.querySelector('.agenda-timeline'), pane=document.querySelector('.daily-pane');
        const grid=timeline.querySelector('.timeline-grid'), prior=grid.style.minHeight;
        grid.style.minHeight=(timeline.clientHeight+600)+'px';timeline.scrollTop=120;
        const result={inner:timeline.scrollTop,outer:pane.scrollTop,overflow:pane.scrollHeight-pane.clientHeight};
        grid.style.minHeight=prior;timeline.scrollTop=0;return result;
      })()`);
      assert.ok(scrollProbe.inner>0 && scrollProbe.outer===0 && scrollProbe.overflow<=2, "dense timeline must scroll within the schedule section "+JSON.stringify(scrollProbe));
    }
    if (width===1920 || width===390) await capture(width===1920 ? "wide-single" : "phone-single");
    await page(`const picker=document.querySelector('#center');picker.value='2026-05-31';picker.dispatchEvent(new Event('change'));`);
    await settle();
    const empty = await page(`(() => {
      const nodes = document.querySelectorAll('.agenda-section');
      return {entries:document.querySelectorAll('.agenda .event,.agenda .todo').length,
        headingGap:Math.round(nodes[1].getBoundingClientRect().top-nodes[0].getBoundingClientRect().top)};
    })()`);
    assert.equal(empty.entries,0);
    assert.ok(empty.headingGap<230, "empty schedule reserves too much height "+JSON.stringify(empty));
    if(width===1920) await capture("wide-empty");
    await click("today");
    assert.equal(await page("document.querySelectorAll('.agenda .event').length"), 2);
    console.log("PLANNER_LAYOUT_PASS", JSON.stringify({...daily,emptyHeadingGap:empty.headingGap}));
  }
}
module.exports = checkPlannerLayout;
