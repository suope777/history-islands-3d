#!/usr/bin/env python
"""历史·海岛攻防 3D 版 · 浏览器端到端验收（Playwright，桌面 Chromium，触控 PointerEvent）。"""

from __future__ import annotations

import json
import pathlib
import sys
import traceback

from playwright.sync_api import sync_playwright

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = pathlib.Path(__file__).resolve().parents[1]
HTML = ROOT / "历史海岛攻防-3D版.html"
SHOTS = ROOT / "tests" / "screenshots"
SHOTS.mkdir(parents=True, exist_ok=True)
BASE_URL = HTML.as_uri()
TEST_URL = BASE_URL + "?testClock=1"

SIDES = ("red", "blue")
LONG_STEM_PREFIX = "1689年中俄签订"
WEBGL_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--disable-dev-shm-usage",
]


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def eq(actual, expected, message=""):
    check(actual == expected, f"{message}: 期望 {expected!r}，实际 {actual!r}")


def norm(text):
    return " ".join((text or "").split())


class GamePage:
    def __init__(self, browser, viewport=(1920, 1080), test_clock=True, reduced=False):
        self.viewport = viewport
        self.test_clock = test_clock
        self.page = browser.new_page(viewport={"width": viewport[0], "height": viewport[1]})
        if reduced:
            self.page.emulate_media(reduced_motion="reduce")
        self.page_errors = []
        self.console_errors = []
        self.requests = []
        self.page.on("pageerror", lambda err: self.page_errors.append(str(err)))
        self.page.on(
            "console",
            lambda msg: self.console_errors.append(msg.text) if msg.type == "error" else None,
        )
        self.page.on("request", lambda req: self.requests.append(req.url))
        self.page.goto(TEST_URL if test_clock else BASE_URL)
        self.page.wait_for_load_state("load")
        self.page.wait_for_function(
            "() => window.PirateStage && window.PirateStage.metrics && "
            "window.PirateStage.metrics().ready && !document.getElementById('startBtn').disabled",
            timeout=120000,
        )

    def close(self):
        try:
            self.assert_clean()
        finally:
            self.page.close()

    def assert_clean(self):
        eq(self.page_errors, [], "pageerror 必须为空")
        eq(self.console_errors, [], "console.error 必须为空")
        external = [u for u in self.requests if not u.startswith("file:")]
        eq(external, [], "不得有外部/网络请求")

    def st(self):
        return self.page.evaluate("() => window.__castleDebug.state()")

    def stage(self):
        return self.page.evaluate("() => window.__castleDebug.stage()")

    def scope(self):
        return self.page.evaluate("() => window.__castleDebug.scope()")

    def advance(self, ms):
        return self.page.evaluate("(ms) => window.__castleDebug.advanceTime(ms)", ms)

    def tap(self, selector, pointer_id=11):
        ok = self.page.evaluate(
            """([sel, id]) => {
                const el = document.querySelector(sel);
                if (!el) return false;
                const r = el.getBoundingClientRect();
                el.dispatchEvent(new PointerEvent('pointerdown', {
                    bubbles: true, cancelable: true, composed: true,
                    pointerId: id, pointerType: 'touch', isPrimary: id === 11,
                    button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
                }));
                return true;
            }""",
            [selector, pointer_id],
        )
        check(ok, f"找不到要触发的元素：{selector}")

    def tier(self, side, key):
        self.tap(f'.tier-btn[data-side="{side}"][data-tier="{key}"]', 11 if side == "red" else 12)

    def option(self, side, pos):
        self.tap(f'.opt-btn[data-side="{side}"][data-pos="{pos}"]', 11 if side == "red" else 12)

    def txt(self, selector):
        return norm(self.page.locator(selector).inner_text())

    def visible(self, selector):
        return self.page.locator(selector).is_visible()

    def to_tier_select(self):
        self.page.click("#startBtn")
        eq(self.st()["phase"], "countdown", "点击开始后应进入倒数")
        self.advance(2400)
        s = self.st()
        eq(s["phase"], "tierSelect", "2.4 秒倒数后应进入选档")
        return s

    def screenshot(self, name):
        self.page.screenshot(path=str(SHOTS / ("3d-" + name)))


# ---------------------------------------------------------------------------
# 1. 设置页：范围三层联动 + 全屏入口
# ---------------------------------------------------------------------------


def test_setup_and_scope(browser):
    h = GamePage(browser)
    try:
        page = h.page
        eq(h.st(), {"phase": "setup"}, "未开局应处于 setup")
        eq(h.page.title(), "历史海岛攻防 3D版 · 双人答题对决", "页面标题")
        eq(h.txt("#setupTitle"), "海岛 攻防 3D", "页面主标题")
        check("先认识三档战船" in h.txt("#setupScreen"), "设置页应介绍三档战船")
        eq(page.locator("#stage3d canvas").count(), 1, "3D 战场画布存在")
        check(h.stage()["ready"], "3D 舞台应加载就绪")
        check("3D 海盗岛已就绪" in h.txt("#stageStatus"), "设置页显示 3D 就绪状态")
        tier_label = page.locator('.tier-btn[data-side="red"][data-tier="steady"]').get_attribute("aria-label")
        eq(tier_label, "稳守，20 秒，铁甲船，耐久 12，火力 4", "档位读屏标签用新称谓")
        eq(h.txt("#rangeCount"), "当前范围共 1792 题", "初始题数")
        eq(h.scope(), {"book": "all", "unit": "all", "lesson": "all"}, "初始范围")
        eq(h.page.locator("#bookSelect option").count(), 7, "六册 + 全部")
        check(h.page.locator("#startBtn").is_enabled(), "1792 题时开始按钮应可用")
        h.screenshot("e2e-setup-1920.png")

        h.page.select_option("#bookSelect", "h7x")
        eq(h.scope(), {"book": "h7x", "unit": "all", "lesson": "all"}, "选七下")
        eq(h.txt("#rangeCount"), "当前范围共 294 题", "七下题数")
        eq(h.page.locator("#unitSelect option").count(), 4, "七下应从全部 + 3 单元")
        h.page.select_option("#unitSelect", "h7x/U3")
        eq(h.scope(), {"book": "h7x", "unit": "h7x/U3", "lesson": "all"}, "选第三单元")
        eq(h.txt("#rangeCount"), "当前范围共 98 题", "七下第三单元题数")
        h.page.select_option("#lessonSelect", "h7x/U3/18")
        eq(h.scope(), {"book": "h7x", "unit": "h7x/U3", "lesson": "h7x/U3/18"}, "选第 18 课")
        eq(h.txt("#rangeCount"), "当前范围共 14 题", "第 18 课题数")

        # 选“全部篇目”只清本级；选“全部六册”清空下册
        h.page.select_option("#lessonSelect", "all")
        eq(h.scope(), {"book": "h7x", "unit": "h7x/U3", "lesson": "all"}, "篇目恢复全部")
        h.page.select_option("#bookSelect", "all")
        eq(h.scope(), {"book": "all", "unit": "all", "lesson": "all"}, "册恢复全部")
        eq(h.txt("#rangeCount"), "当前范围共 1792 题", "恢复全部题数")

        # 从“全部”直接选某单元的选项：上级自动回填
        h.page.select_option("#unitSelect", "h7x/U3")
        eq(h.scope(), {"book": "h7x", "unit": "h7x/U3", "lesson": "all"}, "直接选单元应回填册")
        eq(h.page.locator("#bookSelect").input_value(), "h7x", "册下拉应回填七下")
        eq(h.txt("#rangeCount"), "当前范围共 98 题", "回填后的题数")
        h.page.select_option("#bookSelect", "all")

        # 全屏入口：能进入就退出，不能进入必须给出 toast，不得报错
        h.page.click("#setupFullscreenBtn")
        h.page.wait_for_timeout(350)
        fs = h.page.evaluate("() => !!document.fullscreenElement")
        check(fs or h.visible("#toast"), "全屏失败时要给出提示")
        h.page.evaluate("() => document.fullscreenElement ? document.exitFullscreen() : null")
        h.page.wait_for_timeout(150)
        h.assert_clean()
        print("  setup: 1792 题、6 册、范围联动与全屏入口正常")
    finally:
        h.close()


# ---------------------------------------------------------------------------
# 2. 双人选档、作答锁定、揭晓、交锋、扣血、冷却
# ---------------------------------------------------------------------------


def test_dual_answer_cycle(browser):
    h = GamePage(browser)
    try:
        eq(h.st()["phase"], "setup", "初始 setup")
        page = h.page
        page.click("#startBtn")
        eq(h.st()["phase"], "countdown", "开始后倒数")
        eq(h.st()["match"]["startedAt"], None, "倒数期间 4:00 尚未起算")
        check(h.visible("#countdownOverlay"), "倒数遮罩应显示")
        eq(h.txt("#countdownNumber"), "3", "倒数首数字")
        h.advance(2399)
        eq(h.st()["phase"], "countdown", "2.399 秒仍在倒数")
        h.advance(1)
        s = h.st()
        eq(s["phase"], "tierSelect", "2.4 秒进入选档")
        eq(s["roundNo"], 1, "第 1 题")
        eq(s["wall"], {"red": 40, "blue": 40}, "初始墙血")
        eq(s["match"]["remainingMs"], 240000, "4:00 从倒数结束起算")

        r = s["round"]
        eq(sorted(r["options"]["red"]), sorted(r["options"]["blue"]), "双方选项文本集合相同")
        check(r["correctPosition"]["red"] != r["correctPosition"]["blue"], "双方正确位置应不同")
        eq(r["options"]["red"][r["correctPosition"]["red"]], r["q"]["options"][0], "红方正确位置对应正确项")
        eq(r["options"]["blue"][r["correctPosition"]["blue"]], r["q"]["options"][0], "蓝方正确位置对应正确项")
        eq(h.txt("#redQuestionStem"), r["q"]["stem"], "红方题面文本")
        eq(h.txt("#blueQuestionStem"), r["q"]["stem"], "蓝方题面文本")
        eq(page.locator(".question-card").count(), 2, "两侧各有一张独立题面卡")
        eq(h.txt("#redQuestionNo"), "1", "红方题号")
        eq(h.txt("#blueQuestionNo"), "1", "蓝方题号")
        check("红方题面" in h.txt("#redQuestionCard"), "红方题面卡标明所属方")
        check("蓝方题面" in h.txt("#blueQuestionCard"), "蓝方题面卡标明所属方")
        for side in SIDES:
            dom_opts = page.locator(f'.opt-btn[data-side="{side}"] .opt-text').all_inner_texts()
            eq(dom_opts, r["options"][side], f"{side} DOM 选项与引擎一致")
        eq(page.locator(".opt-mark:not([hidden])").count(), 0, "揭晓前不能出现对错标记")
        eq(page.locator(".opt-btn.is-correct").count(), 0, "揭晓前无正确高亮")
        eq(h.stage()["shipsVisible"], {"red": False, "blue": False}, "选档阶段 3D 舞台不摆出任何战船")
        h.screenshot("e2e-tier-1920.png")

        # 红方先选档：未公开，蓝方仍可选
        h.tier("red", "raid")
        s = h.st()
        eq(s["phase"], "tierSelect", "红方单独选档后仍等蓝方")
        eq(s["sides"]["red"]["tier"], "raid", "红方记录奇袭")
        check(s["sides"]["red"]["tierChosen"], "红方已选档")
        check(not s["sides"]["blue"]["tierChosen"], "蓝方未选档")
        check(not h.visible("#redTierPill"), "先选不公开档位")
        eq(page.locator(".tier-btn.is-selected").count(), 0, "先选不高亮档位")
        h.page.wait_for_timeout(30)

        # 蓝方再选：立即既公开档位，又开始作答
        h.tier("blue", "assault")
        s = h.st()
        eq(s["phase"], "answer", "双方都选档立即开始作答")
        eq(s["sides"]["red"]["tier"], "raid", "红奇袭")
        eq(s["sides"]["blue"]["tier"], "assault", "蓝强攻")
        check(not s["sides"]["red"]["tierWasAuto"] and not s["sides"]["blue"]["tierWasAuto"], "手动选择不标自动")
        check(h.visible("#redTierPill") and h.visible("#blueTierPill"), "作答阶段双方档位公开")
        eq(h.txt("#redTierPill"), "奇袭 · 9 秒", "红方公开档位")
        eq(h.txt("#blueTierPill"), "强攻 · 14 秒", "蓝方公开档位")
        eq(page.locator('.tier-btn[data-side="red"][data-tier="raid"]').get_attribute("aria-pressed"), "true", "公开后档位 aria-pressed 为真")
        eq(page.locator('.opt-btn[aria-disabled="false"]').count(), 8, "作答阶段选项 aria-disabled 为假")
        eq(page.locator(".opt-btn.is-answerable").count(), 8, "双方 4 个选项都可作答")
        eq(h.stage()["shipsVisible"], {"red": False, "blue": False}, "作答阶段尚未答对，3D 舞台不应放船")
        eq(h.txt("#redTimer"), "9.0", "红方 9 秒档倒计时")
        eq(h.txt("#blueTimer"), "14.0", "蓝方 14 秒档倒计时")
        eq(h.txt("#redStatus"), "作答中", "红方作答中状态")
        eq(h.txt("#blueStatus"), "作答中", "蓝方作答中状态")
        h.screenshot("e2e-answer-1920.png")

        # 红方答错：立即锁定，不揭晓、不告诉对方
        pos = s["round"]["correctPosition"]
        red_wrong = (pos["red"] + 1) % 4
        h.option("red", red_wrong)
        s = h.st()
        eq(s["phase"], "answer", "红方已答完，等蓝方")
        check(s["sides"]["red"]["submitted"], "红方已作答")
        check(not s["sides"]["blue"]["submitted"], "蓝方未作答")
        eq(h.txt("#redStatus"), "已作答 · 等对方", "红方显示已作答")
        eq(h.txt("#blueStatus"), "作答中", "蓝方继续作答")
        eq(page.locator(".opt-btn.is-submitted").count(), 1, "已答方应恰好有一个已选高亮")
        submitted = page.locator(".opt-btn.is-submitted")
        eq(submitted.get_attribute("data-side"), "red", "已选高亮属于红方")
        eq(submitted.get_attribute("data-pos"), str(red_wrong), "已选高亮对应红方所选位置")
        eq(submitted.get_attribute("aria-pressed"), "true", "已选按钮 aria-pressed 为真")
        eq(submitted.locator(".opt-mark").inner_text(), "已选 " + "ABCD"[red_wrong], "已选标记写明选项字母")
        eq(page.locator(".opt-btn.is-wrong").count(), 0, "对方作答前不提前标红对错")
        eq(page.locator(".opt-btn.is-correct").count(), 0, "对方作答前不提前标绿答案")
        eq(page.locator('.opt-btn[data-side="red"][aria-disabled="true"]').count(), 4, "红方作答后选项 aria 禁用")
        eq(page.locator('.opt-btn[data-side="blue"][aria-disabled="false"]').count(), 4, "蓝方选项仍可用")
        frozen_red = s["sides"]["red"]["answerRemainingMs"]
        h.advance(1000)
        s = h.st()
        eq(s["phase"], "answer", "蓝方还在作答")
        eq(s["sides"]["red"]["answerRemainingMs"], frozen_red, "红方作答后倒计时冻结")
        eq(h.txt("#redTimer"), "9.0", "红方冻结在 9.0")
        eq(h.txt("#blueTimer"), "13.0", "蓝方 14 秒档减到 13.0")
        check(not h.visible("#redAnswerReveal") and not h.visible("#blueAnswerReveal"), "双方未都结束不揭晓")
        eq(
            page.locator(".opt-mark:not([hidden])").all_inner_texts(),
            ["已选 " + "ABCD"[red_wrong]],
            "等待期间只显示红方已选哪个字母，不泄露对错",
        )
        eq(page.locator(".opt-btn.is-correct").count(), 0, "提前不得露出正确项")

        # 蓝方答对：双方都结束，立即揭晓
        h.option("blue", pos["blue"])
        s = h.st()
        eq(s["phase"], "reveal", "双方都作答后进入揭晓")
        eq(s["sides"]["red"]["correct"], False, "红方答错")
        eq(s["sides"]["blue"]["correct"], True, "蓝方答对")
        check(s["sides"]["red"]["submitted"] and s["sides"]["blue"]["submitted"], "双方均已提交")
        check(h.visible("#redAnswerReveal") and h.visible("#blueAnswerReveal"), "揭晓应同时显示在两侧题面")
        eq(h.txt("#redAnswerCorrectText"), r["q"]["options"][0], "红方揭晓正确答案文本")
        eq(h.txt("#blueAnswerCorrectText"), r["q"]["options"][0], "蓝方揭晓正确答案文本")
        for side in SIDES:
            detail = h.txt(f"#{side}AnswerDetail")
            check(detail.startswith("出自" + r["source"]), f"{side} 揭晓出处不对：{detail}")
            check("考点：" + r["q"]["point"] in detail, f"{side} 揭晓应含考点")
            check("旧版课题：" + r["q"]["oldTitle"] in detail, f"{side} 揭晓应含旧版课题")
        eq(h.txt("#redStatus"), "答错", "红方答错状态")
        eq(h.txt("#blueStatus"), "答对", "蓝方答对状态")
        eq(page.locator(".opt-btn.is-submitted").count(), 0, "揭晓后不再显示待判定的已选高亮")
        eq(page.locator(".opt-btn.is-correct").count(), 2, "两侧各标一个正确答案")
        eq(page.locator(".opt-btn.is-wrong").count(), 1, "仅红方错选标红")
        eq(page.locator(".opt-btn.is-wrong").get_attribute("data-side"), "red", "错选属于红方")
        eq(page.locator(".opt-btn.is-wrong").get_attribute("data-pos"), str(red_wrong), "红方错选位置")
        marks = page.evaluate("Array.from(document.querySelectorAll('.opt-mark')).filter(n => !n.hidden).map(n => n.textContent)")
        eq(marks.count("✓ 正确答案"), 2, "正确标记数量")
        eq(marks.count("✗ 答错"), 1, "答错标记数量")
        eq(h.stage()["shipsVisible"], {"red": False, "blue": True}, "揭晓后只有答对的蓝方开始亮相战船")
        h.screenshot("e2e-reveal-1920.png")

        # 揭晓 2 秒后进入交锋：只有蓝方强攻快帆船（单方答对）
        h.advance(2000)
        s = h.st()
        eq(s["phase"], "battle", "揭晓 2 秒后交锋")
        mt = h.stage()
        eq(mt["shipsVisible"], {"red": False, "blue": True}, "3D 只显示答对一方的战船")
        eq(mt["shipsTier"]["blue"], "assault", "蓝方 3D 战船为强攻快帆船")
        check("蓝方强攻" in h.txt("#battleHint") and "快帆船" in h.txt("#battleHint"), "船线提示应说明蓝方快帆船")
        eq(h.txt("#blueShipTagName"), "快帆船", "3D 舰铭牌显示快帆船")
        eq(h.txt("#blueShipTagHp"), "20/20", "3D 舰铭牌显示快帆船初始耐久")
        h.advance(1200)
        s = h.st()
        eq(s["phase"], "battle", "交锋中")
        eq(s["wall"], {"red": 40, "blue": 40}, "交锋未结束前引擎不提前扣墙")
        eq(h.txt("#redWallNumber"), "33", "船临要塞时顶栏预告扣 7 耐久")
        eq(h.txt("#blueWallNumber"), "40", "蓝墙不变")
        check(h.stage()["hitnums"] >= 1, "命中后 3D 舞台应有飘字")
        h.screenshot("e2e-battle-1920.png")

        h.advance(800)
        s = h.st()
        eq(s["phase"], "tierSelect", "交锋结束进入下一题选档")
        eq(s["roundNo"], 2, "进入第 2 题")
        eq(s["wall"], {"red": 33, "blue": 40}, "强攻 7 攻打红墙：33 / 40")
        eq(h.txt("#redWallNumber"), "33", "HUD 红方要塞 33")
        eq(h.txt("#blueWallNumber"), "40", "HUD 蓝方要塞 40")
        eq(s["stats"]["red"], {"correct": 0, "wrong": 1, "timeout": 0}, "红方统计")
        eq(s["stats"]["blue"], {"correct": 1, "wrong": 0, "timeout": 0}, "蓝方统计")
        check(not h.stage()["tagVisible"], "新回合收起 3D 舰铭牌")
        eq(h.stage()["shipsVisible"], {"red": False, "blue": False}, "下一题选档前重新隐藏全部战船")

        # 第 2 题：红方因为上一题答错，作答前 3 秒冷却；选档不受影响
        h.tier("red", "steady")
        h.tier("blue", "steady")
        s = h.st()
        eq(s["phase"], "answer", "第 2 题进入作答")
        check(s["sides"]["red"]["cooldownRemainingMs"] == 3000, "红方冷却 3 秒")
        eq(s["sides"]["blue"]["cooldownRemainingMs"], 0, "蓝方无冷却")
        check(s["sides"]["red"]["cooldownRemainingMs"] > 0 and not s["sides"]["red"]["canAnswer"], "红方冷却中不能作答")
        check(s["sides"]["blue"]["canAnswer"], "蓝方可正常作答")
        eq(page.locator(".opt-btn.is-cooling").count(), 4, "红方四个选项都处于冷却")
        eq(page.locator('.opt-btn[data-side="red"].is-answerable').count(), 0, "红方没有可点选项")
        eq(page.locator('.opt-btn[data-side="blue"].is-answerable').count(), 4, "蓝方四个选项可点")
        check(h.visible("#redCooldown"), "红方冷却徽标可见")
        check("冷却 3.0 秒" in h.txt("#redCooldown"), "红方冷却徽标文案 3.0 秒")
        check(not h.visible("#blueCooldown"), "蓝方无冷却徽标")
        h.screenshot("e2e-cooldown-1920.png")

        h.advance(1000)
        s = h.st()
        check(0 < s["sides"]["red"]["cooldownRemainingMs"] <= 2000, "1 秒后红方仍在冷却")
        check("冷却 2.0 秒" in h.txt("#redCooldown"), "冷却徽标更新到 2.0 秒")
        h.option("red", 0)
        s = h.st()
        check(not s["sides"]["red"]["submitted"], "冷却期间点击选项无效")
        check(s["sides"]["blue"]["canAnswer"], "冷却期间蓝方不受影响")
        h.advance(2000)
        s = h.st()
        eq(s["sides"]["red"]["cooldownRemainingMs"], 0, "冷却 3 秒后结束")
        check(s["sides"]["red"]["canAnswer"], "冷却结束后红方可作答")
        eq(page.locator(".opt-btn.is-cooling").count(), 0, "冷却标识消失")
        check(not h.visible("#redCooldown"), "冷却徽标消失")
        eq(page.locator(".opt-btn.is-answerable").count(), 8, "双方 4 选项均可作答")
        eq(s["sides"]["blue"]["answerRemainingMs"], 17000, "冷却不会延长蓝方倒计时")
        eq(h.txt("#redTimer"), "17.0", "冷却已过 3 秒，红方倒计时 17.0")

        h.assert_clean()
        print("  cycle: 选档→作答锁定→揭晓→单方出兵→扣血→冷却，全部通过")
    finally:
        h.close()


# ---------------------------------------------------------------------------
# 3. 无选档倒计时（不会自动稳守）+ 超时 + 双冷却
# ---------------------------------------------------------------------------


def test_no_tier_timer_and_timeout(browser):
    h = GamePage(browser)
    try:
        h.to_tier_select()
        s = h.st()
        eq(s["phase"], "tierSelect", "进入选档")
        eq(h.txt("#redTimer"), "—", "选档阶段不显示倒计时")
        eq(h.txt("#blueTimer"), "—", "选档阶段不显示倒计时")
        eq(h.txt("#redStatus"), "请选档", "红方等待选档")
        eq(h.txt("#blueStatus"), "请选档", "蓝方等待选档")
        eq(h.stage()["shipsVisible"], {"red": False, "blue": False}, "选档阶段不摆出战船")

        h.tier("red", "assault")
        s = h.st()
        eq(s["phase"], "tierSelect", "只有红方选档，仍在等蓝方")
        eq(h.txt("#redStatus"), "已选档 · 等对方", "红方已选档 · 等对方")
        eq(h.txt("#blueStatus"), "请选档", "蓝方仍待选")
        eq(h.txt("#redTimer"), "—", "选完一方仍无倒计时")
        h.advance(60000)
        s = h.st()
        eq(s["phase"], "tierSelect", "等待 60 秒也不会自动稳守")
        eq(s["sides"]["blue"]["tierChosen"], False, "蓝方未被自动选档")
        eq(s["sides"]["blue"]["tierWasAuto"], False, "没有自动选档标记")
        eq(s["sides"]["red"]["tier"], "assault", "红方保持强攻")

        h.tier("blue", "steady")
        s = h.st()
        eq(s["phase"], "answer", "双方手动选完后立刻开始作答")
        eq(s["sides"]["red"]["tierWasAuto"], False, "红方手动选档")
        eq(s["sides"]["blue"]["tierWasAuto"], False, "蓝方手动选档")
        eq(h.txt("#redTierPill"), "强攻 · 14 秒", "双方选完后公开红方档位")
        eq(h.txt("#blueTierPill"), "稳守 · 20 秒", "双方选完后公开蓝方档位")
        eq(h.txt("#redTimer"), "14.0", "红强攻倒计时")
        eq(h.txt("#blueTimer"), "20.0", "蓝稳守倒计时")

        h.advance(14000)
        s = h.st()
        eq(s["phase"], "answer", "红方超时后仍等蓝方")
        eq(s["sides"]["red"]["timedOut"], True, "红方超时")
        check(s["sides"]["blue"]["canAnswer"], "蓝方还剩 6 秒可答")
        eq(h.txt("#redStatus"), "超时", "红方显示超时")
        eq(h.txt("#blueStatus"), "作答中", "蓝方状态仍是作答中")
        eq(h.txt("#blueTimer"), "6.0", "蓝方剩余 6.0")
        h.advance(5999)
        s = h.st()
        eq(s["phase"], "answer", "2.999 秒后蓝方仍未超时")
        eq(h.txt("#blueTimer"), "0.1", "蓝方倒计时 0.1")
        h.advance(1)
        s = h.st()
        eq(s["phase"], "reveal", "蓝方超时后双方都结束，进入揭晓")
        eq(s["sides"]["blue"]["timedOut"], True, "蓝方超时")
        eq(h.txt("#redStatus"), "超时", "揭晓时红方超时")
        eq(h.txt("#blueStatus"), "超时", "揭晓时蓝方超时")
        eq(h.stage()["shipsVisible"], {"red": False, "blue": False}, "双方超时不出战船")

        h.advance(2000)
        s = h.st()
        eq(s["phase"], "tierSelect", "无人答对跳过交锋，进入下一题")
        eq(s["roundNo"], 2, "进入第 2 题")
        eq(s["wall"], {"red": 40, "blue": 40}, "无船不扣要塞耐久")
        eq(s["stats"]["red"], {"correct": 0, "wrong": 0, "timeout": 1}, "红方超时统计")
        eq(s["stats"]["blue"], {"correct": 0, "wrong": 0, "timeout": 1}, "蓝方超时统计")
        check(not h.stage()["tagVisible"], "双方超时没有交战演出")

        # 第 2 题：两人都因超时而冷却 3 秒
        h.tier("red", "steady")
        h.tier("blue", "steady")
        s = h.st()
        eq(s["phase"], "answer", "第 2 题开始作答")
        eq(s["sides"]["red"]["cooldownRemainingMs"], 3000, "红方冷却 3 秒")
        eq(s["sides"]["blue"]["cooldownRemainingMs"], 3000, "蓝方冷却 3 秒")
        check(not s["sides"]["red"]["canAnswer"] and not s["sides"]["blue"]["canAnswer"], "两人都被冷却")
        eq(h.page.locator(".opt-btn.is-cooling").count(), 8, "八按钮全冷却")
        check(h.visible("#redCooldown") and h.visible("#blueCooldown"), "双边冷却徽标均可见")
        h.advance(1000)
        h.option("red", 0)
        h.option("blue", 0)
        s = h.st()
        check(not s["sides"]["red"]["submitted"] and not s["sides"]["blue"]["submitted"], "冷却中双方点击都无效")
        h.advance(2000)
        s = h.st()
        check(s["sides"]["red"]["canAnswer"] and s["sides"]["blue"]["canAnswer"], "3 秒后双方都解锁")
        eq(h.page.locator(".opt-btn.is-cooling").count(), 0, "八按钮冷却解除")
        eq(s["sides"]["red"]["answerRemainingMs"], 17000, "冷却不延长作答总时长")
        check(h.visible("#redStatus") and h.txt("#redStatus") == "作答中", "解锁后红方作答中")

        h.assert_clean()
        print("  no-timer: 选档不读秒、久等不稳守、先后超时、双冷却与 3 秒解锁全部通过")
    finally:
        h.close()


# ---------------------------------------------------------------------------
# 4. 四次奇袭破城 → 结算 → 换范围 → 再来一局 → 退出确认
# ---------------------------------------------------------------------------


def win_by_four_raids(h):
    """红方连续四次奇袭答对；蓝方选奇袭但不答→每次 9 秒超时，红方按 12 攻击破城。"""
    expected_blue = 40
    for round_no in range(1, 5):
        s = h.st()
        eq(s["phase"], "tierSelect", f"破城循环第 {round_no} 轮应处于选档")
        eq(s["roundNo"], round_no, f"破城循环题号 {round_no}")
        h.tier("red", "raid")
        h.tier("blue", "raid")
        s = h.st()
        eq(s["phase"], "answer", f"破城循环第 {round_no} 轮开始作答")
        pos = s["round"]["correctPosition"]["red"]
        h.option("red", pos)
        s = h.st()
        check(s["sides"]["red"]["submitted"], f"破城循环第 {round_no} 轮红方已提交")
        h.advance(13000)
        s = h.st()
        expected_blue -= 12
        if round_no < 4:
            eq(s["phase"], "tierSelect", f"破城循环第 {round_no} 轮后应进入下一题")
            eq(s["wall"], {"red": 40, "blue": expected_blue}, f"第 {round_no} 轮后城墙")
        else:
            eq(s["phase"], "result", "第 4 次破城立即结算")
            eq(s["wall"], {"red": 40, "blue": 0}, "蓝城归零")
            eq(s["result"]["reason"], "breach", "结算原因应为破城")
            eq(s["result"]["winner"], "red", "红方获胜")
            eq(s["result"]["rounds"], 4, "共 4 回合")
    return s


def test_break_result_restart_exit(browser):
    h = GamePage(browser)
    try:
        h.to_tier_select()
        s = win_by_four_raids(h)
        page = h.page
        eq(s["stats"]["red"], {"correct": 4, "wrong": 0, "timeout": 0}, "红方统计 4 对")
        eq(s["stats"]["blue"], {"correct": 0, "wrong": 0, "timeout": 4}, "蓝方统计 4 超时")
        check(h.visible("#resultOverlay"), "结算遮罩显示")
        eq(h.txt("#resultTitle"), "红方胜", "结算标题红方胜")
        eq(page.locator("#resultTitle").get_attribute("data-winner"), "red", "结算标题 data-winner")
        check("率先攻破要塞" in h.txt("#resultReason"), "结算原因显示率先攻破要塞")
        check("红方率先攻破对方要塞" in h.txt("#resultSub"), "结算说明文案")
        for sel, expected in [
            ("#resRedWall", "40"), ("#resBlueWall", "0"),
            ("#resRedCorrect", "4"), ("#resRedWrong", "0"), ("#resRedTimeout", "0"),
            ("#resBlueCorrect", "0"), ("#resBlueWrong", "0"), ("#resBlueTimeout", "4"),
            ("#resRounds", "4"),
        ]:
            eq(h.txt(sel), expected, f"结算数值 {sel}")
        h.screenshot("e2e-result-breach-1920.png")

        # 换范围：回 setup，保留原来的范围（此时是全部六册）
        scope_before = h.scope()
        page.click("#resultChangeBtn")
        eq(h.st()["phase"], "setup", "换范围回 setup")
        check(h.visible("#setupScreen") and not h.visible("#gameScreen"), "回设置页")
        eq(h.scope(), scope_before, "换范围保留原范围")
        eq(h.txt("#rangeCount"), "当前范围共 1792 题", "设置页题数恢复 1792 题")
        eq(page.locator("#bookSelect").input_value(), "all", "设置页下拉保留全部")

        # 收窄到七下第 18 课，再破城一次；再来一局必须同范围
        page.select_option("#bookSelect", "h7x")
        page.select_option("#unitSelect", "h7x/U3")
        page.select_option("#lessonSelect", "h7x/U3/18")
        eq(h.txt("#rangeCount"), "当前范围共 14 题", "新范围 14 题")
        narrow_scope = {"book": "h7x", "unit": "h7x/U3", "lesson": "h7x/U3/18"}
        eq(h.scope(), narrow_scope, "新范围")
        h.to_tier_select()
        win_by_four_raids(h)
        check(h.visible("#resultOverlay"), "第二次破城结算显示")
        h.screenshot("e2e-result-breach-narrow-1920.png")

        # 再来一局（同范围）
        page.click("#resultAgainBtn")
        s = h.st()
        eq(s["phase"], "countdown", "再来一局回到倒数")
        eq(s["wall"], {"red": 40, "blue": 40}, "再来一局要塞耐久重置")
        eq(s["stats"]["red"], {"correct": 0, "wrong": 0, "timeout": 0}, "再来一局统计清零")
        eq(s["stats"]["blue"], {"correct": 0, "wrong": 0, "timeout": 0}, "再来一局蓝方统计清零")
        eq(s["roundNo"], 0, "倒数期间题号归零")
        check(not h.visible("#resultOverlay"), "再来一局隐藏结算")
        eq(h.scope(), narrow_scope, "再来一局保留窄范围")
        h.advance(2400)
        s = h.st()
        eq(s["phase"], "tierSelect", "再来一局进入第 1 题选档")
        eq(s["roundNo"], 1, "题号重新从 1 起")
        eq(h.scope(), narrow_scope, "新对局仍保留范围")
        check(not h.visible("#setupScreen"), "对局中设置页不可见")
        check(s["round"]["q"]["bookKey"] == "h7x" and s["round"]["q"]["lessonNo"] == "18", "新对局抽题来自七下第 18 课")

        # 对局中退出：先弹确认，取消保持原阶段，确认回设置并保留范围
        page.click("#exitBtn")
        check(h.visible("#exitConfirm"), "退出按钮弹出确认")
        eq(h.st()["phase"], "tierSelect", "退出确认不改变引擎阶段")
        check(h.visible("#gameScreen"), "取消前仍在游戏页")
        page.click("#cancelExitBtn")
        check(not h.visible("#exitConfirm"), "取消退出关闭确认")
        eq(h.st()["phase"], "tierSelect", "取消退出仍在原阶段")
        page.click("#exitBtn")
        check(h.visible("#exitConfirm"), "再次打开退出确认")
        page.click("#confirmExitBtn")
        eq(h.st()["phase"], "setup", "确认退出回 setup")
        check(h.visible("#setupScreen") and not h.visible("#gameScreen"), "回到设置页")
        eq(h.scope(), narrow_scope, "确认退出保留范围")
        eq(page.locator("#bookSelect").input_value(), "h7x", "退出后册下拉保留七下")
        eq(page.locator("#lessonSelect").input_value(), "h7x/U3/18", "退出后篇目下拉保留第 18 课")
        eq(h.txt("#rangeCount"), "当前范围共 14 题", "退出后设置页题数 14")

        h.assert_clean()
        print("  result: 4 次奇袭破城、结算、换范围、再来一局、退出确认全部通过")
    finally:
        h.close()


# ---------------------------------------------------------------------------
# 5. 4:00 时间到（UI 层）
# ---------------------------------------------------------------------------


def test_time_up_ui(browser):
    h = GamePage(browser)
    try:
        h.to_tier_select()
        h.tier("red", "steady")
        h.tier("blue", "steady")
        s = h.st()
        eq(s["phase"], "answer", "选档后进入作答")
        # 双方不答：20 秒作答超时 → 2 秒揭晓 → 第 2 题选档。
        # 现在没有选档倒计时，会一直停在选档，直到 4:00 硬截止。
        h.advance(20000)
        s = h.st()
        eq(s["phase"], "reveal", "20 秒后双方超时并揭晓")
        h.advance(2000)
        s = h.st()
        eq(s["phase"], "tierSelect", "第 1 题无兵结束后进入第 2 题选档")
        eq(s["roundNo"], 2, "第 2 题尚未选档")
        eq(s["wall"], {"red": 40, "blue": 40}, "无人答对不减要塞耐久")
        h.advance(100000)
        s = h.st()
        eq(s["phase"], "tierSelect", "选档阶段没有倒计时，等待 100 秒也不会自动开局")
        eq(s["match"]["remainingMs"], 118000, "等待 100 秒后仍剩 118 秒")
        eq(s["sides"]["red"]["tierChosen"], False, "无人选档")
        h.advance(118000)
        s = h.st()
        eq(s["phase"], "result", "4:00 到点时直接按剩余要塞结算")
        eq(s["result"]["reason"], "time", "结算原因时间到")
        eq(s["result"]["winner"], "draw", "双方未答对、墙血相同→平局")
        eq(s["result"]["wall"], {"red": 40, "blue": 40}, "无人答对时要塞耐久不变")
        eq(s["match"]["remainingMs"], 0, "剩余时间归零")
        eq(h.txt("#gameClock"), "00:00", "HUD 时钟 00:00")
        check(h.visible("#resultOverlay"), "时间到结算遮罩显示")
        eq(h.txt("#resultTitle"), "平局", "平局标题")
        check("时间到" in h.txt("#resultReason"), "结算原因说明时间到")
        check("要塞耐久相同" in h.txt("#resultSub"), "平局说明双方要塞耐久相同")
        eq(h.txt("#resRounds"), "2", "超时后停在第 2 题选档，到点时回合数为 2")
        eq(h.txt("#resRedTimeout"), "1", "红方超时 1 次")
        eq(h.txt("#resBlueTimeout"), "1", "蓝方超时 1 次")
        h.screenshot("e2e-result-time-1920.png")

        # 时间到结算后“再来一局”能完整重开
        h.page.click("#resultAgainBtn")
        eq(h.st()["phase"], "countdown", "平局后也能再来一局")
        eq(h.st()["match"]["remainingMs"], 240000, "重开后 4:00 重新计时")

        h.assert_clean()
        print("  time: 4:00 硬截止收完当前回合→时间到结算→平局，通过")
    finally:
        h.close()


# ---------------------------------------------------------------------------
# 6. 两种分辨率的布局 + 47 字长题 + 全阶段截图
# ---------------------------------------------------------------------------


LAYOUT_JS = """() => {
  const rect = (el) => {
    const b = el.getBoundingClientRect();
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
  };
  const qs = (sel) => Array.from(document.querySelectorAll(sel));
  const sideOf = (el) => (el.closest('#redPanel') ? 'red' : 'blue');
  const opts = qs('.opt-btn').map(el => ({ side: el.dataset.side, pos: el.dataset.pos, ...rect(el), overflowH: el.scrollHeight - el.clientHeight, overflowW: el.scrollWidth - el.clientWidth }));
  const tiers = qs('.tier-btn').map(el => ({ side: el.dataset.side, tier: el.dataset.tier, ...rect(el), visible: !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) }));
  const cards = qs('.question-card').map(el => ({ side: sideOf(el), ...rect(el), overflowH: el.scrollHeight - el.clientHeight, overflowW: el.scrollWidth - el.clientWidth, cardClass: el.className }));
  const stems = qs('.question-stem').map(el => ({ side: sideOf(el), ...rect(el), font: parseFloat(getComputedStyle(el).fontSize), text: el.textContent, overflowH: el.scrollHeight - el.clientHeight, overflowW: el.scrollWidth - el.clientWidth }));
  const panels = {};
  const bars = {};
  for (const side of ['red', 'blue']) {
    panels[side] = rect(document.querySelector('#' + side + 'Panel'));
    bars[side] = rect(document.querySelector('#' + side + 'Panel .player-bar'));
  }
  return {
    vw: innerWidth, vh: innerHeight,
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
    hud: rect(document.querySelector('.hud')),
    stage: rect(document.querySelector('.stage-shell')),
    answerArea: rect(document.querySelector('.answer-area')),
    playGrid: rect(document.querySelector('.play-grid')),
    panels, bars, cards, stems, tiers, opts,
    gameHidden: document.querySelector('#gameScreen').hidden,
  };
}"""


def layout_checks(m, vw, vh, label, phase):
    tol = 1.5
    eq(m["scrollW"] <= vw, True, f"{label}/{phase}: 页面不能横向滚动 {m['scrollW']} > {vw}")
    eq(m["scrollH"] <= vh, True, f"{label}/{phase}: 页面不能纵向滚动 {m['scrollH']} > {vh}")
    eq(m["gameHidden"], False, f"{label}/{phase}: 游戏页应可见")
    check(m["stage"]["top"] >= -tol, f"{label}/{phase}: 3D 舞台超出视口顶部")
    check(m["hud"]["top"] >= m["stage"]["top"] - tol, f"{label}/{phase}: 顶栏超出 3D 舞台")
    check(m["hud"]["bottom"] <= m["stage"]["bottom"] + tol, f"{label}/{phase}: 顶栏超出 3D 舞台底部")
    check(m["playGrid"]["bottom"] <= vh + tol, f"{label}/{phase}: 操作区超出视口")
    eq(len(m["cards"]), 2, f"{label}/{phase}: 应有两个独立题面卡")
    eq(len(m["stems"]), 2, f"{label}/{phase}: 应有两个独立题干")
    check(m["panels"]["blue"]["left"] - m["panels"]["red"]["right"] >= 1, f"{label}/{phase}: 红蓝区之间应有间隙")
    for side in SIDES:
        panel = m["panels"][side]
        card = next(c for c in m["cards"] if c["side"] == side)
        stem = next(s for s in m["stems"] if s["side"] == side)
        bar = m["bars"][side]
        check(panel["top"] >= m["stage"]["bottom"] - tol, f"{label}/{phase}: {side} 操作区与 3D 舞台重叠")
        check(panel["left"] >= -tol and panel["right"] <= vw + tol and panel["bottom"] <= vh + tol,
              f"{label}/{phase}: {side} 面板越出视口 {panel}")
        check(card["left"] >= panel["left"] - tol and card["right"] <= panel["right"] + tol,
              f"{label}/{phase}: {side} 题面卡超出本方面板 {card}")
        check(card["top"] >= panel["top"] - tol, f"{label}/{phase}: {side} 题面卡超出面板顶部")
        check(card["bottom"] <= bar["top"] + tol, f"{label}/{phase}: {side} 题面卡与状态栏重叠")
        check(card["overflowH"] <= 1, f"{label}/{phase}: {side} 题面卡有裁切：{card['overflowH']}px")
        check(card["overflowW"] <= 1, f"{label}/{phase}: {side} 题面卡横向有裁切：{card['overflowW']}px")
        check(stem["overflowH"] <= 1, f"{label}/{phase}: {side} 题干有裁切：{stem['overflowH']}px")
        check(stem["overflowW"] <= 1, f"{label}/{phase}: {side} 题干横向有裁切：{stem['overflowW']}px")
        if vw == 1920:
            check(stem["font"] > 26, f"{label}/{phase}: {side} 1080 下长题干字号应 >26px，实际 {stem['font']}")
    tiers = [t for t in m["tiers"] if t["visible"]]
    if phase != "tierSelect":
        eq(tiers, [], f"{label}/{phase}: 非选档阶段应隐藏档位按钮")
    tiers_for_bounds = tiers if phase == "tierSelect" else []
    for side in SIDES:
        for obj in [o for o in m["opts"] if o["side"] == side] + [t for t in tiers_for_bounds if t["side"] == side]:
            check(obj["left"] >= -tol and obj["top"] >= -tol and obj["right"] <= vw + tol and obj["bottom"] <= vh + tol,
                  f"{label}/{phase}: {side} 按钮超出视口 {obj}")
    min_opt = min(o["height"] for o in m["opts"])
    min_tier = min((t["height"] for t in tiers), default=0.0)
    if vw == 1920:
        check(min_opt >= 110, f"{label}/{phase}: 1080 下选项高度应≥110，实际 {min_opt:.1f}")
        if phase == "tierSelect":
            check(min_tier >= 96, f"{label}/{phase}: 1080 下档位高度应≥96，实际 {min_tier:.1f}")
    else:
        check(min_opt >= 64, f"{label}/{phase}: 768 下选项高度应≥64，实际 {min_opt:.1f}")
    for o in m["opts"]:
        check(o["overflowH"] <= 2, f"{label}/{phase}: 选项文字竖向裁切 {o['side']}#{o['pos']}：{o['overflowH']}px")
        check(o["overflowW"] <= 2, f"{label}/{phase}: 选项文字横向裁切 {o['side']}#{o['pos']}：{o['overflowW']}px")
    return (min_opt, min_tier, min(s["font"] for s in m["stems"]), max(c["height"] for c in m["cards"]))


def test_layout_two_viewports(browser):
    for vw, vh, label in [(1920, 1080, "1080p"), (1366, 768, "768p")]:
        h = GamePage(browser, viewport=(vw, vh))
        try:
            page = h.page
            h.screenshot(f"layout-{label}-setup.png")

            # 把范围锁到包含 47 字最长题干的七下第 18 课；重复开/退直到首题抽中它
            page.select_option("#bookSelect", "h7x")
            page.select_option("#unitSelect", "h7x/U3")
            page.select_option("#lessonSelect", "h7x/U3/18")
            eq(h.txt("#rangeCount"), "当前范围共 14 题", f"{label}: 窄范围 14 题")

            attempts = 0
            while True:
                attempts += 1
                page.click("#startBtn")
                eq(h.st()["phase"], "countdown", f"{label}: 开始倒数")
                h.advance(2400)
                s = h.st()
                eq(s["phase"], "tierSelect", f"{label}: 进入选档")
                if s["round"]["q"]["stem"].startswith(LONG_STEM_PREFIX):
                    break
                check(attempts < 80, f"{label}: 80 次都没抽到 47 字长题，随机抽题可能有问题")
                page.click("#exitBtn")
                page.click("#confirmExitBtn")
                eq(h.st()["phase"], "setup", f"{label}: 退出重开在 setup")
            print(f"  layout {label}: 第 {attempts} 次抽到 47 字长题干")

            m = page.evaluate(LAYOUT_JS)
            eq([len(s["text"]) for s in m["stems"]], [47, 47], f"{label}: 两侧长题各 47 字")
            eq(m["stems"][0]["text"], m["stems"][1]["text"], f"{label}: 两侧题面应为同一题")
            stats = layout_checks(m, vw, vh, label, "tierSelect")
            print(f"  layout {label} tierSelect: stemFont={stats[2]:.1f}px, 最小选项高={stats[0]:.1f}, 最小档位高={stats[1]:.1f}, 题卡高={stats[3]:.1f}")
            h.screenshot(f"layout-{label}-tierSelect.png")

            # 选档→作答：确认长题干在作答中也未裁切
            h.tier("red", "steady")
            h.tier("blue", "steady")
            eq(h.st()["phase"], "answer", f"{label}: 进入作答")
            m = page.evaluate(LAYOUT_JS)
            stats = layout_checks(m, vw, vh, label, "answer")
            print(f"  layout {label} answer: stemFont={stats[2]:.1f}px, 最小选项高={stats[0]:.1f}")
            h.screenshot(f"layout-{label}-answer.png")

            # 双方作答→揭晓（给公共题面加上答案+完整解析，压力最大）
            pos = h.st()["round"]["correctPosition"]
            h.option("red", pos["red"])
            h.option("blue", (pos["blue"] + 1) % 4)
            s = h.st()
            eq(s["phase"], "reveal", f"{label}: 双方作答后揭晓")
            check(h.visible("#redAnswerReveal") and h.visible("#blueAnswerReveal"), f"{label}: 两侧揭晓区可见")
            m = page.evaluate(LAYOUT_JS)
            stats = layout_checks(m, vw, vh, label, "reveal")
            print(f"  layout {label} reveal: stemFont={stats[2]:.1f}px, 最小选项高={stats[0]:.1f}, 题卡高={stats[3]:.1f}, card class={m['cards'][0]['cardClass']}")
            h.screenshot(f"layout-{label}-reveal.png")

            # 交锋阶段：兵线动画中截图，布局仍不能溢出
            h.advance(2000)
            eq(h.st()["phase"], "battle", f"{label}: 进入交锋")
            h.advance(1300)
            check(any(h.stage()["shipsVisible"].values()), f"{label}: 交锋阶段 3D 舞台应有船出征")
            m = page.evaluate(LAYOUT_JS)
            layout_checks(m, vw, vh, label, "battle")
            h.screenshot(f"layout-{label}-battle.png")

            # 走到时间到，截结算图（证明最后两个阶段也适配）
            h.advance(240000)
            for _ in range(8):
                if h.st()["phase"] == "result":
                    break
                h.advance(2000)
            eq(h.st()["phase"], "result", f"{label}: 时间到结算")
            check(h.visible("#resultOverlay"), f"{label}: 结算遮罩显示")
            h.screenshot(f"layout-{label}-result.png")
            # 结算 overlay 必须完全在视口内
            over = page.evaluate("""() => { const el = document.querySelector('#resultOverlay .result-panel') || document.querySelector('#resultOverlay'); const b = el.getBoundingClientRect(); return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight}; }""")
            check(over["l"] >= -1 and over["t"] >= -1 and over["r"] <= over["w"] + 1 and over["b"] <= over["h"] + 1, f"{label}: 结算面板超出视口 {over}")

            h.assert_clean()
            print(f"  layout {label}: 5 个阶段无裁切、无滚动、无越界")
        finally:
            h.close()


# ---------------------------------------------------------------------------
# 7. 正常模式（无 testClock）真实时间流动
# ---------------------------------------------------------------------------


def test_normal_clock(browser):
    h = GamePage(browser, test_clock=False)
    try:
        page = h.page
        eq(page.evaluate("typeof window.__castleDebug"), "undefined", "正常模式不能暴露测试句柄")
        page.click("#startBtn")
        check(h.visible("#countdownOverlay"), "正常模式开始后倒数显示")
        page.wait_for_timeout(2700)
        check(not h.visible("#countdownOverlay"), "2.4 秒后倒数遮罩消失（真实时间）")
        check(page.locator('.tier-btn[data-side="red"][data-tier="steady"]').get_attribute("class").find("is-locked") == -1, "倒数结束后档位可选")
        # 双方选稳守，开始作答后真实时间应让倒计时走动
        h.tier("red", "steady")
        h.tier("blue", "steady")
        eq(h.txt("#redStatus"), "作答中", "正常模式进入作答")
        page.wait_for_timeout(350)
        t1 = h.txt("#redTimer")
        check(t1 not in ("20.0", "—"), f"作答后计时应已流动，实际 {t1}")
        page.wait_for_timeout(800)
        t2 = h.txt("#redTimer")
        check(float(t2) < float(t1), f"等待 0.8 秒后倒计时应减少：{t1} → {t2}")
        check(h.visible("#gameScreen"), "正常模式仍在游戏页")
        h.assert_clean()
        print(f"  normal: 无 testClock 时 2.4 秒倒数真实结束；倒计时真实流动 {t1} → {t2}")
    finally:
        h.close()


# ---------------------------------------------------------------------------
# 8. 双方都答对：两兵同频互击、血条、倒下、幸存者撞城（界面）
# ---------------------------------------------------------------------------


def test_duel_battle_ui(browser):
    h = GamePage(browser)
    try:
        page = h.page
        h.to_tier_select()
        h.tier("red", "assault")
        h.tier("blue", "steady")
        s = h.st()
        eq(s["phase"], "answer", "强攻对稳守进入作答")
        pos = s["round"]["correctPosition"]
        h.option("red", pos["red"])
        h.option("blue", pos["blue"])
        s = h.st()
        eq(s["phase"], "reveal", "两边都答对先揭晓")
        eq(s["stats"]["red"]["correct"], 1, "红方揭晓即记答对")
        eq(s["stats"]["blue"]["correct"], 1, "蓝方揭晓即记答对")

        h.advance(2000)
        s = h.st()
        eq(s["phase"], "battle", "揭晓后进入交锋")
        eq(s["battle"]["mode"], "duel", "双方都答对为 duel")
        eq(s["battle"]["survivor"], "red", "强攻快帆船战胜稳守铁甲船")
        eq(s["battle"]["damage"], {"red": 0, "blue": 7}, "快帆船余血轰蓝方要塞 7")
        mt = h.stage()
        eq(mt["shipsVisible"], {"red": True, "blue": True}, "两船同时登场")
        eq(mt["shipsTier"], {"red": "assault", "blue": "steady"}, "两船按所选档位换型")
        eq(h.txt("#redShipTagName"), "快帆船", "红船铭牌为快帆船")
        eq(h.txt("#blueShipTagName"), "铁甲船", "蓝船铭牌为铁甲船")
        eq(h.txt("#redShipTagHp"), "20/20", "快帆船初始耐久 20")
        eq(h.txt("#blueShipTagHp"), "12/12", "铁甲船初始耐久 12")
        check(mt["tagVisible"], "交锋时 3D 舰铭牌应显示")

        # 500ms：首轮炮弹在双方船之间飞行（不依赖真实计时器）
        h.advance(500)
        eq(h.stage()["projectiles"], 2, "首轮 2 颗 3D 炮弹飞行中")
        h.advance(140)

        # 第 1 拍（650ms）：两船各命中一次
        h.advance(10)
        mt = h.stage()
        eq(mt["tagHp"], {"red": 16, "blue": 5}, "首拍后 3D 舰铭牌耐久 16/5")
        eq(h.txt("#redShipTagHp"), "16/20", "快帆船挨 4 后 16/20")
        eq(h.txt("#blueShipTagHp"), "5/12", "铁甲船挨 7 后 5/12")
        check(mt["hitnums"] >= 2, "首拍后 3D 舞台有伤害飘字")
        h.screenshot("e2e-duel-1920.png")
        h.advance(30)
        mt = h.stage()
        check(mt["flashes"] >= 1 and mt["particles"] >= 1, "首轮齐射命中后 3D 舞台有闪光与火花")
        h.screenshot("e2e-duel-hit-1920.png")

        # 第 2 拍（800ms）：铁甲船归零、标记倒下；快帆船 12/20 存活
        h.advance(120)
        eq(h.stage()["tagHp"], {"red": 12, "blue": 0}, "第 2 拍后 3D 舰铭牌耐久 12/0")
        eq(h.txt("#redShipTagHp"), "12/20", "第 2 拍后快帆船 12/20")
        eq(h.txt("#blueShipTagHp"), "0/12", "第 2 拍后铁甲船 0/12")

        # 冲击时刻（1400ms）：蓝方要塞顶栏预告 40→33，引擎仍未结算
        h.advance(550)
        check(h.stage()["projectiles"] >= 1, "红船轰城炮弹飞行中")
        h.screenshot("e2e-duel-shot-1920.png")
        h.advance(50)
        s = h.st()
        eq(s["phase"], "battle", "冲击时仍在交锋阶段")
        eq(h.txt("#blueWallNumber"), "33", "顶栏预告蓝墙 33")
        eq(h.txt("#redWallNumber"), "40", "红墙不变")
        eq(h.st()["wall"], {"red": 40, "blue": 40}, "交锋结束前引擎墙血不变")
        check(not h.visible("#battleCallout"), "非致命轰击不播报攻破要塞")
        mt = h.stage()
        check(mt["hitnums"] >= 1, "3D 舞台有撞城伤害飘字")
        check(mt["flashes"] >= 1, "3D 舞台有撞城闪光")
        h.screenshot("e2e-duel-impact-1920.png")

        # 2000ms 收尾：扣蓝墙 7，双方都答对，下一题不冷却
        h.advance(600)
        s = h.st()
        eq(s["phase"], "tierSelect", "交锋结束进入第 2 题选档")
        eq(s["roundNo"], 2, "进入第 2 题")
        eq(s["wall"], {"red": 40, "blue": 33}, "骑兵撞城后蓝墙 33")
        eq(s["stats"]["red"], {"correct": 1, "wrong": 0, "timeout": 0}, "红方统计")
        eq(s["stats"]["blue"], {"correct": 1, "wrong": 0, "timeout": 0}, "蓝方统计")
        check(not h.stage()["tagVisible"], "新回合收起 3D 舰铭牌")
        h.tier("red", "steady")
        h.tier("blue", "steady")
        s = h.st()
        eq(s["sides"]["red"]["cooldownRemainingMs"], 0, "答对不应触发下一题冷却（红）")
        eq(s["sides"]["blue"]["cooldownRemainingMs"], 0, "答对不应触发下一题冷却（蓝）")
        h.assert_clean()
        print("  duel: 3D 两船互射→耐久 20→16→12 / 12→5→0→轰要塞 -7，炮弹、受击、统计与无冷却正确")
    finally:
        h.close()


def test_reduced_motion_ui(browser):
    """减少动态效果时，3D 交锋仍按引擎时钟结束，耐久信息仍正确更新。"""
    h = GamePage(browser, reduced=True)
    try:
        page = h.page
        check(
            page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"),
            "reduced-motion 模拟应生效",
        )
        check(h.stage()["ready"], "减少动态效果时 3D 舞台仍应就绪")

        h.to_tier_select()
        h.tier("red", "assault")
        h.tier("blue", "steady")
        s = h.st()
        pos = s["round"]["correctPosition"]
        h.option("red", pos["red"])
        h.option("blue", pos["blue"])
        h.advance(2000)
        eq(h.st()["phase"], "battle", "减少动态效果时仍进入交锋")
        h.advance(650)
        eq(h.stage()["tagHp"], {"red": 16, "blue": 5}, "减少动态效果时首拍耐久仍更新")
        eq(h.txt("#redShipTagHp"), "16/20", "减少动态效果时红船耐久可读")
        eq(h.txt("#blueShipTagHp"), "5/12", "减少动态效果时蓝船耐久可读")
        h.advance(150)
        eq(h.stage()["tagHp"], {"red": 12, "blue": 0}, "减少动态效果时归零耐久可读")
        h.advance(1200)
        s = h.st()
        eq(s["phase"], "tierSelect", "减少动态效果时 2 秒交锋仍按时结束")
        eq(s["wall"], {"red": 40, "blue": 33}, "减少动态效果时幸存船仍扣蓝方 7 点要塞耐久")
        h.assert_clean()
        print("  reduced-motion: 3D 舞台仍按 2 秒交锋结束并更新耐久 40→33")
    finally:
        h.close()


def main():
    tests = [
        ("setup_scope", test_setup_and_scope),
        ("dual_answer_cycle", test_dual_answer_cycle),
        ("no_tier_timer_timeout", test_no_tier_timer_and_timeout),
        ("break_result_restart_exit", test_break_result_restart_exit),
        ("time_up_ui", test_time_up_ui),
        ("layout_two_viewports", test_layout_two_viewports),
        ("normal_clock", test_normal_clock),
        ("duel_battle_ui", test_duel_battle_ui),
        ("reduced_motion_ui", test_reduced_motion_ui),
    ]
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=WEBGL_ARGS)
        for name, fn in tests:
            print(f"\n=== {name} ===", flush=True)
            try:
                fn(browser)
                print(f"[PASS] {name}", flush=True)
            except Exception as exc:  # noqa: BLE001
                failures.append((name, exc))
                print(f"[FAIL] {name}: {exc}", flush=True)
                traceback.print_exc()
        browser.close()
    print("\n=== SUMMARY ===")
    print(f"passed {len(tests) - len(failures)} / {len(tests)}")
    for name, exc in failures:
        print(f"FAILED {name}: {exc}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
