from pathlib import Path
import re
root=Path(__file__).resolve().parent
src=root/'src'
def bundle(filename):
    code=(src/filename).read_text()
    code=re.sub(r'^import .*?;\s*$', '', code, flags=re.M)
    code=re.sub(r'^export\s+', '', code, flags=re.M)
    return code
# Each module gets a closure; names exposed only to the subsequent module.
engine=bundle('citation-engine.mjs')
reader=bundle('document-reader.mjs')
app=bundle('app.mjs')
bundled='''<script type="module">
const engine=(()=>{
'''+engine+'''
return {analyzeNotes,formatBibliography,countMissing,OPEN,CLOSE}
})();
const {analyzeNotes,formatBibliography,countMissing,OPEN,CLOSE}=engine;
const docs=(()=>{
'''+reader+'''
return {extractFile,readText}
})();
const {extractFile,readText}=docs;
'''+app+'''
</script>'''
template=(src/'index.template.html').read_text()
(root/'index.html').write_text(template.replace('<script type="module" src="./app.mjs"></script>',bundled))
