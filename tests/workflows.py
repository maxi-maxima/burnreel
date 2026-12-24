"""Offline comparison, live and advice checks. Use only generated JSONL."""
import argparse
import json
from pathlib import Path
from time import perf_counter
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('case', nargs='?', choices=['compare', 'watch', 'advice'])
parser.add_argument('--url', default=(Path(__file__).resolve().parents[1] / 'dist/index.html').as_uri())
args = parser.parse_args()


def record(i, n=150, label='PRIVATE', wait=False, cached=10):
    row = dict(type='token_usage_record', payload=dict(response_id=label+str(i),
               usage=dict(input_tokens=n-10, cached_input_tokens=cached, output_tokens=10)))
    tool = dict(type='response_item', payload=dict(type='function_call', name='wait_agent'))
    return (json.dumps(tool)+'\n' if wait else '') + json.dumps(row)


def put(key, *strings):
    page.locator('#'+key).set_input_files([
        dict(name=f'PRIVATE{i}.jsonl', mimeType='application/json', buffer=text.encode())
        for i, text in enumerate(strings)])


def download(key):
    with page.expect_download() as dl:
        page.locator('#'+key).click()
    text = dl.value.path().read_text(encoding='utf-8')
    assert 'PRIVATE' not in text
    return text


def choose_manual():
    with page.expect_file_chooser() as event:
        page.locator('#manual').click()
    return event.value


def manual(text, chooser=None):
    (chooser or choose_manual()).set_files(dict(name='PRIVATE.jsonl', mimeType='application/json',
                                               buffer=text.encode()))


def check_fit():
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert page.evaluate("""[...document.querySelectorAll('button')].filter(b=>b.offsetWidth)
        .every(b => b.scrollWidth <= b.clientWidth + 1)""")


def compare(count):
    assert page.locator('#compareMode').count() == 1, 'comparison unavailable'
    page.locator('#compareMode').click()
    page.locator('#compareClear').click()
    a = '\n'.join(record(i).ljust(1050) for i in range(count))
    b = '\n'.join(record(i, 120, 'PRIVATE-B').ljust(1050) for i in range(count))
    start = perf_counter()
    put('aPrimary', a)
    expect(page.locator('#aTotal')).to_have_text(f'{count*150:,}', timeout=60000)
    put('bPrimary', b)
    expect(page.locator('#bTotal')).to_have_text(f'{count*120:,}', timeout=60000)
    elapsed = perf_counter()-start
    assert elapsed < 60
    verdict = page.locator('#verdict')
    expect(verdict).not_to_contain_text('20%')
    page.locator('#aSeconds').fill('8')
    page.locator('#bSeconds').fill('10')
    for key in ['matched','aPass']:
        page.locator('#'+key).check()
    expect(verdict).not_to_contain_text('20%')
    page.locator('#bPass').check()
    expect(verdict).to_contain_text('Superpowers')
    expect(verdict).to_contain_text('Aegis')
    expect(verdict).to_contain_text('20%')
    assert '20%' in download('compareReport')
    page.locator('#lang').click()
    assert '20%' in download('compareReport')
    assert 'PRIVATE' not in page.content()
    for w in (320,390,768,1280):
        page.set_viewport_size({'width':w, 'height':850})
        check_fit()
    page.locator('#lang').click()
    page.locator('#bSeconds').fill('7')
    expect(page.locator('#matched')).not_to_be_checked()
    expect(page.locator('#bPass')).not_to_be_checked()
    expect(verdict).not_to_contain_text('20%')
    put('bChildren', a)
    expect(page.locator('#compareError')).to_be_visible()
    expect(page.locator('#matched')).not_to_be_checked()
    expect(verdict).not_to_contain_text('20%')
    put('bChildren', record(1,30,'PRIVATE-C'))
    expect(page.locator('#bTotal')).to_have_text(f'{count*120+30:,}')
    expect(page.locator('#bPass')).not_to_be_checked()
    put('bPrimary', 'bad PRIVATE')
    expect(page.locator('#compareError')).to_be_visible()
    expect(page.locator('#compareReport')).to_be_disabled()
    page.locator('#compareDemo').click()
    expect(page.locator('#comparison')).to_contain_text('Synthetic')
    assert 'Aegis' not in page.locator('#comparison').inner_text()
    assert 'Superpowers' not in download('compareReport')
    put('aPrimary', a)
    page.locator('#compareClear').click()
    expect(page.locator('#aLabel')).to_have_text('Aegis')
    expect(page.locator('#compareReport')).to_be_disabled()
    expect(page.locator('#comparison')).to_be_hidden()
    print(f'PASS comparison {count} calls per side in {elapsed:.3f}s')


def duplicate_copies():
    page.locator('#compareClear').click()
    first, second = record(1, 40), record(2, 60)
    original = first+'\n'+second
    put('aPrimary', original)
    expect(page.locator('#aTotal')).to_have_text('100')
    put('bPrimary', record(3, 150))
    expect(page.locator('#bTotal')).to_have_text('150')
    for key in ['aPass', 'bPass', 'matched']:
        page.locator('#'+key).check()
    expect(page.locator('#verdict')).to_contain_text('Aegis used 50 fewer')
    windows = first+'\r\n'+second
    padded = '\ufeff \t'+first+'  \n \n\t'+second+'\n'
    for target, files in [('aChildren', [windows]), ('bPrimary', [original+'\n']),
                          ('bChildren', [record(4, 30), padded])]:
        put(target, *files)
        expect(page.locator('#compareError')).to_contain_text('already counted')
        expect(page.locator('#aTotal')).to_have_text('100')
        expect(page.locator('#bTotal')).to_have_text('150')
        expect(page.locator('#saveRound')).to_be_disabled()
        expect(page.locator('#compareReport')).to_be_disabled()
        page.locator('#keepPair').click()
        expect(page.locator('#verdict')).to_contain_text('Aegis used 50 fewer')
    page.locator('#saveRound').click()
    page.locator('#lang').click()
    put('bPrimary', padded)
    expect(page.locator('#compareError')).to_contain_text('已计入')
    assert 'PRIVATE' not in page.content()
    assert '100' in download('seriesReport')
    page.locator('#lang').click()
    # Matching token counts alone do not identify a duplicate.
    put('bPrimary', record(5, 40)+'\n'+record(6, 60))
    expect(page.locator('#bTotal')).to_have_text('100')
    expect(page.locator('#compareError')).to_be_hidden()
    page.locator('#compareClear').click()
    print('PASS duplicate copies across child imports, sides and rounds, recovery and distinct sessions')


def growing_copies():
    page.set_viewport_size({'width':320,'height':800})
    header = '{"type":"session_meta","payload":{"id":"PRIVATE"}}'
    short = header+'\n'+record(1, 100)
    long = '\ufeff'+short.replace('\n','\r\n \r\n')+' \r\n'+record(2, 20)
    put('aPrimary', long)
    expect(page.locator('#aTotal')).to_have_text('120')
    put('bPrimary', record(3, 150))
    expect(page.locator('#bTotal')).to_have_text('150')
    for key in ['aPass', 'bPass', 'matched']:
        page.locator('#'+key).check()
    for key, files in [('aChildren', [short]), ('bPrimary', [short]),
                       ('bChildren', [record(4, 30), record(4, 30)+'\n'+record(5)])]:
        put(key, *files)
        expect(page.locator('#compareError')).to_contain_text('already counted')
        expect(page.locator('#aTotal')).to_have_text('120')
        expect(page.locator('#bTotal')).to_have_text('150')
        expect(page.locator('#compareReport')).to_be_disabled()
        expect(page.locator('#saveRound')).to_be_disabled()
        check_fit()
        page.locator('#keepPair').press('Enter')
        expect(page.locator('#matched')).to_be_focused()
        expect(page.locator('#verdict')).to_contain_text('Aegis used 30 fewer')
    page.locator('#saveRound').click()
    page.locator('#lang').click()
    put('aPrimary', long+'\n'+record(6))
    expect(page.locator('#compareError')).to_contain_text('已计入')
    check_fit()
    page.locator('#lang').click()
    page.locator('#roundRows button').click()
    put('aPrimary', short)
    expect(page.locator('#aTotal')).to_have_text('100')
    # Replacing a main file drops the old measurement and may use its newer copy.
    put('aPrimary', long)
    expect(page.locator('#aTotal')).to_have_text('120')
    put('bPrimary', header+'\n'+record(7, 100))
    expect(page.locator('#bTotal')).to_have_text('100')
    page.locator('#compareClear').click()

    # Unidentified counts alone cannot establish a shared call.
    anonymous = json.dumps(dict(type='token_usage_record',payload=dict(
        usage=dict(input_tokens=50,output_tokens=0))))
    put('aPrimary', anonymous)
    expect(page.locator('#aTotal')).to_have_text('50')
    put('bPrimary', anonymous+'\n'+anonymous)
    expect(page.locator('#bTotal')).to_have_text('100')
    put('aChildren', anonymous+'\r\n')
    expect(page.locator('#compareError')).to_contain_text('already counted')
    page.locator('#compareClear').click()

    def fragment(output):
        return json.dumps(dict(type='assistant', requestId='PRIVATE-r', message=dict(
            id='PRIVATE-m', usage=dict(input_tokens=90,output_tokens=output))))

    put('aPrimary', fragment(10))
    expect(page.locator('#aTotal')).to_have_text('100')
    put('bPrimary', fragment(10)+'\n'+fragment(30))
    expect(page.locator('#compareError')).to_contain_text('already counted')
    assert 'PRIVATE' not in page.content()
    page.locator('#compareClear').click()
    print('PASS growing copies, split replies, batch rejection, keyboard recovery and replacement')


def blank_response_ids():
    page.locator('#compareClear').click()
    rows = [record('', 100, ' \t'), record('', 100, ' \t', wait=True)]
    put('aPrimary', '\n'.join(rows))
    expect(page.locator('#aTotal')).to_have_text('200')
    put('bPrimary', record(1, 150))
    expect(page.locator('#bTotal')).to_have_text('150')
    for key in ['aPass', 'bPass', 'matched']:
        page.locator('#'+key).check()
    expect(page.locator('#verdict')).to_contain_text('Superpowers used 50 fewer')
    assert 'Superpowers used 50 fewer' in download('compareReport')
    page.locator('#compareClear').click()
    print('PASS blank Codex response IDs keep both calls in the comparison and report')


def conflicting_responses():
    for first, replay in [(100, 200), (200, 100), (100, 100)]:
        page.locator('#compareClear').click()
        put('aPrimary', record(1, first)+'\n'+record(1, replay))
        expect(page.locator('#aTotal')).to_have_text(str(first))
        put('bPrimary', record(2, 150))
        expect(page.locator('#bTotal')).to_have_text('150')
        for key in ['aPass', 'bPass', 'matched']:
            page.locator('#'+key).check()
        if first == replay:
            expect(page.locator('#verdict')).to_contain_text('Aegis used 50 fewer')
            expect(page.locator('#saveRound')).to_be_enabled()
            continue
        expect(page.locator('#saveRound')).to_be_disabled()
        for warning in ['conflicts', '冲突']:
            expect(page.locator('#verdict')).to_contain_text(warning)
            assert warning in download('compareReport')
            page.locator('#lang').click()
    page.locator('#compareClear').click()
    print('PASS conflicting replays block verdicts and rounds in either order, identical replays still compare')


def split_requests():
    def fragment(message, output, request=None):
        row = dict(type='assistant', message=dict(id='PRIVATE-'+message,
                   usage=dict(input_tokens=90, output_tokens=output)))
        if request:
            row['requestId'] = 'PRIVATE-'+request
        return json.dumps(row)

    first, last = fragment('a', 10), fragment('a', 30, 'r')
    for rows in [(first, last), (last, first), (first, last, fragment('a', 10, 's'))]:
        page.locator('#compareClear').click()
        put('aPrimary', '\n'.join(rows))
        ambiguous = len(rows) == 3
        expect(page.locator('#aTotal')).to_have_text('320' if ambiguous else '120')
        put('bPrimary', fragment('b', 60, 't'))
        expect(page.locator('#bTotal')).to_have_text('150')
        for key in ['aPass', 'bPass', 'matched']:
            page.locator('#'+key).check()
        if ambiguous:
            expect(page.locator('#saveRound')).to_be_disabled()
            for warning in ['conflicts', '冲突']:
                expect(page.locator('#verdict')).to_contain_text(warning)
                assert warning in download('compareReport')
                page.locator('#lang').click()
        else:
            expect(page.locator('#saveRound')).to_be_enabled()
            expect(page.locator('#verdict')).to_contain_text('Aegis used 30 fewer')
            assert '20%' in download('compareReport')
        assert 'PRIVATE' not in page.content()
    page.locator('#compareClear').click()
    print('PASS partial Claude request IDs and ambiguous comparisons')


def watch():
    if args.url.startswith('file:'):
        # Chromium disables private filesystem fixtures on file URLs. Serve the
        # same bytes to an intercepted secure origin with the network still off.
        page.route('https://offline.test/', lambda route: route.fulfill(
            path=Path(__file__).resolve().parents[1] / 'dist/index.html'))
        page.goto('https://offline.test/')
    assert page.locator('#liveMode').count() == 1, 'watch unavailable'
    page.locator('#liveMode').click()
    assert page.evaluate("typeof window.showOpenFilePicker === 'function'")
    assert page.locator('#watchStart').count() == 1, 'watch controls missing'
    # A real private filesystem handle, backed by a synthetic, temporary browser origin.
    page.evaluate("""async text => {
        const root = await navigator.storage.getDirectory();
        const handle = await root.getFileHandle('PRIVATE.jsonl',{create:true});
        window.showOpenFilePicker = async () => [handle];
        window.setSample = async txt => {
            const out = await handle.createWritable();
            await out.write(txt);
            await out.close();
        };
        await window.setSample(text);
    }""", record(0)+'\n')
    page.locator('#budget').fill('400')
    page.locator('#watchStart').click()
    expect(page.locator('#total')).to_have_text('150')
    expect(page.locator('#alarms')).to_be_hidden()
    growth = '\n'.join([record(0)]+[record(i,wait=True) for i in range(1,4)])
    page.evaluate('s=>window.setSample(s)',growth+'\n{"type":')
    expect(page.locator('#total')).to_have_text('600',timeout=11000)
    expect(page.locator('#alarms')).to_contain_text('Repeated waits')
    expect(page.locator('#alarms')).to_contain_text('400')
    assert 'PRIVATE' not in page.content()
    page.set_viewport_size({'width':320,'height':750})
    page.locator('#budget').focus()
    page.keyboard.press('Tab')
    wait = page.locator('#alarms').get_by_text('Repeated waits')
    expect(wait).to_be_focused()
    extended = growth+'\n'+record(4,5000,wait=True)
    page.evaluate('s=>window.setSample(s)',extended)
    expect(page.locator('#total')).to_have_text('5,600',timeout=11000)
    expect(page.locator('#number')).to_have_text('#5')  # Follow the peak until inspection starts.
    expect(wait).to_contain_text('#2-5')
    expect(wait).to_be_focused()
    page.keyboard.press('Enter')
    expect(page.locator('#number')).to_have_text('#5')
    page.locator('#lang').click()
    page.locator('#exclude').click()
    spike = page.locator('#alarms').get_by_text('用量突增')
    expect(spike).to_contain_text('5,000')
    spike.focus()
    edits = spike.evaluate_handle("""button => {
        const changes = {count:0};
        const observer = new MutationObserver(() => changes.count++);
        observer.observe(button, {childList:true, subtree:true, characterData:true});
        return changes;
    }""")
    page.evaluate('s=>window.setSample(s)',extended+'\n'+record(5))
    expect(page.locator('#total')).to_have_text('5,750',timeout=11000)
    expect(spike).to_be_focused()
    assert edits.evaluate('changes => changes.count') == 0
    check_fit()
    page.keyboard.press('Enter')
    expect(page.locator('#number')).to_have_text('#5')
    expect(page.locator('#location')).to_contain_text('第 9 行')
    expect(page.locator('#bars [aria-pressed=true]')).to_be_focused()
    page.keyboard.press('ArrowLeft')
    expect(page.locator('#number')).to_have_text('#4')
    bar = page.locator('#bars [aria-pressed=true]').element_handle()
    page.evaluate('s=>window.setSample(s)',extended+'\n'+record(5)+'\n'+record(6,6000))
    expect(page.locator('#total')).to_have_text('11,750',timeout=11000)
    expect(page.locator('#number')).to_have_text('#4')
    assert bar.evaluate('b => b === document.activeElement && b.tabIndex === 0')
    expect(page.locator('#bars [aria-pressed=true]')).to_have_accessible_name('#4 · 140 tokens')
    expect(page.locator('#callTotal')).to_have_text('150 tokens')
    expect(page.locator('#tip')).to_contain_text('反复查询进度')
    page.keyboard.press('ArrowRight')
    expect(page.locator('#number')).to_have_text('#5')
    check_fit()
    page.locator('#lang').click()
    page.locator('#watchStop').click()
    expect(page.locator('#watchState')).to_contain_text('Stopped')
    page.evaluate("() => { window.showOpenFilePicker=()=>new Promise(r=>window.finishPick=r) }")
    page.locator('#watchStart').click()
    page.locator('#watchStop').click()
    page.evaluate("window.finishPick([{getFile:async()=>{window.staleRead=true}}])")
    assert page.evaluate('!window.staleRead')
    page.evaluate("""() => {
        window.showOpenFilePicker=async()=>[{getFile:async()=>{throw new Error('PRIVATE')}}]
    }""")
    page.locator('#watchStart').click()
    expect(page.locator('#watchState')).to_contain_text('permission lost')
    assert 'PRIVATE' not in page.content()
    page.evaluate("window.showOpenFilePicker=undefined")
    page.locator('#sessionMode').click()
    page.locator('#liveMode').click()
    expect(page.locator('#watchStart')).to_be_disabled()
    manual(record(0))
    expect(page.locator('#total')).to_have_text('150')
    expect(page.locator('#number')).to_have_text('#1')
    expect(page.locator('#all')).to_have_attribute('aria-pressed','true')
    # Live tracking requires byte-for-byte continuity even for equivalent records.
    manual(' '+record(0))
    expect(page.locator('#watchState')).to_contain_text('earlier content changed')
    manual(record(0)+'\r\n')
    expect(page.locator('#total')).to_have_text('150')
    manual(record(0)+'\r\n'+record(1))
    expect(page.locator('#total')).to_have_text('300')
    page.locator('#watchStop').click()
    manual(record(0))
    expect(page.locator('#total')).to_have_text('150')
    manual(growth)
    expect(page.locator('#alarms')).to_contain_text('Repeated waits')
    manual(record(0))
    expect(page.locator('#watchState')).to_contain_text('shrank')
    expect(page.locator('#results')).to_be_hidden()
    manual('')
    expect(page.locator('#watchState')).to_contain_text('No usage')
    manual(growth)
    expect(page.locator('#total')).to_have_text('600')
    expect(page.locator('#alarms')).to_contain_text('400')
    expect(page.locator('#alarms')).to_contain_text('Repeated waits')
    other = '\n'.join(record(i,200) for i in range(12))
    manual(other)
    expect(page.locator('#results')).to_be_hidden()
    expect(page.locator('#alarms')).to_be_hidden()
    manual(record(0))
    expect(page.locator('#total')).to_have_text('150')
    page.set_viewport_size({'width':320,'height':750})
    check_fit()
    pending = choose_manual()
    page.locator('#watchStop').click()
    manual(other,pending)
    expect(page.locator('#manual')).to_be_enabled()
    expect(page.locator('#watchState')).to_contain_text('Stopped')
    expect(page.locator('#results')).to_be_hidden()
    print('PASS watch, append, partial record, cancellation, manual refresh')


def watch_revisions():
    alarms = page.locator('#alarms')
    page.locator('#budget').fill('9000')
    first = record(0, 5010, cached=4000)
    manual(first)
    expect(page.locator('#total')).to_have_text('5,010')
    pair = first+'\n'+record(1, 5010, cached=500)
    manual(pair)
    expect(alarms).to_contain_text('80% → 10%')
    manual(pair+'\n'+record(0, 5010, cached=2000))
    expect(page.locator('#warnings')).to_contain_text('Counter conflicts')
    expect(alarms).not_to_contain_text('Cache share fell')
    expect(alarms).to_contain_text('9,000')
    assert 'Cache share fell' not in download('export')
    page.locator('#lang').click()
    expect(alarms).not_to_contain_text('缓存占比下降')
    expect(alarms).to_contain_text('达到提醒值')
    check_fit()
    page.locator('#lang').click()
    page.locator('#watchStop').click()

    def fragment(i, n=100, tool='Wait'):
        return json.dumps(dict(type='assistant', message=dict(id=f'PRIVATE{i}',
            content=[dict(type='tool_use', name=tool)], usage=dict(input_tokens=n, output_tokens=1))))

    manual(fragment(1))
    expect(page.locator('#total')).to_have_text('101')
    rows = [fragment(i) for i in range(1, 4)]
    manual('\n'.join(rows))
    expect(alarms).to_contain_text('#1-3')
    rows.append(fragment(4, 10000))
    manual('\n'.join(rows))
    expect(alarms).to_contain_text('#1-4 · 10,304 tokens')
    expect(alarms).to_contain_text('Usage spike')
    alarms.get_by_text('Repeated waits').click()
    expect(page.locator('#number')).to_have_text('#4')
    rows.append(fragment(2, tool='Read'))
    manual('\n'.join(rows))
    expect(alarms).not_to_contain_text('Repeated waits')
    expect(alarms).to_contain_text('Usage spike')
    rows.append(fragment(4))
    manual('\n'.join(rows))
    expect(page.locator('#total')).to_have_text('404')
    expect(alarms).to_be_hidden()
    page.locator('#watchStop').click()

    # A split reply can finish after several other calls have already been counted.
    rows = [fragment(i, tool='Read') for i in range(1, 7)]
    manual('\n'.join(rows))
    expect(page.locator('#total')).to_have_text('606')
    expect(alarms).to_be_hidden()
    rows.append(fragment(4, 4199, 'Read'))
    manual('\n'.join(rows))
    expect(page.locator('#advice')).to_contain_text('#4 · 4,200 tokens')
    expect(alarms).to_have_text('Usage spike · #4 · 4,200 tokens')
    page.locator('#lang').click()
    expect(alarms).to_have_text('用量突增 · #4 · 4,200 tokens')
    check_fit()
    alarms.get_by_role('button').press('Enter')
    expect(page.locator('#number')).to_have_text('#4')
    expect(page.locator('#location')).to_contain_text('第 7 行')
    expect(page.locator('#bars [aria-pressed=true]')).to_be_focused()
    page.locator('#lang').click()
    assert 'PRIVATE' not in page.content()
    page.locator('#watchStop').click()
    print('PASS live revisions: cache conflict, growing waits, mixed tools, late spike and retractions')


def watch_split_requests():
    def part(i, n=100, request=None):
        return json.dumps(dict(type='assistant', requestId=request, message=dict(
            id=f'PRIVATE{i}', usage=dict(input_tokens=n, output_tokens=0))))

    page.set_viewport_size({'width':320,'height':750})
    page.locator('#budget').fill('')
    alarms = page.locator('#alarms')
    rows = [part(1), part(1, request='PRIVATE-r'), part(2), part(3), part(4, 4200)]
    manual('\n'.join(rows))
    expect(page.locator('#total')).to_have_text('4,500')
    expect(alarms).to_be_hidden()
    rows.append(part(1, request='PRIVATE-s'))
    manual('\n'.join(rows))
    expect(page.locator('#total')).to_have_text('4,700')
    expect(page.locator('#warnings')).to_contain_text('Counter conflicts')
    expect(page.locator('#advice')).to_contain_text('#5 · 4,200 tokens')
    expect(alarms).to_be_hidden()
    rows.append(part(5, 5300))
    manual('\n'.join(rows))
    expect(alarms).to_have_text('Usage spike · #7 · 5,300 tokens')
    check_fit()
    page.locator('#lang').click()
    expect(alarms).to_have_text('用量突增 · #7 · 5,300 tokens')
    alarms.get_by_role('button').press('Enter')
    expect(page.locator('#location')).to_contain_text('第 7 行')
    expect(page.locator('#bars [aria-pressed=true]')).to_be_focused()
    check_fit()
    assert 'PRIVATE' not in page.content()
    page.locator('#lang').click()
    page.locator('#watchStop').click()

    # The existing spike moves from #6 to #8. A different spike takes its old number.
    rows = [part(i) for i in range(1,6)]
    manual('\n'.join(rows))
    expect(page.locator('#total')).to_have_text('500')
    rows.extend([part(6,4200), part(7), part(6,5000,'PRIVATE-r')])
    manual('\n'.join(rows))
    expect(alarms).to_have_text('Usage spike · #6 · 5,000 tokens')
    original = alarms.get_by_role('button').element_handle()
    rows.append(part(6,request='PRIVATE-s'))
    manual('\n'.join(rows))
    expect(alarms.get_by_role('button')).to_have_text([
        'Usage spike · #8 · 5,000 tokens', 'Usage spike · #6 · 4,200 tokens'])
    original.press('Enter')
    expect(page.locator('#number')).to_have_text('#8')
    expect(page.locator('#location')).to_contain_text('Line 8')
    page.locator('#watchStop').click()

    # The inspected reply moves across a page boundary and gets a new usage line.
    rows = [part(i) for i in range(1,10)] + [part(10),part(11),part(10,300,'PRIVATE-r'),part(12,900)]
    manual('\n'.join(rows))
    expect(page.locator('#number')).to_have_text('#12')
    page.locator('#bars [aria-pressed=true]').focus()
    page.keyboard.press('ArrowLeft')
    page.keyboard.press('ArrowLeft')
    expect(page.locator('#number')).to_have_text('#10')
    expect(page.locator('#location')).to_contain_text('Line 12')
    rows.extend([part(10,request='PRIVATE-s'),part(10,400,'PRIVATE-r')])
    manual('\n'.join(rows))
    expect(page.locator('#warnings')).to_contain_text('Counter conflicts')
    expect(page.locator('#number')).to_have_text('#12')
    expect(page.locator('#range')).to_have_text('11-14')
    expect(page.locator('#location')).to_contain_text('Line 15')
    expect(page.locator('#callTotal')).to_have_text('400 tokens')
    expect(page.locator('#bars [aria-pressed=true]')).not_to_be_focused()
    check_fit()
    page.locator('#watchStop').click()
    print('PASS split Claude requests keep baseline alerts quiet and moved spikes selectable')


def advice():
    page.locator('#sessionMode').click()
    put('file','\n'.join(record(i,wait=True) for i in range(3)))
    expect(page.locator('#total')).to_have_text('450')
    assert page.locator('#advice').count()==1, 'measured advice unavailable'
    expect(page.locator('#advice')).to_contain_text('450')
    assert 'Next steps' in download('export')
    page.locator('#lang').click()
    expect(page.locator('#advice')).to_contain_text('450')
    assert '优化建议' in download('export')
    check_fit()
    print('PASS bilingual advice')


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(locale='en-US', viewport={'width':1280,'height':850})
    errors, requests = [], []
    page.on('pageerror', lambda error: errors.append(type(error).__name__))
    page.on('request', lambda req: requests.append(req.resource_type)
            if req.url.startswith('http') and req.resource_type != 'document' else None)
    page.goto(args.url)
    page.context.set_offline(True)
    if args.case in (None, 'compare'):
        compare(1)
        compare(10000)
        duplicate_copies()
        growing_copies()
        blank_response_ids()
        conflicting_responses()
        split_requests()
    if args.case in (None, 'watch'):
        watch()
        watch_revisions()
        watch_split_requests()
    if args.case in (None, 'advice'):
        advice()
    assert not errors and not requests, (errors, requests)
    browser.close()
