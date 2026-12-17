"""Bundle the isolated fixture and its MIT dependency as an optional offline page."""
from pathlib import Path
import argparse
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument('--esbuild', default='esbuild')
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
lab = Path(__file__).resolve().parents[2] / 'rr-1a-lab'
js = subprocess.check_output([
    args.esbuild, str(lab / 'app.js'), '--bundle', '--target=safari15.4',
    '--minify', '--legal-comments=inline', '--format=iife'
], text=True)
licence = (lab / 'vendor/LICENSE').read_text()
html = (lab / 'index.html').read_text()
html = html.replace('<link rel="stylesheet" href="./style.css">', '<style>' + (lab / 'style.css').read_text() + '</style>')
html = html.replace('<script type="module" src="./app.js"></script>', '<script>/*' + licence + '*/\n' + js + '</script>')
assert 'src="./app.js"' not in html and 'href="./style.css"' not in html
assert len(html)>350000
args.output.write_text(html)
