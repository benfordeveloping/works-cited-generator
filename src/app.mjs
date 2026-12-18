import {analyzeNotes,formatBibliography,countMissing,OPEN,CLOSE} from './citation-engine.mjs';
import {extractFile,readText} from './document-reader.mjs';
const $=id=>document.getElementById(id);
const selectors={mhra:'MHRA bibliography', chicago:'Chicago bibliography',mla:'MLA works cited',apa:'APA references'};
let style='mhra',result=null,edits={},working=false,job=0;
const output=$('output'),file=$('file');
const emptyHTML='<div class="empty-inner"><span class="empty-symbol" aria-hidden="true">¶</span>Upload a document to generate your works cited list.</div>';
function error(message=''){const e=$('error');e.textContent=message;e.classList.toggle('show',!!message)}
function status(s=''){$('copyStatus').textContent=s}
function showBusy(b){working=b;$('upload').disabled=b;$('processPaste').disabled=b;$('example').disabled=b;$('upload').textContent=b?'Reading document…':'↑ Upload document'}
function make(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el}
function addStat(html,warning=false){const e=make('span',undefined,'stat'+(warning?' warn':''));e.innerHTML=html;$('stats').append(e)}
function saveEdits(){if(result&&output.isContentEditable&&output.dataset.edited==='true')edits[style]=output.innerHTML}
function render(){
  $('resultTitle').textContent=style==='apa'?'References':style==='mla'?'Works cited':'Works cited';
  $('resultHint').textContent=selectors[style]+' · editable';
  $('copy').disabled=$('plain').disabled=!result||!result.records.length;
  status();
  if(!result){output.classList.add('empty');output.contentEditable='false';output.innerHTML=emptyHTML;output.dataset.edited='false';$('stats').hidden=$('review').hidden=$('sources').hidden=true;return}
  const missing=result.records.reduce((n,r)=>n+countMissing(r,style),0);
  $('stats').hidden=false;$('stats').replaceChildren();
  addStat('<strong>'+result.noteCount+'</strong> notes');
  addStat('<strong>'+result.records.length+'</strong> unique works');
  if(result.duplicateCount||result.shorthand)addStat('<strong>'+(result.duplicateCount+result.shorthand)+'</strong> repeats / short notes');
  if(missing)addStat('<strong>'+missing+'</strong> missing fields',true);
  if(result.review.length)addStat('<strong>'+result.review.length+'</strong> notes for review',true);
  if(result.records.length){
    output.classList.remove('empty');output.contentEditable='true';
    output.innerHTML=edits[style]??formatBibliography(result.records,style).map(html=>'<p>'+html.replace(/\[([A-Z ]+ MISSING)\]/g,'<span class="placeholder">[$1]</span>')+'</p>').join('');
    output.dataset.edited=edits[style]?'true':'false';
    $('outputNote').textContent='You can edit the entries and replace bracketed placeholders before copying.';
  }else{output.classList.add('empty');output.contentEditable='false';output.innerHTML='<div class="empty-inner">No complete or recognizable citations were found. Check notes for review below, or try pasting the footnotes.</div>'}
  $('review').hidden=!result.review.length;
  $('reviewTitle').textContent='Notes requiring review ('+result.review.length+')';
  $('reviewList').replaceChildren();
  for(const r of result.review){let item=make('div',undefined,'review-item');item.append(make('p','Note '+r.note),make('p',r.text,'raw'),make('p',r.reason,'reason'));$('reviewList').append(item)}
  $('sources').hidden=!result.records.length;
  $('sourcesTitle').textContent='Original citations and verification notes ('+result.records.length+')';
  $('sourceList').replaceChildren();
  for(const r of result.records){
    let item=make('div',undefined,'review-item');item.append(make('p',r.title),make('p','Note '+r.source.join(', '),'subtle'));
    for(const raw of r.raw)item.append(make('p',raw,'raw'));
    for(const issue of r.issues)item.append(make('p',issue,'reason'));
    $('sourceList').append(item);
  }
}
async function loadFile(f){
  if(!f)return;let id=++job;showBusy(true);error();$('fileName').textContent=f.name;$('fileHint').textContent='Reading footnotes and endnotes…';$('reset').hidden=false;result=null;edits={};render();
  try{
    const notes=await extractFile(f);if(id!==job)return;
    if(!notes.length){$('fileHint').textContent='No footnotes or endnotes found';error('No actual footnotes or endnotes were detected. If your notes are typed manually, paste them into the notes box instead.');return}
    result=analyzeNotes(notes);edits={};$('fileHint').textContent=notes.length+' notes extracted';render();
  }catch(e){if(id===job){$('fileHint').textContent='Unable to read document';error(e.message||'Could not open the document.')}}
  finally{if(id===job){showBusy(false);file.value=''}}
}
function fromText(s,example=false){
  ++job;showBusy(false);error();let notes=readText(s);
  if(!notes.length){error('Paste at least one footnote to get started.');return}
  $('fileName').textContent=example?'Example document':'Pasted footnotes';$('fileHint').textContent=notes.length+' notes extracted';$('reset').hidden=false;
  result=analyzeNotes(notes);edits={};render();$('pastePanel').classList.remove('show');$('pasteToggle').setAttribute('aria-expanded','false')
}
$('upload').addEventListener('click',()=>file.click());file.addEventListener('change',()=>loadFile(file.files[0]));
let drop=$('dropZone');
for(const e of ['dragenter','dragover'])drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('dragging')});
for(const e of ['dragleave','drop'])drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.remove('dragging')});
drop.addEventListener('drop',ev=>loadFile(ev.dataTransfer.files[0]));
$('reset').addEventListener('click',()=>{++job;showBusy(false);error();result=null;edits={};file.value='';$('pasteInput').value='';$('fileName').textContent='Choose a document or drag it here';$('fileHint').textContent='Word (.docx, .docm), OpenDocument (.odt), RTF, or notes (.txt)';$('reset').hidden=true;render()});
$('pasteToggle').addEventListener('click',()=>{let show=$('pastePanel').classList.toggle('show');$('pasteToggle').setAttribute('aria-expanded',String(show));if(show)$('pasteInput').focus()});
$('processPaste').addEventListener('click',()=>fromText($('pasteInput').value));
$('example').addEventListener('click',()=>{fromText(`1. E. B. Pusey, *The Doctrine of the Real Presence* (Oxford: Parker, 1855), p. 43.
2. Jane Austen, *Persuasion* (London: John Murray, 1818), pp. 33–34.
3. Pusey, *Doctrine of the Real Presence*, p. 62.
4. Ibid., p. 73.
5. Sarah Green, ‘Reading the Early Novel’, *Journal of Literary Studies*, 22.2 (2019), pp. 101–120 (p. 104).
6. John Smith, *An Introduction to Medieval Poetry*, Cambridge University Press.
7. Jane Austen, *Persuasion* (London: John Murray, 1818), p. 97.
8. Thomas Brown, ‘The Reception of Classical Verse’, in *Essays on Poetry*, ed. by Anne Wilson (Oxford University Press, 2014), pp. 35–53.`,true)});
for(const radio of document.querySelectorAll('input[name=style]'))radio.addEventListener('change',()=>{saveEdits();style=radio.value;render();if(result&&Object.keys(edits).length)status('Your edits are saved separately for each style.')});
output.addEventListener('input',()=>{output.dataset.edited='true';status('Edited')});
function copyData(){
  const clone=output.cloneNode(true);clone.querySelectorAll('span.placeholder').forEach(el=>el.replaceWith(document.createTextNode(el.textContent)));
  // Use paragraph formatting that Word and Google Docs understand without site CSS.
  clone.querySelectorAll('p').forEach(p=>{p.setAttribute('style','margin:0 0 9pt 0;padding-left:24pt;text-indent:-24pt;line-height:1.5;font-family:Times New Roman,serif;font-size:12pt')});
  const plain=output.innerText.replace(/\n{3,}/g,'\n\n').trim();
  return {plain,html:'<html><body>'+clone.innerHTML+'</body></html>'}
}
async function copy(rich){
  const {plain,html}=copyData();
  if(!plain)return;
  try{
    if(rich&&navigator.clipboard?.write&&typeof ClipboardItem!=='undefined')await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([plain],{type:'text/plain'}),'text/html':new Blob([html],{type:'text/html'})})]);
    else if(!rich&&navigator.clipboard?.writeText)await navigator.clipboard.writeText(plain);
    else throw Error('fallback');
    status(rich?'Copied with formatting':'Copied to clipboard')
  }catch{
    let selection=window.getSelection(),range=document.createRange();range.selectNodeContents(output);selection.removeAllRanges();selection.addRange(range);
    if(rich&&document.execCommand('copy')){selection.removeAllRanges();status('Copied with formatting')}
    else if(!rich){let ta=document.createElement('textarea');ta.value=plain;ta.style.position='fixed';ta.style.opacity='0';document.body.append(ta);ta.select();let ok=document.execCommand('copy');ta.remove();status(ok?'Copied to clipboard':'Select the bibliography and copy manually.')}
    else status('Bibliography selected. Press Ctrl+C or Cmd+C to copy.');
  }
}
$('copy').addEventListener('click',()=>copy(true));$('plain').addEventListener('click',()=>copy(false));
render()
