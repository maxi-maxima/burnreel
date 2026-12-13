"""Matched trials. All test inputs are generated in memory."""
from pathlib import Path
import argparse
import json
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--url',default=(Path(__file__).resolve().parents[1]/'dist/index.html').as_uri())
args = parser.parse_args()


def upload(side,total,k):
    data = json.dumps(dict(type='token_usage_record',payload=dict(response_id='PRIVATE'+k,
                      usage=dict(input_tokens=total,output_tokens=0)))).encode()
    page.locator('#'+side+'Primary').set_input_files(dict(
        name='PRIVATE.jsonl',mimeType='application/json',buffer=data))


def trial(i,a,b,x,y):
    for side,n,t in [('a',a,x),('b',b,y)]:
        upload(side,n,side+str(i))
        expect(page.locator('#'+side+'Total')).to_have_text(f'{n:,}')
        if t:
            page.locator('#'+side+'Seconds').fill(str(t))
    for key in ('aPass','bPass'):
        page.locator('#'+key).check()
    expect(page.locator('#saveRound')).to_be_disabled()
    page.locator('#matched').check()
    page.locator('#saveRound').click()
    expect(page.locator('#roundRows tr')).to_have_count(i)
    expect(page.locator('#matched')).not_to_be_checked()


with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(locale='en-US', viewport=dict(width=1280,height=850))
    errors = []
    page.on('pageerror',lambda e:errors.append(type(e).__name__))
    page.on('request',lambda r:errors.append(r.resource_type) if r.url.startswith('http') and r.resource_type!='document' else None)
    page.goto(args.url)
    page.context.set_offline(True)
    page.locator('#compareMode').click()
    assert page.locator('#saveRound').count()==1, 'rounds missing'
    page.locator('#compareDemo').click()
    expect(page.locator('#saveRound')).to_be_disabled()
    page.locator('#compareClear').click()
    trial(1,100,200,40.003,60.011)
    upload('b',100,'a1')
    expect(page.locator('#compareError')).to_be_visible()
    expect(page.locator('#roundRows tr')).to_have_count(1)
    trial(2,300,200,50.001,50.001)
    trial(3,110,160,None,None)
    expect(page.locator('#seriesSummary')).to_contain_text('66.7%')
    expect(page.locator('#seriesSummary')).to_contain_text('110')
    expect(page.locator('#seriesSummary')).to_contain_text('45.002 s')
    expect(page.locator('#generic')).to_be_disabled()
    for lang in ['en','zh']:
        if lang=='zh':
            page.locator('#lang').click()
        for w in (320,390,768,1280):
            page.set_viewport_size(dict(width=w,height=850))
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        with page.expect_download() as download:
            page.locator('#seriesReport').click()
        md = download.value.path().read_text(encoding='utf-8')
        assert '66.7%' in md and 'PRIVATE' not in md and 'PRIVATE' not in page.content()
        assert ('中位数' if lang=='zh' else 'Median') in md
    page.locator('#roundRows button').nth(1).click()
    expect(page.locator('#roundRows tr')).to_have_count(2)
    expect(page.locator('#seriesSummary')).to_contain_text('105')
    expect(page.locator('#seriesSummary')).to_contain_text('100%')
    page.locator('#compareClear').click()
    expect(page.locator('#series')).to_be_hidden()
    expect(page.locator('#roundRows tr')).to_have_count(0)
    expect(page.locator('#generic')).to_be_enabled()
    trial(1,100,200,40,60)
    page.locator('#sessionMode').click()
    page.locator('#compareMode').click()
    expect(page.locator('#series')).to_be_hidden()
    assert not errors, errors
    print('PASS paired trials, eligibility, deduplication, medians, win rates, export, undo and reset')
    b.close()
