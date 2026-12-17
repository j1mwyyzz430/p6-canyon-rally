"""Check a complete drive at the browser's own cadence and sample each stage."""
import argparse
import json
import math
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--url', default='http://127.0.0.1:3172/')
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)


def metrics(gaps):
    samples = sorted(gaps)
    return {
        'count': len(samples),
        'fps': round(1000 * len(samples) / sum(samples), 2),
        'ms': {str(p): samples[math.ceil(p / 100 * len(samples)) - 1] for p in [50, 95, 99, 100]},
        'overMs': {str(t): sum(v > t for v in samples) for t in [33.3, 50, 100, 250]},
    }


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/chromium'),
                                 args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1024, 'height': 768})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(args.url)
    page.wait_for_selector('#error', state='hidden')
    page.evaluate("""()=>{
        if(window.rr) throw Error('Capture clock is enabled');
        const el=id=>document.getElementById(id);
        const gaps=window.frameGaps={};
        let last;
        function measure(t){
            if(el('prompt').hidden){
                const label=el('section').innerText.trim();
                if (last) (gaps[label]??=[]).push(+((t-last).toFixed(2)));
                last=t;
            } else if(last) {
                window.runDone=el('prompt').innerText;
                return;
            }
            requestAnimationFrame(measure);
        }
        requestAnimationFrame(measure);
    }""")
    page.keyboard.down('w')
    page.wait_for_function("document.querySelector('#notice').innerText.includes('右線下層') && !document.querySelector('#notice').hidden", timeout=75000)
    page.keyboard.down('d')
    page.wait_for_timeout(450)
    page.keyboard.up('d')
    page.wait_for_function('!!window.runDone', timeout=75000)
    page.keyboard.up('w')
    data = page.evaluate('frameGaps')
    page.locator('#settings').click()
    with page.expect_download() as saved:
        page.locator('#exportStats').click()
    saved.value.save_as(args.out/'RR1A-runs.json')
    record = json.loads((args.out/'RR1A-runs.json').read_text())
    assert record['firstFrameMs'] > 0 and len(record['runs']) == 1
    run = record['runs'][0]
    assert run['complete'] and run['route'] == 'R' and run['stats']['count'] == len(run['samplesMs'])
    result = page.evaluate('runDone')
    assert '完成試駕' in result and not errors, (result, errors)
    assert any('右線下層' in s for s in data), data.keys()
    all_gaps = sum(data.values(), [])
    report = {
        'browser': browser.version, 'viewport': [1024, 768],
        'renderer': page.evaluate("""()=>{
            const g=document.querySelector('#screen').getContext('webgl2');
            return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
        }"""),
        'result': result, 'errors': errors, 'all': metrics(all_gaps),
        'byStage': {k: metrics(v) for k, v in data.items()},
        'samplesMs': data,
    }
    print(report['all'], list(data.keys()))
    (args.out / 'realtime.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
