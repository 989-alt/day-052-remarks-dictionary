import json
import sys
from playwright.sync_api import sync_playwright

BASE_URL = "http://127.0.0.1:8080"


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(permissions=["clipboard-read", "clipboard-write"])
        page = context.new_page()
        page.add_init_script("window.localStorage.clear()")
        page.goto(BASE_URL)
        page.wait_for_load_state("networkidle")

        failures = []

        def check(name, condition):
            if condition:
                print(f"PASS: {name}")
            else:
                print(f"FAIL: {name}")
                failures.append(name)

        # 시나리오 1: 과목 탭 전환 후 카드 수 확인
        page.get_by_test_id("tab-science").click()
        cards = page.locator('[data-testid^="phrase-card-"]')
        check("과학 탭 전환 시 카드가 12개 표시됨(4수준 x 3문구)", cards.count() == 12)

        # 시나리오 2: 검색으로 좁히기
        page.get_by_test_id("search-input").fill("실험")
        page.wait_for_timeout(150)
        filtered_count = page.locator('[data-testid^="phrase-card-"]').count()
        check("검색어 '실험' 입력 시 결과가 줄어듦", 0 < filtered_count < 12)
        page.get_by_test_id("search-input").fill("")
        page.wait_for_timeout(150)

        # 시나리오 3: 즐겨찾기 후 즐겨찾기 탭에서 확인, 새 페이지에서 영속성 확인
        first_card = page.locator('[data-testid^="phrase-card-"]').first
        card_testid = first_card.get_attribute("data-testid")
        phrase_id = card_testid.replace("phrase-card-", "")
        page.get_by_test_id(f"fav-btn-{phrase_id}").click()
        page.get_by_test_id("tab-favorites").click()
        fav_card = page.get_by_test_id(f"phrase-card-{phrase_id}")
        check("즐겨찾기 탭에 방금 즐겨찾기한 카드가 보임", fav_card.is_visible())

        new_page = context.new_page()
        new_page.goto(BASE_URL)
        new_page.wait_for_load_state("networkidle")
        state = new_page.evaluate("window.__getState()")
        check("새 페이지에서도 즐겨찾기가 localStorage에 유지됨", phrase_id in state["favorites"])
        new_page.close()

        # 시나리오 4: 나만의 문구 추가 → 해당 과목 탭에서도 보임
        page.get_by_test_id("tab-custom").click()
        page.get_by_test_id("cf-subject").select_option("arts")
        page.get_by_test_id("cf-level").select_option("매우잘함")
        page.get_by_test_id("cf-unit").fill("3단원")
        page.get_by_test_id("cf-text").fill("파이썬 시나리오 테스트 커스텀 문구")
        page.get_by_test_id("cf-submit").click()
        page.wait_for_timeout(150)

        page.get_by_test_id("tab-arts").click()
        page.wait_for_timeout(150)
        arts_cards_text = page.locator('[data-testid^="phrase-card-"]').all_inner_texts()
        check(
            "예체능 탭에서도 방금 추가한 커스텀 문구가 보임",
            any("파이썬 시나리오 테스트 커스텀 문구" in t for t in arts_cards_text),
        )

        # 시나리오 5: 복사 클릭 시 토스트 노출 및 자동 사라짐
        page.get_by_test_id("tab-korean").click()
        page.wait_for_timeout(100)
        first_korean_card = page.locator('[data-testid^="phrase-card-"]').first
        korean_testid = first_korean_card.get_attribute("data-testid")
        korean_id = korean_testid.replace("phrase-card-", "")
        page.get_by_test_id(f"copy-btn-{korean_id}").click()
        toast = page.get_by_test_id("toast")
        check("복사 클릭 시 토스트가 나타남", toast.is_visible())
        check("토스트 문구에 '복사되었습니다' 포함", "복사되었습니다" in toast.inner_text())

        # 시나리오 6: 내보내기 데이터 JSON 유효성
        exported = page.evaluate("window.__exportData()")
        data = json.loads(exported)
        check(
            "내보내기 JSON에 커스텀 문구가 1개 이상 포함됨",
            isinstance(data.get("customPhrases"), list) and len(data["customPhrases"]) >= 1,
        )
        check(
            "내보내기 JSON에 즐겨찾기 목록이 포함됨",
            isinstance(data.get("favorites"), list) and len(data["favorites"]) >= 1,
        )

        browser.close()

        if failures:
            print(f"\n{len(failures)}개 시나리오 실패: {failures}")
            sys.exit(1)
        else:
            print("\n모든 Python 시나리오 통과")


if __name__ == "__main__":
    run()
