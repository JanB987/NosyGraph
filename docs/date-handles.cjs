// From checkout root with Playwright available via require or PW and Edge installed.
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict');
const root = process.cwd();
const pw = require(process.env.PW || 'playwright');
const js = require(path.join(root, 'node_modules/esbuild')).buildSync({ stdin: { contents: `
import { GanttView } from './src/GanttView';
import { fileLinks } from './src/gantt/FileLinks';
import { Timeline, rowDates } from './src/gantt/Timeline';
import { dateBinding } from './src/gantt/DateChanges';
import { editPlan } from './src/gantt/EditPlan';
Object.assign(Element.prototype, {
    createEl(tag, o = {}) { const e = document.createElement(tag); this.append(e); e.className = o.cls || (typeof o === 'string' ? o : ''); e.textContent = o.text ?? ''; for (const [k, v] of Object.entries(o.attr || {}))
        e.setAttribute(k, v); return e; },
    createDiv(o) { return this.createEl('div', o); }, createSpan(o) { return this.createEl('span', o); },
    createSvg(tag, o = {}) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); this.append(e); for (const [k, v] of Object.entries(o.attr || {}))
        e.setAttribute(k, v); return e; },
    empty() { this.replaceChildren(); }, addClass(c) { this.classList.add(c); }, removeClass(c) { this.classList.remove(c); }
});
const pair = { id: 'p', name: 'Plan', start: 'start', end: 'end' };
const rows = ['Blocker.md', 'Dependent.md'].map((path, i) => {
    const data = i ? { start: '2026-03-01', end: '2026-03-05' } : { start: '2026-02-14', end: '2026-03-01' };
    const lane = { ...rowDates(data, pair), binding: dateBinding(data, pair, [pair]), schedule: 'p', name: 'Plan' };
    return { ...lane, path, file: { path, stat: { mtime: 1 }, extension: 'md' }, occurrence: path, depth: i, parentOccurrence: i ? 'Blocker.md' : undefined, lanes: [lane] };
});
const project = { visibleGrip: g => rows.some(r => r.file === g.file), schedules: [pair], warnings: [], snapshot: () => rows.map(({ path, start, end }, i) => ({ path, start, end, occurrences: 1, hidden: false, blockers: i ? [{ target: rows[0].path, end: rows[0].end, sources: ['wait'] }] : [] })), inputsForReview: () => ({ bindings: rows.map(({ path, file, binding }) => ({ path, file, binding })), config: [] }) };
window.saves = [];
const settings = window.options = {};
const owner = { path: 'Project.md' };
const vault = { getAbstractFileByPath: path => path === owner.path ? owner : rows.find(r => r.path === path)?.file };
const bindLink = window.withLinks ? fileLinks({ vault, workspace: { trigger() {} } }, {}, owner, 'gantt') : undefined;
const tl = window.tl = new Timeline(document.querySelector('main'), () => { }, bindLink, { settings: () => settings, activate() { }, active: () => true, preview: (c, a) => editPlan(project, c, a), save: async (c, p) => saves.push(p?.fields ?? c.map(({ grip: g, value }) => [g.path, g.side, value])) });
const view = Object.assign(Object.create(GanttView.prototype), {
    app: { workspace: { getActiveViewOfType: () => view, on() {} } },
    contentEl: document.querySelector('main'), timeline: tl, settings: () => settings,
    registerDomEvent: (el, ...args) => el.addEventListener(...args), registerEvent() {}
});
view.registerReveal();
document.addEventListener("pointerdown", e => window.pointerId = e.pointerId, true);
document.addEventListener("keydown", () => { window.keySize = [document.querySelector('.ngt-tools').offsetHeight,
    document.querySelector('.ngt-scroll').clientHeight]; }, true);
window.replaceDates = () => tl.update(rows.map(r => ({ ...r, lanes: r.lanes.map(l => ({ ...l, binding: dateBinding({ start: "2026-03-02", end: "2026-03-05" }, pair, [pair]) })) })));
window.showWarning = message => {
    rows[0].groupWarning = message;
    tl.update(rows, { zoom: 'Daily', time: rows[1].start });
};
window.showWarning('');
`, resolveDir: root, loader: 'ts' }, bundle: true, write: false, alias: { obsidian: path.resolve(__dirname, 'date-handle-mock.cjs') } }).outputFiles[0].text;
(async () => {
    const browser = await pw.chromium.launch({ channel: 'msedge', args: ['--disable-background-networking'] });
    try {
        for (const [width, withLinks] of [[340, true], [1350, true], [340, false], [1350, false], [923, false], [1750, false]]) {
            const page = await browser.newPage({ offline: true, viewport: { width, height: 760 } });
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.setContent('<!doctype html><style>*{box-sizing:border-box}body{margin:0;font:16px Arial}main{height:100vh}button,select{height:32px}</style><main class="view-content"></main>');
            await page.addStyleTag({ path: 'styles.css' });
            await page.evaluate(enabled => window.withLinks = enabled, withLinks);
            await page.evaluate(js);
            const frame = () => page.evaluate(async () => { for (let i = 0; i < 5; i++)
                await new Promise(requestAnimationFrame); });
            const state = async () => { await frame(); return page.evaluate(() => [document.querySelector('.ngt-tools').offsetHeight, document.querySelector('.ngt-scroll').clientHeight, !!tl.handles.cancel, document.querySelector('.ngt-selection').innerText]); };
            const start = page.locator('.ngt-grip[title^="Dependent"][data-side=start]');
            const end = page.locator('.ngt-grip[title^="Dependent"][data-side=end]');
            const bar = page.locator('[data-move-bar]').last();
            const mouse = page.mouse, key = page.keyboard;
            const baseline = (await state()).slice(0, 2);
            const field = page.locator('.ngt-name:has(.ngt-warning.is-unresolved)').locator(
                withLinks ? 'a.internal-link[href][data-href="Blocker.md"]' : 'span[tabindex="0"]');
            const hint = page.locator('.ngt-group-hint');
            for (const message of ['Ambiguous assignment section in Blocker.md',
                'Ambiguous assignment section in ' + 'LongFolderName'.repeat(16) + '/Blocker.md']) {
                await page.evaluate(m => showWarning(m), message);
                await frame();
                assert.equal(await field.evaluate(el => el.tabIndex), 0);
                await field.focus();
                assert.deepEqual((await state()).slice(0, 2), baseline);
                assert.ok(await field.evaluate(el => document.activeElement === el));
                assert.ok((await field.getAttribute('title')).includes(message));
                assert.equal(await field.getAttribute('aria-label'), await field.getAttribute('title'));
                assert.equal(await hint.textContent(), await field.getAttribute('aria-label'));
                assert.ok(await hint.evaluate(el => {
                    const box = el.getBoundingClientRect();
                    return box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= innerWidth &&
                        box.top >= 0 && box.bottom <= innerHeight && el.scrollWidth <= el.clientWidth &&
                        el.scrollHeight <= el.clientHeight;
                }));
                await field.blur();
                assert.deepEqual((await state()).slice(0, 2), baseline);
                assert.equal(await hint.textContent(), '');
            }
            if (withLinks || width === 340) {
                assert.deepEqual(errors, []);
                await page.close();
                continue;
            }
            await page.evaluate(() => showWarning(''));
            await frame();
            assert.equal(baseline[0] > 60, width === 923);
            const stable = async (active, pattern) => {
                const [height, scroll, dragging, label] = await state();
                assert.deepEqual([height, scroll, dragging], [...baseline, active], label);
                assert.match(label, pattern);
            };
            const begin = async (target, dx, prior = false) => {
                const { x, y, width: w, height: h } = await target.boundingBox();
                const left = x + w / 2, top = y + h / 2;
                await mouse.move(left, top);
                if (prior) {
                    await key.down('r');
                    await stable(false, /Move start dates/);
                }
                assert(await target.evaluate((el, [x, y]) => el === document.elementFromPoint(x, y), [left, top]));
                await mouse.down();
                await stable(true, /./);
                await mouse.move(left + dx, top);
                await stable(true, /affected/);
            };
            const cancel = async (reason) => {
                if (reason === 'resize')
                    await page.setViewportSize({ width: width - 60, height: 720 });
                else if (reason === 'blur')
                    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
                else if (reason === 'refresh')
                    await page.evaluate(() => replaceDates());
                else
                    await key.press('Escape');
                assert.equal((await state())[2], false);
                await mouse.up();
                await frame();
                assert.deepEqual(await page.evaluate(() => saves), []);
                console.log(width, reason, 'cancelled, no saves');
            };
            const quiet = async () => {
                await frame();
                assert.equal(await page.evaluate(() => !!(tl.frozen || tl.handles.linking || tl.cancelLink || tl.gestures.cancel ||
                    document.querySelector('dialog,.ng-badge-preview,.ngt-drop-target') || document.body.innerText.includes('Drag to link'))), false);
            };
            for (const freeze of ['Alt', 'z']) {
                await page.evaluate(k => { options.freezeGraphKey = k; tl.refreshHelp(); }, freeze.toLowerCase());
                await frame();
                for (const [target, side, date] of [[start, 'start', '2026-02-27'], [end, 'end', '2026-03-03']]) {
                    let reference;
                    for (const order of ['during-release', 'during-held', 'before-release', 'before-held', 'plain']) {
                        if (order.startsWith('before')) {
                            await key.down(freeze);
                            await frame();
                        }
                        const { x, y, width: w, height: h } = await target.boundingBox();
                        const left = x + w / 2, top = y + h / 2;
                        await mouse.move(left, top);
                        await mouse.down();
                        await quiet();
                        await mouse.move(left - 44, top);
                        const snapshot = async () => {
                            await stable(true, /1 affected/);
                            await quiet();
                            assert(await target.evaluate(el => el.hasPointerCapture(window.pointerId)));
                            return [await target.boundingBox(), await page.locator('.ngt-selection').innerText()];
                        };
                        const first = await snapshot();
                        assert.equal(first[0].x, x - 44);
                        if (order.startsWith('during')) {
                            await key.down(freeze);
                            assert.deepEqual(await page.evaluate(() => window.keySize), baseline);
                            assert.deepEqual(await snapshot(), first);
                        }
                        if (order.endsWith('release')) {
                            await key.up(freeze);
                            assert.deepEqual(await snapshot(), first);
                        }
                        await mouse.move(left - 88, top);
                        const last = await snapshot();
                        assert.equal(last[0].x, x - 88);
                        assert(last[1].includes(side + ' ' + date), last[1]);
                        reference ??= [first, last];
                        assert.deepEqual([first, last], reference);
                        await mouse.up();
                        await quiet();
                        if (order.endsWith('held')) await key.up(freeze);
                        await quiet();
                        assert.deepEqual(await page.evaluate(() => saves.splice(0)), [[['Dependent.md', side, date]]]);
                    }
                    console.log(width, freeze, side, date, '5 matching previews and single saves');
                    await begin(target, -44);
                    await key.down(freeze);
                    await quiet();
                    await cancel('Escape');
                    await key.up(freeze);
                    await quiet();
                    await key.down('Alt');
                    await frame();
                    await target.click();
                    await frame();
                    await key.up('Alt');
                    await frame();
                    assert(await page.locator('dialog.ngt-editor[open] input[aria-label]').isVisible());
                    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
                    await quiet();
                    assert.deepEqual(await page.evaluate(() => saves), []);
                }
                await begin(bar, -44);
                await key.down(freeze);
                await stable(true, /Link · Drag to a badge/);
                assert.deepEqual(await page.evaluate(() => window.keySize), baseline);
                await key.up(freeze);
                await stable(true, /Move ·.*affected/s);
                await quiet();
                await mouse.up();
                await frame();
                assert.deepEqual(await page.evaluate(() => saves.splice(0)), [[['Dependent.md', 'start', '2026-02-28'], ['Dependent.md', 'end', '2026-03-04']]]);
                console.log(width, freeze, 'bar resumed');
            }
            await page.evaluate(() => { delete options.freezeGraphKey; tl.refreshHelp(); });
            await key.press('Escape');
            await frame();
            await begin(start, -308);
            await key.down('r');
            await stable(true, /Blocker.md · end/);
            await cancel('Escape');
            await key.up('r');
            await begin(end, -44, true);
            await cancel('Escape');
            await key.up('r');
            await begin(bar, -44);
            await stable(true, /Move ·/);
            await cancel('Escape');
            await start.click();
            await end.click({ modifiers: ['Control'] });
            await stable(false, /2 selected/);
            await begin(start, -44);
            await stable(true, /Dependent.md start.*Dependent.md end/s);
            await cancel('Escape');
            await key.press('Escape');
            await begin(start, -44);
            await cancel('blur');
            await begin(start, -44);
            await cancel('resize');
            await page.setViewportSize({ width, height: 760 });
            await frame();
            await begin(start, -308, true);
            await stable(true, /2 affected.*Blocker.md · end/s);
            await key.up('r');
            await stable(true, /Edit only · 1 affected.*Dependent.md start 2026-02-22/);
            await mouse.up();
            await frame();
            const saved = await page.evaluate(() => saves);
            assert.deepEqual(saved, [[['Dependent.md', 'start', '2026-02-22']]]);
            console.log(width, baseline, JSON.stringify(saved));
            await page.evaluate(() => { saves.length = 0; });
            await begin(start, -44);
            await cancel('refresh');
            assert.deepEqual(errors, []);
            await page.close();
        }
    }
    finally {
        await browser.close();
    }
})();
