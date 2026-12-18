import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeNotes,formatRecord,formatBibliography,OPEN,CLOSE} from '../src/citation-engine.mjs';
import {readText,readRtf} from '../src/document-reader.mjs';
const it=s=>OPEN+s+CLOSE;
test('deduplicates full and short notes and alphabetizes first surname',()=>{
  let r=analyzeNotes([
    'E. B. Pusey, '+it('The Doctrine of the Real Presence')+' (Oxford: Parker, 1855), p. 41.',
    'Jane Austen, '+it('Persuasion')+' (John Murray, 1818), p. 9.',
    'Pusey, '+it('Doctrine of the Real Presence')+', p. 72.',
    'Ibid., p. 73.',
    'Pusey, E. B., '+it('The Doctrine of the Real Presence')+' (Oxford: Parker, 1855), p. 81.'
  ]);
  assert.equal(r.records.length,2);assert.equal(r.records[0].authors[0].last,'Austen');assert.equal(r.duplicateCount,2);assert.equal(r.shorthand,1);
  assert.equal(formatRecord(r.records[1]),'Pusey, E. B., <i>The Doctrine of the Real Presence</i> (Oxford: Parker, 1855)');
});
test('deduplicates inconsistent inverted author in plain notes, preserving distinct editions',()=>{
  let r=analyzeNotes([
    'Smith, John, Medieval Verse (Oxford: Oxford University Press, 2019), 44.',
    'John Smith, Medieval Verse (Oxford: Oxford University Press, 2019), 45.',
    'John Smith, Medieval Verse (Oxford: Oxford University Press, 2021), 45.'
  ]);
  assert.equal(r.records.length,2);assert.equal(r.duplicateCount,1);
});
test('extracts two works cited in same note, excluding pinpoints',()=>{
  let r=analyzeNotes(['See Jane Austen, '+it('Persuasion')+' (John Murray, 1818), 9; E. B. Pusey, '+it('A Letter')+' (Parker, 1850), 11–12.']);
  assert.equal(r.records.length,2);assert.ok(!formatBibliography(r.records,'mhra').join(' ').includes('11–12'))
});
test('article and chapter with full ranges and missing fields',()=>{
  let r=analyzeNotes([
    'Sarah Green, ‘Reading the Early Novel’, '+it('Journal of Literary Studies')+', 22.2 (2019), pp. 101–120 (p. 104).',
    'Thomas Brown, ‘The Reception of Classical Verse’, in '+it('Essays on Poetry')+' (Oxford University Press, 2014), p. 35.',
    'John Smith, '+it('An Introduction to Medieval Poetry')+', Cambridge University Press.'
  ]);
  assert.equal(r.records.length,3);
  assert.match(formatRecord(r.records[0]),/\[EDITOR MISSING\]/);
  assert.match(formatRecord(r.records[0]),/\[PAGE RANGE MISSING\]/);
  assert.match(formatRecord(r.records[1]),/22\.2 \(2019\), pp\. 101–120/);
  assert.match(formatRecord(r.records[2]),/\[PUBLICATION DATE MISSING\]/);
});
test('keeps uncertain notes in review and incomplete citations in bibliography',()=>{
  let r=analyzeNotes(['This is some prose without a citation.','John Smith, '+it('Missing Book')+', 15.']);
  assert.equal(r.review.length,1);assert.equal(r.records.length,1);assert.match(formatRecord(r.records[0]),/PUBLISHER MISSING/);
});
test('four styles provide formatted article and book',()=>{
  let r=analyzeNotes(['John Smith, '+it('A Book')+' (Publisher, 2020), 12.','Jane Doe, ‘Article Title’, '+it('Journal Name')+', 5.2 (2020), 5–14, doi:10.1234/abc.']);
  assert.match(formatRecord(r.records[0],'chicago'),/Doe, Jane\. “Article Title\.”/);
  assert.match(formatRecord(r.records[0],'mla'),/vol\. 5, no\. 2/);
  assert.match(formatRecord(r.records[0],'apa'),/Doe, J\. \(2020\)/);
  assert.match(formatRecord(r.records[1],'mhra'),/<i>A Book<\/i> \(Publisher, 2020\)/);
});
test('literal HTML escaped in result',()=>{
  let r=analyzeNotes(['Jane Doe, '+it('<script>evil</script>')+' (Press, 2000), 5.']);
  assert.match(formatRecord(r.records[0]),/&lt;script&gt;/);
});
test('plain text numbered notes and RTF footnote extraction',()=>{
 assert.equal(readText('1. First note\n2. Second note').length,2);
 let r=readRtf(String.raw`{\rtf1\ansi text{\footnote John Smith, {\i A Book} (Press, 2020), 5.} Other {\footnote Ibid., 6.}}`);
 assert.equal(r.length,2);assert.ok(r[0].text.includes(it('A Book')));
});
