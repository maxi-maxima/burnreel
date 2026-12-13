"""Exercise the distributable with generated data. Requires Playwright Chromium."""
import argparse
import json
from pathlib import Path
from time import perf_counter
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser()
args.add_argument('--screenshots', action='store_true')
args.add_argument('--url', default=(root / 'dist' / 'index.html').as_uri())
options = args.parse_args()


def record(i):
    return json.dumps(dict(type='token_usage_record', payload=dict(
        response_id='PRIVATE' + str(i),
        usage=dict(input_tokens=130, cached_input_tokens=50, output_tokens=20))))


def upload(buffer):
    page.locator('#file').set_input_files(dict(
        name='PRIVATE.jsonl', mimeType='application/json', buffer=buffer))


def fits():
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.evaluate("""[...document.querySelectorAll('button:not([hidden])')]
        .every(b => b.scrollWidth <= b.clientWidth + 1)""")


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 1020}, locale='en-US')
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url) if r.url.startswith('http') and
            r.resource_type != 'document' else None)
    page.goto(options.url)
    page.context.set_offline(True)
    expect(page.locator('#source')).to_contain_text('Example')
    expect(page.locator('#findings button')).to_have_count(3)
    fits()
    if options.screenshots:
        page.screenshot(path=root / 'docs' / 'preview.png', full_page=True)
    page.locator('#findings button').nth(1).click()
    page.locator('#bars button[aria-pressed=true]').focus()
    before = page.locator('#number').text_content()
    page.keyboard.press('ArrowRight')
    assert page.locator('#number').text_content() != before
    page.locator('#exclude').click()
    expect(page.locator('#exclude')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#bars .cached')).to_have_count(0)
    page.locator('#help').click()
    expect(page.locator('dialog')).to_be_visible()
    page.keyboard.press('Escape')
    page.locator('#lang').click()
    expect(page.locator('html')).to_have_attribute('lang', 'zh-CN')
    page.emulate_media(color_scheme='dark')
    page.set_viewport_size({'width': 390, 'height': 844})
    expect(page.locator('#bars button')).to_have_count(10)
    fits()
    if options.screenshots:
        page.screenshot(path=root / '.superpowers' / 'mobile.png', full_page=True)
    for width in (320, 768, 1024):
        page.set_viewport_size({'width': width, 'height': 844})
        # The media query handler redraws the selected page on the next frame.
        expect(page.locator('#bars button')).to_have_count({320: 10, 768: 22, 1024: 36}[width])
        fits()
    page.locator('#lang').click()
    page.set_viewport_size({'width': 320, 'height': 800})
    expect(page.locator('#bars button')).to_have_count(10)
    fits()
    # Simulate dropping a file. Neither the filename nor contents may reach the document.
    page.evaluate("""s => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([s], 'PRIVATE.jsonl'));
        document.dispatchEvent(new DragEvent('drop', {dataTransfer}));
    }""", 'PRIVATE\n' + record(0) + '\n' + record(1))
    expect(page.locator('#total')).to_have_text('300')
    expect(page.locator('#warnings')).to_contain_text('Invalid')
    assert 'PRIVATE' not in page.content()
    with page.expect_download() as d:
        page.locator('#export').click()
    report = d.value.path().read_text(encoding='utf-8')
    assert '300 tokens' in report and 'PRIVATE' not in report and 'line 2' in report
    def snapshot(n, output=1, cached=0, repeat=False):
        total = dict(input_tokens=n, output_tokens=output, cached_input_tokens=cached)
        return json.dumps(dict(type='event_msg', payload=dict(type='token_count',
            info=dict(total_token_usage=total, last_token_usage=total if repeat else None))))
    upload(('\n'.join([snapshot(100, 10, 60), snapshot(100, 10, 55, repeat=True),
                       snapshot(130, 13, 70)])).encode())
    expect(page.locator('#total')).to_have_text('143')
    expect(page.locator('#warnings')).to_contain_text('Counter conflicts × 1')
    page.locator('#bars button[aria-pressed=true]').focus()
    page.keyboard.press('ArrowRight')
    expect(page.locator('#location')).to_contain_text('Line 3')
    expect(page.locator('#callTotal')).to_have_text('33 tokens')
    page.locator('#lang').click()
    expect(page.locator('#warnings')).to_contain_text('计数冲突 × 1')
    with page.expect_download() as d:
        page.locator('#export').click()
    report = d.value.path().read_text(encoding='utf-8')
    assert '总计 143 tokens' in report and '计数冲突 × 1' in report and 'PRIVATE' not in report
    page.locator('#lang').click()
    upload(('\n'.join([snapshot(100), snapshot(-1), snapshot(20), record(0)])).encode())
    expect(page.locator('#warnings')).to_contain_text('Invalid snapshots × 1')
    expect(page.locator('#warnings')).to_contain_text('Snapshot resets × 1')
    expect(page.locator('#total')).to_have_text('150')
    page.locator('#lang').click()
    expect(page.locator('#warnings')).to_contain_text('无效快照 × 1')
    page.locator('#lang').click()
    def fragment(key, tokens):
        return json.dumps(dict(type='assistant', message=dict(id=key,
            usage=dict(input_tokens=40, output_tokens=tokens),
            content=[dict(type='tool_use', name='Wait')])))
    upload(('\n'.join(fragment(k, i) for i, k in enumerate('abca'))).encode())
    expect(page.locator('#findings')).to_contain_text('lines 2-4')
    page.locator('#lang').click()
    expect(page.locator('#findings')).to_contain_text('第 2-4 行')
    page.locator('#lang').click()
    upload(b'\xff\xfe')
    expect(page.locator('#error')).to_contain_text('UTF-8')
    expect(page.locator('#source')).to_contain_text('Example')
    expect(page.locator('#total')).not_to_have_text('300')
    padded = ('\n'.join(record(i).ljust(1050) for i in range(10000))).encode()
    assert len(padded) >= 10 * 1024 ** 2
    start = perf_counter()
    upload(padded)
    expect(page.locator('#total')).to_have_text('1,500,000', timeout=60000)
    seconds = perf_counter() - start
    assert seconds < 60
    fits()
    page.locator('#nextPage').click()
    expect(page.locator('#number')).to_have_text('#11')
    page.locator('#bars button[aria-pressed=true]').focus()
    page.keyboard.press('End')
    expect(page.locator('#number')).to_have_text('#10000')
    fits()
    expect(page.locator('#bars button[aria-pressed=true]')).to_have_accessible_name(
        '#10000 · 150 tokens')
    upload(padded)
    upload(record(1).encode())
    expect(page.locator('#total')).to_have_text('150')
    page.locator('#reset').click()
    expect(page.locator('#source')).to_contain_text('Example')
    expect(page.locator('#error')).to_be_hidden()
    assert not errors, errors
    assert not requests, requests
    print(f'PASS: 10,000 calls / {len(padded)} bytes in {seconds:.2f}s, offline, '
          'no data requests, bilingual UI, desktop/mobile, keyboard, drop, export and reset')
    browser.close()
