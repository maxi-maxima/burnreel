"""Check optional audit data, explicit failures, recomputation and private exports."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

p = argparse.ArgumentParser()
p.add_argument('--url', default=(Path(__file__).resolve().parents[1]/'dist/index.html').as_uri())
args = p.parse_args()


def fixture(n):
    data = json.dumps(dict(type='token_usage_record',payload=dict(response_id='PRIVATE',
        usage=dict(input_tokens=n, output_tokens=0)))).encode()
    return dict(name='PRIVATE.jsonl',mimeType='application/json',buffer=data)


def supply(k,n):
    page.locator('#'+k+'Primary').set_input_files(fixture(n))
    expect(page.locator('#'+k+'Total')).to_have_text(str(n))


def fill(k,d,r,m):
    for field,n in [('Defects',d),('Rework',r),('Missing',m)]:
        page.locator('#'+k+field).fill(str(n))


def report(key):
    with page.expect_download() as dl:
        page.locator('#'+key).click()
    doc=dl.value.path().read_text(encoding='utf-8')
    assert 'PRIVATE' not in doc
    return doc


with sync_playwright() as pw:
    b=pw.chromium.launch()
    page=b.new_page(locale='en-US')
    errs=[]
    page.on('pageerror',lambda e:errs.append(type(e).__name__))
    page.on('request',lambda r:errs.append('request') if r.url.startswith('http') and r.resource_type!='document' else None)
    page.goto(args.url)
    page.context.set_offline(True)
    page.locator('#compareMode').click()
    assert page.locator('#qualityToggle').count()==1,'quality inputs missing'
    supply('a',100)
    supply('b',110)
    page.locator('#qualityToggle').check()
    page.locator('#requirements').fill('10')
    fill('a',2,1,11)
    fill('b',0,0,0)
    expect(page.locator('#qualityError')).to_be_visible()
    expect(page.locator('#saveRound')).to_be_disabled()
    fill('a',2,1,2)
    assert page.locator('#aRegressions').count()==1, 'regression fields missing'
    page.locator('#aRegressions').fill('1')
    expect(page.locator('#compareReport')).to_be_disabled()
    page.locator('#bRegressions').fill('0')
    page.locator('#aRegressions').fill('3')
    expect(page.locator('#regressionError')).to_be_visible()
    expect(page.locator('#saveRound')).to_be_disabled()
    page.locator('#aRegressions').fill('1')
    expect(page.locator('#regressionError')).to_be_hidden()
    page.locator('#aSeconds').fill('12.5')
    page.locator('#aFailed').check()
    page.locator('#bPass').check()
    page.locator('#matched').check()
    for target,files in [('aChildren',[fixture(31),fixture(100)]),('aPrimary',[fixture(110)])]:
        page.locator('#'+target).set_input_files(files)
        expect(page.locator('#compareError')).to_be_visible()
        expect(page.locator('#saveRound')).to_be_disabled()
        expect(page.locator('#compareReport')).to_be_disabled()
        expect(page.locator('#aDefects')).to_have_value('2')
        expect(page.locator('#aRegressions')).to_have_value('1')
        expect(page.locator('#aRework')).to_have_value('1')
        expect(page.locator('#aMissing')).to_have_value('2')
        expect(page.locator('#aSeconds')).to_have_value('12.5')
        expect(page.locator('#aFailed')).to_be_checked()
        expect(page.locator('#aTotal')).to_have_text('100')
        page.locator('#keepPair').click()
        expect(page.locator('#saveRound')).to_be_enabled()
    doc=report('compareReport')
    assert '2/10' in doc and 'Regressions' in doc
    expect(page.locator('#verdict')).not_to_contain_text('fewer tokens')
    page.locator('#saveRound').click()
    expect(page.locator('#roundRows tr')).to_have_count(1)
    expect(page.locator('#seriesSummary')).to_contain_text('Defects')
    expect(page.locator('#seriesSummary')).not_to_contain_text('Total tokens')
    supply('a',150)
    supply('b',180)
    page.locator('#qualityToggle').check()
    expect(page.locator('#aMissing')).to_have_value('')
    expect(page.locator('#aRegressions')).to_have_value('')
    page.locator('#requirements').fill('2')
    fill('a',0,0,0)
    fill('b',0,0,1)
    for k in ['aPass','bPass','matched']:
        page.locator('#'+k).check()
    page.locator('#bRework').fill('1')
    expect(page.locator('#matched')).not_to_be_checked()
    page.locator('#bPass').check()
    page.locator('#matched').check()
    page.locator('#saveRound').click()
    expect(page.locator('#seriesSummary')).to_contain_text('Total tokens')
    expect(page.locator('#roundRows tr')).to_have_count(2)
    for lang in ('en','zh'):
        if lang=='zh':
            page.locator('#lang').click()
        doc=report('seriesReport')
        assert ('Failed' if lang=='en' else '未通过') in doc and '16.67%' in doc
        assert ('Regression pairs 1/2' if lang=='en' else '回归配对数 1/2') in doc
        assert ('Total regressions 1' if lang=='en' else '回归缺陷合计 1') in doc
        for width in (320,390,768,1280):
            page.set_viewport_size(dict(width=width,height=820))
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    supply('a',300)
    supply('b',320)
    for k in ['aPass','bPass','matched']:
        page.locator('#'+k).check()
    page.locator('#aPrimary').set_input_files(fixture(100))
    expect(page.locator('#compareError')).to_be_visible()
    page.locator('#roundRows button').first.click()
    expect(page.locator('#compareError')).to_be_visible(timeout=1500)
    expect(page.locator('#saveRound')).to_be_disabled()
    expect(page.locator('#compareReport')).to_be_disabled()
    supply('b',330)
    expect(page.locator('#compareError')).to_be_visible()
    expect(page.locator('#compareReport')).to_be_disabled()
    supply('a',100)
    expect(page.locator('#compareError')).to_be_hidden()
    expect(page.locator('#aPass')).not_to_be_checked()
    doc=report('seriesReport')
    assert '2/12' not in doc and '回归' not in doc
    page.locator('#compareClear').click()
    expect(page.locator('#series')).to_be_hidden()
    supply('a',100)
    supply('b',110)
    page.locator('#qualityToggle').check()
    page.locator('#requirements').fill('10')
    fill('a',2,1,2)
    fill('b',0,0,0)
    for k in ['aPass','bPass','matched']:
        page.locator('#'+k).check()
    page.locator('#aChildren').set_input_files(fixture(31))
    expect(page.locator('#aTotal')).to_have_text('131')
    expect(page.locator('#aDefects')).to_have_value('')
    expect(page.locator('#aPass')).not_to_be_checked()
    expect(page.locator('#matched')).not_to_be_checked()
    expect(page.locator('#bPass')).to_be_checked()
    expect(page.locator('#bDefects')).to_have_value('0')
    page.locator('#compareClear').click()
    supply('a',60)
    supply('b',70)
    page.locator('#qualityToggle').check()
    page.locator('#requirements').fill('10')
    fill('a',1,1,0)
    fill('b',0,0,0)
    assert page.locator('#releaseToggle').count()==1,'release checks missing'
    page.locator('#releaseToggle').check()
    expect(page.locator('#aRecheck')).to_be_visible()
    expect(page.locator('#bRecheck')).to_be_hidden()
    for key in ['aArtifact','aDeps','bArtifact','bDeps']:
        page.locator('#'+key).select_option('fail' if key=='aArtifact' else 'pass')
    for k in ['aPass','bPass','matched']:
        page.locator('#'+k).check()
    expect(page.locator('#compareReport')).to_be_disabled()
    expect(page.locator('#saveRound')).to_be_disabled()
    page.locator('#aRecheck').select_option('fail')
    expect(page.locator('#matched')).not_to_be_checked()
    page.locator('#aPass').check()
    page.locator('#matched').check()
    expect(page.locator('#roundHint')).to_contain_text('只比较质量')
    assert '首版可直接发布 | 否 | 是' in report('compareReport')
    expect(page.locator('#saveRound')).to_be_enabled()
    page.locator('#aRework').fill('0')
    page.locator('#aRework').fill('1')
    expect(page.locator('#aRecheck')).to_have_value('')
    page.locator('#aRecheck').select_option('pass')
    page.locator('#aPass').check()
    page.locator('#matched').check()
    expect(page.locator('#verdict')).to_contain_text('少用')
    page.locator('#lang').click()
    expect(page.locator('#aRecheck')).to_have_value('pass')
    assert 'Ready at final review | Yes | Yes' in report('compareReport')
    page.set_viewport_size(dict(width=320,height=820))
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('#saveRound').click()
    assert 'Direct release 0/1' in report('seriesReport')
    assert page.locator('#releaseSummary tr').count()==5,'release summary rows missing'
    expect(page.locator('#releaseSummary')).to_contain_text('Direct release')
    expect(page.locator('#releaseSummary')).to_contain_text('1/1 (100%)')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('#lang').click()
    assert '最终可发布 1/1' in report('seriesReport')
    expect(page.locator('#releaseSummary')).to_contain_text('首版可直接发布')
    page.locator('#roundRows button').click()
    expect(page.locator('#releaseSummary')).to_be_hidden()
    expect(page.locator('#releaseSummary tr')).to_have_count(0)
    expect(page.locator('#releaseToggle')).not_to_be_checked()
    supply('a',61)
    supply('b',71)
    page.locator('#qualityToggle').check()
    page.locator('#releaseToggle').check()
    expect(page.locator('#aArtifact')).to_have_value('')
    page.locator('#aArtifact').select_option('pass')
    supply('a',62)
    expect(page.locator('#aArtifact')).to_have_value('')
    page.locator('#bArtifact').select_option('pass')
    page.locator('#releaseToggle').uncheck()
    expect(page.locator('#bArtifact')).to_have_value('')
    assert not errs
    b.close()
    print('PASS quality, no false winners, validation, recheck, removal, bilingual export and privacy')
