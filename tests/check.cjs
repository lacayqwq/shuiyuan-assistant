const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const script = fs.readFileSync(path.join(__dirname, '..', 'shuiyuan-assistant.user.js'), 'utf8');
const harness = fs.readFileSync(path.join(__dirname, 'fixture.html'), 'utf8');
const compact =
  harness.slice(0, harness.indexOf('    // Pre-configure')) +
  `
    window.activity = {};
    window.fired = firedDesktopNotifications;
    window.gets = [];
    window.makeAction = (user, n, at) => ({
      action_type: n === 1 ? 4 : 5, created_at: new Date(at).toISOString(),
      topic_id: 21, post_number: n, acting_username: user, title: 'Test',
    });
    if (!localStorage.getItem('shuiyuanHelperConfig')) localStorage.setItem('shuiyuanHelperConfig',
       JSON.stringify({'highlight-clicked-retorts':true,'hold-deleted-posts':true,'follow-users':{enabled:true,'poll-interval-seconds':600}}));
    window.MessageBus = {callbacks:[], unsubscribe(){}};
    window.fetch = async (url) => {
        const u = new URL(url, location.href);
        window.gets.push(u.pathname);
        if (u.pathname === '/user_actions.json') {
            const name = u.searchParams.get('username');
            const value = window.activity[name] || [];
            if (value === 'fail') throw Error('fixture network failure');
            if (window.hold) await window.hold;
            return Response.json({user_actions: value});
        }
        return Response.json({});
    };
    </script><script src="/helper.js"></script></body></html>`;
(async () => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    headless: true,
    args: ['--disable-background-networking'],
  });
  let failures = 0;
  const test = async (name, fn) => {
    const context = await browser.newContext({
      viewport: { width: 1200, height: 1250 },
      serviceWorkers: 'block',
      timezoneId: 'Asia/Shanghai',
    });
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin === 'https://fixture.test' &&
        ['/all', '/compact', '/cold'].includes(url.pathname)
      ) {
        const body =
          url.pathname === '/all'
            ? harness
            : url.pathname === '/cold'
              ? compact.replace(/<html class="[^"]+">/, '<html class="text-size-normal">')
              : compact;
        return route.fulfill({ contentType: 'text/html', body });
      }
      if (url.origin === 'https://fixture.test' && url.pathname.endsWith('/preferences/interface')) {
        const preferences =
          '<div class="user-navigation-secondary"><ul class="nav-pills"><li class="user-nav__preferences-account"><a href="/my/preferences/account">Account</a></li></ul></div><div class="user-preferences"><form class="form-vertical"></form></div>';
        return route.fulfill({
          contentType: 'text/html',
          body: compact.replace('<pre id="test-results">', preferences + '<pre id="test-results">'),
        });
      }
      if (url.origin === 'https://fixture.test' && url.pathname === '/helper.js')
        return route.fulfill({ contentType: 'text/javascript', body: script });
      return route.abort();
    });
    const errors = [];
    context.on('page', (p) => p.on('pageerror', (err) => errors.push(err.message)));
    const page = await context.newPage();
    const open = async (p = page, path = '/compact') => {
      await p.goto('https://fixture.test' + path);
      await p.waitForFunction(() => window.shuiyuanHelperDebug?.followUsers, null, { timeout: 4000 });
    };
    try {
      await fn({ page, open, context });
      assert.deepEqual(errors, []);
      console.log('PASS', name);
    } catch (e) {
      failures++;
      console.error('FAIL', name, e.message);
    } finally {
      await context.close();
    }
  };
  try {
    await test('forum integration fixture', async ({ page, open }) => {
      await open(page, '/all');
      await page.waitForFunction(() =>
        document.getElementById('test-results').textContent.startsWith('{'),
      );
      const r = JSON.parse(await page.locator('#test-results').textContent());
      assert.deepEqual(r.consoleErrors, []);
      assert.equal(r.item1_whoLiked.likeCountButtonClicked, 0);
      assert.deepEqual(r.item1_whoLiked.inlineUsernames, ['bob', 'alice']);
      assert.equal(r.item3_qqEmoji.anyBrokenDefaultOriginal, false);
      assert.match(r.item3_qqEmoji.sampleItemSrc, /^\/uploads\/short-url\//);
      assert.equal(r.item4_emojiPicker.quickNavBtnExists, true);
      assert.equal(r.item4_emojiPicker.quickEmojiAttrs.length, 2);
      assert.deepEqual(Object.values(r.item5_6_announcements), ['（31 天）', '（8 天）']);
      assert.equal(r.item7_logo.imgSrc, r.item7_logo.pictureSourceSrcset);
      assert.match(r.item8_userCard.extraMetadataText, /TL2/);
      assert.equal(r.item9_followUsers.labelAfterFollow, '已关注');
      assert.equal(r.item9_followUsers.notifsAfterBaseline, 0);
      assert.equal(r.item9_followUsers.firedDesktopNotifications.length, 1);
      assert.equal(r.item9_followUsers.badgeText, '1');
    });
    await test('reply in first second after follow', async ({ page, open }) => {
      await open();
      await page.evaluate(async () => {
        const manager = window.shuiyuanHelperDebug.followUsers;
        window.hold = new Promise((r) => (window.release = r));
        window.activity.alice = [makeAction('alice', 1, Date.now() - 10000)];
        await manager.followUser('alice');
        const followedAt = manager.loadFollowState().users.alice.followedAt;
        window.activity.alice.unshift(makeAction('alice', 2, followedAt + 200));
        window.release();
      });
      await page.waitForFunction(
        () => window.shuiyuanHelperDebug.followUsers.loadFollowState().users.alice.initialized,
      );
      assert.deepEqual(
        await page.evaluate(() => [
          window.fired.length,
          window.shuiyuanHelperDebug.followUsers.loadFollowState().notifications.map((x) => x.id),
        ]),
        [1, ['21/2']],
      );
    });
    await test('network failure between followed users', async ({ page, open }) => {
      await open();
      const got = await page.evaluate(async () => {
        const m = window.shuiyuanHelperDebug.followUsers;
        const cfg = JSON.parse(localStorage.getItem('shuiyuanHelperConfig'));
        cfg['follow-users']['followed-users-list'] = 'alice|broken|carol';
        localStorage.setItem('shuiyuanHelperConfig', JSON.stringify(cfg));
        const t = Date.now() - 20000;
        const state = m.loadFollowState();
        for (const u of ['alice', 'broken', 'carol'])
          state.users[u] = { initialized: true, followedAt: t, baselineAt: t, seenKeys: [] };
        localStorage.setItem('shuiyuanHelperFollowState', JSON.stringify(state));
        window.activity = {
          alice: [makeAction('alice', 2, t + 8000)],
          broken: 'fail',
          carol: [makeAction('carol', 3, t + 9000)],
        };
        await m.pollNow();
        await m.pollNow();
        return [
          m
            .loadFollowState()
            .notifications.map((x) => x.id)
            .sort(),
          window.fired.length,
        ];
      });
      assert.deepEqual(got, [['21/2', '21/3'], 2]);
    });
    await test('two tabs poll one feed concurrently', async ({ page, open, context }) => {
      await open();
      const other = await context.newPage();
      await open(other);
      await page.evaluate(() => {
        const cfg = JSON.parse(localStorage.getItem('shuiyuanHelperConfig'));
        cfg['follow-users']['followed-users-list'] = 'alice';
        localStorage.setItem('shuiyuanHelperConfig', JSON.stringify(cfg));
      });
      await Promise.all(
        [page, other].map((p) =>
          p.evaluate(() => {
            window.activity.alice = [makeAction('alice', 1, Date.now() - 10000)];
            window.hold = new Promise((r) => (window.release = r));
          }),
        ),
      );
      await page.evaluate(() => {
        window.pending = window.shuiyuanHelperDebug.followUsers.pollNow();
      });
      await page.waitForFunction(() => window.gets.includes('/user_actions.json'));
      await other.evaluate(() => {
        window.pending = window.shuiyuanHelperDebug.followUsers.pollNow();
      });
      await other.waitForTimeout(120);
      await Promise.all(
        [page, other].map((p) =>
          p.evaluate(async () => {
            release();
            await window.pending;
          }),
        ),
      );
      const requests = await Promise.all(
        [page, other].map((p) =>
          p.evaluate(() => window.gets.filter((x) => x === '/user_actions.json').length),
        ),
      );
      assert.equal(requests[0] + requests[1], 1);
    });
    await test('retort name loading preserves pending highlight', async ({ page, open }) => {
      await open();
      await page.evaluate(() => {
        const host = document.createElement('div');
        host.className = 'post-retort-container';
        host.innerHTML = '<button class="post-retort"><span>1</span></button>';
        document.body.append(host);
      });
      await page.waitForTimeout(100);
      const classes = await page.evaluate(async () => {
        const host = document.querySelector('.post-retort-container'),
          btn = host.firstChild;
        btn.click();
        const names = document.createElement('span');
        names.className = 'shuiyuan-helper-retort-names';
        host.append(names);
        await Promise.resolve();
        const a = btn.classList.contains('shuiyuan-helper-clicked-retort');
        btn.querySelector('span').textContent = '2';
        await Promise.resolve();
        return [a, btn.classList.contains('shuiyuan-helper-clicked-retort')];
      });
      assert.deepEqual(classes, [true, false]);
    });
    await test('short username lookup bounded and exact', async ({ page, open }) => {
      await open();
      const result = await page.evaluate(async () => {
        const seen = [];
        window.fetch = async (url) => {
          seen.push(url);
          if (url.startsWith('/u/ab.json')) return Response.json({ user: { username: 'ab', id: 123 } });
          if (seen.length > 4) throw Error('unexpected number of group pages');
          return Response.json({
            members: Array.from({ length: 50 }, (_, i) => ({ username: 'abc' + i })),
          });
        };
        const user = await window.shuiyuanHelperDebug.getUserInfoFromTL0Group('ab');
        return [user?.id, seen.length];
      });
      assert.equal(result[0], 123);
      assert.ok(result[1] <= 2);
    });
    await test('late topic registration and off-topic content', async ({ page, open }) => {
      await open();
      await page.evaluate(() => {
        window.origUpdate = () => {
          window.delivered = true;
        };
        const stream = document.createElement('div');
        stream.className = 'post-stream';
        document.querySelector('.topic-area[data-topic-id="7001"]').append(stream);
        setTimeout(
          () => MessageBus.callbacks.push({ channel: '/topic/7001', func: window.origUpdate }),
          200,
        );
      });
      await page.waitForFunction(
        () => MessageBus.callbacks[0] && MessageBus.callbacks[0].func !== window.origUpdate,
        null,
        { timeout: 2500 },
      );
      const result = await page.evaluate(() => {
        MessageBus.callbacks[0].func({ type: 'ordinary' });
        return [window.delivered, consoleErrors];
      });
      assert.deepEqual(result, [true, []]);
    });
    await test('quick emoji selected once with delegated picker', async ({ page, open }) => {
      await open(page, '/all');
      const quick = page.locator(
        '.emoji-picker__section[data-section="shuiyuan_helper_quick_access_emoji_list"] img[data-emoji="grinning_face"]',
      );
      await quick.waitFor();
      await page.evaluate(() => {
        window.picks = 0;
        document.querySelector('.emoji-picker').addEventListener('click', (e) => {
          if (e.target.matches('img.emoji[data-emoji]')) window.picks++;
        });
      });
      await quick.evaluate((img) => img.click());
      await page.waitForTimeout(50);
      assert.equal(await page.evaluate(() => window.picks), 1);
    });
    await test('cold forum bootstrap and direct panel unfollow persists', async ({ page, open }) => {
      await open(page, '/cold');
      assert.equal(
        await page.evaluate(() => document.documentElement.classList.contains('desktop-view')),
        false,
      );
      await page.evaluate(() => {
        const cfg = JSON.parse(localStorage.getItem('shuiyuanHelperConfig'));
        cfg['follow-users']['followed-users-list'] = 'demoAuthor|demoWriter';
        localStorage.setItem('shuiyuanHelperConfig', JSON.stringify(cfg));
      });
      await page.getByRole('button', { name: '关注用户发言动态' }).click();
      const likes = page.getByRole('link', { name: '查看 @demoWriter 给出的赞' });
      assert.equal(
        await likes.getAttribute('href'),
        'https://fixture.test/u/demoWriter/activity/likes-given',
      );
      await page.getByRole('button', { name: '取消关注 @demoAuthor', exact: true }).click();
      assert.deepEqual(
        await page.evaluate(() => window.shuiyuanHelperDebug.followUsers.getFollowedUsers()),
        ['demoWriter'],
      );
      assert.equal(await page.getByText('关注动态（1 人）').isVisible(), true);
      assert.equal(await page.locator('#user-card .shuiyuan-helper-follow-btn').innerText(), '关注');
      await page.reload();
      await page.getByRole('button', { name: '关注用户发言动态' }).click();
      assert.equal(
        await page.getByRole('button', { name: '取消关注 @demoAuthor', exact: true }).count(),
        0,
      );
      assert.equal(
        await page.getByRole('button', { name: '取消关注 @demoWriter', exact: true }).isVisible(),
        true,
      );
      assert.equal(await page.evaluate(() => window.gets.some((u) => u.includes('likes-given'))), false);
    });
    await test('gear opens actual helper list and focuses input', async ({ page, open }) => {
      await open(page, '/cold');
      await page.getByRole('button', { name: '关注用户发言动态' }).click();
      await page.getByTitle('管理关注设置').click();
      const field = page.getByLabel('已关注用户名列表', { exact: true });
      await field.waitFor();
      assert.equal(await field.evaluate((el) => el === document.activeElement), true);
      assert.match(page.url(), /preferences\/interface#shuiyuan_helper$/);
    });
    await test('closed tab catches up on reopening without repeat notices', async ({
      page,
      open,
      context,
    }) => {
      await open(page, '/cold');
      await page.evaluate(async () => {
        window.activity.alice = [makeAction('alice', 1, Date.now() - 500000)];
        await window.shuiyuanHelperDebug.followUsers.followUser('alice');
      });
      await page.waitForFunction(
        () => window.shuiyuanHelperDebug.followUsers.loadFollowState().users.alice?.initialized,
      );
      assert.equal(await page.evaluate(() => window.fired.length), 0);
      await page.close();
      const newer = await context.newPage();
      await newer.addInitScript(() => {
        const s = JSON.parse(localStorage.getItem('shuiyuanHelperFollowState'));
        if (s) {
          s.lastPollCompletedAt = Date.now() - 3600000;
          localStorage.setItem('shuiyuanHelperFollowState', JSON.stringify(s));
        }
      });
      await open(newer, '/cold');
      await newer.evaluate(() => {
        const t = window.shuiyuanHelperDebug.followUsers.loadFollowState().users.alice.followedAt;
        window.activity.alice = [makeAction('alice', 2, t + 1), makeAction('alice', 1, t - 500000)];
      });
      await newer.waitForFunction(() => window.fired.length === 1, null, { timeout: 8000 });
      await newer.evaluate(() => window.shuiyuanHelperDebug.followUsers.pollNow());
      assert.deepEqual(
        await newer.evaluate(() => [
          window.fired.length,
          window.shuiyuanHelperDebug.followUsers.loadFollowState().notifications.map((x) => x.id),
        ]),
        [1, ['21/2']],
      );
    });
  } finally {
    await browser.close();
  }
  process.exitCode = failures ? 1 : 0;
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
